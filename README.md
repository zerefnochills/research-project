# EMB–001 — The Evolution of Beauty

**EMBER** · independent experimental technology research lab
*What evolves when beauty becomes a survival advantage?*

EMB–001 is an artificial-life research platform. Hundreds of autonomous organisms live in
a continuous toroidal ecosystem. Each has a heritable genome (physical, aesthetic and
behavioural genes, including the weights of a small neural controller). They perceive their
surroundings locally, move, eat, store energy, reproduce asexually with mutation, age and
die. Visitors can watch the ecosystem, inspect any organism and its ancestry, and take part
in a controlled experiment where the organism they find most visually appealing receives
extra energy. Beauty is never defined in code; it can only act through human choices and
the simulated resource economy.

> The project name is not final. `EMB–001` is the temporary identifier. All branding lives in
> [`config/brand.json`](config/brand.json); renaming the project means editing that file.

## Status (v0.4.0)

| Phase | State |
|---|---|
| 1 Genesis — engine, ecosystem, neural control, reproduction, mutation, death, live view, inspection, seeds, stats, tests | **done** |
| 2 Phenotype — genome-driven procedural appearance, LOD rendering, ornament costs | **done** |
| 3 Selection — participation chamber, synthetic preferences, allocation, anonymous logging, rate limits | **done** |
| 4 Research — universes A–F, headless replicates, statistics, comparisons, exports, withdrawal | **done** (first replicated synthetic run included) |
| 5 Archive — family trees, ancestral comparison, checkpoints, historic populations, replay verification, branching | **done** (core) |
| 6 Public release — deployment config, security fundamentals, accessibility | **partial** — see [ROADMAP.md](ROADMAP.md) |
| Extras — pixel theme, emergent species, life stages, **Life Story** game (`/story`, scripted and labelled, not research data) | **done** |
| **Evolve** game (`/evolve`): Stage 1 from a single cell, Stage 2 a living planet, Stage 3 one life; separate from research data — see [GAME.md](GAME.md) | **done** |

See [CHANGELOG.md](CHANGELOG.md) for what is implemented and tested, and the "Known
limitations" sections of [RESEARCH.md](RESEARCH.md) and [ROADMAP.md](ROADMAP.md).

## Quick start

Requirements: Python 3.11+, Node.js 20+ (22 recommended). No GPU, paid API or cloud service is needed.

### Windows 11 (PowerShell)

```powershell
git clone <this repository> emb-001
cd emb-001
py -3.11 -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -e ".[dev]"
cd frontend; npm install; cd ..
```

Run two terminals:

```powershell
# terminal 1 — API + simulations (http://127.0.0.1:8000)
.\.venv\Scripts\Activate.ps1
uvicorn emb_api.main:app --port 8000
```

```powershell
# terminal 2 — web app (http://127.0.0.1:5173)
cd frontend
npm run dev
```

### macOS / Linux

```bash
python3 -m venv .venv && source .venv/bin/activate
pip install -e ".[dev]"
(cd frontend && npm install)
uvicorn emb_api.main:app --port 8000
```

```bash
cd frontend && npm run dev
```

Open http://127.0.0.1:5173. The **Lab** page needs the admin token (`EMB_ADMIN_TOKEN`,
default `dev-admin-token` for local development only — always set your own).

The simulations run in the API process, independently of any browser. State is
checkpointed to `data/emb001.db` every 3000 ticks and on shutdown, and restored on restart.

### Docker

```bash
EMB_ADMIN_TOKEN=change-me docker compose up --build
```

Serves app + API on http://localhost:8000. **Not yet verified**: the development
environment used to write v0.1.0 had no Docker daemon. See ROADMAP.md.

## Commands

| Task | Command |
|---|---|
| Python tests (engine + API) | `pytest` |
| Frontend unit tests | `cd frontend && npm test` |
| Frontend type check | `cd frontend && npm run typecheck` |
| End-to-end tests (API + Vite running) | `cd frontend && npx playwright test --trace off` |
| Production build | `cd frontend && npm run build` (then set `EMB_STATIC_DIR=frontend/dist`) |
| Write a study config | `emb-sim init-config experiments/configs/my.yaml --model symmetry` |
| Run replicated headless experiment | `emb-sim run experiments/configs/beauty_synthetic_symmetry.yaml --out results/sym` |
| Re-analyse a results folder | `emb-sim analyze results/sym` |
| Engine benchmark | `emb-sim bench --sizes 100 500 1000 5000 --out docs/benchmarks/engine.json` |

Configuration is environment-based; see [`.env.example`](.env.example).

## Repository layout

```
config/brand.json        centralised branding (name, identifier, tagline, logo)
simulation/emb_sim/      NumPy engine: world, genome, brain, spatial grid, metrics,
                         archive events, experiments, preferences, statistics, CLI
backend/emb_api/         FastAPI: simulation hosts, persistence, WebSocket stream,
                         participation, research exports, admin API
frontend/                React + TypeScript + Vite + PixiJS + Tailwind + Zustand
experiments/configs/     experiment definitions (YAML)
tests/                   pytest suites (simulation, backend)
docs/decisions/          architecture decision records
docs/benchmarks/         measured performance
```

## Documentation

- [ARCHITECTURE.md](ARCHITECTURE.md) — system design, data flow, schema, API
- [SIMULATION.md](SIMULATION.md) — the mathematics of the ecosystem
- [GENETICS.md](GENETICS.md) — genes, bounds, mutation, inheritance, phenotype mapping
- [EXPERIMENTS.md](EXPERIMENTS.md) — experimental protocols and how to run them
- [RESEARCH.md](RESEARCH.md) — questions, hypotheses, statistics, ethics, limitations
- [DESIGN.md](DESIGN.md) — visual language and interface principles
- [GAME.md](GAME.md) — the Evolve game: rules, interface unlocks, architecture for later stages
- [ROADMAP.md](ROADMAP.md) · [CHANGELOG.md](CHANGELOG.md) · [CLAUDE.md](CLAUDE.md)
