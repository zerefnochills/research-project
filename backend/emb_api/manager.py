"""Owns all simulation hosts; restores them from the latest consistent
checkpoint on startup so a server restart resumes the shared ecosystem."""
from __future__ import annotations

import json
import logging

import numpy as np
from sqlalchemy import delete, select, update

from emb_sim.config import ExperimentConfig, SimConfig, UniverseSpec, standard_universes
from emb_sim.experiment import Experiment, Universe
from emb_sim.world import World

from .db import AllocationRow, CheckpointRow, EventRow, MetricRow, OrganismRow, UniverseRow
from .host import SimulationHost
from .settings import Settings
from .store import Store, clean

log = logging.getLogger("emb.manager")


def sandbox_config(s: Settings) -> ExperimentConfig:
    return ExperimentConfig(name="sandbox", description="Public sandbox ecosystem (observation and sandbox selection).",
                            synthetic=False, base=SimConfig(seed=s.sandbox_seed),
                            universes=[UniverseSpec(name="S", label="Public sandbox", allocation="human")], ticks=0)


def research_config(s: Settings) -> ExperimentConfig:
    base = SimConfig(seed=s.research_seed)
    base.organisms.initial_population = s.research_population
    us = standard_universes()
    for u in us:
        if u.allocation == "synthetic":
            u.allocation = "human"
    return ExperimentConfig(name="research", description="Live human aesthetic selection study, universes A–E.",
                            synthetic=False, base=base, universes=us, ticks=0)


class Manager:
    def __init__(self, settings: Settings, Session, store: Store):
        self.settings = settings
        self.Session = Session
        self.store = store
        self.hosts: dict[str, SimulationHost] = {}

    # ------------------------------------------------------------------ lookup
    def resolve(self, key: str) -> tuple[SimulationHost, str]:
        host, _, uname = key.partition(".")
        h = self.hosts.get(host)
        if h is None or uname not in h.exp.universes:
            raise KeyError(key)
        return h, uname

    # ------------------------------------------------------------------ lifecycle
    def start_defaults(self) -> None:
        s = self.settings
        if s.run_sandbox:
            self.add_host("sandbox", "sandbox", sandbox_config(s))
        if s.run_research:
            self.add_host("research", "research", research_config(s))

    def add_host(self, name: str, context: str, cfg: ExperimentConfig, start: bool = True) -> SimulationHost:
        exp = self.restore(name)
        host = SimulationHost(name, context, cfg if exp is None else exp.cfg, self.store, self.settings.ticks_per_second,
                              self.settings.checkpoint_interval, experiment=exp)
        if exp is None:
            self._register_universes(host)
            host.checkpoint("genesis")
            # founders are persisted like births so lineages are complete
            for uname, u in host.exp.universes.items():
                self.store.put(host.key(uname), {"births": u.world.founder_birth_records, "deaths": [], "metrics": [],
                                                 "events": [], "allocations": []})
        else:
            log.info("restored host %s at tick %d", name, exp.tick)
        self.hosts[name] = host
        if start:
            host.start()
        return host

    def _register_universes(self, host: SimulationHost) -> None:
        with self.Session() as s:
            for n, u in host.exp.universes.items():
                s.merge(UniverseRow(key=host.key(n), host=host.name, name=n, label=u.spec.label, allocation=u.spec.allocation,
                                    aesthetic_costs=u.world.cfg.aesthetic_costs.enabled, context=host.context,
                                    parent_key=host.key(u.parent) if u.parent else None, fork_tick=u.fork_tick,
                                    config=clean(u.world.cfg.model_dump())))
            s.commit()

    def register_new_universes(self, host: SimulationHost) -> None:
        self._register_universes(host)

    def shutdown(self) -> None:
        for h in self.hosts.values():
            h.shutdown(checkpoint=True)
        self.store.flush()

    def remove_host(self, name: str) -> None:
        h = self.hosts.pop(name)
        h.shutdown(checkpoint=False)

    # ------------------------------------------------------------------ restore
    def restore(self, name: str, tick: int | None = None) -> Experiment | None:
        """Rebuild an Experiment from the host meta-checkpoint at ``tick`` (latest if None)
        and remove database rows produced after that tick (they will be regenerated)."""
        with self.Session() as s:
            q = select(CheckpointRow).where(CheckpointRow.universe == name)
            if tick is not None:
                q = q.where(CheckpointRow.tick == tick)
            meta_row = s.execute(q.order_by(CheckpointRow.tick.desc(), CheckpointRow.id.desc()).limit(1)).scalar_one_or_none()
            if meta_row is None:
                return None
            meta = json.loads(meta_row.blob)
            T = meta["tick"]
            cfg = ExperimentConfig.model_validate(meta["config"])
            universes: dict[str, Universe] = {}
            for uname, info in meta["universes"].items():
                key = f"{name}.{uname}"
                row = s.execute(select(CheckpointRow).where(CheckpointRow.universe == key, CheckpointRow.tick == T)
                                .order_by(CheckpointRow.id.desc()).limit(1)).scalar_one_or_none()
                if row is None:
                    log.warning("checkpoint for %s at tick %d missing; cannot restore %s", key, T, name)
                    return None
                w = World.from_checkpoint(row.blob, universe=uname)
                rng = np.random.Generator(np.random.PCG64())
                rng.bit_generator.state = meta["pref"][uname]
                universes[uname] = Universe(UniverseSpec.model_validate(info["spec"]), w, rng, info["parent"], info["fork_tick"])
            keys = [f"{name}.{u}" for u in universes]
            # roll the record back to the checkpoint so regenerated history is not duplicated
            s.execute(delete(OrganismRow).where(OrganismRow.universe.in_(keys), OrganismRow.birth_tick > T))
            s.execute(update(OrganismRow).where(OrganismRow.universe.in_(keys), OrganismRow.death_tick > T).values(
                death_tick=None, cause=None, age=None, offspring=None, food_energy=None, allocated_energy=None,
                distance=None, times_selected=None, energy_history=None))
            s.execute(delete(MetricRow).where(MetricRow.universe.in_(keys), MetricRow.tick > T))
            s.execute(delete(EventRow).where(EventRow.universe.in_(keys), EventRow.tick > T))
            s.execute(delete(AllocationRow).where(AllocationRow.universe.in_(keys), AllocationRow.tick >= T))
            s.commit()
        return Experiment.restore(cfg, universes, T, meta.get("trial_seq", 0))
