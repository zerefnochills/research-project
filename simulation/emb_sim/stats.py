"""Statistics for between-run comparisons.

Independent simulation runs (replicates) are the experimental unit. Organisms
within a run are never treated as independent replicates.
"""
from __future__ import annotations

import math

import numpy as np
from scipy import stats as sps


def hedges_g(a, b) -> float:
    a, b = np.asarray(a, float), np.asarray(b, float)
    na, nb = len(a), len(b)
    if na < 2 or nb < 2:
        return float("nan")
    sp = math.sqrt(((na - 1) * a.var(ddof=1) + (nb - 1) * b.var(ddof=1)) / (na + nb - 2))
    if sp == 0:
        return float("nan")
    d = (a.mean() - b.mean()) / sp
    return float(d * (1 - 3 / (4 * (na + nb) - 9)))


def welch(a, b) -> tuple[float, float]:
    a, b = np.asarray(a, float), np.asarray(b, float)
    if len(a) < 2 or len(b) < 2:
        return float("nan"), float("nan")
    r = sps.ttest_ind(a, b, equal_var=False)
    return float(r.statistic), float(r.pvalue)


def bootstrap_ci(a, b=None, stat=None, n_boot: int = 4000, alpha: float = 0.05, seed: int = 0) -> tuple[float, float]:
    """Percentile bootstrap CI for mean(a) or mean(a) - mean(b)."""
    rng = np.random.default_rng(seed)
    a = np.asarray(a, float)
    stat = stat or np.mean
    if len(a) < 2:
        return float("nan"), float("nan")
    ia = rng.integers(0, len(a), (n_boot, len(a)))
    if b is None:
        boots = np.array([stat(a[i]) for i in ia])
    else:
        b = np.asarray(b, float)
        if len(b) < 2:
            return float("nan"), float("nan")
        ib = rng.integers(0, len(b), (n_boot, len(b)))
        boots = np.array([stat(a[i]) - stat(b[j]) for i, j in zip(ia, ib)])
    return float(np.quantile(boots, alpha / 2)), float(np.quantile(boots, 1 - alpha / 2))


def circ_mean(turns) -> float:
    a = 2 * np.pi * np.asarray(turns, float)
    return float((np.arctan2(np.sin(a).mean(), np.cos(a).mean()) / (2 * np.pi)) % 1.0)


def circ_R(turns) -> float:
    a = 2 * np.pi * np.asarray(turns, float)
    return float(np.hypot(np.cos(a).mean(), np.sin(a).mean()))


def circ_diff(a: float, b: float) -> float:
    """Signed shortest difference a - b in turns, in [-0.5, 0.5)."""
    return float((a - b + 0.5) % 1.0 - 0.5)


def circ_bootstrap_diff(a, b, n_boot: int = 4000, alpha: float = 0.05, seed: int = 0) -> tuple[float, float, float]:
    rng = np.random.default_rng(seed)
    a, b = np.asarray(a, float), np.asarray(b, float)
    d0 = circ_diff(circ_mean(a), circ_mean(b))
    if len(a) < 2 or len(b) < 2:
        return d0, float("nan"), float("nan")
    boots = [circ_diff(circ_mean(a[rng.integers(0, len(a), len(a))]), circ_mean(b[rng.integers(0, len(b), len(b))]))
             for _ in range(n_boot)]
    return d0, float(np.quantile(boots, alpha / 2)), float(np.quantile(boots, 1 - alpha / 2))


def compare(treatment, control, circular: bool = False, seed: int = 0) -> dict:
    """Between-condition comparison of per-run summary values."""
    t, c = np.asarray(treatment, float), np.asarray(control, float)
    t, c = t[~np.isnan(t)], c[~np.isnan(c)]
    out = {"n_treatment": len(t), "n_control": len(c)}
    if circular:
        d, lo, hi = circ_bootstrap_diff(t, c, seed=seed)
        out.update(mean_treatment=circ_mean(t) if len(t) else float("nan"), mean_control=circ_mean(c) if len(c) else float("nan"),
                   difference=d, ci_low=lo, ci_high=hi, hedges_g=float("nan"), welch_t=float("nan"), p_value=float("nan"))
        return out
    lo, hi = bootstrap_ci(t, c, seed=seed)
    tt, p = welch(t, c)
    out.update(mean_treatment=float(t.mean()) if len(t) else float("nan"), mean_control=float(c.mean()) if len(c) else float("nan"),
               difference=float(t.mean() - c.mean()) if len(t) and len(c) else float("nan"), ci_low=lo, ci_high=hi,
               hedges_g=hedges_g(t, c), welch_t=tt, p_value=p)
    return out


def selection_differentials(trials: list[dict], genomes_by_id: dict[int, np.ndarray], gene_names: list[str],
                            gene_index: dict[str, int], circular: set[str], seed: int = 0) -> list[dict]:
    """Per-trait selection differential: selected value minus mean of the
    unselected candidates in the same trial (circular genes: signed arc in turns).
    The unit is the trial; CIs are bootstrap over trials."""
    rows = []
    for name in gene_names:
        i = gene_index[name]
        diffs = []
        for t in trials:
            if t.get("selected") is None:
                continue
            others = [c for c in t["candidates"] if c != t["selected"] and c in genomes_by_id]
            if not others or t["selected"] not in genomes_by_id:
                continue
            s = genomes_by_id[t["selected"]][i]
            o = np.array([genomes_by_id[c][i] for c in others])
            diffs.append(circ_diff(s, circ_mean(o)) if name in circular else s - o.mean())
        if len(diffs) >= 2:
            lo, hi = bootstrap_ci(diffs, seed=seed)
            rows.append({"gene": name, "n_trials": len(diffs), "mean_differential": float(np.mean(diffs)), "ci_low": lo, "ci_high": hi})
        else:
            rows.append({"gene": name, "n_trials": len(diffs), "mean_differential": float("nan"), "ci_low": float("nan"), "ci_high": float("nan")})
    return rows
