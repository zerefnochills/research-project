"""Fixed-topology evolvable controller: inputs -> tanh hidden -> tanh outputs.

Weights are genes (see genome.py). No food-seeking rule is hard-coded: sensors
only report what is locally perceivable, and whether an organism turns toward
food depends entirely on inherited weights.
"""
from __future__ import annotations

import numpy as np

INPUT_NAMES = [
    "food_dir_sin",  # sin of bearing to nearest visible food (0 if none)
    "food_dir_cos",  # cos of bearing to nearest visible food (0 if none)
    "food_proximity",  # 1 - d/vision for nearest visible food, else 0
    "food_density_left",  # tanh(count/4) of visible food in left half-field
    "food_density_right",
    "neighbour_density",  # tanh(count/4) of other organisms within vision
    "energy_fraction",
    "speed_fraction",
    "age_fraction",
    "prev_thrust",
    "prev_turn",
]
OUTPUT_NAMES = ["thrust", "turn", "rest"]
N_INPUTS = len(INPUT_NAMES)
N_OUTPUTS = len(OUTPUT_NAMES)


def n_weights(hidden: int) -> int:
    return hidden * N_INPUTS + hidden + N_OUTPUTS * hidden + N_OUTPUTS


def unpack(weights: np.ndarray, hidden: int):
    """weights: (n, n_weights) -> W1 (n,h,i), b1 (n,h), W2 (n,o,h), b2 (n,o)."""
    n = weights.shape[0]
    a = hidden * N_INPUTS
    b = a + hidden
    c = b + N_OUTPUTS * hidden
    W1 = weights[:, :a].reshape(n, hidden, N_INPUTS)
    b1 = weights[:, a:b]
    W2 = weights[:, b:c].reshape(n, N_OUTPUTS, hidden)
    b2 = weights[:, c:c + N_OUTPUTS]
    return W1, b1, W2, b2


def forward(x: np.ndarray, weights: np.ndarray, hidden: int) -> tuple[np.ndarray, np.ndarray]:
    """Batched inference. x: (n, N_INPUTS). Returns (hidden activations, outputs), both in [-1, 1]."""
    W1, b1, W2, b2 = unpack(weights, hidden)
    h = np.tanh(np.einsum("nhi,ni->nh", W1, x) + b1)
    o = np.tanh(np.einsum("noh,nh->no", W2, h) + b2)
    return h, o
