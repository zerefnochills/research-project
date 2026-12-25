"""A SimulationHost runs one Experiment (one or more lockstep universes) in a
background thread at a fixed tick rate, independently of any client."""
from __future__ import annotations

import json
import logging
import struct
import threading
import time

import numpy as np

from emb_sim.config import ExperimentConfig
from emb_sim.experiment import Experiment
from emb_sim.world import World

from .store import Store

log = logging.getLogger("emb.host")
MAGIC = 0x31424D45  # "EMB1"


def encode_frame(w: World) -> tuple[bytes, np.ndarray]:
    """Binary frame: header (magic, tick, nOrg, nFood, width, height), u32 ids,
    f32 [x, y, heading, speed_frac, energy_frac] per organism, f32 [x, y] per food."""
    from emb_sim.genome import IDX

    A = w.living_slots()
    ids = w.ids[A].astype("<u4")
    g = w.genome[A]
    org = np.empty((len(A), 5), "<f4")
    org[:, 0:2] = w.pos[A]
    org[:, 2] = w.heading[A]
    org[:, 3] = w.speed[A] / g[:, IDX["max_speed"]]
    org[:, 4] = w.energy[A] / g[:, IDX["max_energy"]]
    food = w.food_pos[w.food_alive].astype("<f4")
    head = struct.pack("<IIIIff", MAGIC, w.tick, len(A), len(food), w.cfg.world.width, w.cfg.world.height)
    return head + ids.tobytes() + org.tobytes() + food.tobytes(), ids


def appearance(w: World, ids) -> list[dict]:
    """Phenotype descriptions for the given living organism ids."""
    from emb_sim.genome import IDX
    from emb_sim.phenotype import phenotype

    out = []
    for i in ids:
        s = w.slot_of.get(int(i))
        if s is None:
            continue
        p = phenotype(w.genome[s])
        p.update(id=int(i), founder=int(w.founder[s]), generation=int(w.generation[s]),
                 vision=float(w.genome[s, IDX["vision_range"]]), species=int(w.species[s]),
                 birth_tick=int(w.birth_tick[s]), lifespan=float(w.genome[s, IDX["lifespan"]]),
                 maturity_age=int(w.cfg.organisms.maturity_age), elder_fraction=float(w.cfg.observation.elder_fraction))
        out.append(p)
    return out


class SimulationHost:
    def __init__(self, name: str, context: str, cfg: ExperimentConfig, store: Store | None, tps: float,
                 checkpoint_interval: int = 3000, experiment: Experiment | None = None):
        self.name = name
        self.context = context  # sandbox | research | lab
        self.cfg = cfg
        self.exp = experiment or Experiment(cfg)
        self.store = store
        self.tps = tps
        self.speed = 1.0
        self.running = True
        self.checkpoint_interval = checkpoint_interval
        self.lock = threading.RLock()
        self._stop = threading.Event()
        self.thread: threading.Thread | None = None
        self.latest_metrics: dict[str, dict] = {}
        self.metrics_seq = 0
        self.measured_tps = 0.0
        self.step_ms = 0.0

    # -------------------------------------------------------------- identity
    def key(self, uname: str) -> str:
        return f"{self.name}.{uname}"

    def world(self, uname: str) -> World:
        return self.exp.universes[uname].world

    @property
    def tick(self) -> int:
        return self.exp.tick

    # -------------------------------------------------------------- thread
    def start(self) -> None:
        if self.thread and self.thread.is_alive():
            return
        self._stop.clear()
        self.thread = threading.Thread(target=self._loop, name=f"emb-host-{self.name}", daemon=True)
        self.thread.start()

    def shutdown(self, checkpoint: bool = True) -> None:
        self._stop.set()
        if self.thread:
            self.thread.join(timeout=5)
        if checkpoint and self.store:
            with self.lock:
                self._drain()
                self.checkpoint("shutdown")

    def _loop(self) -> None:
        next_t = time.perf_counter()
        window_t, window_n = time.perf_counter(), 0
        while not self._stop.is_set():
            if not self.running:
                time.sleep(0.05)
                next_t = time.perf_counter()
                continue
            t0 = time.perf_counter()
            with self.lock:
                self.exp.step()
                if self.cfg.withdrawal_tick is not None and self.exp.tick == self.cfg.withdrawal_tick:
                    self.fork_withdrawal()
                if self.exp.tick % 5 == 0:
                    self._drain()
                if self.store and self.exp.tick % self.checkpoint_interval == 0:
                    self._drain()
                    self.checkpoint("periodic")
            self.step_ms = 0.9 * self.step_ms + 0.1 * (time.perf_counter() - t0) * 1000
            window_n += 1
            now = time.perf_counter()
            if now - window_t >= 1.0:
                self.measured_tps = window_n / (now - window_t)
                window_t, window_n = now, 0
            next_t += 1.0 / max(self.tps * self.speed, 0.01)
            delay = next_t - time.perf_counter()
            if delay > 0:
                time.sleep(delay)
            elif delay < -0.5:
                next_t = time.perf_counter()  # cannot keep up: run as fast as possible without backlog

    def _drain(self) -> None:
        for name, u in self.exp.universes.items():
            d = u.world.drain()
            if d["metrics"]:
                self.latest_metrics[name] = d["metrics"][-1]
                self.metrics_seq += 1
            if self.store:
                self.store.put(self.key(name), d)
            u.trials.clear()  # trial records are persisted via allocations / trials tables

    # -------------------------------------------------------------- persistence
    def checkpoint(self, label: str = "manual") -> int:
        with self.lock:
            for name, u in self.exp.universes.items():
                w = u.world
                if self.store:
                    self.store.put_checkpoint(self.key(name), w.tick, w.to_checkpoint(), w.state_hash(), label)
            if self.store:
                meta = {"tick": self.exp.tick, "trial_seq": self.exp.trial_seq,
                        "pref": {n: u.pref_rng.bit_generator.state for n, u in self.exp.universes.items()},
                        "universes": {n: {"spec": u.spec.model_dump(), "parent": u.parent, "fork_tick": u.fork_tick}
                                      for n, u in self.exp.universes.items()},
                        "config": self.cfg.model_dump()}
                self.store.put_checkpoint(f"{self.name}", self.exp.tick, json.dumps(meta).encode(), "-", label)
            return self.exp.tick

    def fork_withdrawal(self) -> list[str]:
        with self.lock:
            return self.exp.fork_withdrawal()

    # -------------------------------------------------------------- snapshots
    def snapshot(self, uname: str) -> tuple[bytes, np.ndarray]:
        with self.lock:
            return encode_frame(self.world(uname))

    def appearance(self, uname: str, ids) -> list[dict]:
        with self.lock:
            return appearance(self.world(uname), ids)

    def describe(self) -> dict:
        with self.lock:
            return {
                "name": self.name, "context": self.context, "tick": self.exp.tick, "running": self.running,
                "speed": self.speed, "tps_target": self.tps, "tps_measured": round(self.measured_tps, 1),
                "step_ms": round(self.step_ms, 2), "synthetic": self.cfg.synthetic,
                "preference_model": self.cfg.preference.model if self.cfg.synthetic else None,
                "universes": [{"key": self.key(n), "name": n, "label": u.spec.label, "allocation": u.spec.allocation,
                               "aesthetic_costs": u.world.cfg.aesthetic_costs.enabled, "matched_to": u.spec.matched_to,
                               "parent": u.parent, "fork_tick": u.fork_tick, "population": u.world.population,
                               "tick": u.world.tick} for n, u in self.exp.universes.items()],
            }
