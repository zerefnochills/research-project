"""Headless command-line interface.

    emb-sim init-config experiments/configs/my.yaml
    emb-sim run experiments/configs/beauty_synthetic_symmetry.yaml --out results/sym
    emb-sim analyze results/sym
    emb-sim bench --sizes 100 500 1000 5000
"""
from __future__ import annotations

import argparse
import csv
import json
import math
import platform
import sys
import time
from pathlib import Path

import numpy as np

from .config import SOFTWARE_VERSION, ExperimentConfig, SimConfig, standard_universes
from .experiment import Experiment
from .genome import GENES, IDX
from .stats import compare, selection_differentials
from .world import World


def _clean(v):
    if isinstance(v, float) and (math.isnan(v) or math.isinf(v)):
        return None
    if isinstance(v, np.generic):
        return v.item()
    return v


def sanitize(o):
    """Recursively replace NaN/inf with None so output is strict JSON."""
    if isinstance(o, dict):
        return {k: sanitize(v) for k, v in o.items()}
    if isinstance(o, (list, tuple)):
        return [sanitize(v) for v in o]
    return _clean(o)


def write_csv(path: Path, rows: list[dict]) -> None:
    if not rows:
        path.write_text("", encoding="utf-8")
        return
    keys: list[str] = []
    for r in rows:
        for k in r:
            if k not in keys:
                keys.append(k)
    with path.open("w", newline="", encoding="utf-8") as f:
        w = csv.DictWriter(f, fieldnames=keys)
        w.writeheader()
        for r in rows:
            w.writerow({k: _clean(r.get(k)) for k in keys})


def run_experiment(cfg: ExperimentConfig, out: Path, ticks: int | None = None, replicates: int | None = None,
                   quiet: bool = False) -> Path:
    out.mkdir(parents=True, exist_ok=True)
    cfg.dump(out / "config.yaml")
    ticks = ticks or cfg.ticks
    reps = replicates or cfg.replicates
    manifest = {"software_version": SOFTWARE_VERSION, "python": sys.version, "numpy": np.__version__,
                "platform": platform.platform(), "synthetic": cfg.synthetic,
                "source_label": f"synthetic:{cfg.preference.model}" if cfg.synthetic else "human",
                "ticks": ticks, "replicates": reps, "started": time.strftime("%Y-%m-%dT%H:%M:%S")}
    for r in range(reps):
        t0 = time.time()
        exp = Experiment(cfg, replicate=r)
        store: dict[str, dict] = {}

        def drain(e: Experiment):
            for name, u in e.universes.items():
                s = store.setdefault(name, {"metrics": [], "events": [], "genomes": {}})
                d = u.world.drain()
                s["metrics"].extend(d["metrics"])
                s["events"].extend(d["events"])
                for b in d["births"]:
                    s["genomes"][b["id"]] = b["genome"][: len(GENES)]
        # founders' genomes (needed for selection differentials)
        for name, u in exp.universes.items():
            store[name] = {"metrics": [], "events": [], "genomes": {b["id"]: b["genome"][: len(GENES)] for b in u.world.founder_birth_records}}
        drain(exp)
        exp.run(ticks, on_tick=lambda e: drain(e) if e.tick % 100 == 0 else None)
        drain(exp)
        rd = out / f"rep_{r:02d}"
        rd.mkdir(exist_ok=True)
        trials_all = []
        for name, u in exp.universes.items():
            write_csv(rd / f"{name}_metrics.csv", store[name]["metrics"])
            (rd / f"{name}_events.json").write_text(json.dumps(sanitize(store[name]["events"]), indent=1), encoding="utf-8")
            for t in u.trials:
                trials_all.append({**t, "candidates": " ".join(map(str, t["candidates"]))})
            if u.trials and u.spec.allocation == "synthetic":
                sd = selection_differentials(u.trials, store[name]["genomes"], [g.name for g in GENES if g.category == "aesthetic"],
                                             IDX, {g.name for g in GENES if g.kind == "circular"})
                write_csv(rd / f"{name}_selection_differentials.csv", sd)
        write_csv(rd / "trials.csv", trials_all)
        pops = {n: u.world.population for n, u in exp.universes.items()}
        if not quiet:
            print(f"replicate {r}: {ticks} ticks in {time.time() - t0:.1f}s; final populations {pops}", flush=True)
    manifest["finished"] = time.strftime("%Y-%m-%dT%H:%M:%S")
    (out / "manifest.json").write_text(json.dumps(manifest, indent=2), encoding="utf-8")
    analyze(out, quiet=quiet)
    return out


SUMMARY_METRICS = ["population", "genetic_diversity", "morphological_diversity", "neural_diversity", "effective_lineages",
                   "foraging_efficiency", "food_rate_per_org", "mean_age_at_death", "birth_rate", "death_rate"]
PAIRS = [("B", "C"), ("D", "E"), ("B", "A"), ("D", "B"), ("F-B", "F-C"), ("F-D", "F-E"), ("F-B", "B")]


def _read_csv(path: Path) -> list[dict]:
    if not path.exists() or path.stat().st_size == 0:
        return []
    with path.open(encoding="utf-8") as f:
        return [{k: (float(v) if v not in ("", None) else float("nan")) for k, v in r.items()} for r in csv.DictReader(f)]


def run_summary(rows: list[dict], window: float = 0.2) -> dict:
    """Per-run summary: mean of each metric over the final ``window`` of rows
    (circular hue means are averaged circularly). Extinct runs report population 0."""
    if not rows:
        return {}
    k = max(1, int(len(rows) * window))
    tail = rows[-k:]
    out = {"extinct": float(rows[-1].get("population", 0) == 0), "final_tick": rows[-1]["tick"]}
    keys = set().union(*[r.keys() for r in tail])
    for key in keys:
        vals = np.array([r.get(key, float("nan")) for r in tail], float)
        if key.endswith("_mean") and key[2:-5] in IDX and GENES[IDX[key[2:-5]]].kind == "circular":
            v = vals[~np.isnan(vals)]
            a = 2 * np.pi * v
            out[key] = float((np.arctan2(np.sin(a).mean(), np.cos(a).mean()) / (2 * np.pi)) % 1) if len(v) else float("nan")
        else:
            out[key] = float(np.nanmean(vals)) if np.any(~np.isnan(vals)) else float("nan")
    return out


def analyze(out: Path, quiet: bool = False) -> dict:
    reps = sorted(p for p in out.glob("rep_*") if p.is_dir())
    per: dict[str, list[dict]] = {}
    for rd in reps:
        for f in rd.glob("*_metrics.csv"):
            per.setdefault(f.name[: -len("_metrics.csv")], []).append(run_summary(_read_csv(f)))
    metrics = SUMMARY_METRICS + [f"g_{g.name}_mean" for g in GENES]
    comparisons = []
    for a, b in PAIRS:
        if a not in per or b not in per:
            continue
        for m in metrics:
            circ = m.startswith("g_") and GENES[IDX[m[2:-5]]].kind == "circular"
            res = compare([s.get(m, float("nan")) for s in per[a]], [s.get(m, float("nan")) for s in per[b]], circular=circ)
            comparisons.append({"treatment": a, "control": b, "metric": m, **res})
    write_csv(out / "comparisons.csv", comparisons)
    summary = {"universes": {k: {"runs": len(v), "extinctions": int(sum(s.get("extinct", 0) for s in v)),
                                 "per_run": v} for k, v in per.items()},
               "note": "Experimental unit = independent run. Values are means over the final 20% of metric samples."}
    (out / "summary.json").write_text(json.dumps(sanitize(summary), indent=1), encoding="utf-8")
    if not quiet:
        print(f"analysis written to {out / 'comparisons.csv'} ({len(comparisons)} comparisons, {len(reps)} replicate(s))")
    return summary


def bench(sizes: list[int], ticks: int, warmup: int, out: Path | None) -> list[dict]:
    rows = []
    for n in sizes:
        cfg = SimConfig(seed=7)
        scale = n / 500
        # scale world area and food with population so density is comparable
        cfg.world.width *= math.sqrt(scale)
        cfg.world.height *= math.sqrt(scale)
        cfg.food.initial_food = int(cfg.food.initial_food * scale)
        cfg.food.max_food = int(cfg.food.max_food * scale)
        cfg.food.regen_per_tick *= scale
        cfg.food.n_patches = max(2, int(round(cfg.food.n_patches * scale)))
        cfg.organisms.initial_population = n
        cfg.organisms.capacity = max(2000, n * 4)
        w = World(cfg)
        for _ in range(warmup):
            w.step()
        t0 = time.perf_counter()
        pops = []
        for _ in range(ticks):
            w.step()
            pops.append(w.population)
        dt = time.perf_counter() - t0
        row = {"initial_population": n, "mean_population": float(np.mean(pops)), "ticks": ticks,
               "ms_per_tick": 1000 * dt / ticks, "ticks_per_second": ticks / dt}
        rows.append(row)
        print(f"N0={n:5d}  mean pop {row['mean_population']:7.0f}  {row['ms_per_tick']:7.2f} ms/tick  {row['ticks_per_second']:7.1f} ticks/s", flush=True)
    if out:
        out.parent.mkdir(parents=True, exist_ok=True)
        out.write_text(json.dumps({"platform": platform.platform(), "processor": platform.processor(), "python": sys.version,
                                   "numpy": np.__version__, "date": time.strftime("%Y-%m-%d"), "results": rows}, indent=2), encoding="utf-8")
    return rows


def default_study_config(model: str = "symmetry") -> ExperimentConfig:
    return ExperimentConfig(name=f"beauty-synthetic-{model}",
                            description="EMB–001 Evolution of Beauty, universes A–E with a SYNTHETIC preference model. Not human data.",
                            synthetic=True, universes=standard_universes(),
                            preference={"model": model}, ticks=6000, replicates=3, withdrawal_tick=4000)


def main(argv: list[str] | None = None) -> None:
    ap = argparse.ArgumentParser(prog="emb-sim")
    sub = ap.add_subparsers(dest="cmd", required=True)
    p = sub.add_parser("run")
    p.add_argument("config")
    p.add_argument("--out", required=True)
    p.add_argument("--ticks", type=int)
    p.add_argument("--replicates", type=int)
    p = sub.add_parser("analyze")
    p.add_argument("dir")
    p = sub.add_parser("bench")
    p.add_argument("--sizes", type=int, nargs="+", default=[100, 500, 1000, 5000])
    p.add_argument("--ticks", type=int, default=300)
    p.add_argument("--warmup", type=int, default=50)
    p.add_argument("--out")
    p = sub.add_parser("init-config")
    p.add_argument("path")
    p.add_argument("--model", default="symmetry")
    a = ap.parse_args(argv)
    if a.cmd == "run":
        run_experiment(ExperimentConfig.load(a.config), Path(a.out), a.ticks, a.replicates)
    elif a.cmd == "analyze":
        analyze(Path(a.dir))
    elif a.cmd == "bench":
        bench(a.sizes, a.ticks, a.warmup, Path(a.out) if a.out else None)
    elif a.cmd == "init-config":
        default_study_config(a.model).dump(a.path)
        print(f"wrote {a.path}")


if __name__ == "__main__":
    main()
