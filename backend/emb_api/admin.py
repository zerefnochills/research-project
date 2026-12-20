"""Researcher-facing API. Every route requires the X-Admin-Token header."""
from __future__ import annotations

import json
import secrets
import subprocess
import sys
import time
import uuid
from pathlib import Path

from fastapi import APIRouter, Depends, Header, HTTPException, Request
from pydantic import BaseModel
from sqlalchemy import select

from emb_sim.cli import default_study_config
from emb_sim.config import ExperimentConfig
from emb_sim.preference import MODELS
from emb_sim.world import World

from .db import AllocationRow, CheckpointRow
from .settings import ROOT


def require_admin(request: Request, x_admin_token: str | None = Header(None)):
    expected = request.app.state.ctx.settings.admin_token
    if not x_admin_token or not secrets.compare_digest(x_admin_token, expected):
        raise HTTPException(401, "admin token required")
    return request.app.state.ctx


router = APIRouter(prefix="/api/admin", dependencies=[Depends(require_admin)])
JOBS_DIR = ROOT / "results" / "jobs"


def ctx(request: Request):
    return request.app.state.ctx


def host_or_404(c, name: str):
    h = c.manager.hosts.get(name)
    if h is None:
        raise HTTPException(404, f"host {name} not found")
    return h


@router.get("/check")
def check():
    return {"ok": True}


@router.get("/hosts")
def hosts(c=Depends(ctx)):
    return {"hosts": [h.describe() for h in c.manager.hosts.values()], "jobs": list_jobs(c)}


class NewHost(BaseModel):
    name: str
    config: dict


@router.post("/hosts")
def create_host(body: NewHost, c=Depends(ctx)):
    if not body.name.isidentifier() or body.name in c.manager.hosts:
        raise HTTPException(400, "host name must be a new identifier")
    cfg = ExperimentConfig.model_validate(body.config)
    if not cfg.universes:
        raise HTTPException(400, "experiment needs at least one universe")
    h = c.manager.add_host(body.name, "lab", cfg)
    return h.describe()


@router.delete("/hosts/{name}")
def delete_host(name: str, c=Depends(ctx)):
    host_or_404(c, name)
    if name in ("sandbox", "research"):
        raise HTTPException(400, "default hosts cannot be removed (stop them instead)")
    c.manager.remove_host(name)
    return {"ok": True}


class Control(BaseModel):
    action: str
    speed: float | None = None


@router.post("/hosts/{name}/control")
def control(name: str, body: Control, c=Depends(ctx)):
    from .main import apply_control

    h = host_or_404(c, name)
    apply_control(h, body.action, body.speed)
    return h.describe()


@router.post("/hosts/{name}/checkpoint")
def checkpoint(name: str, c=Depends(ctx)):
    h = host_or_404(c, name)
    with h.lock:
        h._drain()
        tick = h.checkpoint("manual")
    c.store.flush()
    return {"tick": tick}


@router.get("/hosts/{name}/checkpoints")
def checkpoints(name: str, c=Depends(ctx)):
    with c.Session() as s:
        rows = s.execute(select(CheckpointRow.tick, CheckpointRow.label, CheckpointRow.created_at)
                         .where(CheckpointRow.universe == name).order_by(CheckpointRow.tick)).all()
    return {"checkpoints": [{"tick": r.tick, "label": r.label, "created_at": r.created_at.isoformat()} for r in rows]}


class Restore(BaseModel):
    tick: int


@router.post("/hosts/{name}/restore")
def restore(name: str, body: Restore, c=Depends(ctx)):
    """Roll a host back to a saved checkpoint. Later history is discarded from the
    live record (checkpoints themselves are kept)."""
    h = host_or_404(c, name)
    ctx_name = h.context
    h.shutdown(checkpoint=False)
    c.store.flush()
    exp = c.manager.restore(name, body.tick)
    if exp is None:
        h.start()
        raise HTTPException(404, "no complete checkpoint at that tick")
    from .host import SimulationHost

    nh = SimulationHost(name, ctx_name, exp.cfg, c.store, h.tps, h.checkpoint_interval, experiment=exp)
    c.manager.hosts[name] = nh
    nh.start()
    return nh.describe()


@router.post("/hosts/{name}/withdrawal")
def withdrawal(name: str, c=Depends(ctx)):
    h = host_or_404(c, name)
    created = h.fork_withdrawal()
    c.manager.register_new_universes(h)
    for u in created:
        c.store.put(h.key(u), {"births": [], "deaths": [], "metrics": [], "events": [], "allocations": []})
    return {"created": created, "host": h.describe()}


class FoodChange(BaseModel):
    regen_per_tick: float | None = None
    max_food: int | None = None
    food_energy: float | None = None
    patch_drift: float | None = None


@router.post("/universes/{key}/environment")
def environment(key: str, body: FoodChange, c=Depends(ctx)):
    """Modify resource availability. Recorded as an archive event."""
    try:
        h, u = c.manager.resolve(key)
    except KeyError:
        raise HTTPException(404, "universe not found")
    with h.lock:
        w = h.world(u)
        fc = w.cfg.food
        changes = {}
        for k, v in body.model_dump(exclude_none=True).items():
            if k == "max_food" and v > len(w.food_alive):
                raise HTTPException(400, "max_food cannot exceed the allocated food capacity of this universe")
            changes[k] = {"from": getattr(fc, k), "to": v}
            setattr(fc, k, v)
        if "max_food" in changes:
            alive = list(w.food_alive.nonzero()[0])
            if len(alive) > body.max_food:
                w.food_alive[alive[body.max_food:]] = False
        w.events.append(w.detector.make(w.tick, "environment_change", "Environmental change",
                                        "Researcher changed resource parameters: " +
                                        ", ".join(f"{k} {v['from']} → {v['to']}" for k, v in changes.items()), changes))
    return {"ok": True, "changes": changes}


class ReplayReq(BaseModel):
    universe: str
    from_tick: int
    to_tick: int


@router.post("/replay-verify")
def replay_verify(body: ReplayReq, c=Depends(ctx)):
    """Deterministic replay: restore the checkpoint at from_tick, re-apply the
    recorded external allocations, and compare the state hash at to_tick."""
    c.store.flush()
    with c.Session() as s:
        a = s.execute(select(CheckpointRow).where(CheckpointRow.universe == body.universe, CheckpointRow.tick == body.from_tick)
                      .limit(1)).scalar_one_or_none()
        b = s.execute(select(CheckpointRow).where(CheckpointRow.universe == body.universe, CheckpointRow.tick == body.to_tick)
                      .limit(1)).scalar_one_or_none()
        if a is None or b is None or b.tick <= a.tick:
            raise HTTPException(404, "need two checkpoints of this universe with from_tick < to_tick")
        allocs = s.execute(select(AllocationRow).where(AllocationRow.universe == body.universe, AllocationRow.tick >= a.tick,
                                                       AllocationRow.tick < b.tick).order_by(AllocationRow.id)).scalars().all()
    w = World.from_checkpoint(a.blob)
    by_tick: dict[int, list] = {}
    for r in allocs:
        by_tick.setdefault(r.tick, []).append(r)
    skip = len(w.pending_alloc)  # allocations already pending in the checkpoint
    t0 = time.perf_counter()
    while w.tick < b.tick:
        for r in by_tick.get(w.tick, [])[skip if w.tick == a.tick else 0:]:
            w.queue_allocation(r.organism_id, r.amount, r.source)
        w.step()
    h = w.state_hash()
    return {"universe": body.universe, "from_tick": a.tick, "to_tick": b.tick, "replayed_allocations": len(allocs),
            "expected_hash": b.state_hash, "replayed_hash": h, "match": h == b.state_hash,
            "seconds": round(time.perf_counter() - t0, 2)}


# ---------------------------------------------------------------------- headless jobs
class JobReq(BaseModel):
    config: dict


def list_jobs(c) -> list[dict]:
    out = []
    for jid, j in c.jobs.items():
        rc = j["proc"].poll()
        out.append({"id": jid, "name": j["name"], "started": j["started"], "status": "running" if rc is None else ("done" if rc == 0 else f"failed ({rc})"),
                    "synthetic": j["synthetic"]})
    for d in sorted(JOBS_DIR.glob("*")) if JOBS_DIR.exists() else []:
        if d.name not in c.jobs and (d / "summary.json").exists():
            out.append({"id": d.name, "name": d.name, "started": None, "status": "done (previous session)", "synthetic": None})
    return out


@router.post("/jobs")
def start_job(body: JobReq, c=Depends(ctx)):
    cfg = ExperimentConfig.model_validate(body.config)
    jid = time.strftime("%Y%m%d-%H%M%S-") + uuid.uuid4().hex[:6]
    d = JOBS_DIR / jid
    d.mkdir(parents=True)
    cfg.dump(d / "input.yaml")
    log = open(d / "log.txt", "w")
    proc = subprocess.Popen([sys.executable, "-m", "emb_sim.cli", "run", str(d / "input.yaml"), "--out", str(d)],
                            stdout=log, stderr=subprocess.STDOUT, cwd=str(ROOT))
    c.jobs[jid] = {"proc": proc, "name": cfg.name, "started": time.strftime("%Y-%m-%dT%H:%M:%S"), "synthetic": cfg.synthetic}
    return {"id": jid}


@router.get("/jobs")
def jobs(c=Depends(ctx)):
    return {"jobs": list_jobs(c)}


@router.get("/jobs/{jid}")
def job(jid: str, c=Depends(ctx)):
    d = JOBS_DIR / jid
    if not d.exists() or not jid.replace("-", "").isalnum():
        raise HTTPException(404, "job not found")
    out = {"id": jid, "log": (d / "log.txt").read_text()[-4000:] if (d / "log.txt").exists() else ""}
    if (d / "comparisons.csv").exists():
        import csv

        with (d / "comparisons.csv").open() as f:
            out["comparisons"] = list(csv.DictReader(f))
    if (d / "manifest.json").exists():
        out["manifest"] = json.loads((d / "manifest.json").read_text())
    if (d / "summary.json").exists():
        out["summary"] = {k: {"runs": v["runs"], "extinctions": v["extinctions"]} for k, v in json.loads((d / "summary.json").read_text())["universes"].items()}
    return out


@router.get("/default-config")
def default_config(model: str = "symmetry"):
    if model not in MODELS:
        raise HTTPException(400, f"model must be one of {MODELS}")
    return {"config": default_study_config(model).model_dump(), "models": MODELS}


@router.get("/presets")
def presets():
    d = ROOT / "experiments" / "configs"
    return {"presets": [{"name": p.stem, "config": ExperimentConfig.load(p).model_dump()} for p in sorted(d.glob("*.y*ml"))]}
