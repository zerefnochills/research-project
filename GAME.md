# Evolve (game)

`/evolve` is a **game**, clearly labelled as one and kept apart from the research simulation (no
server calls, no shared data, its own engine). It is Stage 1 of a planned three-stage game.

## Stage 1: from a single cell

The player starts as one microscopic cell, with three identical sisters, in a sea of seven
procedurally generated species.

- **Control.** WASD/arrows or click/hold to steer; with no input the cell follows the same instincts
  as every other organism (eat, flee, avoid harm), so time can be accelerated.
- **Survival.** Energy comes from food (algae in sunlit water, minerals at vents, remains of the
  dead), from light (chloroplasts) or from prey (a mouth, if you are bigger than the prey and its
  armour). Upkeep grows with body size and with every trait carried. Heat, cold and toxic water
  drain energy unless resisted. Age ends every life.
- **Reproduction and evolution.** With enough energy and age the player divides (Space) and picks
  one of three offered mutations, or none. Every mutation has an advantage and a cost
  (`game/stage1/traits.ts`); big transitions have prerequisites (colony → multicellular →
  bilateral → segmented → limbed; nerve net → ganglia → brain → complex brain → a spark of
  thought). Blind mutations still happen. Everyone else reproduces automatically with random
  mutation, so other species evolve independently, including toward intelligence.
- **Speciation.** A newborn whose genome is far enough from its species' founder genome founds a
  new species (procedurally named). The player's lineage can branch; the player can take control
  of any living kin ("Become this one" / "Become one").
- **Death and extinction.** When the player's body dies, control passes to the nearest relative.
  When no kin are left, the lineage is extinct and a personalised recap is shown.
- **Disasters.** Heat waves, ice ages, toxic blooms, nutrient droughts, volcanic winters and
  meteor impacts arrive at random, are announced (earlier once foresight evolves) and can cause
  mass extinctions. Refuges exist (cold currents in a heat wave, vents in an ice age, vent
  minerals in a drought). After a disaster the game reports whether a resisting trait, and the
  generation in which you chose it, made a measurable difference.
- **The interface evolves with the organism.** The game starts in greyscale with a small field of
  view and fragmentary narration. Eyes bring colour; a vibration sense brings sound and then
  danger arrows; nerves bring a map, a field guide, full language and disaster foresight; signals
  let you call your kin (`UNLOCKS` in `game/stage1/text.ts`).
- **Tools.** DNA viewer (a turning helix; every gene with level, pros, cons, origin and a science
  note), ancestry (your line of forms and the tree of life), evolutionary timeline, generation
  counter, milestones with short real-biology notes, pause, 1–8× speed, rewind, alternate
  timelines, downloadable/loadable save files and an autosave.
- **Narration** is template-based in three language levels (fragments → sentences → prose),
  selected with a stateless hash so it never disturbs the simulation. Cinematic pixel-block
  transitions mark the start, new body plans and minds, mass extinctions and extinction.

Evolution is unpredictable by design: nothing pushes a lineage toward intelligence or humanity.
Most lineages stay small, many go extinct, and a spark of thought needs a long chain of costly
prerequisites.

## Stage 2: a living planet

Unlocked in Stage 1 when the lineage becomes multicellular (its traits carry over as a `Legacy`),
or started fresh from the intro with a simple ancestor. Time runs from 540 million years ago to
250 million years into a hypothetical future, one million years per step.

- **The planet** (`game/stage2/planet.ts`): a 48 × 24 tile map wrapping east–west, built from
  drifting tectonic plates. Temperature comes from latitude, height and the global climate;
  moisture from distance to the sea and latitude; biomes and plant productivity follow. Land is bare
  rock until plants colonise it. A turning pixel globe shows the same world.
- **Species, not individuals** (`game/stage2/world.ts`): every species has a density on every tile.
  Densities grow toward a capacity set by food (light for producers, plants for grazers, prey for
  hunters), suitability (habitat, temperature tolerance, oxygen), competition (weaker between
  species that differ in body and habits) and predation, then spread to suitable neighbours.
- **Speciation and your choices:** a species splits when part of its range is isolated (or, rarely,
  within a range). Other lineages adapt blindly; when your lineage splits you choose one of three
  adaptations for the new species (shells or backbones, fins, legs, hands, wings, warm blood, fur,
  armour, poison, senses, brains, social life…), each with a benefit, a cost and prerequisites
  (`game/stage2/traits.ts`). A brain that reaches sapience needs a long chain: a backbone, eyes, warm
  blood or hands, group life, cooperative societies.
- **Shaping the planet** costs influence, which slowly returns: warm or cool the climate, raise or
  lower the seas, speed up continental drift, add oxygen, trigger great eruptions or an asteroid,
  nurture a species, or spur a split of your own species.
- **Catastrophes:** asteroid impacts, great eruptions, ice ages and oxygen crashes strike at random
  (never in the first 80 million years) and can cause mass extinctions; the game notes real
  examples.
- **The interface grows with your most advanced species:** colour (colour vision), sound (hearing),
  climate records (a complex brain), glimpsing the future (a large brain), full narration (a very
  large brain or cooperative societies).
- **Parallel worlds:** split the planet into three copies that differ only in chance and run them
  side by side; keep one (the others become alternate timelines). **Glimpse the future** runs a
  hypothetical copy 50 million years ahead without changing your planet.
- **Explore:** the tree of life; each species' anatomy, how it evolved (its chain of ancestors and
  the adaptation that created each), and a first-person scene of its home seen through its senses
  (blind species sense only what is near; simple eyes see grey; colour vision sees colour; hearing
  reports hunters).
- **Endings:** if your lineage dies out, or the far future arrives, a personalised recap tells the
  planetary story; a sapient lineage writes a Stage 3 legacy into the save file.

## Architecture (built for Stages 2 and 3)

```
src/game/core/     stage-independent
  rng.ts           serialisable PCG-style generator (one uint32) + stateless hash
  timeline.ts      snapshots, rewind, alternate timelines (any JSON-serialisable state)
  save.ts          save-file format { format, version, stage, state, timelines, legacy }
  stage.ts         stage registry and the Legacy a stage hands to the next
  audio.ts         synthesised sound cues (WebAudio, no files)
src/game/stage1/   cells to creatures
  traits.ts        genetics, trade-offs, prerequisites, physiology
  world.ts         deterministic simulation and player actions
  text.ts          narration templates, disasters, unlocks, species names
  sprite.ts        genome → pixel sprite
  render.ts        world, fog of senses, minimap
  recap.ts         personalised recap and Legacy
src/game/stage2/   a living planet: planet.ts, traits.ts, world.ts, text.ts, sprite.ts, render.ts, recap.ts
src/components/evolve/   portraits, panels, screens, transitions (planet/: Stage 2 parts)
src/pages/Evolve.tsx     Stage 1 loop, input, camera, HUD; hosts Stage 2
src/pages/EvolvePlanet.tsx  Stage 2 screen
```

The whole Stage 1 state is plain JSON (random state included), so a snapshot is a string, a
rewind is `JSON.parse`, and the same seed and inputs always give the same history
(`world.test.ts`). A new stage adds `src/game/<stage>/` with the same shape, registers itself in
`STAGES`, accepts a `Legacy` (already written into Stage 1 save files when the lineage reaches a
spark of thought or ends), and reuses timelines, saves, narration, transitions and audio.

## Tests

`src/game/stage2/world.test.ts`: determinism, rewind, parallel-world divergence, glimpses leave the
planet untouched, allowed adaptations only, tools, oxygen from land plants, legacy mapping,
extinction recap, density encoding, Stage 2 saves.
`src/game/stage1/world.test.ts`: determinism, rewind reproducibility, branching, death handover,
extinction and recap, taking control, disaster resistance, speciation, unlocks, independent
evolution, prerequisites and trade-offs, timelines, save files, narration templates.
`e2e/app.spec.ts` (Evolve game): playing and dividing, colour unlock, rewind into an alternate
timeline, save download and load, extinction recap; Stage 2: adaptation choice, parallel worlds,
save and load, moving on from Stage 1.
