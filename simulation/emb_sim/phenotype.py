"""Explicit genotype -> phenotype mapping.

The frontend renders organisms only from the values produced here, so the
appearance of every organism is a deterministic function of its genome.
"""
from __future__ import annotations

import numpy as np

from .genome import GENES, IDX, N_TRAITS

AESTHETIC_NAMES = [g.name for g in GENES if g.category == "aesthetic"]


def hsl_to_rgb(h: np.ndarray, s: np.ndarray, l: np.ndarray) -> np.ndarray:
    h = np.asarray(h, float)[..., None]
    s = np.asarray(s, float)[..., None]
    l = np.asarray(l, float)[..., None]
    k = (np.array([0.0, 8.0, 4.0]) + h * 12) % 12
    a = s * np.minimum(l, 1 - l)
    return l - a * np.clip(np.minimum(k - 3, 9 - k), -1, 1)


def pigment_lightness(genomes: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
    """Primary lightness from brightness; secondary displaced by contrast, away
    from the nearer extreme so contrast is always expressible."""
    b = genomes[:, IDX["brightness"]]
    c = genomes[:, IDX["contrast"]]
    l1 = 0.12 + 0.62 * b
    direction = np.where(l1 > 0.5, -1.0, 1.0)
    l2 = np.clip(l1 + direction * c * 0.55, 0.05, 0.95)
    return l1, l2


def colours(genomes: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
    s = genomes[:, IDX["saturation"]]
    l1, l2 = pigment_lightness(genomes)
    c1 = hsl_to_rgb(genomes[:, IDX["primary_hue"]], s, l1)
    c2 = hsl_to_rgb(genomes[:, IDX["secondary_hue"]], np.clip(s * 1.1, 0, 1), l2)
    return c1, c2


def _hex(rgb: np.ndarray) -> str:
    r, g, b = (np.clip(rgb, 0, 1) * 255).round().astype(int)
    return f"#{r:02x}{g:02x}{b:02x}"


def phenotype(row: np.ndarray) -> dict:
    """Render-ready phenotype for a single genome row."""
    g = row[None, :N_TRAITS]
    c1, c2 = colours(g)
    p = {name: float(row[IDX[name]]) for name in AESTHETIC_NAMES}
    for name in ("radial_symmetry", "appendage_count", "pattern_type"):
        p[name] = int(round(p[name]))
    p["size"] = float(row[IDX["size"]])
    p["primary_rgb"] = _hex(c1[0])
    p["secondary_rgb"] = _hex(c2[0])
    return p


def compact(rows: np.ndarray, ids: np.ndarray) -> list[dict]:
    return [{"id": int(i), **phenotype(r)} for i, r in zip(ids, rows)]
