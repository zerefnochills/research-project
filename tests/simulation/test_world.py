import numpy as np
import pytest

from emb_sim import brain
from emb_sim.genome import GENES, HIGH, IDX, IS_CIRC, IS_INT, LOW, N_TRAITS, mutate, random_genomes
from emb_sim.config import BrainConfig, MutationConfig, SimConfig
from emb_sim.spatial import UniformGrid
from emb_sim.world import World


def run(w: World, n: int):
    for _ in range(n):
        w.step()


def test_energy_conservation_every_tick(small_cfg):
    w = World(small_cfg)
    for _ in range(300):
        e0, f0 = w.total_organism_energy(), w.total_food_energy()
        w.step()
        L = w.tick_ledger
        costs = sum(L[k] for k in ("cost_basal", "cost_capacity", "cost_movement", "cost_sensory", "cost_ornament"))
        expected = e0 + L["food_absorbed"] + L["allocated_absorbed"] - costs - L["reproduction_overhead"] - L["death_residual"]
        assert w.total_organism_energy() == pytest.approx(expected, abs=1e-6)
        assert w.total_food_energy() == pytest.approx(f0 + L["food_created"] - L["food_eaten"], abs=1e-6)
        assert L["food_eaten"] == pytest.approx(L["food_absorbed"] + L["food_wasted"], abs=1e-9)
    assert w.ledger["births"] > 0, "expected reproduction within 300 ticks"


def test_reproduction_transfers_energy_and_records_lineage(small_cfg):
    w = World(small_cfg)
    s = int(w.living_slots()[0])
    w.energy[s] = w.genome[s, IDX["max_energy"]]
    w.birth_tick[s] = -1000
    e_before = w.energy[s]
    L = {k: 0.0 for k in w.ledger}
    w._reproduce(L)
    births = w.drain()["births"]
    child = [b for b in births if b["parent"] == int(w.ids[s])]
    assert len(child) == 1
    c = child[0]
    cs = w.slot_of[c["id"]]
    frac = small_cfg.organisms.offspring_energy_fraction
    overhead = small_cfg.organisms.reproduction_overhead * w.genome[s, IDX["metabolic_efficiency"]]
    assert w.energy[cs] == pytest.approx(frac * e_before)
    assert w.energy[s] == pytest.approx(e_before - frac * e_before - overhead)
    assert c["generation"] == w.generation[s] + 1
    assert c["founder"] == int(w.founder[s])
    assert w.offspring[s] == 1


def test_deterministic_seeded_execution(small_cfg):
    a, b = World(small_cfg), World(small_cfg)
    run(a, 200)
    run(b, 200)
    assert a.state_hash() == b.state_hash()
    small_cfg.seed = 4
    c = World(small_cfg)
    run(c, 200)
    assert c.state_hash() != a.state_hash()


def test_checkpoint_restore_continues_identically(small_cfg):
    a = World(small_cfg)
    run(a, 120)
    a.queue_allocation(int(a.ids[a.living_slots()[0]]), 30.0, "test")
    blob = a.to_checkpoint()
    run(a, 150)
    b = World.from_checkpoint(blob)
    run(b, 150)
    assert a.state_hash() == b.state_hash()
    assert a.ledger == pytest.approx(b.ledger)


def test_starvation_death_and_no_respawn(small_cfg):
    small_cfg.food.initial_food = 0
    small_cfg.food.regen_per_tick = 0
    w = World(small_cfg)
    run(w, 3000)
    assert w.population == 0
    assert w.ledger["births"] >= 0
    kinds = [e["kind"] for e in w.drain()["events"]]
    assert "extinction" in kinds
    run(w, 10)
    assert w.population == 0  # extinction is final


def test_senescence(small_cfg):
    w = World(small_cfg)
    s = w.living_slots()
    w.genome[s, IDX["lifespan"]] = 5
    w.energy[s] = 50
    run(w, 6)
    deaths = w.drain()["deaths"]
    assert sum(d["cause"] == "senescence" for d in deaths) >= len(s) - 5


def test_food_consumption_by_contact(small_cfg):
    small_cfg.food.initial_food = 0
    small_cfg.food.regen_per_tick = 0
    small_cfg.organisms.initial_population = 1
    w = World(small_cfg)
    s = int(w.living_slots()[0])
    w.energy[s] = 10
    w.food_alive[0] = True
    w.food_pos[0] = w.pos[s]
    w.food_val[0] = 7.0
    w.step()
    assert not w.food_alive[0]
    assert w.tick_ledger["food_absorbed"] == pytest.approx(7.0)
    w.food_alive[1] = True
    w.food_pos[1] = (w.pos[s] + 200) % [600, 400]
    w.food_val[1] = 7.0
    w.step()
    assert w.food_alive[1], "food out of reach must not be eaten"


def test_allocation_does_not_modify_genome(small_cfg):
    w = World(small_cfg)
    s = int(w.living_slots()[0])
    oid = int(w.ids[s])
    g = w.genome[s].copy()
    w.energy[s] = 10
    w.queue_allocation(oid, 25.0, "test")
    w.step()
    assert np.array_equal(w.genome[s], g)
    assert w.alloc_energy[s] == pytest.approx(25.0)
    assert w.ledger["allocated_absorbed"] == pytest.approx(25.0)
    w.queue_allocation(999999, 25.0, "test")
    w.step()
    assert w.ledger["allocations_void"] == 1


def test_allocation_cap(small_cfg):
    small_cfg.food.initial_food = 0
    small_cfg.food.regen_per_tick = 0
    w = World(small_cfg)
    s = int(w.living_slots()[0])
    w.energy[s] = w.genome[s, IDX["max_energy"]] - 5
    w.queue_allocation(int(w.ids[s]), 40.0, "test")
    w.step()
    assert w.tick_ledger["allocated_absorbed"] == pytest.approx(5.0)
    assert w.tick_ledger["allocated_wasted"] == pytest.approx(35.0)


def test_mutation_bounds_and_kinds():
    rng = np.random.default_rng(0)
    bc = BrainConfig()
    g = random_genomes(400, bc, rng)
    mc = MutationConfig(rate=0.9, large_rate=0.5, discrete_rate=0.9, weight_rate=0.9, weight_sigma=5)
    for _ in range(20):
        g, counts = mutate(g, mc, rng)
        t = g[:, :N_TRAITS]
        assert np.all(t >= LOW - 1e-12) and np.all(t <= HIGH + 1e-12)
        assert np.all(t[:, IS_CIRC] < 1.0)
        assert np.all(t[:, IS_INT] == np.round(t[:, IS_INT]))
        assert np.all(np.abs(g[:, N_TRAITS:]) <= mc.weight_bound)
    assert counts.max() > 0


def test_inheritance_offspring_resemble_parents():
    rng = np.random.default_rng(1)
    g = random_genomes(300, BrainConfig(), rng)
    child, _ = mutate(g, MutationConfig(), rng)
    span = HIGH - LOW
    d_parent = np.abs(child[:, :N_TRAITS] - g[:, :N_TRAITS]) / span
    d_random = np.abs(child[:, :N_TRAITS] - g[::-1, :N_TRAITS]) / span
    assert d_parent.mean() < 0.2 * d_random.mean()


def test_mutation_zero_rate_is_identity():
    rng = np.random.default_rng(2)
    g = random_genomes(50, BrainConfig(), rng)
    child, counts = mutate(g, MutationConfig(rate=0, large_rate=0, discrete_rate=0, weight_rate=0), rng)
    assert np.array_equal(child, g) and counts.sum() == 0


def test_neural_outputs_bounded():
    rng = np.random.default_rng(3)
    w = rng.normal(0, 50, size=(100, brain.n_weights(8)))
    x = rng.normal(0, 100, size=(100, brain.N_INPUTS))
    h, o = brain.forward(x, w, 8)
    assert np.all(np.abs(o) <= 1) and np.all(np.abs(h) <= 1)


def test_spatial_grid_matches_brute_force():
    rng = np.random.default_rng(4)
    W, H = 500.0, 300.0
    t = rng.uniform([0, 0], [W, H], size=(400, 2))
    q = rng.uniform([0, 0], [W, H], size=(150, 2))
    r = rng.uniform(5, 40, size=150)
    grid = UniformGrid(W, H)
    grid.build(t, np.arange(400), float(r.max()))
    qi, tj, _, d2 = grid.query_pairs(q, r)
    got = set(zip(qi.tolist(), tj.tolist()))
    d = t[None, :, :] - q[:, None, :]
    d[..., 0] -= W * np.round(d[..., 0] / W)
    d[..., 1] -= H * np.round(d[..., 1] / H)
    dist2 = (d ** 2).sum(-1)
    want = {(i, j) for i, j in zip(*np.nonzero(dist2 < r[:, None] ** 2))}
    assert got == want


def test_perception_is_local(small_cfg):
    """An organism's food inputs are zero when no food lies within its vision."""
    small_cfg.food.initial_food = 0
    small_cfg.food.regen_per_tick = 0
    small_cfg.organisms.initial_population = 1
    w = World(small_cfg)
    s = int(w.living_slots()[0])
    w.food_alive[0] = True
    w.food_pos[0] = (w.pos[s] + [250, 150]) % [600, 400]
    w.step()
    assert np.all(w.last_in[s, :5] == 0)


def test_candidate_sampling_is_uniform(small_cfg):
    w = World(small_cfg)
    counts = {int(i): 0 for i in w.ids[w.living_slots()]}
    for _ in range(6000):
        for c in w.sample_candidates(4):
            counts[c] += 1
    v = np.array(list(counts.values()))
    expected = 6000 * 4 / len(v)
    chi2 = ((v - expected) ** 2 / expected).sum()
    # df = 119; the 0.999 quantile of chi2(119) is ~ 172
    assert chi2 < 172
    assert all(len(set(w.sample_candidates(4))) == 4 for _ in range(50))


def test_cost_free_condition_removes_ornament_costs(small_cfg):
    small_cfg.aesthetic_costs.enabled = False
    w = World(small_cfg)
    run(w, 50)
    assert w.ledger["cost_ornament"] == 0
    small_cfg.aesthetic_costs.enabled = True
    w2 = World(small_cfg)
    run(w2, 50)
    assert w2.ledger["cost_ornament"] > 0


def test_gene_table_documented():
    for g in GENES:
        assert g.low < g.high and g.category in {"physical", "aesthetic", "behavioural"}
        assert g.kind in {"continuous", "circular", "integer"}


def test_species_census_is_a_pure_measurement():
    """The census consumes no randomness and changes no dynamic state."""
    from emb_sim.species import census

    w = World(SimConfig(seed=5))
    for _ in range(300):
        w.step()
    before = w.state_hash()
    census(w, w.tick)
    assert w.state_hash() == before


def test_species_are_inherited_and_survive_checkpoints():
    cfg = SimConfig(seed=7)
    cfg.species.interval = 100
    w = World(cfg)
    assert (w.species[w.alive] > 0).all()
    for _ in range(400):
        w.step()
    newborn = 0
    while newborn == 0 or w.tick % 100 == 0:  # newest births, with no census since
        w.step()
        A = w.living_slots()
        kids = A[(w.birth_tick[A] == w.tick) & (w.parent[A] > 0)]
        newborn = len(kids)
    for s in kids:
        ps = w.slot_of.get(int(w.parent[s]))
        if ps is not None:
            assert w.species[s] == w.species[ps]
    w2 = World.from_checkpoint(w.to_checkpoint())
    assert (w2.species[w2.alive] == w.species[w.alive]).all()
    assert w2.species_info == w.species_info and w2.next_species == w.next_species
    for _ in range(300):
        w.step()
        w2.step()
    assert w.state_hash() == w2.state_hash()
    assert (w.species == w2.species).all()
    assert w.metrics_rows[-1]["species_count"] == w2.metrics_rows[-1]["species_count"]


def test_clumping_metric_is_one_for_random_scatter():
    import numpy as np

    w = World(SimConfig(seed=2))
    A = w.living_slots()
    w.pos[A] = np.random.default_rng(0).uniform([0, 0], [w.cfg.world.width, w.cfg.world.height], (len(A), 2))
    from emb_sim.metrics import collect

    assert 0.85 < collect(w)["clumping"] < 1.15
