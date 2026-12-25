"""Simulation configuration.

Every tunable model parameter lives here so that an experiment is fully
described by a serialisable ``SimConfig`` (JSON / YAML) plus a seed.
All values are modelling assumptions; see SIMULATION.md for rationale.
"""
from __future__ import annotations

import json
from pathlib import Path
from typing import Literal, Optional

import yaml
from pydantic import BaseModel, Field

SOFTWARE_VERSION = "0.1.0"
CHECKPOINT_SCHEMA = 2  # 2: per-organism species label + species registry


class WorldConfig(BaseModel):
    width: float = 1600.0
    height: float = 1000.0
    dt: float = 1.0  # fixed timestep (1 tick)


class FoodConfig(BaseModel):
    n_patches: int = 7
    patch_sigma: float = 70.0  # std-dev of a patch's spatial spread
    background_fraction: float = 0.15  # share of spawns placed uniformly
    initial_food: int = 1200
    max_food: int = 1600  # environmental carrying capacity (food items)
    regen_per_tick: float = 5.0  # expected new items per tick (Poisson)
    food_energy: float = 12.0
    patch_drift: float = 0.0  # patch centre random-walk step per tick


class OrganismConfig(BaseModel):
    initial_population: int = 500
    capacity: int = 6000  # memory safeguard; births beyond are blocked & logged
    initial_energy_fraction: float = 0.6
    maturity_age: int = 150
    offspring_energy_fraction: float = 0.45  # share of parent energy given to child
    reproduction_overhead: float = 6.0  # energy lost per birth (scaled by efficiency)
    spawn_offset: float = 10.0
    eat_radius_factor: float = 1.3  # eat radius = size * factor


class EnergyCosts(BaseModel):
    basal: float = 0.020  # * size^0.75
    capacity_maintenance: float = 0.00025  # * max_energy
    movement: float = 0.0030  # * size * speed^2
    sensory: float = 0.012  # * (vision/50)^2 * sensitivity
    rest_metabolism_factor: float = 0.7  # basal multiplier while resting


class AestheticCosts(BaseModel):
    """Optional ornament costs (energy per tick unless noted). Hypothesis-driven:
    large ornaments, light emission and pigment complexity are assumed to require
    upkeep; appendages add drag. Colour hue/symmetry are never penalised."""

    enabled: bool = True
    ornament: float = 0.020  # * ornament_size
    glow: float = 0.020  # * glow_intensity
    bioluminescence: float = 0.015  # * bioluminescence
    pigment: float = 0.010  # * saturation * pattern_complexity
    appendage_drag: float = 0.004  # extra drag coefficient per unit appendage load


class MutationConfig(BaseModel):
    rate: float = 0.08  # per-gene probability (continuous / circular)
    scale: float = 0.05  # sigma as fraction of gene range
    large_rate: float = 0.01  # per-gene probability of a large-effect mutation
    large_factor: float = 6.0
    discrete_rate: float = 0.05  # per-gene probability for integer genes
    weight_rate: float = 0.08
    weight_sigma: float = 0.25
    weight_bound: float = 4.0


class BrainConfig(BaseModel):
    hidden: int = 8
    init_scale: float = 1.0


class SelectionConfig(BaseModel):
    allocation_energy: float = 40.0
    n_candidates: int = 4
    min_candidate_age: int = 0
    cap_to_max_energy: bool = True  # allocation above capacity is recorded as waste


class SpeciesConfig(BaseModel):
    """Species census (a measurement; consumes no randomness, see species.py)."""
    threshold: float = 0.15  # mean normalised trait distance from a species centroid
    interval: int = 250  # ticks between censuses
    min_new_size: int = 3  # smallest outlier group that becomes a new species


class ObservationConfig(BaseModel):
    """Display classifications reported by the API (no effect on dynamics)."""
    elder_fraction: float = 0.8  # "elder" = age above this fraction of genetic lifespan


class SimConfig(BaseModel):
    seed: int = 1
    world: WorldConfig = Field(default_factory=WorldConfig)
    food: FoodConfig = Field(default_factory=FoodConfig)
    organisms: OrganismConfig = Field(default_factory=OrganismConfig)
    energy: EnergyCosts = Field(default_factory=EnergyCosts)
    aesthetic_costs: AestheticCosts = Field(default_factory=AestheticCosts)
    mutation: MutationConfig = Field(default_factory=MutationConfig)
    brain: BrainConfig = Field(default_factory=BrainConfig)
    selection: SelectionConfig = Field(default_factory=SelectionConfig)
    species: SpeciesConfig = Field(default_factory=SpeciesConfig)
    observation: ObservationConfig = Field(default_factory=ObservationConfig)
    metrics_interval: int = 25
    history_interval: int = 20  # energy-history sample period (ticks)
    history_length: int = 256

    def to_yaml(self) -> str:
        return yaml.safe_dump(self.model_dump(), sort_keys=False)


AllocationMode = Literal["none", "human", "random_matched", "synthetic"]


class UniverseSpec(BaseModel):
    name: str
    label: str = ""
    allocation: AllocationMode = "none"
    aesthetic_costs: bool = True
    matched_to: Optional[str] = None  # for random_matched: the treatment universe


class SyntheticPreference(BaseModel):
    model: str = "symmetry"
    temperature: float = 0.15
    skip_probability: float = 0.0
    params: dict = Field(default_factory=dict)


class ExperimentConfig(BaseModel):
    name: str = "experiment"
    description: str = ""
    synthetic: bool = True  # True => choices come from a synthetic preference model
    base: SimConfig = Field(default_factory=SimConfig)
    universes: list[UniverseSpec] = Field(default_factory=list)
    preference: SyntheticPreference = Field(default_factory=SyntheticPreference)
    trial_interval: int = 10  # ticks between selection trials (synthetic mode)
    replicates: int = 1
    ticks: int = 5000
    withdrawal_tick: Optional[int] = None  # fork withdrawal branches at this tick

    @classmethod
    def load(cls, path: str | Path) -> "ExperimentConfig":
        text = Path(path).read_text(encoding="utf-8")
        data = yaml.safe_load(text) if str(path).endswith((".yml", ".yaml")) else json.loads(text)
        return cls.model_validate(data)

    def dump(self, path: str | Path) -> None:
        p = Path(path)
        if p.suffix in (".yml", ".yaml"):
            p.write_text(yaml.safe_dump(self.model_dump(), sort_keys=False), encoding="utf-8")
        else:
            p.write_text(self.model_dump_json(indent=2), encoding="utf-8")


def standard_universes() -> list[UniverseSpec]:
    """Universes A–E of the Evolution of Beauty study (F is created by forking)."""
    return [
        UniverseSpec(name="A", label="Natural selection", allocation="none"),
        UniverseSpec(name="B", label="Aesthetic selection", allocation="synthetic"),
        UniverseSpec(name="C", label="Random control", allocation="random_matched", matched_to="B"),
        UniverseSpec(name="D", label="Cost-free aesthetic selection", allocation="synthetic", aesthetic_costs=False),
        UniverseSpec(name="E", label="Cost-free random control", allocation="random_matched", matched_to="D", aesthetic_costs=False),
    ]
