# Architecture

```
┌──────────────────────── browser ────────────────────────┐
│ React pages · Zustand UI state                           │
│ PixiJS WorldRenderer (observatory)   Canvas2D specimens  │
│        ▲ binary frames + JSON (WS)      ▲ REST (JSON/CSV) │
└────────┼────────────────────────────────┼────────────────┘
         │                                │
┌────────┴──────────── FastAPI (emb_api) ─┴────────────────┐
│ Manager ── SimulationHost threads (one per experiment)    │
│              └── Experiment ── World × N  (emb_sim)       │
│ Participation (trials, consent, rate limits)              │
│ Store: writer thread → SQLAlchemy → SQLite / PostgreSQL   │
└───────────────────────────────────────────────────────────┘
         emb_sim CLI (headless, separate process) → results/
```

## Packages

| package | responsibility | key modules |
|---|---|---|
| `simulation/emb_sim` | pure engine, no I/O besides checkpoint bytes and CLI | `world.py`, `genome.py`, `brain.py`, `spatial.py`, `metrics.py`, `archive.py`, `experiment.py`, `preference.py`, `stats.py`, `cli.py` |
| `backend/emb_api` | serving, persistence, participation | `main.py`, `host.py`, `manager.py`, `store.py`, `participation.py`, `queries.py`, `admin.py`, `db.py`, `settings.py` |
| `frontend/src` | UI and rendering | `lib/specimen.ts` (geometry), `lib/pixiWorld.ts`, `lib/canvasDraw.ts`, `lib/stream.ts`, `pages/*` |

The engine is independent of the server and of rendering; the same `Experiment` class runs in a
real-time host and in the headless CLI. Performance-critical pieces (`spatial.py`, the step
function) are isolated so they can move to Rust/WASM if benchmarks justify it (they currently do not).

## Engine data model

Structure-of-arrays with fixed-capacity slots (`alive` mask). Positions, energy, genome matrix,
controller state, per-organism statistics and a 256-sample energy-history ring buffer are NumPy
arrays. All per-tick work is vectorised: neighbour queries generate (query, target) pairs from a
uniform grid; inference is a batched `einsum`. Python loops only run per birth/death for records.

## Hosts and threads

- `SimulationHost` runs an `Experiment` in a daemon thread at `tps × speed` with a fixed timestep;
  it falls back to "as fast as possible" without backlog if it cannot keep up.
- Every 5 ticks it drains births, deaths, metrics, events and allocations into `Store`'s queue;
  every `EMB_CHECKPOINT_INTERVAL` ticks (and on shutdown) it checkpoints every universe plus a host
  meta-checkpoint (tick, trial counter, preference RNG states, universe specs, config).
- On startup `Manager.restore` loads the latest consistent host checkpoint and deletes database
  rows produced after it (organisms born later, metrics, events, allocations), so a crash never
  duplicates history. Human trial rows are kept: they are the human record.
- Default hosts: `sandbox` (one universe `S`) and `research` (universes A–E, human allocation).
  The Lab can add `lab` hosts from any `ExperimentConfig`.

## WebSocket stream — `/ws/universe/{host}.{universe}`

Messages, at `EMB_SNAPSHOT_HZ` (12 Hz):

1. `{"type":"hello"}` once;
2. `{"type":"appear","organisms":[phenotype…]}` for ids this connection has not seen;
3. binary frame (little-endian):

| offset | type | content |
|---|---|---|
| 0 | u32 | magic `0x31424D45` ("EMB1") |
| 4 | u32 | tick |
| 8 | u32 | n organisms |
| 12 | u32 | n food |
| 16, 20 | f32 | world width, height |
| 24 | u32 × n | organism ids |
| … | f32 × 5n | x, y, heading, speed fraction, energy fraction |
| … | f32 × 2·nf | food x, y |

4. `{"type":"metrics","row":{…}}` whenever a new metrics row exists.

~24 B per organism → ~13 KB per frame at 500 organisms. The client interpolates between the two
latest frames (toroidal-aware), one frame behind real time.


## Replay stream — `/ws/replay/{host}.{universe}?tick=T`

Tick-level replay of recorded history (`backend/emb_api/replay.py`). The server restores the
checkpoint at or before `T` into a private `World`, re-queues the external allocations recorded for
the interval, and steps the engine; frames use the same `appear` + binary format as the live stream.
The interval ends at the next checkpoint (or the live tick, capped at `EMB_REPLAY_MAX_TICKS`).

- server → client: `{"type":"hello","start","end","verifiable"}`, then frames and
  `{"type":"replay","tick","playing","speed","verified"}` whenever these change. `verified` becomes
  `true`/`false` when the replay reaches a checkpoint tick and its state hash is compared with the
  stored one.
- client → server: `{"cmd":"play"|"pause"}`, `{"cmd":"speed","value":1–50}` (ticks per frame),
  `{"cmd":"seek","tick":t}`. Backward seeks restore the nearest in-memory keyframe (every 250 ticks).
- Limits: at most `EMB_MAX_REPLAYS` concurrent replays (close code 4429 beyond that); idle replays
  close after 10 minutes. Replays never touch the live simulation or the database.

## Rendering

- `lib/specimen.ts` turns a phenotype into geometry (single source of truth).
- Observatory (PixiJS/WebGL): far zoom — tinted dots; mid — one texture per organism generated
  once from its geometry; near (zoom ≥ 2.6) — live geometry redrawn each frame for the 48 nearest
  organisms. Glow uses a shared additive radial texture. The camera wraps around the torus.
- Specimen views (chamber, inspector, archive) use Canvas2D from the same geometry.

## Database schema (`backend/emb_api/db.py`)

| table | key | contents |
|---|---|---|
| `universes` | key `host.name` | label, allocation mode, cost condition, context, parent/fork tick, config JSON |
| `organisms` | (universe, id) | parent, founder, generation, birth tick, mutation count, genome (float64 blob); on death: tick, cause, age, offspring, food & allocated energy, distance, times selected, energy history |
| `metrics` | (universe, tick) | metrics row JSON |
| `events` | id | universe, tick, kind, title, detail, data |
| `checkpoints` | id | universe (or host for meta), tick, label, state hash, blob. Retention: latest 24 periodic per universe, then every 10th |
| `allocations` | id | every external allocation: universe, tick applied, organism, amount, absorbed, applied, source, trial id |
| `participant_sessions` | sha256(token) | consent version, research consent flag, random group 0–3 |
| `trials` | id | context, source, universe, session, ticks, candidates (display order), genome & phenotype snapshots, selection, decision ms, energy, status |

SQLite (WAL) in development; the schema uses only portable types (JSON, LargeBinary) and the
`postgres` extra installs a driver. PostgreSQL is configured but **not yet tested**.

## HTTP API

Public:

| method & path | purpose |
|---|---|
| `GET /api/health`, `/api/brand`, `/api/genes` | metadata |
| `GET /api/universes` | hosts and universes |
| `GET /api/universes/{key}/state` | tick, population, ledger, latest metrics |
| `GET /api/universes/{key}/metrics?since=&every=&fields=` | time series |
| `GET /api/universes/{key}/events?limit=` | archive events |
| `GET /api/universes/{key}/living?sort=generation|age|offspring` | living organisms |
| `GET /api/universes/{key}/organisms/{id}` | full inspection (genome, phenotype, brain weights and live activations, mutations vs parent, children, selection history, energy history) |
| `GET …/organisms/{id}/ancestors?depth=`, `…/descendants?depth=&limit=` | lineage |
| `GET /api/universes/{key}/history`, `/history/{tick}` | checkpoint index; reconstructed population |
| `POST /api/universes/{key}/control` | pause/resume/speed — sandbox only, only if `EMB_PUBLIC_SANDBOX_CONTROL` |
| `POST /api/participation/session` | `{research_consent}` → bearer token |
| `POST /api/participation/trials` | `{context: research|sandbox}` → 4 candidate phenotypes (no ids or fitness data) |
| `POST /api/participation/trials/{id}/decision` | `{slot|null, decision_ms}` |
| `POST /api/participation/withdraw` | withdraw research consent |
| `GET /api/research/overview`, `/api/research/runs` | live study summary; replicated run results |
| `GET /api/research/export/{metrics|events|trials|allocations|organisms|universes}.{csv|json}` | datasets |

Admin (`X-Admin-Token` header): `/api/admin/hosts` (list/create/delete), `…/control`,
`…/checkpoint`, `…/checkpoints`, `…/restore`, `…/withdrawal`, `/universes/{key}/environment`,
`/replay-verify`, `/jobs` (headless subprocess runs), `/default-config`, `/presets`.
Interactive OpenAPI docs: http://127.0.0.1:8000/docs.

## Security fundamentals

- Admin routes require a constant-time-compared token; the Lab UI keeps it in `sessionStorage`.
- Participation tokens are random 256-bit values; only their SHA-256 is stored.
- Rate limits (in memory): sessions per IP hash per hour, trials per session per hour; minimum
  observation time and trial expiry enforced server-side; one decision per trial.
- IP addresses are never written to the database.
- Checkpoints are loaded with `allow_pickle=False`.
- Not yet done for public deployment: persistent/distributed rate limiting, CSRF review for
  cookie-based auth (current auth is header-based), TLS termination (reverse proxy), bot detection.
