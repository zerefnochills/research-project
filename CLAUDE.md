# CLAUDE.md — working on EMB–001

Read README.md, ARCHITECTURE.md and SIMULATION.md first.

## Non-negotiable rules (scientific integrity)

- Never fabricate results, hardcode milestones, design attractive or successful organisms, or
  respawn populations. Extinction is a valid outcome.
- Never encode a definition of beauty in the fitness function. Selection acts only through energy.
- Label synthetic preference output `synthetic:<model>` everywhere; never present it as human data.
- Keep runs deterministic: all randomness through the universe's PCG64 streams in a fixed order;
  metrics/analysis use local generators. If you change step order or draw sizes, update the
  checkpoint schema version and say so in CHANGELOG.md.
- Every new modelling assumption gets a config parameter and a line in SIMULATION.md.
- Don't describe organism behaviour as intention, emotion or consciousness.
- Don't invent a product name or logo; branding lives in `config/brand.json`.

## Commands

```bash
pip install -e ".[dev]" && pytest                       # engine + API (~40 s)
cd frontend && npm install && npm test && npm run typecheck
uvicorn emb_api.main:app --port 8000                     # API + simulations
cd frontend && npm run dev                               # UI on :5173 (proxies /api, /ws)
cd frontend && npx playwright test --trace off           # needs both servers
emb-sim bench --sizes 100 500 1000 5000
```

## Where things live

- Engine step: `simulation/emb_sim/world.py::World.step`
- Genes: `simulation/emb_sim/genome.py::GENES` (regenerate the GENETICS.md table if changed)
- Phenotype → pixel sprite: `frontend/src/lib/pixelSprite.ts` (shared by all renderers)
- Species census: `simulation/emb_sim/species.py` (a measurement; must stay RNG-free)
- Life Story game: `frontend/src/story/` (scripted, client-only; keep it labelled and apart from research data)
- Evolve game: `frontend/src/game/` (core, stage1, stage2, stage3; see GAME.md; deterministic JSON state, keep it apart from research data)
- API: `backend/emb_api/main.py` (public), `admin.py` (token), `participation.py` (trials)
- Tests that guard integrity: `tests/simulation/test_world.py`, `test_experiment.py`, `tests/backend/test_api.py`

## Conventions

Python: NumPy vectorised, no per-organism Python loops in the tick except record creation.
TypeScript: strict, no `any` in new code. UI: follow DESIGN.md tokens (the paper-and-ink pixel palette); no colours outside it.
Copy: plain language for the public (DESIGN.md “Writing for everyone”); new technical words get a
`<Term>` and a glossary entry; new pages get a tour in `src/lib/tours.ts`.
Commit messages end with the attribution lines given by the environment.
