# 0001 — NumPy structure-of-arrays engine

**Status:** accepted · 2026-12

**Context.** Hundreds to thousands of organisms must step at ≥ 30 ticks/s on a laptop CPU,
deterministically, with code researchers can read.

**Decision.** Store all state in fixed-capacity NumPy arrays with an `alive` mask; vectorise
perception (grid pair generation), inference (batched `einsum`), physics, feeding and costs.
No per-organism Python in the hot path.

**Consequences.** 500 organisms ≈ 4 ms/tick, 5000 ≈ 32 ms/tick (docs/benchmarks). Rust/WASM is
not justified yet; `spatial.py` and `World.step` are the isolated candidates if it becomes so.
Slot reuse means iteration order is slot order, which is part of the deterministic contract.
