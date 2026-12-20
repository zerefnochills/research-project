import math

import numpy as np
import pytest

from emb_sim import stats
from emb_sim.config import ExperimentConfig, UniverseSpec, standard_universes
from emb_sim.experiment import Experiment
from emb_sim.preference import MODELS, choose, score
from emb_sim.genome import random_genomes, IDX
from emb_sim.config import BrainConfig


@pytest.fixture
def exp_cfg(small_cfg):
    return ExperimentConfig(name="t", base=small_cfg, universes=standard_universes(), trial_interval=5,
                            preference={"model": "symmetry"})


def test_universes_share_initial_conditions_but_diverge(exp_cfg):
    e = Experiment(exp_cfg)
    w = [u.world for u in e.universes.values()]
    assert all(np.array_equal(w[0].genome, x.genome) for x in w[1:])
    assert all(np.array_equal(w[0].food_pos, x.food_pos) for x in w[1:])
    e.run(100)
    assert len({x.state_hash() for x in w}) == len(w)


def test_matched_control_receives_equal_allocations(exp_cfg):
    e = Experiment(exp_cfg)
    e.run(300)
    U = e.universes
    for treat, ctrl in (("B", "C"), ("D", "E")):
        tb = [t for t in U[treat].trials if t["selected"] is not None]
        tc = [t for t in U[ctrl].trials if t["selected"] is not None]
        assert len(tb) == len(tc) > 10
        assert [t["tick"] for t in tb] == [t["tick"] for t in tc]
        assert sum(t["amount"] for t in tb) == sum(t["amount"] for t in tc)
    assert U["A"].world.ledger["allocated_requested"] == 0
    assert U["B"].world.ledger["allocated_requested"] == U["C"].world.ledger["allocated_requested"]


def test_experiment_isolation(exp_cfg):
    """Allocations in one universe never touch another universe's state."""
    e = Experiment(exp_cfg)
    e.run(20)
    a = e.universes["A"].world
    h = a.state_hash()
    ref = Experiment(exp_cfg)
    ref.run(20)
    ref.universes["B"].world.queue_allocation(1, 100.0, "test")
    e.universes["B"].world.queue_allocation(1, 100.0, "test")
    e.run(10)
    ref.run(10)
    assert e.universes["A"].world.state_hash() == ref.universes["A"].world.state_hash()
    assert h != e.universes["A"].world.state_hash()


def test_experiment_reproducible(exp_cfg):
    a, b = Experiment(exp_cfg), Experiment(exp_cfg)
    a.run(150)
    b.run(150)
    for k in a.universes:
        assert a.universes[k].world.state_hash() == b.universes[k].world.state_hash()


def test_withdrawal_fork(exp_cfg):
    exp_cfg.withdrawal_tick = 50
    e = Experiment(exp_cfg)
    e.run(100)
    assert {"F-B", "F-C", "F-D", "F-E"} <= set(e.universes)
    fb = e.universes["F-B"]
    assert fb.world.ledger["allocated_requested"] == e.universes["B"].world.ledger["allocated_requested"] - sum(
        t["amount"] for t in e.universes["B"].trials if t["tick"] >= 50)
    assert not fb.trials


def test_synthetic_preference_models():
    rng = np.random.default_rng(0)
    g = random_genomes(4, BrainConfig(), rng)
    for m in MODELS:
        s = score(m, g, {}, g)
        assert s.shape == (4,)
    g[:, IDX["body_symmetry"]] = [0.1, 0.2, 0.95, 0.3]
    picks = [choose("symmetry", g, 0.05, rng) for _ in range(200)]
    assert np.mean(np.array(picks) == 2) > 0.9
    picks = [choose("random", g, 0.05, rng) for _ in range(4000)]
    assert abs(np.mean(np.array(picks) == 2) - 0.25) < 0.04


def test_stats_functions():
    a = np.array([1.0, 2, 3, 4, 5])
    b = a + 2
    assert stats.hedges_g(b, a) > 0
    lo, hi = stats.bootstrap_ci(b, a, seed=1)
    assert lo < 2 < hi
    t, p = stats.welch(b, a)
    assert t > 0 and 0 < p < 1
    assert stats.circ_mean([0.95, 0.05]) == pytest.approx(0.0, abs=1e-9) or stats.circ_mean([0.95, 0.05]) == pytest.approx(1.0)
    assert stats.circ_diff(0.05, 0.95) == pytest.approx(0.1)
    assert stats.circ_R([0.2, 0.2, 0.2]) == pytest.approx(1.0)
    assert stats.circ_R([0, 0.25, 0.5, 0.75]) == pytest.approx(0.0, abs=1e-9)
    r = stats.compare([0.9, 0.95, 0.0, 0.05], [0.4, 0.45, 0.5, 0.55], circular=True)
    assert abs(r["difference"]) == pytest.approx(0.5, abs=0.06)


def test_selection_differentials():
    genomes = {1: np.array([0.9]), 2: np.array([0.1]), 3: np.array([0.2])}
    trials = [{"candidates": [1, 2, 3], "selected": 1}] * 3 + [{"candidates": [1, 2, 3], "selected": None}]
    rows = stats.selection_differentials(trials, genomes, ["x"], {"x": 0}, set())
    assert rows[0]["n_trials"] == 3
    assert rows[0]["mean_differential"] == pytest.approx(0.75)
