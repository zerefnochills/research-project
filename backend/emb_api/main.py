"""FastAPI application: public observation API, participation, research data,
WebSocket streaming and the researcher (admin) API."""
from __future__ import annotations

import asyncio
import csv
import io
import json
import logging
import time
from contextlib import asynccontextmanager
from pathlib import Path

import numpy as np
from fastapi import Depends, FastAPI, Header, HTTPException, Query, Request, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse, Response
from pydantic import BaseModel
from sqlalchemy import func, select

from emb_sim.brain import INPUT_NAMES, OUTPUT_NAMES
from emb_sim.config import SOFTWARE_VERSION
from emb_sim.genome import GENES, N_TRAITS

from . import queries
from .admin import router as admin_router
from .db import AllocationRow, CheckpointRow, EventRow, MetricRow, OrganismRow, TrialRow, UniverseRow, make_engine, make_sessionmaker
from .host import appearance, encode_frame
from .manager import Manager
from .replay import Replay
from .participation import Participation, ParticipationError
from .settings import Settings, settings as default_settings
from .store import Store, clean

log = logging.getLogger("emb.api")


class CleanJSON(JSONResponse):
    def render(self, content) -> bytes:
        return json.dumps(clean(content), separators=(",", ":"), ensure_ascii=False).encode()


class Control(BaseModel):
    action: str  # pause | resume | speed
    speed: float | None = None


class SessionReq(BaseModel):
    research_consent: bool = False


class DecisionReq(BaseModel):
    slot: int | None = None
    decision_ms: int | None = None


class TrialReq(BaseModel):
    context: str = "research"


class Ctx:
    """Application state container (one per app instance)."""

    def __init__(self, s: Settings):
        self.settings = s
        self.engine = make_engine(s.database_url)
        self.Session = make_sessionmaker(self.engine)
        self.store = Store(self.Session)
        self.manager = Manager(s, self.Session, self.store)
        self.participation = Participation(s, self.Session, self.manager)
        self.jobs: dict[str, dict] = {}


def create_app(s: Settings | None = None, start_hosts: bool = True) -> FastAPI:
    s = s or default_settings

    @asynccontextmanager
    async def lifespan(app: FastAPI):
        ctx = Ctx(s)
        app.state.ctx = ctx
        if start_hosts:
            ctx.manager.start_defaults()

        async def housekeeping():
            while True:
                await asyncio.sleep(10)
                ctx.participation.expire_stale()

        task = asyncio.create_task(housekeeping())
        yield
        task.cancel()
        ctx.manager.shutdown()
        ctx.store.close()

    app = FastAPI(title="EMBER · The Evolution of Beauty API", version=SOFTWARE_VERSION, default_response_class=CleanJSON, lifespan=lifespan)
    app.add_middleware(CORSMiddleware, allow_origins=s.cors_origins, allow_methods=["*"], allow_headers=["*"])

    def ctx(request: Request) -> Ctx:
        return request.app.state.ctx

    @app.exception_handler(ParticipationError)
    async def _perr(_, exc: ParticipationError):
        return CleanJSON({"detail": exc.detail}, status_code=exc.status)

    def resolve(c: Ctx, key: str):
        try:
            return c.manager.resolve(key)
        except KeyError:
            raise HTTPException(404, f"universe {key} not found")

    # ------------------------------------------------------------------ meta
    @app.get("/api/health")
    def health(c: Ctx = Depends(ctx)):
        return {"ok": True, "version": SOFTWARE_VERSION, "hosts": list(c.manager.hosts)}

    @app.get("/api/brand")
    def brand():
        return s.brand

    @app.get("/api/genes")
    def genes():
        return {"genes": queries.gene_table(), "brain": {"inputs": INPUT_NAMES, "outputs": OUTPUT_NAMES}}

    @app.get("/api/universes")
    def universes(c: Ctx = Depends(ctx)):
        return {"hosts": [h.describe() for h in c.manager.hosts.values()],
                "public_sandbox_control": s.allow_public_sandbox_control}

    @app.get("/api/universes/{key}/state")
    def universe_state(key: str, c: Ctx = Depends(ctx)):
        h, u = resolve(c, key)
        with h.lock:
            w = h.world(u)
            info = {"key": key, "tick": w.tick, "population": w.population, "food": int(w.food_alive.sum()),
                    "width": w.cfg.world.width, "height": w.cfg.world.height, "ledger": dict(w.ledger),
                    "running": h.running, "speed": h.speed, "allocation": h.exp.universes[u].spec.allocation,
                    "label": h.exp.universes[u].spec.label, "aesthetic_costs": w.cfg.aesthetic_costs.enabled}
        info["metrics"] = h.latest_metrics.get(u)
        return info

    @app.get("/api/universes/{key}/metrics")
    def metrics(key: str, since: int = 0, every: int = 1, fields: str | None = None, c: Ctx = Depends(ctx)):
        with c.Session() as ses:
            rows = ses.execute(select(MetricRow.tick, MetricRow.data).where(MetricRow.universe == key, MetricRow.tick >= since)
                               .order_by(MetricRow.tick)).all()
        rows = rows[:: max(1, every)]
        want = set(fields.split(",")) if fields else None
        return {"key": key, "rows": [{k: v for k, v in r.data.items() if want is None or k in want or k == "tick"} for r in rows]}

    @app.get("/api/universes/{key}/events")
    def events(key: str, limit: int = Query(200, le=2000), c: Ctx = Depends(ctx)):
        with c.Session() as ses:
            rows = ses.execute(select(EventRow).where(EventRow.universe == key).order_by(EventRow.tick.desc(), EventRow.id.desc())
                               .limit(limit)).scalars().all()
        return {"key": key, "events": [{"tick": e.tick, "kind": e.kind, "title": e.title, "detail": e.detail, "data": e.data} for e in rows]}

    @app.get("/api/universes/{key}/organisms/{oid}")
    def organism(key: str, oid: int, c: Ctx = Depends(ctx)):
        h, u = resolve(c, key)
        with c.Session() as ses:
            out = queries.inspect(ses, h, u, oid)
        if out is None:
            raise HTTPException(404, "organism not found (it may not be persisted yet)")
        return out

    @app.get("/api/universes/{key}/organisms/{oid}/ancestors")
    def organism_ancestors(key: str, oid: int, depth: int = Query(40, le=500), c: Ctx = Depends(ctx)):
        with c.Session() as ses:
            return {"key": key, "ancestors": queries.ancestors(ses, key, oid, depth)}

    @app.get("/api/universes/{key}/organisms/{oid}/descendants")
    def organism_descendants(key: str, oid: int, depth: int = Query(4, le=12), limit: int = Query(300, le=2000), c: Ctx = Depends(ctx)):
        with c.Session() as ses:
            return queries.descendants(ses, key, oid, depth, limit)

    @app.get("/api/universes/{key}/living")
    def living(key: str, limit: int = Query(60, le=500), sort: str = "generation", c: Ctx = Depends(ctx)):
        """Summary list of living organisms (for archive browsing)."""
        h, u = resolve(c, key)
        with h.lock:
            w = h.world(u)
            A = w.living_slots()
            keyv = {"generation": -w.generation[A], "age": w.birth_tick[A], "offspring": -w.offspring[A]}.get(sort, -w.generation[A])
            A = A[np.argsort(keyv, kind="stable")][:limit]
            from emb_sim.phenotype import phenotype

            return {"tick": w.tick, "organisms": [{"id": int(w.ids[i]), "generation": int(w.generation[i]), "age": int(w.tick - w.birth_tick[i]),
                                                   "offspring": int(w.offspring[i]), "founder": int(w.founder[i]), "species": int(w.species[i]),
                                                   "phenotype": phenotype(w.genome[i])} for i in A]}

    @app.get("/api/universes/{key}/species")
    def species(key: str, limit: int = Query(24, le=200), c: Ctx = Depends(ctx)):
        """Living species (emergent clusters, see SIMULATION.md), largest first, each with a representative."""
        from emb_sim.phenotype import phenotype
        from emb_sim.species import summary

        h, u = resolve(c, key)
        with h.lock:
            w = h.world(u)
            rows = summary(w, limit)
            for r in rows:
                r["phenotype"] = phenotype(w.genome[w.slot_of[r["representative"]]])
            total = sum(1 for v in w.species_info.values() if v["extinct"] is None)
            return {"tick": w.tick, "living_species": total, "species_ever": len(w.species_info),
                    "threshold": w.cfg.species.threshold, "species": rows}

    @app.get("/api/universes/{key}/history")
    def history_index(key: str, c: Ctx = Depends(ctx)):
        with c.Session() as ses:
            rows = ses.execute(select(CheckpointRow.tick, CheckpointRow.label).where(CheckpointRow.universe == key)
                               .order_by(CheckpointRow.tick)).all()
        return {"key": key, "checkpoints": [{"tick": r.tick, "label": r.label} for r in rows]}

    @app.get("/api/universes/{key}/history/{tick}")
    def history_at(key: str, tick: int, c: Ctx = Depends(ctx)):
        with c.Session() as ses:
            out = queries.history_population(ses, key, tick)
        if out is None:
            raise HTTPException(404, "no checkpoint at or before that tick")
        return out

    @app.post("/api/universes/{key}/control")
    def control(key: str, body: Control, c: Ctx = Depends(ctx)):
        h, _ = resolve(c, key)
        if h.context != "sandbox" or not s.allow_public_sandbox_control:
            raise HTTPException(403, "time controls are only available for the local sandbox")
        apply_control(h, body.action, body.speed)
        return h.describe()

    # ------------------------------------------------------------------ participation
    def bearer(authorization: str | None = Header(None)) -> str | None:
        if authorization and authorization.lower().startswith("bearer "):
            return authorization[7:]
        return None

    @app.post("/api/participation/session")
    def new_session(body: SessionReq, request: Request, c: Ctx = Depends(ctx)):
        ip = request.client.host if request.client else "unknown"
        return c.participation.create_session(body.research_consent, ip)

    @app.post("/api/participation/withdraw")
    def withdraw(token: str | None = Depends(bearer), c: Ctx = Depends(ctx)):
        c.participation.withdraw_consent(token)
        return {"ok": True}

    @app.post("/api/participation/trials")
    def new_trial(body: TrialReq, token: str | None = Depends(bearer), c: Ctx = Depends(ctx)):
        if body.context not in ("research", "sandbox"):
            raise HTTPException(400, "context must be research or sandbox")
        return c.participation.create_trial(token, body.context)

    @app.post("/api/participation/trials/{tid}/decision")
    def decide(tid: int, body: DecisionReq, token: str | None = Depends(bearer), c: Ctx = Depends(ctx)):
        return c.participation.decide(token, tid, body.slot, body.decision_ms)

    # ------------------------------------------------------------------ research
    @app.get("/api/research/overview")
    def research_overview(c: Ctx = Depends(ctx)):
        h = c.manager.hosts.get("research")
        out = {"running": h is not None, "software_version": SOFTWARE_VERSION}
        if h is None:
            return out
        d = h.describe()
        out["host"] = d
        out["config"] = h.cfg.model_dump()
        out["latest"] = {u["name"]: h.latest_metrics.get(u["name"]) for u in d["universes"]}
        keys = [u["key"] for u in d["universes"]]
        with c.Session() as ses:
            out["human"] = queries.human_selection_analysis(ses, keys)
        out["evidence_note"] = ("The live study is a single replicate per condition (n = 1 run each). Differences between "
                                "live universes are observations, not statistically supported findings; inferential "
                                "comparisons require replicated runs (see Lab → headless experiments).")
        return out

    @app.get("/api/research/runs")
    def research_runs():
        """Completed replicated headless runs (results/**/summary.json). Labelled synthetic or human."""
        from .settings import ROOT

        out = []
        for summ in sorted((ROOT / "results").glob("**/summary.json")):
            d = summ.parent
            try:
                manifest = json.loads((d / "manifest.json").read_text())
                comps = list(csv.DictReader((d / "comparisons.csv").open())) if (d / "comparisons.csv").exists() else []
                summary = json.loads(summ.read_text())
            except (OSError, ValueError):
                continue
            out.append({"id": str(d.relative_to(ROOT / "results")), "manifest": manifest,
                        "universes": {k: {"runs": v["runs"], "extinctions": v["extinctions"]} for k, v in summary["universes"].items()},
                        "comparisons": comps})
        return {"runs": out}

    EXPORTS = {
        "metrics": MetricRow, "events": EventRow, "trials": TrialRow, "allocations": AllocationRow, "organisms": OrganismRow,
        "universes": UniverseRow,
    }

    @app.get("/api/research/export/{kind}.{fmt}")
    def export(kind: str, fmt: str, universe: str | None = None, limit: int = Query(100000, le=1000000), c: Ctx = Depends(ctx)):
        if kind not in EXPORTS or fmt not in ("csv", "json"):
            raise HTTPException(404, "unknown export")
        model = EXPORTS[kind]
        with c.Session() as ses:
            q = select(model)
            if universe and hasattr(model, "universe"):
                q = q.where(model.universe == universe)
            rows = ses.execute(q.limit(limit)).scalars().all()
            data = [export_row(kind, r, fmt) for r in rows]
        if fmt == "json":
            return CleanJSON({"kind": kind, "software_version": SOFTWARE_VERSION, "rows": data})
        buf = io.StringIO()
        keys: list[str] = []
        for r in data:
            keys += [k for k in r if k not in keys]
        wr = csv.DictWriter(buf, fieldnames=keys)
        wr.writeheader()
        for r in data:
            wr.writerow({k: (json.dumps(clean(v)) if isinstance(v, (list, dict)) else clean(v)) for k, v in r.items()})
        return Response(buf.getvalue(), media_type="text/csv",
                        headers={"Content-Disposition": f'attachment; filename="emb001_{kind}.csv"'})

    # ------------------------------------------------------------------ websocket
    @app.websocket("/ws/universe/{key}")
    async def ws_universe(ws: WebSocket, key: str):
        c: Ctx = ws.app.state.ctx
        try:
            h, u = c.manager.resolve(key)
        except KeyError:
            await ws.close(code=4404)
            return
        await ws.accept()
        sent: set[int] = set()
        last_seq = -1
        period = 1.0 / s.snapshot_hz
        try:
            await ws.send_text(json.dumps({"type": "hello", "key": key, "snapshot_hz": s.snapshot_hz, "tps": h.tps}))
            while True:
                t0 = time.perf_counter()
                frame, ids = await asyncio.to_thread(h.snapshot, u)
                id_set = set(ids.tolist())
                new = id_set - sent
                if new:
                    app_list = await asyncio.to_thread(h.appearance, u, sorted(new))
                    await ws.send_text(json.dumps({"type": "appear", "organisms": app_list}))
                    sent |= new
                sent &= id_set
                await ws.send_bytes(frame)
                if h.metrics_seq != last_seq and u in h.latest_metrics:
                    last_seq = h.metrics_seq
                    await ws.send_text(json.dumps(clean({"type": "metrics", "row": h.latest_metrics[u],
                                                         "running": h.running, "speed": h.speed})))
                await asyncio.sleep(max(0.0, period - (time.perf_counter() - t0)))
        except (WebSocketDisconnect, RuntimeError):
            return

    replay_slots = asyncio.Semaphore(s.max_replays)

    @app.websocket("/ws/replay/{key}")
    async def ws_replay(ws: WebSocket, key: str, tick: int = 0):
        """Tick-level replay of a recorded interval (see replay.py). Client messages:
        {"cmd": "play"|"pause"}, {"cmd": "speed", "value": ticks_per_frame}, {"cmd": "seek", "tick": t}."""
        c: Ctx = ws.app.state.ctx
        await ws.accept()
        if replay_slots.locked():
            await ws.send_text(json.dumps({"type": "error", "detail": "replay capacity reached, try again shortly"}))
            await ws.close(code=4429)
            return
        async with replay_slots:
            try:
                limit = None
                try:
                    h, u = c.manager.resolve(key)
                    limit = h.tick
                except KeyError:
                    pass
                c.store.flush()
                rp = await asyncio.to_thread(Replay, c.Session, key, tick, s.replay_max_ticks, limit)
            except LookupError as e:
                await ws.send_text(json.dumps({"type": "error", "detail": str(e)}))
                await ws.close(code=4404)
                return
            state = {"playing": False, "speed": 2, "seek": None}

            async def reader():
                while True:
                    msg = json.loads(await ws.receive_text())
                    cmd = msg.get("cmd")
                    if cmd in ("play", "pause"):
                        state["playing"] = cmd == "play"
                    elif cmd == "speed":
                        state["speed"] = int(min(50, max(1, msg.get("value", 1))))
                    elif cmd == "seek":
                        state["seek"] = int(msg.get("tick", rp.start))

            rtask = asyncio.create_task(reader())
            sent: set[int] = set()
            period = 1.0 / s.snapshot_hz
            last_status = None
            try:
                await ws.send_text(json.dumps({"type": "hello", "key": key, "replay": True, "start": rp.start, "end": rp.end,
                                               "snapshot_hz": s.snapshot_hz, "verifiable": rp.expected_hash is not None}))
                idle_since = time.perf_counter()
                while not rtask.done():
                    t0 = time.perf_counter()
                    if state["seek"] is not None:
                        target, state["seek"] = state["seek"], None
                        await asyncio.to_thread(rp.seek, target)
                        sent.clear()
                    elif state["playing"] and rp.tick < rp.end:
                        await asyncio.to_thread(rp.advance, state["speed"])
                        idle_since = t0
                    if rp.tick >= rp.end:
                        state["playing"] = False
                    frame, ids = encode_frame(rp.world)
                    new = set(ids.tolist()) - sent
                    if new:
                        await ws.send_text(json.dumps({"type": "appear", "organisms": appearance(rp.world, sorted(new))}))
                        sent |= new
                    await ws.send_bytes(frame)
                    status = (rp.tick, state["playing"], state["speed"], rp.verified)
                    if status != last_status:
                        last_status = status
                        await ws.send_text(json.dumps({"type": "replay", "tick": rp.tick, "playing": state["playing"],
                                                       "speed": state["speed"], "verified": rp.verified}))
                    if time.perf_counter() - idle_since > 600:
                        break
                    await asyncio.sleep(max(0.0, period - (time.perf_counter() - t0)))
            except (WebSocketDisconnect, RuntimeError):
                pass
            finally:
                rtask.cancel()

    app.include_router(admin_router)

    # ------------------------------------------------------------------ static (production)
    if s.static_dir and Path(s.static_dir).exists():
        static = Path(s.static_dir)

        @app.get("/{path:path}")
        def spa(path: str):
            f = (static / path).resolve()
            if path and f.is_file() and static.resolve() in f.parents:
                return FileResponse(f)
            return FileResponse(static / "index.html")

    return app


def apply_control(h, action: str, speed: float | None) -> None:
    if action == "pause":
        h.running = False
    elif action == "resume":
        h.running = True
    elif action == "speed" and speed is not None:
        h.speed = float(min(max(speed, 0.1), 64.0))
    else:
        raise HTTPException(400, "unknown action")


def export_row(kind: str, r, fmt: str = "json") -> dict:
    d = {col.name: getattr(r, col.name) for col in r.__table__.columns}
    if kind == "organisms":
        g = np.frombuffer(d.pop("genome"), "<f8")
        d.pop("energy_history", None)
        for i, gs in enumerate(GENES):
            d[f"gene_{gs.name}"] = float(g[i])
        d["n_weights"] = int(len(g) - N_TRAITS)
    if kind == "metrics":
        d = {"universe": d["universe"], **d["data"]}
    if kind == "trials":
        if fmt == "csv":
            d.pop("genomes", None)  # full genome snapshots are in the JSON export
        d["session_id"] = (d.get("session_id") or "")[:12]  # pseudonymous prefix
    if kind == "checkpoints":
        d.pop("blob", None)
    return {k: (v.isoformat() if hasattr(v, "isoformat") else v) for k, v in d.items()}


app = create_app()
