"""Background persistence: a single writer thread batches simulation output
(births, deaths, metrics, events, allocations, checkpoints) into the database
so the simulation thread never blocks on I/O."""
from __future__ import annotations

import json
import logging
import math
import queue
import threading
import time

import numpy as np
from sqlalchemy import delete, select, update

from .db import AllocationRow, CheckpointRow, EventRow, MetricRow, OrganismRow

log = logging.getLogger("emb.store")
KEEP_RECENT_CHECKPOINTS = 24  # per universe; older ones are thinned to every 10th


def clean(o):
    if isinstance(o, dict):
        return {k: clean(v) for k, v in o.items()}
    if isinstance(o, (list, tuple)):
        return [clean(v) for v in o]
    if isinstance(o, np.generic):
        o = o.item()
    if isinstance(o, float) and (math.isnan(o) or math.isinf(o)):
        return None
    return o


class Store:
    def __init__(self, sessionmaker):
        self.Session = sessionmaker
        self.q: queue.Queue = queue.Queue(maxsize=10000)
        self._stop = threading.Event()
        self.thread = threading.Thread(target=self._run, name="emb-store", daemon=True)
        self.thread.start()

    def put(self, universe: str, drained: dict) -> None:
        self.q.put(("drain", universe, drained))

    def put_checkpoint(self, universe: str, tick: int, blob: bytes, state_hash: str, label: str = "periodic") -> None:
        self.q.put(("checkpoint", universe, (tick, blob, state_hash, label)))

    def flush(self, timeout: float = 10.0) -> None:
        ev = threading.Event()
        self.q.put(("flush", None, ev))
        ev.wait(timeout)

    def close(self) -> None:
        self.flush()
        self._stop.set()

    def _run(self) -> None:
        while not self._stop.is_set():
            try:
                first = self.q.get(timeout=0.5)
            except queue.Empty:
                continue
            batch = [first]
            while len(batch) < 200:
                try:
                    batch.append(self.q.get_nowait())
                except queue.Empty:
                    break
            try:
                self._write(batch)
            except Exception:  # pragma: no cover - logged, never kills the writer
                log.exception("persistence batch failed")
            for kind, _, payload in batch:
                if kind == "flush":
                    payload.set()

    def _write(self, batch) -> None:
        with self.Session() as s:
            for kind, uni, payload in batch:
                if kind == "drain":
                    self._write_drain(s, uni, payload)
                elif kind == "checkpoint":
                    tick, blob, h, label = payload
                    s.add(CheckpointRow(universe=uni, tick=tick, blob=blob, state_hash=h, label=label))
                    s.flush()
                    self._prune(s, uni)
            s.commit()

    def _write_drain(self, s, uni: str, d: dict) -> None:
        if d["births"]:
            s.execute(OrganismRow.__table__.insert(), [
                {"universe": uni, "id": b["id"], "parent": b["parent"], "founder": b["founder"], "generation": b["generation"],
                 "birth_tick": b["birth_tick"], "mutations": b["mutations"], "genome": np.asarray(b["genome"], "<f8").tobytes()}
                for b in d["births"]])
        for x in d["deaths"]:
            s.execute(update(OrganismRow).where(OrganismRow.universe == uni, OrganismRow.id == x["id"]).values(
                death_tick=x["death_tick"], cause=x["cause"], age=x["age"], offspring=x["offspring"],
                food_energy=x["food_energy"], allocated_energy=x["allocated_energy"], distance=x["distance"],
                times_selected=x["times_selected"], energy_history=x["energy_history"]))
        for m in d["metrics"]:
            s.merge(MetricRow(universe=uni, tick=m["tick"], data=clean(m)))
        for e in d["events"]:
            s.add(EventRow(universe=uni, tick=e["tick"], kind=e["kind"], title=e["title"], detail=e["detail"], data=clean(e["data"])))
        for a in d["allocations"]:
            s.add(AllocationRow(universe=uni, tick=a["tick"], organism_id=a["organism_id"], amount=a["amount"],
                                absorbed=a["absorbed"], applied=a["applied"], source=a["source"],
                                trial_id=(a.get("meta") or {}).get("trial_db_id")))

    def _prune(self, s, uni: str) -> None:
        rows = s.execute(select(CheckpointRow.id, CheckpointRow.label).where(CheckpointRow.universe == uni)
                         .order_by(CheckpointRow.tick.desc())).all()
        old = [r for r in rows[KEEP_RECENT_CHECKPOINTS:] if r.label == "periodic"]
        drop = [r.id for i, r in enumerate(old) if i % 10 != 0]
        if drop:
            s.execute(delete(CheckpointRow).where(CheckpointRow.id.in_(drop)))


def json_dumps(o) -> str:
    return json.dumps(clean(o), separators=(",", ":"))


def wait_until_empty(store: Store, timeout: float = 5.0) -> None:
    t0 = time.time()
    while not store.q.empty() and time.time() - t0 < timeout:
        time.sleep(0.02)
