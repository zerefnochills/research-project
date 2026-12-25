"""The ecosystem: a continuous toroidal world stepped with a fixed timestep.

State is stored as structure-of-arrays in fixed-capacity slots. Each tick:

1. food regeneration          5. external (human / control) energy allocation
2. perception                 6. energy costs
3. neural control             7. death (starvation / senescence)
4. physics + feeding          8. reproduction (asexual, mutation)

Random draws come from a single PCG64 stream per universe in a fixed order,
so a run is a deterministic function of (config, seeds, recorded allocations).
"""
from __future__ import annotations

import io
import json
from typing import Any

import numpy as np

from . import brain as brainmod
from .archive import EventDetector
from .config import CHECKPOINT_SCHEMA, SOFTWARE_VERSION, SimConfig
from .genome import IDX, N_TRAITS, genome_length, mutate, random_genomes
from .spatial import UniformGrid

BASE_DRAG = 0.08  # fraction of speed lost per tick (fluid medium)

_G = {k: IDX[k] for k in IDX}

LEDGER_KEYS = [
    "food_created", "food_eaten", "food_absorbed", "food_wasted",
    "allocated_requested", "allocated_absorbed", "allocated_wasted", "allocations_void",
    "cost_basal", "cost_capacity", "cost_movement", "cost_sensory", "cost_ornament",
    "reproduction_overhead", "transfer_to_offspring", "death_residual",
    "births", "deaths_starvation", "deaths_senescence", "births_blocked_capacity",
]

ORG_ARRAYS = [
    "alive", "ids", "parent", "founder", "generation", "birth_tick", "pos", "heading", "speed",
    "energy", "genome", "prev_out", "turn_state", "offspring", "distance", "food_energy",
    "alloc_energy", "times_selected", "mutations", "last_in", "last_hidden", "hist", "species",
]


def make_seeds(seed: int) -> tuple[np.random.SeedSequence, np.random.SeedSequence, np.random.SeedSequence]:
    """(initial-conditions, dynamics, candidate-sampling) seed sequences."""
    init, dyn, sel = np.random.SeedSequence(seed).spawn(3)
    return init, dyn, sel


class World:
    def __init__(self, cfg: SimConfig, universe: str = "U", init_seed=None, dyn_seed=None, sel_seed=None):
        self.cfg = cfg
        self.universe = universe
        i_ss, d_ss, s_ss = make_seeds(cfg.seed)
        init_rng = np.random.Generator(np.random.PCG64(init_seed or i_ss))
        self.rng = np.random.Generator(np.random.PCG64(dyn_seed or d_ss))
        self.sel_rng = np.random.Generator(np.random.PCG64(sel_seed or s_ss))
        self.tick = 0
        self.next_id = 1
        C = cfg.organisms.capacity
        GL = genome_length(cfg.brain)
        H = cfg.history_length
        self.alive = np.zeros(C, bool)
        self.ids = np.zeros(C, np.int64)
        self.parent = np.zeros(C, np.int64)
        self.founder = np.zeros(C, np.int64)
        self.generation = np.zeros(C, np.int32)
        self.birth_tick = np.zeros(C, np.int64)
        self.pos = np.zeros((C, 2))
        self.heading = np.zeros(C)
        self.speed = np.zeros(C)
        self.energy = np.zeros(C)
        self.genome = np.zeros((C, GL))
        self.prev_out = np.zeros((C, brainmod.N_OUTPUTS))
        self.turn_state = np.zeros(C)
        self.offspring = np.zeros(C, np.int32)
        self.distance = np.zeros(C)
        self.food_energy = np.zeros(C)
        self.alloc_energy = np.zeros(C)
        self.times_selected = np.zeros(C, np.int32)
        self.mutations = np.zeros(C, np.int32)
        self.last_in = np.zeros((C, brainmod.N_INPUTS), np.float32)
        self.last_hidden = np.zeros((C, cfg.brain.hidden), np.float32)
        self.hist = np.zeros((C, H), np.float32)
        self.species = np.zeros(C, np.int64)
        self.species_info: dict[str, dict] = {}
        self.next_species = 1
        self.hist_ticks = np.full(H, -1, np.int64)
        self.hist_ptr = 0
        # food
        F = cfg.food.max_food
        self.food_alive = np.zeros(F, bool)
        self.food_pos = np.zeros((F, 2))
        self.food_val = np.zeros(F)
        w, h = cfg.world.width, cfg.world.height
        self.patches = init_rng.uniform([0, 0], [w, h], size=(cfg.food.n_patches, 2))
        self._spawn_food(cfg.food.initial_food, init_rng, record=False)
        # organisms
        n0 = min(cfg.organisms.initial_population, C)
        g0 = random_genomes(n0, cfg.brain, init_rng)
        slots = np.arange(n0)
        self.alive[slots] = True
        self.ids[slots] = np.arange(1, n0 + 1)
        self.next_id = n0 + 1
        self.parent[slots] = 0
        self.founder[slots] = self.ids[slots]
        self.pos[slots] = init_rng.uniform([0, 0], [w, h], size=(n0, 2))
        self.heading[slots] = init_rng.uniform(0, 2 * np.pi, n0)
        self.genome[slots] = g0
        self.energy[slots] = cfg.organisms.initial_energy_fraction * g0[:, _G["max_energy"]]
        self.slot_of: dict[int, int] = {int(self.ids[s]): int(s) for s in slots}
        self.food_grid = UniformGrid(w, h)
        self.org_grid = UniformGrid(w, h)
        self.ledger = {k: 0.0 for k in LEDGER_KEYS}
        self.tick_ledger = dict(self.ledger)
        self.interval = self._new_interval()
        self.pending_alloc: list[dict] = []
        self.allocation_log: list[dict] = []
        self.birth_buffer: list[dict] = []
        self.death_buffer: list[dict] = []
        self.metrics_rows: list[dict] = []
        self.events: list[dict] = []
        self.detector = EventDetector()
        self.founder_birth_records = self._founder_records(slots)
        from .metrics import collect  # local import avoids a cycle

        self._collect = collect
        self._census()
        self._record_metrics()

    # ------------------------------------------------------------------ helpers
    def _new_interval(self) -> dict:
        return {"births": 0, "deaths": 0, "deaths_starvation": 0, "deaths_senescence": 0,
                "age_at_death_sum": 0.0, "food_absorbed": 0.0, "allocated": 0.0, "allocations": 0,
                "distance": 0.0, "mutations": 0, "offspring_of_dead": 0, "ticks": 0}

    def _founder_records(self, slots) -> list[dict]:
        return [self._birth_record(int(s), 0) for s in slots]

    def _birth_record(self, s: int, nmut: int) -> dict:
        return {"id": int(self.ids[s]), "parent": int(self.parent[s]), "founder": int(self.founder[s]),
                "generation": int(self.generation[s]), "birth_tick": int(self.birth_tick[s]),
                "genome": self.genome[s].copy(), "mutations": nmut}

    def age(self, slots: np.ndarray) -> np.ndarray:
        return self.tick - self.birth_tick[slots]

    @property
    def population(self) -> int:
        return int(self.alive.sum())

    def living_slots(self) -> np.ndarray:
        return np.flatnonzero(self.alive)

    def _spawn_food(self, n: int, rng: np.random.Generator, record: bool = True) -> None:
        fc = self.cfg.food
        free = np.flatnonzero(~self.food_alive)
        # draws are made for n items regardless of free space (stable RNG use)
        bg = rng.random(n) < fc.background_fraction
        pidx = rng.integers(0, fc.n_patches, n)
        jitter = rng.normal(0, fc.patch_sigma, size=(n, 2))
        uni = rng.uniform([0, 0], [self.cfg.world.width, self.cfg.world.height], size=(n, 2))
        pos = np.where(bg[:, None], uni, self.patches[pidx] + jitter)
        pos[:, 0] %= self.cfg.world.width
        pos[:, 1] %= self.cfg.world.height
        k = min(n, len(free))
        sl = free[:k]
        self.food_alive[sl] = True
        self.food_pos[sl] = pos[:k]
        self.food_val[sl] = fc.food_energy
        if record:
            self.tick_ledger["food_created"] += k * fc.food_energy

    # ------------------------------------------------------------------ public API
    def queue_allocation(self, organism_id: int, amount: float, source: str, meta: dict | None = None) -> None:
        """Queue external energy for an organism; applied during the next step.
        The genome is never modified by selection."""
        self.pending_alloc.append({"organism_id": int(organism_id), "amount": float(amount),
                                   "source": source, "meta": meta or {}})

    def sample_candidates(self, k: int, min_age: int = 0) -> list[int]:
        """Uniform random sample (without replacement) of eligible living organisms,
        using the dedicated candidate-sampling stream."""
        slots = self.living_slots()
        if min_age > 0:
            slots = slots[self.age(slots) >= min_age]
        if len(slots) == 0:
            return []
        pick = self.sel_rng.choice(len(slots), size=min(k, len(slots)), replace=False)
        return [int(self.ids[slots[i]]) for i in pick]

    def drain(self) -> dict[str, list]:
        """Hand buffered births/deaths/metrics/events/allocations to a consumer."""
        out = {"births": self.birth_buffer, "deaths": self.death_buffer, "metrics": self.metrics_rows,
               "events": self.events, "allocations": self.allocation_log}
        self.birth_buffer, self.death_buffer, self.metrics_rows = [], [], []
        self.events, self.allocation_log = [], []
        return out

    # ------------------------------------------------------------------ step
    def step(self) -> None:
        cfg = self.cfg
        dt = cfg.world.dt
        W, H = cfg.world.width, cfg.world.height
        rng = self.rng
        self.tick_ledger = {k: 0.0 for k in LEDGER_KEYS}
        L = self.tick_ledger

        # 1. food regeneration (Poisson; bounded by carrying capacity)
        n_new = int(rng.poisson(cfg.food.regen_per_tick * dt))
        if cfg.food.patch_drift > 0:
            self.patches = (self.patches + rng.normal(0, cfg.food.patch_drift, self.patches.shape)) % [W, H]
        self._spawn_food(n_new, rng)

        A = self.living_slots()
        n = len(A)
        if n > 0:
            g = self.genome[A]
            vision = g[:, _G["vision_range"]]
            heading = self.heading[A]
            food_slots = np.flatnonzero(self.food_alive)
            self.food_grid.build(self.food_pos[food_slots], food_slots, float(vision.max()))

            # 2. perception (local only)
            x = np.zeros((n, brainmod.N_INPUTS))
            qi, fj, d, d2 = self.food_grid.query_pairs(self.pos[A], vision)
            if len(qi):
                rel = np.arctan2(d[:, 1], d[:, 0]) - heading[qi]
                order = np.lexsort((d2, qi))
                qs = qi[order]
                first = np.flatnonzero(np.r_[True, qs[1:] != qs[:-1]])
                nearest = order[first]
                qn = qi[nearest]
                x[qn, 0] = np.sin(rel[nearest])
                x[qn, 1] = np.cos(rel[nearest])
                x[qn, 2] = 1.0 - np.sqrt(d2[nearest]) / vision[qn]
                left = np.sin(rel) > 0
                x[:, 3] = np.tanh(np.bincount(qi[left], minlength=n) / 4.0)
                x[:, 4] = np.tanh(np.bincount(qi[~left], minlength=n) / 4.0)
            self.org_grid.build(self.pos[A], np.arange(n), float(vision.max()))
            oq, oj, _, _ = self.org_grid.query_pairs(self.pos[A], vision)
            other = oq != oj
            x[:, 5] = np.tanh(np.bincount(oq[other], minlength=n) / 4.0)
            x[:, :6] *= g[:, _G["sensory_sensitivity"]][:, None]
            maxE = g[:, _G["max_energy"]]
            x[:, 6] = self.energy[A] / maxE
            x[:, 7] = self.speed[A] / g[:, _G["max_speed"]]
            x[:, 8] = self.age(A) / g[:, _G["lifespan"]]
            x[:, 9:11] = self.prev_out[A, :2]

            # 3. neural control
            hid, out = brainmod.forward(x, g[:, N_TRAITS:], cfg.brain.hidden)
            self.last_in[A] = x
            self.last_hidden[A] = hid
            self.prev_out[A] = out
            resting = out[:, 2] > 0
            thrust = (out[:, 0] + 1.0) * 0.5 * (~resting)
            sm = g[:, _G["movement_smoothness"]]
            turn = sm * self.turn_state[A] + (1 - sm) * out[:, 1]
            self.turn_state[A] = turn

            # 4. physics
            ac = cfg.aesthetic_costs
            app_load = g[:, _G["appendage_count"]] * g[:, _G["appendage_length"]]
            drag = BASE_DRAG + (ac.appendage_drag * app_load if ac.enabled else 0.0)
            heading = (heading + turn * g[:, _G["turn_rate"]] * dt) % (2 * np.pi)
            speed = self.speed[A] + g[:, _G["acceleration"]] * thrust * dt
            speed = np.clip(speed * (1 - np.minimum(drag, 0.9) * dt), 0.0, g[:, _G["max_speed"]])
            step_vec = np.stack([np.cos(heading), np.sin(heading)], axis=1) * (speed * dt)[:, None]
            pos = self.pos[A] + step_vec
            pos[:, 0] %= W
            pos[:, 1] %= H
            self.pos[A] = pos
            self.heading[A] = heading
            self.speed[A] = speed
            self.distance[A] += speed * dt
            self.interval["distance"] += float(speed.sum() * dt)

            # feeding: a food item is eaten by one organism (random tie-break)
            size = g[:, _G["size"]]
            eat_r = size * cfg.organisms.eat_radius_factor
            self.food_grid.build(self.food_pos[food_slots], food_slots, float(eat_r.max()))
            eq, ef, _, _ = self.food_grid.query_pairs(pos, eat_r)
            gain = np.zeros(n)
            if len(eq):
                perm = rng.permutation(len(eq))
                eq, ef = eq[perm], ef[perm]
                _, first = np.unique(ef, return_index=True)
                eq, ef = eq[first], ef[first]
                gain = np.bincount(eq, weights=self.food_val[ef], minlength=n)
                self.food_alive[ef] = False
                L["food_eaten"] += float(self.food_val[ef].sum())
            room = np.maximum(maxE - self.energy[A], 0.0)
            absorbed = np.minimum(gain, room)
            self.energy[A] += absorbed
            self.food_energy[A] += absorbed
            L["food_absorbed"] += float(absorbed.sum())
            L["food_wasted"] += float((gain - absorbed).sum())

        # 5. external allocations (human selection or matched control)
        self._apply_allocations(L)

        if n > 0:
            # 6. energy costs
            g = self.genome[A]
            eff = g[:, _G["metabolic_efficiency"]]
            size = g[:, _G["size"]]
            ec = cfg.energy
            resting = self.prev_out[A, 2] > 0
            basal = ec.basal * size ** 0.75 * np.where(resting, ec.rest_metabolism_factor, 1.0)
            capm = ec.capacity_maintenance * g[:, _G["max_energy"]]
            move = ec.movement * size * self.speed[A] ** 2
            sens = ec.sensory * (g[:, _G["vision_range"]] / 50.0) ** 2 * g[:, _G["sensory_sensitivity"]]
            ac = cfg.aesthetic_costs
            if ac.enabled:
                orn = (ac.ornament * g[:, _G["ornament_size"]] + ac.glow * g[:, _G["glow_intensity"]]
                       + ac.bioluminescence * g[:, _G["bioluminescence"]]
                       + ac.pigment * g[:, _G["saturation"]] * g[:, _G["pattern_complexity"]])
            else:
                orn = np.zeros(n)
            k = dt / eff
            costs = {"cost_basal": basal * k, "cost_capacity": capm * k, "cost_movement": move * k,
                     "cost_sensory": sens * k, "cost_ornament": orn * k}
            total = sum(costs.values())
            self.energy[A] -= total
            for key, v in costs.items():
                L[key] += float(v.sum())

            # 7. death
            age = self.age(A) + 1
            starve = self.energy[A] <= 0
            senesce = (~starve) & (age >= g[:, _G["lifespan"]])
            dead = A[starve | senesce]
            if len(dead):
                self._kill(dead, starve[starve | senesce], L)

        # 8. reproduction
        self._reproduce(L)

        # bookkeeping
        self.tick += 1
        for key in LEDGER_KEYS:
            self.ledger[key] += L[key]
        self.interval["ticks"] += 1
        self.interval["food_absorbed"] += L["food_absorbed"]
        if self.tick % cfg.history_interval == 0:
            self.hist[:, self.hist_ptr] = self.energy
            self.hist_ticks[self.hist_ptr] = self.tick
            self.hist_ptr = (self.hist_ptr + 1) % cfg.history_length
        if self.tick % cfg.species.interval == 0:
            self._census()
        if self.tick % cfg.metrics_interval == 0:
            self._record_metrics()

    def _apply_allocations(self, L: dict) -> None:
        if not self.pending_alloc:
            return
        pending, self.pending_alloc = self.pending_alloc, []
        for a in pending:
            s = self.slot_of.get(a["organism_id"])
            rec = {**a, "tick": self.tick, "applied": False, "absorbed": 0.0}
            L["allocated_requested"] += a["amount"]
            if s is None or not self.alive[s]:
                L["allocations_void"] += 1
                L["allocated_wasted"] += a["amount"]
            else:
                room = max(self.genome[s, _G["max_energy"]] - self.energy[s], 0.0)
                got = min(a["amount"], room) if self.cfg.selection.cap_to_max_energy else a["amount"]
                self.energy[s] += got
                self.alloc_energy[s] += got
                self.times_selected[s] += 1
                L["allocated_absorbed"] += got
                L["allocated_wasted"] += a["amount"] - got
                rec.update(applied=True, absorbed=float(got))
                self.interval["allocated"] += got
                self.interval["allocations"] += 1
            self.allocation_log.append(rec)

    def _kill(self, slots: np.ndarray, starved: np.ndarray, L: dict) -> None:
        L["death_residual"] += float(self.energy[slots].sum())
        L["deaths_starvation"] += int(starved.sum())
        L["deaths_senescence"] += int((~starved).sum())
        ages = self.age(slots)
        iv = self.interval
        iv["deaths"] += len(slots)
        iv["deaths_starvation"] += int(starved.sum())
        iv["deaths_senescence"] += int((~starved).sum())
        iv["age_at_death_sum"] += float(ages.sum())
        iv["offspring_of_dead"] += int(self.offspring[slots].sum())
        first_death = self.ledger["deaths_starvation"] + self.ledger["deaths_senescence"] == 0
        for j, s in enumerate(slots):
            oid = int(self.ids[s])
            self.death_buffer.append({
                "id": oid, "death_tick": self.tick + 1, "cause": "starvation" if starved[j] else "senescence",
                "age": int(ages[j]), "offspring": int(self.offspring[s]), "food_energy": float(self.food_energy[s]),
                "allocated_energy": float(self.alloc_energy[s]), "distance": float(self.distance[s]),
                "times_selected": int(self.times_selected[s]), "energy_history": self.energy_history(int(s)),
            })
            self.slot_of.pop(oid, None)
        self.alive[slots] = False
        self.energy[slots] = 0.0
        if first_death:
            self.events.append(self.detector.make(self.tick + 1, "first_death", "First death",
                                                  f"Organism #{int(self.ids[slots[0]])} died."))
        if self.population == 0:
            self.events.append(self.detector.make(self.tick + 1, "extinction", "Extinction",
                                                  "The population reached zero. No organisms were respawned."))

    def _reproduce(self, L: dict) -> None:
        cfg = self.cfg
        oc = cfg.organisms
        A = self.living_slots()
        if len(A) == 0:
            return
        g = self.genome[A]
        elig = (self.age(A) + 1 >= oc.maturity_age) & (
            self.energy[A] >= g[:, _G["reproduction_threshold"]] * g[:, _G["max_energy"]])
        P = A[elig]
        if len(P) == 0:
            return
        child_e = oc.offspring_energy_fraction * self.energy[P]
        overhead = oc.reproduction_overhead * self.genome[P, _G["metabolic_efficiency"]]
        ok = self.energy[P] - child_e - overhead > 0
        P, child_e, overhead = P[ok], child_e[ok], overhead[ok]
        free = np.flatnonzero(~self.alive)
        k = min(len(P), len(free))
        L["births_blocked_capacity"] += len(P) - k
        if k == 0:
            return
        P, child_e, overhead = P[:k], child_e[:k], overhead[:k]
        S = free[:k]
        children, nmut = mutate(self.genome[P], cfg.mutation, self.rng)
        r = oc.spawn_offset * np.sqrt(self.rng.random(k))
        th = self.rng.uniform(0, 2 * np.pi, k)
        hd = self.rng.uniform(0, 2 * np.pi, k)
        self.energy[P] -= child_e + overhead
        L["reproduction_overhead"] += float(overhead.sum())
        L["transfer_to_offspring"] += float(child_e.sum())
        L["births"] += k
        self.offspring[P] += 1
        new_ids = np.arange(self.next_id, self.next_id + k)
        self.next_id += k
        self.alive[S] = True
        self.ids[S] = new_ids
        self.parent[S] = self.ids[P]
        self.founder[S] = self.founder[P]
        self.species[S] = self.species[P]
        self.generation[S] = self.generation[P] + 1
        self.birth_tick[S] = self.tick + 1
        self.pos[S, 0] = (self.pos[P, 0] + r * np.cos(th)) % cfg.world.width
        self.pos[S, 1] = (self.pos[P, 1] + r * np.sin(th)) % cfg.world.height
        self.heading[S] = hd
        self.speed[S] = 0.0
        self.energy[S] = child_e
        self.genome[S] = children
        self.mutations[S] = nmut
        for arr in (self.prev_out, self.last_in, self.last_hidden):
            arr[S] = 0
        for arr in (self.turn_state, self.distance, self.food_energy, self.alloc_energy):
            arr[S] = 0.0
        self.offspring[S] = 0
        self.times_selected[S] = 0
        self.hist[S] = 0
        first_birth = self.ledger["births"] == 0
        for j, s in enumerate(S):
            self.slot_of[int(new_ids[j])] = int(s)
            self.birth_buffer.append(self._birth_record(int(s), int(nmut[j])))
        self.interval["births"] += k
        self.interval["mutations"] += int(nmut.sum())
        if first_birth:
            self.events.append(self.detector.make(self.tick + 1, "first_birth", "First birth",
                                                  f"Organism #{int(new_ids[0])} was born to #{int(self.ids[P[0]])}."))

    def _census(self) -> None:
        from .species import census

        for ev in census(self, self.tick):
            self.events.append(self.detector.make(
                self.tick, "speciation", "New species",
                f"Species {ev['species']} split from species {ev['parent']}: {ev['size']} organisms had drifted "
                f"beyond the species threshold.", ev))

    def _record_metrics(self) -> None:
        row = self._collect(self)
        self.metrics_rows.append(row)
        self.events.extend(self.detector.update(self, row))
        self.interval = self._new_interval()

    # ------------------------------------------------------------------ inspection
    def total_organism_energy(self) -> float:
        return float(self.energy[self.alive].sum())

    def total_food_energy(self) -> float:
        return float(self.food_val[self.food_alive].sum())

    def energy_history(self, s: int) -> list[list[float]]:
        order = np.argsort(self.hist_ticks)
        t = self.hist_ticks[order]
        v = self.hist[s][order]
        m = (t >= self.birth_tick[s]) & (t >= 0)
        return [[int(a), round(float(b), 3)] for a, b in zip(t[m], v[m])]

    def organism_state(self, oid: int) -> dict[str, Any] | None:
        s = self.slot_of.get(int(oid))
        if s is None:
            return None
        return {
            "id": int(oid), "alive": True, "slot": s, "parent": int(self.parent[s]), "founder": int(self.founder[s]),
            "generation": int(self.generation[s]), "birth_tick": int(self.birth_tick[s]), "age": int(self.tick - self.birth_tick[s]),
            "energy": float(self.energy[s]), "max_energy": float(self.genome[s, _G["max_energy"]]),
            "x": float(self.pos[s, 0]), "y": float(self.pos[s, 1]), "heading": float(self.heading[s]), "speed": float(self.speed[s]),
            "offspring": int(self.offspring[s]), "distance": float(self.distance[s]), "food_energy": float(self.food_energy[s]),
            "allocated_energy": float(self.alloc_energy[s]), "times_selected": int(self.times_selected[s]),
            "mutations": int(self.mutations[s]), "species": int(self.species[s]),
            "brain": {"inputs": self.last_in[s].tolist(), "hidden": self.last_hidden[s].tolist(), "outputs": self.prev_out[s].tolist()},
            "energy_history": self.energy_history(s),
        }

    # ------------------------------------------------------------------ checkpoints
    def to_checkpoint(self) -> bytes:
        live = np.flatnonzero(self.alive)  # only living slots are stored (dead slots carry no state)
        arrays = {k: getattr(self, k)[live] for k in ORG_ARRAYS}
        food = np.flatnonzero(self.food_alive)
        arrays.update(slots=live, capacity=np.array([len(self.alive)]), food_slots=food,
                      food_pos_live=self.food_pos[food], food_val_live=self.food_val[food], n_food=np.array([len(self.food_alive)]),
                      patches=self.patches, hist_ticks=self.hist_ticks)
        meta = {
            "schema": CHECKPOINT_SCHEMA, "software_version": SOFTWARE_VERSION, "universe": self.universe,
            "config": self.cfg.model_dump(), "tick": self.tick, "next_id": self.next_id, "hist_ptr": self.hist_ptr,
            "rng": self.rng.bit_generator.state, "sel_rng": self.sel_rng.bit_generator.state,
            "ledger": self.ledger, "interval": self.interval, "pending_alloc": self.pending_alloc,
            "detector": self.detector.state(),
            "species_info": self.species_info, "next_species": self.next_species,
        }
        buf = io.BytesIO()
        np.savez_compressed(buf, __meta__=np.frombuffer(json.dumps(meta).encode(), dtype=np.uint8), **arrays)
        return buf.getvalue()

    @classmethod
    def from_checkpoint(cls, data: bytes, universe: str | None = None, cfg_override: SimConfig | None = None) -> "World":
        z = np.load(io.BytesIO(data), allow_pickle=False)
        meta = json.loads(bytes(z["__meta__"]).decode())
        if meta["schema"] != CHECKPOINT_SCHEMA:
            raise ValueError(f"unsupported checkpoint schema {meta['schema']}")
        cfg = cfg_override or SimConfig.model_validate(meta["config"])
        self = cls.__new__(cls)
        self.cfg = cfg
        self.universe = universe or meta["universe"]
        C = int(z["capacity"][0])
        live = z["slots"]
        for k in ORG_ARRAYS:
            src = z[k]
            arr = np.zeros((C,) + src.shape[1:], src.dtype)
            arr[live] = src
            setattr(self, k, arr)
        F = int(z["n_food"][0])
        fs = z["food_slots"]
        self.food_alive = np.zeros(F, bool)
        self.food_alive[fs] = True
        self.food_pos = np.zeros((F, 2))
        self.food_pos[fs] = z["food_pos_live"]
        self.food_val = np.zeros(F)
        self.food_val[fs] = z["food_val_live"]
        self.patches = z["patches"].copy()
        self.hist_ticks = z["hist_ticks"].copy()
        self.tick = meta["tick"]
        self.next_id = meta["next_id"]
        self.hist_ptr = meta["hist_ptr"]
        self.rng = np.random.Generator(np.random.PCG64())
        self.rng.bit_generator.state = meta["rng"]
        self.sel_rng = np.random.Generator(np.random.PCG64())
        self.sel_rng.bit_generator.state = meta["sel_rng"]
        self.ledger = meta["ledger"]
        self.tick_ledger = {k: 0.0 for k in LEDGER_KEYS}
        self.interval = meta["interval"]
        self.pending_alloc = meta["pending_alloc"]
        self.allocation_log, self.birth_buffer, self.death_buffer, self.metrics_rows, self.events = [], [], [], [], []
        self.detector = EventDetector.from_state(meta["detector"])
        self.species_info = meta["species_info"]
        self.next_species = meta["next_species"]
        self.slot_of = {int(self.ids[s]): int(s) for s in np.flatnonzero(self.alive)}
        w, h = cfg.world.width, cfg.world.height
        self.food_grid = UniformGrid(w, h)
        self.org_grid = UniformGrid(w, h)
        self.founder_birth_records = []
        from .metrics import collect

        self._collect = collect
        return self

    def state_hash(self) -> str:
        """Digest of the dynamic state (for replay verification)."""
        import hashlib

        hsh = hashlib.sha256()
        live = np.flatnonzero(self.alive)
        food = np.flatnonzero(self.food_alive)
        hsh.update(live.tobytes())
        hsh.update(food.tobytes())
        for k in ("ids", "pos", "heading", "speed", "energy", "genome", "turn_state", "prev_out"):
            hsh.update(np.ascontiguousarray(getattr(self, k)[live]).tobytes())
        hsh.update(np.ascontiguousarray(self.food_pos[food]).tobytes())
        hsh.update(json.dumps(self.rng.bit_generator.state).encode())
        hsh.update(str(self.tick).encode())
        return hsh.hexdigest()
