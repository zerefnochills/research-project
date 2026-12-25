"""Emergent species: an inherited label, split when a group drifts apart.

This is a *measurement*, not a force. It consumes no random numbers and never
changes positions, energy or genomes, so the dynamics are identical with or
without it.

Rule (documented in SIMULATION.md, parameters in ``SpeciesConfig``):

* A newborn inherits its parent's species.
* Every ``interval`` ticks a census runs. Each species keeps a centroid in
  normalised trait space (all physical, aesthetic and behavioural genes; not
  brain weights). A living member whose mean trait distance from its species'
  centroid exceeds ``threshold`` is an outlier.
* Outliers of one species are grouped by leader clustering (lowest id leads;
  everything within ``threshold`` of the leader joins). A group with at least
  ``min_new_size`` members becomes a new daughter species; smaller groups stay
  where they are until they grow or vanish.
* Centroids are then reset to the mean of their members (circular mean for
  hue genes). A species with no living members is marked extinct.

At tick 0 every founder is an outlier of "no species", so the founders are
clustered by the same rule (with no size minimum).
"""
from __future__ import annotations

import numpy as np

from .genome import IS_CIRC, normalized_traits


def centroid(x: np.ndarray) -> np.ndarray:
    c = x.mean(axis=0)
    if IS_CIRC.any():
        a = 2 * np.pi * x[:, IS_CIRC]
        c[IS_CIRC] = (np.arctan2(np.sin(a).mean(0), np.cos(a).mean(0)) / (2 * np.pi)) % 1.0
    return c


def distance_to(x: np.ndarray, c: np.ndarray) -> np.ndarray:
    """Mean absolute normalised distance of each row of ``x`` to ``c`` (hue genes use the short arc)."""
    d = np.abs(x - c)
    d[:, IS_CIRC] = np.minimum(d[:, IS_CIRC], 1 - d[:, IS_CIRC]) * 2
    return d.mean(axis=1)


def _leader_groups(x: np.ndarray, threshold: float) -> list[np.ndarray]:
    """Greedy leader clustering in row order; returns index arrays."""
    left = np.arange(len(x))
    out = []
    while len(left):
        d = distance_to(x[left], x[left[0]])
        take = d <= threshold
        out.append(left[take])
        left = left[~take]
    return out


def census(world, tick: int) -> list[dict]:
    """Update ``world.species`` and ``world.species_info``; return speciation events."""
    sc = world.cfg.species
    info = world.species_info
    A = world.living_slots()
    events: list[dict] = []
    if len(A) == 0:
        for k, v in info.items():
            if v["extinct"] is None:
                v["extinct"] = tick
        return events
    order = np.argsort(world.ids[A], kind="stable")
    A = A[order]
    X = normalized_traits(world.genome[A])
    sp = world.species[A]

    new_groups: list[tuple[int, np.ndarray]] = []  # (parent species, row indices)
    for sid in np.unique(sp):
        rows = np.flatnonzero(sp == sid)
        if sid == 0:
            out_rows = rows
        else:
            c = np.asarray(info[str(int(sid))]["centroid"])
            out_rows = rows[distance_to(X[rows], c) > sc.threshold]
        if len(out_rows) == 0:
            continue
        for grp in _leader_groups(X[out_rows], sc.threshold):
            if sid == 0 or len(grp) >= sc.min_new_size:
                new_groups.append((int(sid), out_rows[grp]))

    for parent, rows in new_groups:
        nid = world.next_species
        world.next_species += 1
        world.species[A[rows]] = nid
        info[str(nid)] = {"parent": parent or None, "founded": int(tick), "extinct": None,
                          "centroid": centroid(X[rows]).round(6).tolist(), "peak": int(len(rows))}
        if parent:
            events.append({"parent": parent, "species": nid, "size": int(len(rows))})

    sp = world.species[A]
    alive_ids = set()
    for sid in np.unique(sp):
        rows = np.flatnonzero(sp == sid)
        v = info[str(int(sid))]
        v["centroid"] = centroid(X[rows]).round(6).tolist()
        v["peak"] = max(v["peak"], int(len(rows)))
        alive_ids.add(str(int(sid)))
    for k, v in info.items():
        if v["extinct"] is None and k not in alive_ids:
            v["extinct"] = int(tick)
    return events


def summary(world, limit: int = 40) -> list[dict]:
    """Living species, largest first, each with a representative member (closest to the centroid)."""
    A = world.living_slots()
    if len(A) == 0:
        return []
    X = normalized_traits(world.genome[A])
    sp = world.species[A]
    ids, counts = np.unique(sp, return_counts=True)
    out = []
    for sid, n in sorted(zip(ids.tolist(), counts.tolist()), key=lambda t: (-t[1], t[0]))[:limit]:
        rows = np.flatnonzero(sp == sid)
        v = world.species_info.get(str(sid), {})
        c = np.asarray(v.get("centroid", X[rows].mean(0)))
        rep = A[rows[int(np.argmin(distance_to(X[rows], c)))]]
        gen = world.generation[A[rows]]
        out.append({"id": int(sid), "size": int(n), "share": n / len(A), "parent": v.get("parent"),
                    "founded": v.get("founded"), "peak": v.get("peak"), "representative": int(world.ids[rep]),
                    "mean_generation": float(gen.mean())})
    return out
