# 0005 — Checkpoints without pickle; replay from recorded allocations

**Status:** accepted · 2026-12

**Decision.** Checkpoints are `np.savez_compressed` archives (living slots only) with a JSON
metadata blob holding config, RNG states, ledger, detector state and pending allocations, loaded
with `allow_pickle=False`. External interactions are fully represented by the allocations table.
Replay restores a checkpoint, re-queues allocations at their recorded ticks and compares state hashes.

**Consequences.** ~0.8 MB per universe checkpoint at 500 organisms; retention keeps the latest 24
periodic checkpoints and thins older ones. Schema changes must bump `CHECKPOINT_SCHEMA`.
