# Changelog

## 0.1.0 — 2026-12-20

First working version of EMB–001. Checkpoint schema 1.

### Added
- NumPy simulation engine: toroidal world, patchy regenerating food, 31-trait genome + 123 neural
  weights, explicit energy ledger with per-tick conservation check, asexual reproduction, mutation,
  starvation and senescence, extinction without respawn, PCG64 deterministic streams.
- Experiments: universes A–E in lockstep from a shared initial seed, matched random control,
  cost-free conditions, withdrawal forks (F), synthetic preference models (labelled
  `synthetic:<model>`), headless CLI with replicates, statistics (bootstrap CIs, Hedges' g, Welch,
  circular statistics, selection differentials), CSV/JSON export.
- Archive: genome history, ancestry, energy histories, events from measured thresholds,
  checkpoints, restore/branch, deterministic replay verification.
- FastAPI backend with WebSocket binary frames, SQLAlchemy store (SQLite default), participation
  flow with consent, anonymous sessions, observation time and rate limits, token-protected Lab API.
- React/PixiJS frontend: Landing, Observatory, Selection Chamber, Inspector, Archive, Research, Lab.
- Dockerfile, compose file, CI workflow (not yet executed), documentation set.

### Verified
- pytest 35 passed; Vitest 9 passed; TypeScript clean; Playwright 5 passed (software WebGL).
- Benchmark (4 vCPU cloud Xeon, not the target laptop): 100 org 1.20 ms/tick, 500 3.99,
  1000 6.55, 5000 32.23. See docs/benchmarks/.
- Synthetic `symmetry` study, 3 replicates × 6000 ticks: no detectable B − C difference in body
  symmetry (+0.021, CI −0.090 to +0.124). Synthetic, underpowered, pipeline validation only.

### Not verified
- Docker build, PostgreSQL, GitHub Actions run, performance on the target Windows laptop.
