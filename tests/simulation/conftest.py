import pytest

from emb_sim.config import SimConfig


@pytest.fixture
def small_cfg() -> SimConfig:
    cfg = SimConfig(seed=3)
    cfg.world.width, cfg.world.height = 600, 400
    cfg.organisms.initial_population = 120
    cfg.organisms.capacity = 800
    cfg.food.initial_food = 300
    cfg.food.max_food = 450
    cfg.food.regen_per_tick = 1.6
    cfg.food.n_patches = 3
    cfg.organisms.maturity_age = 40
    return cfg
