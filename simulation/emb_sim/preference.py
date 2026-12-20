"""Synthetic preference models for training / evaluating the experimental
pipeline before real participants are available.

These are NOT models of human beauty. They are clearly labelled stand-ins used
to verify that the selection machinery can move a population, and every result
produced with them is tagged ``synthetic:<model>``.
"""
from __future__ import annotations

import numpy as np

from .genome import AESTHETIC, IDX, trait_distance_matrix


def _g(genomes: np.ndarray, name: str) -> np.ndarray:
    return genomes[:, IDX[name]]


def complexity(genomes: np.ndarray) -> np.ndarray:
    pat = (_g(genomes, "pattern_type") > 0).astype(float)
    return (_g(genomes, "pattern_complexity") + pat * _g(genomes, "pattern_frequency")
            + _g(genomes, "appendage_count") / 12 + (_g(genomes, "radial_symmetry") - 1) / 8) / 4


def score(model: str, genomes: np.ndarray, params: dict, population: np.ndarray | None = None) -> np.ndarray:
    n = genomes.shape[0]
    if model == "random":
        return np.zeros(n)
    if model == "symmetry":
        return _g(genomes, "body_symmetry")
    if model == "colour":
        target = float(params.get("target_hue", 0.58))
        d = np.abs((_g(genomes, "primary_hue") - target + 0.5) % 1.0 - 0.5) * 2  # 0..1
        return (1 - d) * (0.5 + 0.5 * _g(genomes, "saturation"))
    if model == "contrast":
        return _g(genomes, "contrast")
    if model == "complexity":
        return complexity(genomes)
    if model == "smoothness":
        return _g(genomes, "movement_smoothness") / 0.95
    if model == "minimalism":
        return 1 - (complexity(genomes) + _g(genomes, "ornament_size") + _g(genomes, "glow_intensity")) / 3
    if model == "glow":
        return (_g(genomes, "glow_intensity") + _g(genomes, "bioluminescence")) / 2
    if model == "novelty":
        if population is None or len(population) < 2:
            return np.zeros(n)
        both = np.vstack([genomes, population])
        d = trait_distance_matrix(both, AESTHETIC)[:n, n:]
        return d.mean(axis=1)
    raise ValueError(f"unknown preference model {model!r}")


MODELS = ["symmetry", "colour", "contrast", "complexity", "smoothness", "minimalism", "glow", "novelty", "random"]


def choose(model: str, genomes: np.ndarray, temperature: float, rng: np.random.Generator,
           params: dict | None = None, population: np.ndarray | None = None) -> int:
    """Noisy chooser: softmax over scores. Always consumes exactly one uniform draw."""
    s = score(model, genomes, params or {}, population)
    z = (s - s.max()) / max(temperature, 1e-6)
    p = np.exp(z)
    p /= p.sum()
    u = rng.random()
    return int(min(np.searchsorted(np.cumsum(p), u), len(p) - 1))

