"""Read-side queries: organism inspection, lineage, history, research summaries."""
from __future__ import annotations

import numpy as np
from sqlalchemy import select

from emb_sim.genome import GENES, IDX, N_TRAITS, genome_dict
from emb_sim.phenotype import phenotype
from emb_sim.stats import selection_differentials
from emb_sim.world import World

from .db import AllocationRow, CheckpointRow, OrganismRow, TrialRow

AESTHETIC = [g.name for g in GENES if g.category == "aesthetic"]
CIRCULAR = {g.name for g in GENES if g.kind == "circular"}


def genome_of(row: OrganismRow) -> np.ndarray:
    return np.frombuffer(row.genome, "<f8")


def mutation_diff(child: np.ndarray, parent: np.ndarray | None) -> list[dict]:
    if parent is None:
        return []
    out = []
    for i, g in enumerate(GENES):
        if child[i] != parent[i]:
            out.append({"gene": g.name, "category": g.category, "parent": float(parent[i]), "child": float(child[i])})
    nw = int((child[N_TRAITS:] != parent[N_TRAITS:]).sum())
    if nw:
        out.append({"gene": "neural_weights", "category": "behavioural", "count": nw,
                    "magnitude": float(np.abs(child[N_TRAITS:] - parent[N_TRAITS:]).sum())})
    return out


def organism_record(s, key: str, oid: int) -> OrganismRow | None:
    return s.get(OrganismRow, (key, oid))


def brain_weights(genome: np.ndarray, hidden: int) -> dict:
    from emb_sim.brain import INPUT_NAMES, OUTPUT_NAMES, unpack

    W1, b1, W2, b2 = unpack(genome[None, N_TRAITS:], hidden)
    return {"inputs": INPUT_NAMES, "outputs": OUTPUT_NAMES, "hidden": hidden, "W1": W1[0].round(4).tolist(),
            "b1": b1[0].round(4).tolist(), "W2": W2[0].round(4).tolist(), "b2": b2[0].round(4).tolist()}


def inspect(s, host, uname: str, oid: int) -> dict | None:
    key = host.key(uname)
    with host.lock:
        w = host.world(uname)
        live = w.organism_state(oid)
        live_genome = w.genome[w.slot_of[oid]].copy() if live else None
        pid = live["parent"] if live else None
        parent_live_genome = w.genome[w.slot_of[pid]].copy() if pid and pid in w.slot_of else None
        hidden = w.cfg.brain.hidden
        tick = w.tick
    row = organism_record(s, key, oid)
    if live is None and row is None:
        return None
    genome = live_genome if live_genome is not None else genome_of(row)
    pid = pid if pid is not None else (row.parent if row is not None else None)
    parent_row = organism_record(s, key, pid) if pid and parent_live_genome is None else None
    parent_genome = parent_live_genome if parent_live_genome is not None else (genome_of(parent_row) if parent_row is not None else None)
    if live is None:
        live = {"id": oid, "alive": False, "parent": row.parent, "founder": row.founder, "generation": row.generation,
                "birth_tick": row.birth_tick, "death_tick": row.death_tick, "cause": row.cause, "age": row.age,
                "offspring": row.offspring, "food_energy": row.food_energy, "allocated_energy": row.allocated_energy,
                "distance": row.distance, "times_selected": row.times_selected, "energy_history": row.energy_history or [],
                "mutations": row.mutations, "brain": None}
    children = s.execute(select(OrganismRow.id, OrganismRow.birth_tick, OrganismRow.death_tick)
                         .where(OrganismRow.universe == key, OrganismRow.parent == oid).order_by(OrganismRow.id)).all()
    allocs = s.execute(select(AllocationRow).where(AllocationRow.universe == key, AllocationRow.organism_id == oid)
                       .order_by(AllocationRow.tick)).scalars().all()
    return {
        "universe": key, "tick": tick, "state": live,
        "genome": genome_dict(genome), "genes": gene_table(),
        "phenotype": phenotype(genome), "brain_weights": brain_weights(genome, hidden),
        # null when the parent's genome is not available (yet), so "no changes" is never claimed falsely
        "inherited_mutations": mutation_diff(genome, parent_genome) if (parent_genome is not None or not pid) else None,
        "children": [{"id": c.id, "birth_tick": c.birth_tick, "death_tick": c.death_tick} for c in children],
        "selection_history": [{"tick": a.tick, "amount": a.amount, "absorbed": a.absorbed, "source": a.source,
                               "applied": a.applied} for a in allocs],
    }


def ancestors(s, key: str, oid: int, depth: int = 40) -> list[dict]:
    out = []
    cur = organism_record(s, key, oid)
    chain = []
    while cur is not None and len(chain) < depth:
        chain.append(cur)
        cur = organism_record(s, key, cur.parent) if cur.parent else None
    for i, r in enumerate(chain):
        g = genome_of(r)
        parent = genome_of(chain[i + 1]) if i + 1 < len(chain) else None
        out.append({"id": r.id, "generation": r.generation, "birth_tick": r.birth_tick, "death_tick": r.death_tick,
                    "offspring": r.offspring, "phenotype": phenotype(g), "mutations": len(mutation_diff(g, parent))})
    return out


def descendants(s, key: str, oid: int, depth: int = 4, limit: int = 300) -> dict:
    nodes = {}
    root = organism_record(s, key, oid)
    if root is None:
        return {"root": None, "nodes": []}
    frontier = [oid]
    nodes[oid] = {"id": oid, "parent": root.parent, "generation": root.generation, "birth_tick": root.birth_tick,
                  "death_tick": root.death_tick, "phenotype": phenotype(genome_of(root)), "depth": 0}
    for d in range(1, depth + 1):
        if not frontier or len(nodes) >= limit:
            break
        rows = s.execute(select(OrganismRow).where(OrganismRow.universe == key, OrganismRow.parent.in_(frontier))
                         .order_by(OrganismRow.id).limit(limit - len(nodes))).scalars().all()
        frontier = []
        for r in rows:
            nodes[r.id] = {"id": r.id, "parent": r.parent, "generation": r.generation, "birth_tick": r.birth_tick,
                           "death_tick": r.death_tick, "phenotype": phenotype(genome_of(r)), "depth": d}
            frontier.append(r.id)
    return {"root": oid, "truncated": len(nodes) >= limit, "nodes": list(nodes.values())}


def gene_table() -> list[dict]:
    return [{"name": g.name, "category": g.category, "low": g.low, "high": g.high, "kind": g.kind,
             "description": g.description} for g in GENES]


def history_population(s, key: str, tick: int, limit: int = 400) -> dict | None:
    row = s.execute(select(CheckpointRow).where(CheckpointRow.universe == key, CheckpointRow.tick <= tick)
                    .order_by(CheckpointRow.tick.desc()).limit(1)).scalar_one_or_none()
    if row is None:
        return None
    w = World.from_checkpoint(row.blob)
    A = w.living_slots()
    sel = A[np.linspace(0, len(A) - 1, min(limit, len(A))).astype(int)] if len(A) else A
    return {"tick": row.tick, "state_hash": row.state_hash, "population": int(len(A)),
            "width": w.cfg.world.width, "height": w.cfg.world.height,
            "organisms": [{"id": int(w.ids[i]), "x": float(w.pos[i, 0]), "y": float(w.pos[i, 1]), "heading": float(w.heading[i]),
                           "generation": int(w.generation[i]), "phenotype": phenotype(w.genome[i])} for i in sel]}


def human_selection_analysis(s, universe_keys: list[str], context: str = "research") -> dict:
    trials = s.execute(select(TrialRow).where(TrialRow.context == context, TrialRow.source == "human",
                                              TrialRow.universe.in_(universe_keys))).scalars().all()
    status_counts: dict[str, int] = {}
    for t in trials:
        status_counts[t.status] = status_counts.get(t.status, 0) + 1
    chosen = [t for t in trials if t.status == "chosen"]

    def diffs(rows) -> list[dict]:
        genomes, items = {}, []
        for t in rows:
            for oid, g in zip(t.candidates, t.genomes):
                genomes[oid] = np.asarray(g[:N_TRAITS])
            items.append({"candidates": t.candidates, "selected": t.selected_id})
        return selection_differentials(items, genomes, AESTHETIC, IDX, CIRCULAR)

    overall = diffs(chosen)
    # split-half consistency: correlation of standardized differentials between odd and even trials
    consistency = None
    if len(chosen) >= 20:
        a, b = diffs(chosen[0::2]), diffs(chosen[1::2])
        sd = {g.name: g.high - g.low for g in GENES}
        va = np.array([r["mean_differential"] / sd[r["gene"]] for r in a])
        vb = np.array([r["mean_differential"] / sd[r["gene"]] for r in b])
        ok = ~np.isnan(va) & ~np.isnan(vb)
        if ok.sum() >= 3 and va[ok].std() > 0 and vb[ok].std() > 0:
            consistency = float(np.corrcoef(va[ok], vb[ok])[0, 1])
    session_group: dict[str, int] = {}
    from .db import ParticipantSession

    for sid, grp in s.execute(select(ParticipantSession.id, ParticipantSession.group)).all():
        session_group[sid] = grp
    groups = {}
    for grp in sorted({session_group.get(t.session_id, 0) for t in chosen}):
        rows = [t for t in chosen if session_group.get(t.session_id, 0) == grp]
        groups[str(grp)] = {"trials": len(rows), "differentials": diffs(rows)}
    times = [t.decision_ms for t in chosen if t.decision_ms]
    return {"trials": len(trials), "status_counts": status_counts, "participants": len({t.session_id for t in trials}),
            "median_decision_ms": float(np.median(times)) if times else None,
            "selection_differentials": overall, "split_half_consistency": consistency, "groups": groups,
            "note": "Unit of analysis is the trial. Differentials are selected-minus-mean-of-unselected candidates; "
                    "circular genes use signed arc distance in turns. Descriptive only; not a universal measure of beauty."}

