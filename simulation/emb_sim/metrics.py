"""Population, genetic, aesthetic and behavioural metrics sampled every
``metrics_interval`` ticks. Subsampling uses a local generator seeded by the
tick so metrics never consume simulation random streams."""
from __future__ import annotations

import numpy as np

from .genome import GENES, IS_CIRC, N_TRAITS, AESTHETIC, trait_distance_matrix

SAMPLE = 160


def circ_stats(x01: np.ndarray) -> tuple[float, float]:
    """Circular mean (in [0,1) turns) and mean resultant length R for values in turns."""
    if len(x01) == 0:
        return float("nan"), float("nan")
    a = 2 * np.pi * x01
    c, s = np.cos(a).mean(), np.sin(a).mean()
    return float((np.arctan2(s, c) / (2 * np.pi)) % 1.0), float(np.hypot(c, s))


def collect(world) -> dict:
    A = world.living_slots()
    n = len(A)
    iv = world.interval
    ticks = max(iv["ticks"], 1)
    row: dict = {
        "tick": world.tick,
        "population": n,
        "food_count": int(world.food_alive.sum()),
        "food_energy": world.total_food_energy(),
        "organism_energy": world.total_organism_energy(),
        "births": iv["births"],
        "deaths": iv["deaths"],
        "deaths_starvation": iv["deaths_starvation"],
        "deaths_senescence": iv["deaths_senescence"],
        "mean_age_at_death": iv["age_at_death_sum"] / iv["deaths"] if iv["deaths"] else float("nan"),
        "mean_offspring_of_dead": iv["offspring_of_dead"] / iv["deaths"] if iv["deaths"] else float("nan"),
        "birth_rate": iv["births"] / (max(n, 1) * ticks),
        "death_rate": iv["deaths"] / (max(n, 1) * ticks),
        "food_absorbed": iv["food_absorbed"],
        "food_rate_per_org": iv["food_absorbed"] / (max(n, 1) * ticks),
        "allocated": iv["allocated"],
        "allocations": iv["allocations"],
        "distance_per_org": iv["distance"] / (max(n, 1) * ticks),
        "foraging_efficiency": iv["food_absorbed"] / iv["distance"] if iv["distance"] > 0 else float("nan"),
        "mutations_per_birth": iv["mutations"] / iv["births"] if iv["births"] else float("nan"),
    }
    if n == 0:
        return row
    g = world.genome[A]
    e_frac = world.energy[A] / g[:, [i for i, x in enumerate(GENES) if x.name == "max_energy"][0]]
    row["mean_energy_fraction"] = float(e_frac.mean())
    row["mean_age"] = float((world.tick - world.birth_tick[A]).mean())
    for i, gs in enumerate(GENES):
        col = g[:, i]
        if IS_CIRC[i]:
            m, R = circ_stats(col)
            row[f"g_{gs.name}_mean"], row[f"g_{gs.name}_R"] = m, R
        else:
            row[f"g_{gs.name}_mean"], row[f"g_{gs.name}_sd"] = float(col.mean()), float(col.std())
    gen = world.generation[A]
    row["max_generation"] = int(gen.max())
    row["mean_generation"] = float(gen.mean())
    _, counts = np.unique(world.founder[A], return_counts=True)
    p = counts / counts.sum()
    H = float(-(p * np.log(p)).sum())
    row["founder_lineages"] = int(len(counts))
    row["founder_entropy"] = H
    row["effective_lineages"] = float(np.exp(H))
    row["dominant_lineage_share"] = float(p.max())
    _, sc = np.unique(world.species[A], return_counts=True)
    row["species_count"] = int(len(sc))
    row["dominant_species_share"] = float(sc.max() / n)
    # diversity on a reproducible subsample
    local = np.random.default_rng(world.tick)
    sub = g if n <= SAMPLE else g[local.choice(n, SAMPLE, replace=False)]
    if len(sub) >= 2:
        iu = np.triu_indices(len(sub), 1)
        row["genetic_diversity"] = float(trait_distance_matrix(sub)[iu].mean())
        row["morphological_diversity"] = float(trait_distance_matrix(sub, AESTHETIC)[iu].mean())
        w = sub[:, N_TRAITS:]
        dw = np.sqrt(((w[:, None, :] - w[None, :, :]) ** 2).mean(axis=2))
        row["neural_diversity"] = float(dw[iu].mean())
    # Clark-Evans aggregation ratio on the torus (1 = random scatter, <1 = clumped, >1 = evenly spaced)
    if n >= 10:
        W, Hh = world.cfg.world.width, world.cfg.world.height
        pos = world.pos[A]
        pick = np.arange(n) if n <= SAMPLE else local.choice(n, SAMPLE, replace=False)
        d = np.abs(pos[pick, None, :] - pos[None, :, :])
        d = np.minimum(d, np.array([W, Hh]) - d)
        r = np.hypot(d[..., 0], d[..., 1])
        r[np.arange(len(pick)), pick] = np.inf
        row["clumping"] = float(r.min(axis=1).mean() / (0.5 / np.sqrt(n / (W * Hh))))
    return row
