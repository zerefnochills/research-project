"""Genetic architecture.

A genome is one float64 row: [trait genes ... | neural-network weights ...].
Trait genes are described by ``GENES`` (bounds, kind, initial range, mutation
sigma multiplier). Integer genes hold integral float values. Circular genes
live in [0, 1) and wrap. See GENETICS.md for the full table.
"""
from __future__ import annotations

from dataclasses import dataclass

import numpy as np

from .brain import N_INPUTS, N_OUTPUTS, n_weights
from .config import BrainConfig, MutationConfig


@dataclass(frozen=True)
class GeneSpec:
    name: str
    category: str  # physical | aesthetic | behavioural
    low: float
    high: float
    kind: str = "continuous"  # continuous | circular | integer
    init_low: float | None = None
    init_high: float | None = None
    sigma: float = 1.0  # multiplier on MutationConfig.scale
    description: str = ""

    @property
    def span(self) -> float:
        return self.high - self.low


G = GeneSpec
GENES: list[GeneSpec] = [
    # --- physical -----------------------------------------------------------
    G("size", "physical", 3.0, 10.0, init_low=4.0, init_high=7.0, description="Body radius (world units). Larger bodies eat over a wider radius but pay more metabolism and movement cost."),
    G("max_speed", "physical", 0.4, 3.0, init_low=0.8, init_high=1.8, description="Speed ceiling (units/tick)."),
    G("acceleration", "physical", 0.02, 0.4, init_low=0.05, init_high=0.2, description="Thrust gain (units/tick^2 at full thrust)."),
    G("vision_range", "physical", 15.0, 90.0, init_low=30.0, init_high=60.0, description="Perception radius. Sensory cost grows with its square."),
    G("metabolic_efficiency", "physical", 0.6, 1.4, init_low=0.8, init_high=1.2, description="Divides all metabolic costs; multiplies reproduction overhead (efficient bodies are costly to build)."),
    G("max_energy", "physical", 60.0, 240.0, init_low=90.0, init_high=160.0, description="Energy storage capacity; storage costs upkeep."),
    G("reproduction_threshold", "physical", 0.35, 0.95, init_low=0.5, init_high=0.85, description="Energy fraction of capacity required to reproduce."),
    G("lifespan", "physical", 800.0, 6000.0, init_low=1500.0, init_high=3500.0, description="Maximum age in ticks."),
    G("turn_rate", "physical", 0.03, 0.5, init_low=0.08, init_high=0.25, description="Maximum heading change (radians/tick)."),
    # --- aesthetic ----------------------------------------------------------
    G("primary_hue", "aesthetic", 0.0, 1.0, "circular", 0.0, 1.0, description="Hue of membrane pigment (circular)."),
    G("secondary_hue", "aesthetic", 0.0, 1.0, "circular", 0.0, 1.0, description="Hue of pattern / nucleus pigment (circular)."),
    G("saturation", "aesthetic", 0.0, 1.0, init_low=0.15, init_high=0.75),
    G("brightness", "aesthetic", 0.15, 1.0, init_low=0.35, init_high=0.8),
    G("contrast", "aesthetic", 0.0, 1.0, init_low=0.1, init_high=0.7, description="Lightness separation between primary and secondary pigment."),
    G("body_symmetry", "aesthetic", 0.0, 1.0, init_low=0.3, init_high=1.0, description="1 = perfectly symmetric outline; lower adds asymmetric lobes."),
    G("elongation", "aesthetic", 0.0, 1.0, init_low=0.0, init_high=0.6, description="Aspect ratio of the membrane along the heading axis."),
    G("radial_symmetry", "aesthetic", 1.0, 9.0, "integer", 1.0, 6.0, description="Number of radial lobes of the membrane (order of rotational symmetry)."),
    G("appendage_count", "aesthetic", 0.0, 12.0, "integer", 0.0, 6.0),
    G("appendage_length", "aesthetic", 0.0, 2.5, init_low=0.2, init_high=1.2, description="Appendage length in body radii. Adds drag when ornament costs are on."),
    G("appendage_curvature", "aesthetic", -1.0, 1.0, init_low=-0.6, init_high=0.6),
    G("pattern_type", "aesthetic", 0.0, 4.0, "integer", 0.0, 4.0, description="0 none, 1 bands, 2 spots, 3 rings, 4 reticulate."),
    G("pattern_frequency", "aesthetic", 0.0, 1.0, init_low=0.1, init_high=0.8),
    G("pattern_complexity", "aesthetic", 0.0, 1.0, init_low=0.0, init_high=0.6, description="Pigment detail; costs upkeep with saturation."),
    G("transparency", "aesthetic", 0.0, 0.85, init_low=0.1, init_high=0.6),
    G("bioluminescence", "aesthetic", 0.0, 1.0, init_low=0.0, init_high=0.4, description="Luminous internal filaments / photophores."),
    G("glow_intensity", "aesthetic", 0.0, 1.0, init_low=0.0, init_high=0.4, description="Halo emission."),
    G("pulsation_frequency", "aesthetic", 0.0, 1.0, init_low=0.0, init_high=0.6),
    G("movement_smoothness", "aesthetic", 0.0, 0.95, init_low=0.0, init_high=0.7, description="Low-pass filter on steering output (affects real motion)."),
    G("body_deformation", "aesthetic", 0.0, 1.0, init_low=0.0, init_high=0.5, description="Amplitude of membrane undulation."),
    G("ornament_size", "aesthetic", 0.0, 1.0, init_low=0.0, init_high=0.3, description="Size of crest / filament ornaments; costs upkeep."),
    # --- behavioural --------------------------------------------------------
    G("sensory_sensitivity", "behavioural", 0.3, 3.0, init_low=0.7, init_high=1.5, description="Input gain on all sensors; scales sensory cost."),
]
del G

N_TRAITS = len(GENES)
IDX: dict[str, int] = {g.name: i for i, g in enumerate(GENES)}
LOW = np.array([g.low for g in GENES])
HIGH = np.array([g.high for g in GENES])
SPAN = HIGH - LOW
SIGMA = np.array([g.sigma for g in GENES])
KIND = np.array([g.kind for g in GENES])
IS_CONT = KIND == "continuous"
IS_CIRC = KIND == "circular"
IS_INT = KIND == "integer"
PHYSICAL = [i for i, g in enumerate(GENES) if g.category == "physical"]
AESTHETIC = [i for i, g in enumerate(GENES) if g.category == "aesthetic"]
BEHAVIOURAL_TRAITS = [i for i, g in enumerate(GENES) if g.category == "behavioural"]


def genome_length(brain: BrainConfig) -> int:
    return N_TRAITS + n_weights(brain.hidden)


def random_genomes(n: int, brain: BrainConfig, rng: np.random.Generator) -> np.ndarray:
    """Initial genomes: traits uniform in their init range; weights ~ N(0, s/sqrt(fan_in))."""
    lo = np.array([g.low if g.init_low is None else g.init_low for g in GENES])
    hi = np.array([g.high if g.init_high is None else g.init_high for g in GENES])
    traits = rng.uniform(lo, hi, size=(n, N_TRAITS))
    traits[:, IS_INT] = np.round(traits[:, IS_INT])
    h = brain.hidden
    w1 = rng.normal(0, brain.init_scale / np.sqrt(N_INPUTS), size=(n, h * N_INPUTS))
    b1 = rng.normal(0, 0.1, size=(n, h))
    w2 = rng.normal(0, brain.init_scale / np.sqrt(h), size=(n, N_OUTPUTS * h))
    b2 = rng.normal(0, 0.1, size=(n, N_OUTPUTS))
    return np.concatenate([traits, w1, b1, w2, b2], axis=1)


def _reflect(x: np.ndarray, lo: np.ndarray, hi: np.ndarray) -> np.ndarray:
    """Reflect values back into [lo, hi] (avoids probability mass piling on bounds)."""
    span = hi - lo
    y = np.mod(x - lo, 2 * span)
    y = np.where(y > span, 2 * span - y, y)
    return np.where((x < lo) | (x > hi), lo + y, x)  # untouched values keep exact bits


def mutate(parents: np.ndarray, cfg: MutationConfig, rng: np.random.Generator) -> tuple[np.ndarray, np.ndarray]:
    """Return (children, mutation_counts). Random draws are always full-size so the
    RNG stream advances identically regardless of which genes mutate."""
    child = parents.copy()
    n = child.shape[0]
    if n == 0:
        return child, np.zeros(0, dtype=np.int32)
    t = child[:, :N_TRAITS]
    # continuous + circular
    u = rng.random((n, N_TRAITS))
    ul = rng.random((n, N_TRAITS))
    z = rng.normal(size=(n, N_TRAITS))
    small = u < cfg.rate
    large = ul < cfg.large_rate
    sig = cfg.scale * SPAN * SIGMA * np.where(large, cfg.large_factor, 1.0)
    delta = z * sig * (small | large)
    cont_mask = (IS_CONT | IS_CIRC)[None, :]
    t_new = t + delta * cont_mask
    t_new[:, IS_CONT] = _reflect(t_new[:, IS_CONT], LOW[IS_CONT], HIGH[IS_CONT])
    t_new[:, IS_CIRC] = np.mod(t_new[:, IS_CIRC], 1.0)  # circular genes live in [0, 1)
    # integer genes: +-1 step, rare uniform re-draw
    ud = rng.random((n, N_TRAITS))
    steps = rng.choice(np.array([-1.0, 1.0]), size=(n, N_TRAITS))
    redraw = rng.uniform(LOW, HIGH + 1.0, size=(n, N_TRAITS))
    int_step = (ud < cfg.discrete_rate) & IS_INT[None, :]
    int_big = large & IS_INT[None, :]
    t_new = np.where(int_step, np.clip(t + steps, LOW, HIGH), t_new)
    t_new = np.where(int_big, np.clip(np.floor(redraw), LOW, HIGH), t_new)
    child[:, :N_TRAITS] = t_new
    # neural weights
    w = child[:, N_TRAITS:]
    uw = rng.random(w.shape)
    zw = rng.normal(size=w.shape)
    wmask = uw < cfg.weight_rate
    child[:, N_TRAITS:] = np.clip(w + zw * cfg.weight_sigma * wmask, -cfg.weight_bound, cfg.weight_bound)
    counts = (child != parents).sum(axis=1).astype(np.int32)
    return child, counts


def genome_dict(row: np.ndarray) -> dict[str, float]:
    return {g.name: float(row[i]) for i, g in enumerate(GENES)}


def normalized_traits(genomes: np.ndarray) -> np.ndarray:
    """Traits scaled to [0, 1] by their bounds (circular genes keep [0,1) meaning)."""
    return (genomes[:, :N_TRAITS] - LOW) / SPAN


def trait_distance_matrix(a: np.ndarray, idx: list[int] | None = None) -> np.ndarray:
    """Pairwise mean absolute distance between normalized trait vectors; circular
    genes use the shorter arc. Returns (n, n)."""
    x = normalized_traits(a)
    cols = list(range(N_TRAITS)) if idx is None else idx
    x = x[:, cols]
    d = np.abs(x[:, None, :] - x[None, :, :])
    circ = IS_CIRC[cols]
    d[:, :, circ] = np.minimum(d[:, :, circ], 1 - d[:, :, circ]) * 2  # arc in [0,1]
    return d.mean(axis=2)
