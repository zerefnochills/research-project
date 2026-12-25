# Changelog

## 0.7.1 — 2026-12-25

### Changed (Evolve balance, from scripted playtests; see GAME.md “Balance and playtesting”)
- Stage 1: gentler start (less initial food, first disaster after 3–5 min, staggered founders,
  cilia head start), player divides from 35% energy and past the population cap, fission for
  single cells and colonies, control passes to the closest relative by genes, a “new form” card
  in every offer.
- Stage 2: populations relocate after an adaptation (moving onto land now works), plants colonise
  land more readily, fewer splits as your lineage grows, a “frontier” card in every offer.
- Stage 3: a savings-based money model with debt and pensions, event cooldowns, quiet years,
  fewer children by default, causes of death that reflect health, more small moments.

### Added
- `npm run playtest`: balance harnesses for all three stages (`src/game/balance/`).

## 0.7.0 — 2026-12-25

### Added
- **Evolve Stage 3: one life.** Conception and genes, pregnancy week by week with developmental
  science and a heartbeat, birth, and a year-by-year life with age-appropriate actions and a library
  of life events and decisions (school, friends, love, work, money, health, family, ageing),
  personality, emotions, relationships, careers, legacy, death, rewind into alternate lives, saves,
  and a recap that links decisions to their consequences and tells the whole saga from Stage 1.
  Reached from a sapient Stage 2 lineage, or started fresh. See GAME.md.
- The interface grows with the person: babble and icons as a baby, words at 2, journal at 6.

## 0.6.0 — 2026-12-25

### Added
- **Evolve Stage 2: a living planet.** Species spread over a drifting, climate-driven pixel planet
  from 540 million years ago into a hypothetical future: food webs, competition, predation,
  dispersal, speciation by isolation, adaptation choices for your lineage (with prerequisites up to
  sapience), planet tools that cost influence, random catastrophes and mass extinctions, an
  interface that unlocks with your lineage's abilities, parallel worlds, a hypothetical future
  glimpse, a first-person senses view, anatomy and ancestry per species, climate records, rewind and
  alternate timelines, saves, recap and a Stage 3 legacy. Reached from Stage 1 once your lineage is
  multicellular, or started fresh. See GAME.md.
- Timelines can fork with a given state (used to keep a parallel world).

## 0.5.0 — 2026-12-25

Research engine unchanged (checkpoint schema 2).

### Added
- **Evolve** (`/evolve`), Stage 1 of a separate, clearly labelled game: play as a single cell and
  evolve through generations. Player movement, eating, predation, division with a choice of three
  mutations (each with an advantage and a cost), blind mutation, prerequisites for big
  transitions (multicellularity, body plans, nervous systems), independently evolving species,
  procedural speciation and names, taking control of kin, random disasters with refuges and mass
  extinctions, measured consequences of choices, extinction.
- An interface that grows with the organism: greyscale until colour vision, sound with a vibration
  sense, danger arrows, map, field guide, full narration, disaster foresight, calling kin.
- DNA viewer, ancestry (line of forms and tree of life), evolutionary timeline, milestones with
  real-biology notes, pause, 1–8× speed, rewind, alternate timelines, downloadable and loadable
  save files, autosave, template narration in three language levels, pixel-block cinematic
  transitions, personalised recap.
- Stage-independent game core (`src/game/core/`) and a `Legacy` hand-off for Stages 2 and 3.
  See GAME.md.

## 0.4.0 — 2026-12-25

**Checkpoint schema 2** (adds per-organism `species` and the species registry). Schema-1
checkpoints are refused. Step order and random draws are unchanged: the species census uses no
randomness, so trajectories match 0.3.0 for the same seed.

### Added
- Emergent species (`emb_sim/species.py`, `SpeciesConfig`): inherited labels split by a periodic
  census when a group drifts beyond a trait-distance threshold; `speciation` events;
  `species_count`, `dominant_species_share` metrics; `/api/universes/{key}/species`.
- `clumping` metric (Clark–Evans aggregation ratio).
- Appearance messages carry `species`, `birth_tick`, `lifespan`, `maturity_age` and
  `elder_fraction`, so the UI can show real life stages.
- Pixel-art organisms (`lib/pixelSprite.ts`): six body plans derived from genes, young/adult/elder
  sprites, walk cycle. Used by the observatory, specimen canvases and history snapshots.
- Observatory species panel; species name and life stage on the creature card.
- **Life Story** (`/story`, `src/story/`): a separate, clearly labelled pixel life-simulation game
  with a side-on world (sky, day and night, sea, land, underground) and scripted eras from cells
  to villages. Seeded, client-only, never stored or mixed with research data.
- Glossary: species, life stage. Tours: Life Story, species step in Watch live.

### Changed
- Whole site restyled as a light “paper and ink” pixel theme: Pixelify Sans and VT323, square
  corners, 2 px ink outlines with hard drop shadows, EMBER orange as the single strong accent,
  earthy supporting colours (teal, sun, leaf), light sea-glass world views. See DESIGN.md.
- The project code (EMB–001) is no longer shown on the site; `brand.json → projectId` is `null`.
  The navigation uses an ink-coloured copy of the official mark.
- `lib/canvasDraw.ts` removed (replaced by pixel sprites); `lib/specimen.ts` is kept for its
  tests and pulse timing.

## 0.3.0 — 2026-12-21

Engine unchanged; checkpoint schema 1.

### Added
- Landing page rebuilt as a story: hero with live counts, five scroll-driven “how it works” steps
  illustrated with real creatures from the public world, a practice pick (records nothing), the
  experiment explained with live creatures from worlds A, B and C, destinations, and an FAQ.
- Guided tours for every public page (`src/lib/tours.ts`), offered on first visit, restartable
  from Help.
- Help drawer on every page: tour, how-it-works link, motion toggle, searchable glossary.
- Glossary of 25 terms and `<Term>` tooltips wherever a technical word appears.
- Observatory: “What has happened” feed of milestones in plain words, friendlier statistics, map
  legend, creature card with an energy bar, connection status.
- Chamber: three-step explanation, separate practice and research choices, “Energy given”
  confirmation, a strip of your picks, clearer mode badge.
- History, Research and creature profile pages rewritten in plain language; milestones translated
  by `plainEvent` with the measured text kept underneath.

### Changed
- Navigation: Watch live, Choose, History, Research, Help. Labels are sentence case in Geist;
  buttons are pill-shaped.

### Fixed
- Organism inspection could report “no mutations” when the parent was still alive and its record
  was not yet saved. The live parent genome is now used, and the API returns `null` (never `[]`)
  when the parent genome is unavailable.

### Verified
- pytest 38 passed; Vitest 13; Playwright 11 (new: tour, glossary tooltip, landing story).

## 0.2.0 — 2026-12-21

Checkpoint schema unchanged (1); engine and step order unchanged.

### Added
- Official EMBER logo (supplied artwork, unmodified source in `brand/`), favicon and touch icon.
- Archive: tick-level replay of recorded intervals (`/ws/replay/…`) with play/pause, speed and
  seek; on reaching the next checkpoint the replayed state hash is compared with the stored one.
- Inspector: family-tree graph (ancestors + up to 8 generations of descendants, lifespans on a time
  axis, coloured by each organism's own primary colour) replacing the indented list.
- Reduced-motion mode (OS preference or in-app toggle) and mobile layouts (menu navigation,
  collapsible Observatory panels, pinch zoom).

### Changed
- `/gallery` is excluded from production builds.
- Live-stream frame encoding moved to module functions (`host.encode_frame`, `host.appearance`) so
  the replay stream shares it.

### Verified
- pytest 37 passed (new: replay reproduces a recorded interval including a human allocation and
  verifies the hash after forward play and after a backward seek); Vitest 11; Playwright 8.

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
- Dockerfile, compose file, CI workflow, documentation set.

### Verified
- pytest 35 passed; Vitest 9 passed; TypeScript clean; Playwright 5 passed (software WebGL).
- Benchmark (4 vCPU cloud Xeon, not the target laptop): 100 org 1.20 ms/tick, 500 3.99,
  1000 6.55, 5000 32.23. See docs/benchmarks/.
- Synthetic `symmetry` study, 3 replicates × 6000 ticks: no detectable B − C difference in body
  symmetry (+0.021, CI −0.090 to +0.124). Synthetic, underpowered, pipeline validation only.

### Not verified
- Docker build, PostgreSQL, GitHub Actions run, performance on the target Windows laptop.
