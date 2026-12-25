/** Stage 2 narration (template-based, two language levels), events, unlocks and names. */
import { hash01 } from '../core/rng'
import type { PTraits } from './traits'

type Lines = [string[], string[]]
const T: Record<string, Lines> = {
  start: [['A whole planet. Your kind is small, soft and few, in one warm sea.'], ['A young planet turns beneath a brighter sun. Your lineage is a handful of soft creatures in one shallow sea; everything else is still unwritten.']],
  split: [['Your kind has split. A new species begins in {region}.'], ['In {region}, a population of the {parent} has drifted apart. It will become something new. How will it adapt?']],
  adapted: [['The {name}: {title}.'], ['The {name} are born: {title}. Time will tell whether it was the right bet.']],
  npc_split: [['A new species appears: the {name}.'], ['Elsewhere, the {name} branch off from the {parent}.']],
  extinct_mine: [['The {name} are gone.'], ['The {name} have died out. Their branch of your tree ends here.']],
  extinct_other: [['The {name} are gone.'], ['The {name} are extinct, leaving their world to others.']],
  clade_extinct: [['Your whole lineage is gone.'], ['The last of your lineage is gone. The planet turns on without it, as it has for every lineage before.']],
  first_land: [['Life on land! The {name} walk out of the water.'], ['The {name} are the first of {who} to live on dry land. A whole empty continent waits.']],
  first_plants: [['Green covers the land.'], ['Plants have reached the land. Soil will form, oxygen will rise, and animals will follow.']],
  first_flight: [['Something flies: the {name}.'], ['The {name} take to the air. Seas and mountains no longer stop them.']],
  intelligence_other: [['The {name} are getting clever.'], ['The {name}, another lineage entirely, are evolving large brains. Intelligence is not yours alone.']],
  sapience: [['Your kind thinks.'], ['The {name} have become a reflective, cooperative species. Something new is starting. Stage 3 will continue from here.']],
  mass_extinction: [['So many species are gone.'], ['A mass extinction: {lost} species gone in a geological moment. Survivors will inherit a strange, empty world.']],
  present: [['The present day.'], ['You have reached the present day. From here on, the future is hypothetical.']],
  end: [['The far future.'], ['The far future: the Sun grows hotter and the oceans begin to boil away. The story of life on this planet is coming to an end.']],
  tool: [['{text}'], ['{text}']],
}
export function narrate(key: string, level: number, vars: Record<string, string | number>, salt: number) {
  const pool = T[key]?.[Math.max(0, Math.min(1, level))]
  if (!pool) return ''
  return pool[Math.floor(hash01(salt, key.length) * pool.length)].replace(/\{(\w+)\}/g, (_, k) => String(vars[k] ?? ''))
}

export interface EventDef { kind: string; name: string; duration: number; text: string; science: string }
export const EVENTS: Record<string, EventDef> = {
  asteroid: { kind: 'asteroid', name: 'Asteroid impact', duration: 8, text: 'An asteroid strikes. The impact zone is erased, and dust darkens the sky for years.', science: 'The Chicxulub impact 66 million years ago ended the non-bird dinosaurs; small animals that could hide and eat little survived.' },
  volcanism: { kind: 'volcanism', name: 'Great eruptions', duration: 14, text: 'Vast lava fields pour out. Carbon dioxide warms the world and the oceans lose their oxygen.', science: 'The Siberian Traps eruptions 252 million years ago drove the worst extinction ever: around 90% of sea species died.' },
  iceage: { kind: 'iceage', name: 'Ice age', duration: 25, text: 'Ice spreads from the poles. Seas fall and cold creeps toward the equator.', science: 'Ice ages lock up water in ice sheets, lowering seas and joining islands and continents with land bridges.' },
  anoxia: { kind: 'anoxia', name: 'Oxygen crash', duration: 12, text: 'Oxygen falls in air and sea. Large, active animals struggle to breathe.', science: 'Low-oxygen episodes repeatedly struck the oceans; big, active animals are hit hardest.' },
}

export interface UnlockDef2 { key: string; title: string; text: string; test: (best: PTraits) => boolean }
/** the interface grows with the most advanced species in your lineage */
export const UNLOCKS2: UnlockDef2[] = [
  { key: 'colour', title: 'Colour', text: 'Your lineage sees in colour, and so does the map.', test: (t) => t.eyes >= 2 },
  { key: 'sound', title: 'Hearing', text: 'Your lineage can hear: the planet has sound.', test: (t) => t.hearing >= 1 },
  { key: 'climate', title: 'Climate records', text: 'A complex brain notices the seasons: climate charts are open.', test: (t) => t.brain >= 2 },
  { key: 'foresight', title: 'Foresight', text: 'A large brain imagines what comes next: you can glimpse the future.', test: (t) => t.brain >= 3 },
  { key: 'language', title: 'Language', text: 'Cooperative minds share stories. The narrator speaks fully now.', test: (t) => t.brain >= 4 || t.social >= 2 },
  { key: 'sapience', title: 'Thought', text: 'A species of your lineage has become sapient. Stage 3 will continue from here.', test: (t) => t.brain >= 6 },
]

const G1 = ['Arch', 'Cten', 'Pter', 'Ichth', 'Therm', 'Bront', 'Cryo', 'Ver', 'Dendr', 'Lith', 'Aqu', 'Hyl', 'Ornith', 'Sauro', 'Mega', 'Pal']
const G2 = ['aspis', 'odon', 'ops', 'erpeton', 'onyx', 'urus', 'ella', 'ax', 'ites', 'ophis', 'avis', 'therium', 'ura', 'caris', 'odus', 'oma']
export function speciesName2(id: number, t: PTraits): string {
  const g = `${G1[Math.floor(hash01(id, 3) * G1.length)]}${t.diet === 0 ? 'phyta' : G2[Math.floor(hash01(id, 5) * G2.length)]}`
  const ep = t.diet === 0 ? (t.realm >= 2 ? (t.size >= 4 ? 'arborea' : 'terrestris') : 'marina')
    : t.wings ? 'volans' : t.brain >= 4 ? 'sapiens' : t.diet === 3 ? (t.size >= 4 ? 'rex' : 'rapax') : t.armor >= 2 ? 'loricata' : t.toxin ? 'venenata' : t.coat ? 'villosa' : t.realm >= 2 ? 'ambulans' : t.realm === 1 ? 'litoralis' : 'pelagica'
  return `${g} ${ep}`
}
