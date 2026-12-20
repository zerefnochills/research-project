"""Event detection for the living archive. Every event is triggered by a
measured quantity crossing a documented threshold (see SIMULATION.md)."""
from __future__ import annotations

import math

from .genome import GENES

GEN_MILESTONES = [5, 10, 25, 50, 100, 250, 500, 1000, 2500]
COLLAPSE_FRACTION = 0.5  # population below 50% of its running peak
RECOVERY_FRACTION = 0.9  # back to 90% of the pre-collapse peak
MIN_PEAK = 40
TRAIT_SHIFT_SD = 1.0  # shift of population mean, in initial SDs
HUE_CONCENTRATION = (0.3, 0.5, 0.7, 0.9)  # thresholds on mean resultant length R
DOMINANCE = 0.5


class EventDetector:
    def __init__(self):
        self.s = {"peak": 0, "in_collapse": False, "collapse_tick": None, "pre": 0, "gen_idx": 0,
                  "base": None, "levels": {}, "founders0": None, "founder_marks": [],
                  "fixed": False, "dominant": None}

    def state(self) -> dict:
        return self.s

    @classmethod
    def from_state(cls, s: dict) -> "EventDetector":
        d = cls()
        d.s = s
        return d

    @staticmethod
    def make(tick: int, kind: str, title: str, detail: str, data: dict | None = None) -> dict:
        return {"tick": int(tick), "kind": kind, "title": title, "detail": detail, "data": data or {}}

    def update(self, world, row: dict) -> list[dict]:
        s, out, t = self.s, [], row["tick"]
        pop = row["population"]
        if s["base"] is None and pop > 1:
            s["base"] = {k: v for k, v in row.items() if k.startswith("g_")}
            s["founders0"] = row.get("founder_lineages", pop)
        # collapse / recovery
        if not s["in_collapse"]:
            if s["peak"] >= MIN_PEAK and pop < COLLAPSE_FRACTION * s["peak"]:
                s.update(in_collapse=True, collapse_tick=t, pre=s["peak"])
                out.append(self.make(t, "population_collapse", "Population collapse",
                                     f"Population fell to {pop} from a peak of {s['pre']}.", {"population": pop, "peak": s["pre"]}))
            s["peak"] = max(s["peak"], pop)
        elif pop >= RECOVERY_FRACTION * s["pre"]:
            dur = t - s["collapse_tick"]
            out.append(self.make(t, "population_recovery", "Population recovery",
                                 f"Population returned to {pop} after {dur} ticks.", {"recovery_ticks": dur}))
            s.update(in_collapse=False, peak=pop)
        if pop == 0:
            return out
        # generation depth milestones
        while s["gen_idx"] < len(GEN_MILESTONES) and row.get("max_generation", 0) >= GEN_MILESTONES[s["gen_idx"]]:
            m = GEN_MILESTONES[s["gen_idx"]]
            out.append(self.make(t, "generation_depth", f"Generation {m} reached", f"A living organism is {m} generations from a founder."))
            s["gen_idx"] += 1
        # founder lineages
        f0, fl = s["founders0"], row.get("founder_lineages", 0)
        for frac in (0.5, 0.1):
            key = f"f{frac}"
            if f0 and fl <= frac * f0 and key not in s["founder_marks"]:
                s["founder_marks"].append(key)
                out.append(self.make(t, "lineage_loss", f"{int((1 - frac) * 100)}% of founder lineages lost",
                                     f"{fl} of {f0} founder lineages survive.", {"founder_lineages": fl}))
        if fl == 1 and not s["fixed"]:
            s["fixed"] = True
            A = world.living_slots()
            fid = int(world.founder[A[0]])
            out.append(self.make(t, "lineage_fixation", "Single founder lineage remains",
                                 f"All living organisms descend from founder #{fid}.", {"founder": fid}))
        dom = row.get("dominant_lineage_share", 0)
        if dom > DOMINANCE and s["dominant"] is None:
            s["dominant"] = t
            out.append(self.make(t, "lineage_dominance", "Lineage dominance",
                                 f"One founder lineage makes up {dom:.0%} of the population.", {"share": dom}))
        # trait shifts
        base = s["base"] or {}
        for gs in GENES:
            if gs.kind == "circular":
                # initial hues are uniform (no meaningful mean): track concentration R instead
                R = row.get(f"g_{gs.name}_R")
                if R is None or (isinstance(R, float) and math.isnan(R)):
                    continue
                lvl = sum(R >= th for th in HUE_CONCENTRATION)
                if lvl > s["levels"].get(gs.name, 0):
                    s["levels"][gs.name] = lvl
                    out.append(self.make(t, "trait_shift", f"Hue convergence: {gs.name.replace('_', ' ')}",
                                         f"Mean resultant length R reached {R:.2f} (mean hue {row[f'g_{gs.name}_mean'] * 360:.0f}°).",
                                         {"gene": gs.name, "R": R}))
                continue
            m, m0, sd0 = row.get(f"g_{gs.name}_mean"), base.get(f"g_{gs.name}_mean"), base.get(f"g_{gs.name}_sd")
            if m is None or m0 is None or not sd0:
                continue
            z = (m - m0) / sd0
            lvl = int(abs(z) / TRAIT_SHIFT_SD) * (1 if z > 0 else -1)
            prev = s["levels"].get(gs.name, 0)
            if abs(lvl) > abs(prev) or (lvl and (lvl > 0) != (prev > 0) and prev):
                s["levels"][gs.name] = lvl
                word = "increased" if z > 0 else "decreased"
                out.append(self.make(t, "trait_shift", f"Trait shift: {gs.name.replace('_', ' ')}",
                                     f"Population mean {word} by {abs(z):.1f} initial SDs ({m0:.3g} → {m:.3g}).",
                                     {"gene": gs.name, "z": z}))
        return out
