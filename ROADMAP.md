# Roadmap

Status legend: ✅ done and tested · 🟡 implemented, partially verified · ⬜ not started

## Phase 1 — Genesis ✅
Engine, toroidal ecosystem, patchy regenerating food, metabolism, neural controllers, asexual
reproduction, mutation, death, live WebGL view, basic inspection, deterministic seeds, population
statistics, 26 engine tests.

## Phase 2 — Phenotype ✅
Genome-driven procedural organisms (membranes, patterns, appendages, ornaments, photophores,
halo, pulsation), single geometry module, LOD rendering, optional ornament costs, inheritance
visible in ancestry strips.

## Phase 3 — Selection ✅
Consent flow, standardised 4-candidate trials, server-enforced observation time, skip, rate limits,
anonymous sessions, sandbox vs research separation, synthetic preference models, matched controls.

## Phase 4 — Research ✅ / 🟡
✅ Universes A–E, withdrawal forks (F), headless CLI with replicates, bootstrap CIs, Hedges' g,
Welch tests, circular statistics, selection differentials, CSV/JSON exports, Lab job runner.
🟡 Only one replicated synthetic study (3 runs) has been executed; no human data yet.

## Phase 5 — Archive ✅ / 🟡
✅ Genome history for every organism, ancestors/descendants, inherited-mutation diffs, energy
histories, checkpoints, historic population reconstruction, timeline with event markers,
deterministic replay verification, restore/branch from the Lab, side-by-side universe charts.
🟡 Timeline scrubbing is checkpoint-granular (every 3000 ticks by default), not tick-continuous.
⬜ Visual family-tree graph (currently an indented tree list); animated replay of historic intervals.

## Phase 6 — Public release 🟡
✅ Environment configuration, single-image Dockerfile + compose, CI workflow, production static
serving (verified locally), security fundamentals (ARCHITECTURE.md).
🟡 Docker image and compose **not built** (no Docker daemon in the development environment);
GitHub Actions workflow not yet run; PostgreSQL configured but untested.
⬜ Persistent/distributed rate limiting, bot mitigation, reverse proxy + TLS guide, observability,
mobile layouts, simulation reduced-motion mode, screen-reader alternative for the observatory,
legal review of consent text, data-retention policy.

## Known issues

- Rendering verified only with software WebGL (SwiftShader) in a headless browser; real-GPU frame
  rates on the target laptop are unmeasured.
- In-memory rate limits reset on restart and are per-process.
- `appear` messages are per connection; a viewer reconnecting re-downloads phenotypes (fine at 500,
  heavier at 5000).
- Checkpoint retention thins old periodic checkpoints, so very old history becomes coarse.
- The `/gallery` route is a development aid and is publicly reachable.

## Next steps (suggested order)

1. Run the benchmark and the replicated synthetic study on the target Windows laptop; record results.
2. Build and smoke-test the Docker image; run CI.
3. Run ≥ 10 replicates of a `random` synthetic chooser (negative control) and of two directional
   models; check B–C differences behave as expected.
4. Pilot human participation with a small group; review consent text.
5. Family-tree graph view; tick-level replay viewer between checkpoints.
