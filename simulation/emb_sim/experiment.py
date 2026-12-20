"""Controlled experimental universes run in lockstep.

* All universes of one replicate start from identical initial populations and
  food (shared initial-conditions seed) but use independent dynamics streams.
* A ``random_matched`` universe receives an allocation of the same size at the
  same tick as every (non-skipped) trial in the universe it is matched to,
  given to a uniformly random member of an independently sampled candidate set.
* Withdrawal branches (universe F) are forks of every universe at a given tick
  with external allocation removed; the parent branches continue unchanged so
  each withdrawn branch has a matched continuation (common random numbers at
  the fork point).
"""
from __future__ import annotations

from dataclasses import dataclass, field

import numpy as np

from .config import ExperimentConfig, UniverseSpec
from .preference import choose
from .world import World


@dataclass
class Universe:
    spec: UniverseSpec
    world: World
    pref_rng: np.random.Generator
    parent: str | None = None
    fork_tick: int | None = None
    trials: list = field(default_factory=list)


class Experiment:
    def __init__(self, cfg: ExperimentConfig, replicate: int = 0):
        self.cfg = cfg
        self.replicate = replicate
        root = np.random.SeedSequence(cfg.base.seed, spawn_key=(replicate,))
        init_ss = root.spawn(1)[0]
        self.universes: dict[str, Universe] = {}
        for spec in cfg.universes:
            dyn, sel, pref = root.spawn(3)
            ucfg = cfg.base.model_copy(deep=True)
            ucfg.aesthetic_costs.enabled = spec.aesthetic_costs and cfg.base.aesthetic_costs.enabled
            w = World(ucfg, universe=spec.name, init_seed=init_ss, dyn_seed=dyn, sel_seed=sel)
            self.universes[spec.name] = Universe(spec, w, np.random.Generator(np.random.PCG64(pref)))
        self.tick = 0
        self.trial_seq = 0

    @classmethod
    def restore(cls, cfg: ExperimentConfig, universes: dict[str, Universe], tick: int, trial_seq: int,
                replicate: int = 0) -> "Experiment":
        self = cls.__new__(cls)
        self.cfg, self.universes, self.tick, self.trial_seq, self.replicate = cfg, universes, tick, trial_seq, replicate
        return self

    @property
    def source_label(self) -> str:
        return f"synthetic:{self.cfg.preference.model}" if self.cfg.synthetic else "human"

    # -------------------------------------------------------------- trials
    def controls_for(self, name: str) -> list[Universe]:
        return [u for u in self.universes.values() if u.spec.allocation == "random_matched" and u.spec.matched_to == name]

    def apply_choice(self, name: str, candidates: list[int], selected: int | None, source: str,
                     meta: dict | None = None, alloc_meta: dict | None = None) -> dict:
        """Record a completed trial in universe ``name`` and the matched control allocations."""
        u = self.universes[name]
        amount = u.world.cfg.selection.allocation_energy
        self.trial_seq += 1
        trial = {"trial": self.trial_seq, "universe": name, "tick": u.world.tick, "source": source,
                 "candidates": candidates, "selected": selected, "amount": amount if selected else 0.0, **(meta or {})}
        if selected is not None:
            u.world.queue_allocation(selected, amount, source, {"trial": self.trial_seq, **(alloc_meta or {})})
        u.trials.append(trial)
        for c in self.controls_for(name):
            cands = c.world.sample_candidates(len(candidates))
            pick = None
            if selected is not None and cands:
                pick = cands[int(c.pref_rng.integers(len(cands)))]
                c.world.queue_allocation(pick, amount, "random_control", {"matched_trial": self.trial_seq, **(alloc_meta or {})})
            c.trials.append({"trial": self.trial_seq, "universe": c.spec.name, "tick": c.world.tick,
                             "source": "random_control", "candidates": cands, "selected": pick,
                             "amount": amount if pick else 0.0, "matched_to": name})
        return trial

    def synthetic_trial(self, name: str) -> dict | None:
        u = self.universes[name]
        p = self.cfg.preference
        k = u.world.cfg.selection.n_candidates
        cands = u.world.sample_candidates(k, u.world.cfg.selection.min_candidate_age)
        if not cands:
            return None
        skip = u.pref_rng.random() < p.skip_probability
        genomes = np.array([u.world.genome[u.world.slot_of[c]] for c in cands])
        pop = None
        if p.model == "novelty":
            A = u.world.living_slots()
            pop = u.world.genome[A[:: max(1, len(A) // 100)]]
        idx = choose(p.model, genomes, p.temperature, u.pref_rng, p.params, pop)
        return self.apply_choice(name, cands, None if skip else cands[idx], self.source_label)

    # -------------------------------------------------------------- stepping
    def step(self) -> None:
        if self.cfg.synthetic and self.tick > 0 and self.tick % self.cfg.trial_interval == 0:
            for name, u in list(self.universes.items()):
                if u.spec.allocation == "synthetic" and u.world.population > 0:
                    self.synthetic_trial(name)
        for u in self.universes.values():
            u.world.step()
        self.tick += 1

    def run(self, ticks: int, on_tick=None) -> None:
        for _ in range(ticks):
            self.step()
            if self.cfg.withdrawal_tick is not None and self.tick == self.cfg.withdrawal_tick:
                self.fork_withdrawal()
            if on_tick:
                on_tick(self)

    def fork_withdrawal(self) -> list[str]:
        """Create withdrawal branches F/<name> for every assisted or control universe."""
        created = []
        for name, u in list(self.universes.items()):
            if u.parent is not None or u.spec.allocation == "none":
                continue
            new = f"F-{name}"
            w = World.from_checkpoint(u.world.to_checkpoint(), universe=new)
            spec = UniverseSpec(name=new, label=f"Withdrawal from {name}", allocation="none",
                                aesthetic_costs=u.spec.aesthetic_costs)
            w.events.append(w.detector.make(w.tick, "withdrawal", "Human resource allocation withdrawn",
                                            f"Branch forked from universe {name}; external allocation removed."))
            rng = np.random.Generator(np.random.PCG64(np.random.SeedSequence([self.cfg.base.seed, self.replicate, w.tick, len(self.universes)])))
            self.universes[new] = Universe(spec, w, rng,
                                           parent=name, fork_tick=w.tick)
            created.append(new)
        return created
