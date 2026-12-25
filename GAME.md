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
src/components/evolve/   portraits, panels, screens, transitions
src/pages/Evolve.tsx     loop, input, camera, HUD
```

The whole Stage 1 state is plain JSON (random state included), so a snapshot is a string, a
rewind is `JSON.parse`, and the same seed and inputs always give the same history
(`world.test.ts`). A new stage adds `src/game/<stage>/` with the same shape, registers itself in
`STAGES`, accepts a `Legacy` (already written into Stage 1 save files when the lineage reaches a
spark of thought or ends), and reuses timelines, saves, narration, transitions and audio.

## Tests

`src/game/stage1/world.test.ts`: determinism, rewind reproducibility, branching, death handover,
extinction and recap, taking control, disaster resistance, speciation, unlocks, independent
evolution, prerequisites and trade-offs, timelines, save files, narration templates.
`e2e/app.spec.ts` (Evolve game): playing and dividing, colour unlock, rewind into an alternate
timeline, save download and load, extinction recap.
