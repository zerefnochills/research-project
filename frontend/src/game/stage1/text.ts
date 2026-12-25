/**
 * Template narration for Stage 1. The narrator's language grows with the
 * lineage: level 0 is sensory fragments, level 1 plain sentences, level 2 full
 * prose with a little science. Templates are picked with a stateless hash, so
 * narration never disturbs the simulation's random stream.
 */
import { hash01 } from '../core/rng'
import type { Trait } from './traits'

type Lines = [string[], string[], string[]]
const T: Record<string, Lines> = {
  start: [
    ['…warm… …dark… …hungry…', '…drift… …taste… …food…'],
    ['You are a single cell in a warm, shallow sea. Eat, survive, divide.'],
    ['A single cell, alone in an ancient sea. Everything that follows begins with you.'],
  ],
  first_meal: [['…taste… good… more…'], ['Your first meal. Energy floods in.'], ['Your first meal: sugars and minerals, taken in through the membrane.']],
  divide: [
    ['…two… …again…', '…split… …more of us…'],
    ['You split in two. Generation {gen} begins.', 'A new generation: {gen}.'],
    ['Generation {gen}. Each division copies your genome, almost perfectly.'],
  ],
  choice: [
    ['…change… {title}…'],
    ['Your offspring are born with a change: {title}.'],
    ['A mutation takes hold in generation {gen}: {title}. Whether it helps depends on the world it meets.'],
  ],
  unexpected: [
    ['…something else changed…'],
    ['Not every change is chosen: {title} also appeared.'],
    ['A copying error you did not choose: {title}. Mutation is blind; selection decides what stays.'],
  ],
  death_continue: [
    ['…gone… …another of us…'],
    ['You {cause}. Life goes on in your kin: you are now generation {gen}.'],
    ['This body {cause}, but the lineage lives on. You continue as a descendant, generation {gen}.'],
  ],
  extinction: [
    ['…'],
    ['The last of your kind {cause}. Your lineage is extinct.'],
    ['The last of your lineage {cause}. Extinction is final, and it is the fate of almost every lineage that has ever lived.'],
  ],
  disaster_warn: [
    ['…something wrong… …water changing…'],
    ['Something is changing in the water.', 'The sea feels different. Something is coming.'],
    ['Signs of change: {name} is on its way.'],
  ],
  disaster_start: [
    ['…danger… …everywhere…'],
    ['{name}! The whole sea is changing.'],
    ['{name}. {what}'],
  ],
  disaster_end: [
    ['…calm… …still here…'],
    ['The {name} is over. {survived} of your kin made it through.'],
    ['The {name} has passed. {survived} of your kin survived it.'],
  ],
  mass_extinction: [
    ['…so many gone…'],
    ['Most living things in the sea have died.'],
    ['A mass extinction: more than half of all life is gone. The survivors will inherit an emptier world.'],
  ],
  branch: [
    ['…some of us… different…'],
    ['Some of your kin have changed so much they are a new species: the {name}.'],
    ['Your lineage branches: one group has drifted far enough to count as a new species, the {name}.'],
  ],
  rival_extinct: [
    ['…they are gone…'],
    ['The {name} have died out.'],
    ['The {name} are extinct. Their niche is open.'],
  ],
  first_kill: [['…ate… one of them…'], ['You swallowed another organism whole.'], ['Your first kill. Predation changes everything: now size and speed matter twice.']],
  poisoned: [['…sick… bad food…'], ['That one was poisonous!'], ['Poisoned: your prey carried toxins you cannot break down.']],
  generation: [['…many… many…'], ['Generation {n}.'], ['Generation {n}. Small changes add up.']],
  kin_100: [['…so many of us…'], ['A hundred of your kin are alive.'], ['A hundred of your kin are alive at once. Your lineage is thriving.']],
  immigrants: [['…new ones…'], ['Strangers drift in from beyond this pool.'], ['Microbes drift in from beyond the pool: a new species, the {name}.']],
  smart_rival: [['…they think…'], ['The {name} are growing brains too.'], ['Another lineage, the {name}, is evolving a nervous system of its own. You are not the only path.']],
  control: [['…this one…'], ['You are now one of the {name}.'], ['You continue as one of the {name}, generation {gen}.']],
}

/** a narrator line; `level` is the lineage's language level (0, 1, 2) */
export function narrate(key: string, level: number, vars: Record<string, string | number>, salt: number): string {
  const lines = T[key]
  if (!lines) return ''
  const pool = lines[Math.max(0, Math.min(2, level))]
  const tpl = pool[Math.floor(hash01(salt, key.length, level) * pool.length)]
  return tpl.replace(/\{(\w+)\}/g, (_, k) => String(vars[k] ?? ''))
}

// ------------------------------------------------------------------ disasters
export interface DisasterDef { kind: string; name: string; resist: Trait | null; duration: number; weight: number; what: string; science: string }
export const DISASTERS: DisasterDef[] = [
  { kind: 'heat', name: 'Heat wave', resist: 'heat', duration: 900, weight: 3, what: 'The water is heating up fast; only heat-hardy life will cope.', science: 'Heat unfolds proteins. Organisms that survive hot water make protective \u201cheat-shock\u201d proteins.' },
  { kind: 'ice', name: 'Ice age', resist: 'cold', duration: 1100, weight: 2, what: 'The sea is freezing. Cold slows every chemical reaction of life.', science: 'Earth has had several global ice ages; some may have nearly frozen the whole planet.' },
  { kind: 'toxic', name: 'Toxic bloom', resist: 'detox', duration: 900, weight: 2, what: 'Poison spreads through the water.', science: 'Algal blooms can release toxins and strip oxygen from water, killing almost everything nearby.' },
  { kind: 'drought', name: 'Nutrient drought', resist: 'chloro', duration: 1000, weight: 2, what: 'Food stops growing. Only those who make their own energy are safe.', science: 'When nutrients run out, organisms that photosynthesise keep producing energy from light alone.' },
  { kind: 'dark', name: 'Volcanic winter', resist: 'eyes', duration: 1000, weight: 2, what: 'Ash blots out the sun and the water cools.', science: 'Huge eruptions can darken the sky for years, cooling the planet and starving life that depends on light.' },
  { kind: 'meteor', name: 'Meteor impact', resist: null, duration: 1200, weight: 1, what: 'A meteor strikes. Everything near the impact is gone, and darkness follows.', science: 'An impact 66 million years ago ended the age of dinosaurs, and many smaller lineages with it.' },
]

// ------------------------------------------------------------------ unlocks: the interface grows with the organism
export interface UnlockDef { key: string; title: string; text: string; test: (t: Record<Trait, number>) => boolean }
export const UNLOCKS: UnlockDef[] = [
  { key: 'colour', title: 'Colour vision', text: 'The world is no longer grey.', test: (t) => t.eyes >= 2 },
  { key: 'sound', title: 'Hearing', text: 'You can feel vibrations: the sea has sound now.', test: (t) => t.mechano >= 1 },
  { key: 'threat', title: 'Danger sense', text: 'Arrows at the edge of your view point to nearby predators.', test: (t) => t.mechano >= 2 },
  { key: 'minimap', title: 'Sense of place', text: 'Your nerve net remembers where things are: a map appears.', test: (t) => t.nerves >= 1 },
  { key: 'rally', title: 'Calling your kin', text: 'Press R (or the Call button) to call nearby kin to you.', test: (t) => t.signal >= 1 },
  { key: 'guide', title: 'Field guide', text: 'You can tell species apart: the field guide is open.', test: (t) => t.nerves >= 2 },
  { key: 'language', title: 'Language', text: 'Thoughts become words. The narrator speaks fully now.', test: (t) => t.nerves >= 3 || t.signal >= 2 },
  { key: 'forecast', title: 'Foresight', text: 'Your brain reads the signs: disasters are announced earlier and by name.', test: (t) => t.nerves >= 3 },
  { key: 'planet', title: 'Beyond the pond', text: 'Your lineage is multicellular. You can now take it onto a whole planet: Stage 2.', test: (t) => t.body >= 2 },
  { key: 'sapience', title: 'A spark of thought', text: 'Your lineage has reached something like awareness, far earlier than life on Earth ever did.', test: (t) => t.nerves >= 5 },
]

export const FORM_NAMES = ['Single cell', 'Colony', 'Multicellular', 'Bilateral', 'Segmented', 'Limbed']

// ------------------------------------------------------------------ species names
const GENUS_A = ['Proto', 'Micro', 'Cyano', 'Lumi', 'Thermo', 'Chloro', 'Spino', 'Velo', 'Hydro', 'Myxo', 'Placo', 'Volvo', 'Archi', 'Plankto', 'Rhizo', 'Ceno']
const GENUS_B = ['cyta', 'zoa', 'phora', 'monas', 'bacter', 'coccus', 'della', 'lina', 'plasma', 'bia', 'sella', 'thrix']
const EPITHET: Record<Trait, string> = {
  size: 'magna', flagella: 'velox', cilia: 'ciliata', membrane: 'durus', spikes: 'spinosa', toxin: 'venenosa', mouth: 'vorax', chloro: 'viridis',
  eyes: 'oculata', mechano: 'sentiens', heat: 'thermophila', cold: 'cryophila', detox: 'tolerans', body: 'complexa', nerves: 'sapiens', signal: 'vocalis',
  fertility: 'fecunda', longevity: 'longaeva', glow: 'lucens',
}
export function speciesName(id: number, t: Record<Trait, number>): string {
  const h = hash01(id, 7), h2 = hash01(id, 13)
  let best: Trait = 'size', bv = -1
  for (const k of Object.keys(t) as Trait[]) {
    const v = t[k] * (k === 'size' ? 0.5 : 1) + hash01(id, k.length) * 0.3
    if (v > bv) { bv = v; best = k }
  }
  return `${GENUS_A[Math.floor(h * GENUS_A.length)]}${GENUS_B[Math.floor(h2 * GENUS_B.length)]} ${bv < 0.6 ? 'simplex' : EPITHET[best]}`
}
