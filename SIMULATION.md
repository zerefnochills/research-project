# Simulation

All quantities are in world units (u), ticks (t) and energy units (E). Default values are in
`simulation/emb_sim/config.py` and are **modelling assumptions**, not measured biology. Every
value is configurable per experiment and exported with every result.

## World

- Continuous torus of `width × height` (default 1600 × 1000). Displacements use the shortest
  periodic image: `d = b − a − size · round((b − a)/size)`.
- Fixed timestep `dt = 1` tick. The server runs 30 ticks/s by default; headless runs go as fast
  as the CPU allows. Rendering is fully decoupled from simulation.

## Food

- `n_patches` patch centres are placed uniformly at world creation (optionally random-walking
  with `patch_drift`).
- Each tick `k ~ Poisson(regen_per_tick)` items are spawned: with probability
  `background_fraction` uniformly, otherwise `centre + N(0, patch_sigma²)` around a random patch.
- Items carry `food_energy` E. Spawning stops at `max_food` items (carrying capacity).
- The ledger records energy created, eaten, absorbed and wasted (eaten beyond storage capacity).

## Tick order

1. food regeneration
2. perception (local only)
3. neural control
4. physics, then feeding
5. external allocations (human selection or matched control)
6. energy costs
7. death (starvation if `E ≤ 0`, senescence if `age ≥ lifespan`)
8. reproduction

Random draws come from one PCG64 stream per universe in a fixed order. Candidate sampling for
selection trials uses a separate stream, so showing candidates never perturbs ecology.

## Perception (inputs, all bounded)

For organism *i* with heading θ and vision radius *v*, using a uniform spatial grid (cell size ≥ the
largest radius queried, 3×3 neighbourhood):

| input | definition |
|---|---|
| `food_dir_sin`, `food_dir_cos` | sin/cos of the bearing to the nearest food within *v*, relative to θ (0, 0 if none) |
| `food_proximity` | `1 − d/v` for that item, else 0 |
| `food_density_left/right` | `tanh(n/4)` of visible items with `sin(bearing) > 0` / `≤ 0` |
| `neighbour_density` | `tanh(n/4)` of other organisms within *v* |
| `energy_fraction` | `E / E_max` |
| `speed_fraction` | `speed / max_speed` |
| `age_fraction` | `age / lifespan` |
| `prev_thrust`, `prev_turn` | previous outputs (simple recurrence) |

The first six (external) inputs are multiplied by the `sensory_sensitivity` gene. Organisms have no
access to global food positions, population statistics or future events.

## Controller

`h = tanh(W1·x + b1)` (8 hidden units), `o = tanh(W2·h + b2)` with outputs
`thrust`, `turn`, `rest` ∈ [−1, 1]. All weights are genes, initialised `N(0, 1/√fan_in)`.
No food-seeking behaviour is programmed; any such behaviour must arise from selection on weights.

## Physics

```
resting   = rest > 0
thrust'   = (thrust + 1)/2 · (not resting)
turn'     = s · turn'_prev + (1 − s) · turn          s = movement_smoothness
heading  += turn' · turn_rate
speed     = clip((speed + acceleration · thrust') · (1 − drag), 0, max_speed)
drag      = 0.08 + c_app · appendage_count · appendage_length   (second term only if ornament costs on)
position += speed · (cos heading, sin heading)       (mod world size)
```

## Feeding

An organism eats every item within `size · eat_radius_factor`. An item touched by several
organisms goes to one of them, chosen by a random permutation (no ordering advantage).
Absorbed energy is capped at `E_max − E`; the excess is recorded as waste.

## Energy

```
E_next = E + food_absorbed + allocated_absorbed
           − (basal + capacity + movement + sensory + ornament) / metabolic_efficiency
           − reproduction_overhead − transfer_to_offspring   (parent only, on birth)

basal     = 0.020 · size^0.75 · (0.7 if resting else 1)
capacity  = 0.00025 · E_max
movement  = 0.0030 · size · speed²
sensory   = 0.012 · (vision/50)² · sensory_sensitivity
ornament  = 0.020·ornament_size + 0.020·glow_intensity + 0.015·bioluminescence
            + 0.010·saturation·pattern_complexity                 (0 in cost-free universes)
```

Hue, symmetry, elongation, radial symmetry and pattern type are never penalised. Ornament
costs are a stated hypothesis (light emission, large structures and complex pigment need
upkeep) and can be switched off entirely (`aesthetic_costs.enabled = false`, universes D/E).

Conservation is tested every tick (`tests/simulation/test_world.py`):
`ΣE(t+1) = ΣE(t) + absorbed food + absorbed allocation − costs − reproduction overhead − energy of the dying`.

## Reproduction

When `age ≥ maturity_age` and `E ≥ reproduction_threshold · E_max`:

- child energy `= offspring_energy_fraction · E_parent`, moved from parent to child;
- overhead `= reproduction_overhead · metabolic_efficiency` is lost (efficient metabolism is
  assumed costly to build — the trade-off that keeps efficiency from being free);
- child genome = mutated copy (see GENETICS.md); placed uniformly within `spawn_offset`;
- parent id, founder lineage, generation depth and birth tick are recorded separately.

Births are blocked (and counted in the ledger as `births_blocked_capacity`) only if the
memory-safeguard `capacity` (default 6000 slots) is full. With defaults the population stays
near 400–650, far below it. Populations are never stabilised or respawned; extinction is final.

## Archive events

Evaluated every `metrics_interval` (25) ticks from measured values (`emb_sim/archive.py`):

| event | trigger |
|---|---|
| first birth / first death / extinction | first occurrence; population = 0 |
| population collapse | population < 50% of its running peak (peak ≥ 40) |
| population recovery | after a collapse, population ≥ 90% of the pre-collapse peak (reports recovery time) |
| generation depth | max generation reaches 5, 10, 25, 50, 100, … |
| founder lineage loss | ≤ 50% and ≤ 10% of founder lineages survive |
| lineage dominance | one founder lineage > 50% of the population |
| lineage fixation | every living organism descends from one founder |
| trait shift | population mean moves another 1.0 initial SD from its initial mean |
| hue convergence | circular mean resultant length R crosses 0.3 / 0.5 / 0.7 / 0.9 |
| withdrawal / environmental change | researcher action, logged with parameters |

## Metrics

Recorded every 25 ticks (`emb_sim/metrics.py`). Highlights:

- population, births, deaths by cause, mean age at death, birth/death rate per capita-tick
- food absorbed per capita-tick, distance per capita-tick, foraging efficiency (food / distance)
- per gene: mean and SD; circular genes: circular mean and resultant length R
- genetic diversity: mean pairwise normalised trait distance (circular genes use arc distance) on
  a ≤160-organism subsample drawn with a tick-seeded local generator (never the simulation stream)
- morphological diversity (aesthetic genes only), neural diversity (RMS weight distance)
- founder lineages alive, Shannon entropy, effective number `exp(H)`, dominant lineage share
- allocations received, mutations per birth, maximum and mean generation depth
- species alive and the biggest species' share (see Species)
- clumping: Clark–Evans ratio on the torus, mean nearest-neighbour distance (≤160 sampled
  organisms, local generator) divided by its expectation `0.5/sqrt(density)` under random
  scatter. 1 = random, < 1 = clumped, > 1 = evenly spaced. Food patches alone produce clumping;
  the metric does not by itself show social behaviour.

## Species (a measurement)

`emb_sim/species.py`, parameters in `SpeciesConfig`. Consumes no randomness and changes no
dynamic state (`test_species_census_is_a_pure_measurement`).

- A newborn inherits its parent's species label.
- Every `species.interval` ticks (default 250) a census runs. Each species has a centroid in
  normalised trait space (all 31 physical, aesthetic and behavioural genes; brain weights
  excluded; hue genes use the short arc and the circular mean). A member farther than
  `species.threshold` (default 0.15 mean absolute normalised distance) from its centroid is an
  outlier.
- Outliers of one species are grouped by leader clustering (lowest id leads). A group of at least
  `species.min_new_size` (default 3) becomes a new daughter species and a `speciation` event is
  recorded; smaller groups stay put. Centroids are then reset to their members' mean; a species
  with no members is marked extinct.
- At tick 0 the founders are clustered by the same rule with no minimum size.

The threshold was chosen so that random founders start as roughly a hundred clusters (most die
out as lineages are lost) and genuine divergence occasionally produces new ones; it is a
reporting choice, not a biological species concept (organisms reproduce asexually, so there is no
interbreeding test). Names shown in the UI are deterministic made-up labels from the species id.

## Display classifications

`ObservationConfig` (no effect on dynamics). Life stage reported with each organism's appearance:
*young* while `age < organisms.maturity_age` (it cannot reproduce: an engine rule), *elder* when
`age > observation.elder_fraction × lifespan` (default 0.8; purely a label, nothing changes in
the engine at that age), otherwise *adult*.

## Determinism and replay

A universe is a deterministic function of (config, seed sequences, software version, ordered
external allocations). Checkpoints store all living state, food, RNG states, ledger, detector
state, pending allocations, per-organism species labels and the species registry (compressed
NumPy archive + JSON, no pickle; schema 2). The Lab can replay
any interval between two checkpoints, re-applying recorded allocations, and compare SHA-256 state
hashes (`POST /api/admin/replay-verify`; covered by `tests/backend/test_api.py`).
