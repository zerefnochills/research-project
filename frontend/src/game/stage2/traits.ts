/**
 * Stage 2 genetics: macro-traits of whole species (body plans, habitats, diets,
 * senses, minds). Adaptations change one trait; each has an advantage, a cost
 * and prerequisites, so clades follow different paths and most never reach
 * intelligence.
 */

export const PTRAITS = [
  'realm', 'size', 'diet', 'skeleton', 'limbs', 'wings', 'warm', 'coat', 'heat', 'armor', 'toxin', 'eyes', 'hearing', 'brain', 'social', 'fecundity',
] as const
export type PTrait = (typeof PTRAITS)[number]
export type PTraits = Record<PTrait, number>

export interface PTraitDef { name: string; max: number; levels?: string[]; colour: string; science?: string }
export const PDEF: Record<PTrait, PTraitDef> = {
  realm: { name: 'Habitat', max: 3, levels: ['sea', 'shore and shallows', 'land', 'air'], colour: '#4C9BD6', science: 'Life stayed in water for billions of years. Plants and arthropods reached land first; vertebrates followed about 375 million years ago.' },
  size: { name: 'Body size', max: 6, levels: ['tiny', 'small', 'modest', 'medium', 'large', 'huge', 'gigantic'], colour: '#C98A5A' },
  diet: { name: 'Diet', max: 3, levels: ['makes its own food', 'grazer', 'omnivore', 'hunter'], colour: '#4C9A2A' },
  skeleton: { name: 'Skeleton', max: 2, levels: ['soft body', 'shell or exoskeleton', 'backbone'], colour: '#A39684', science: 'Hard parts appear suddenly in the fossil record about 540 million years ago, in the Cambrian explosion.' },
  limbs: { name: 'Limbs', max: 3, levels: ['none', 'fins', 'legs', 'legs and grasping hands'], colour: '#8A6A4F', science: 'Legs grew out of lobed fins. Fish such as Tiktaalik had wrist-like bones before any animal walked on land.' },
  wings: { name: 'Wings', max: 1, levels: ['none', 'wings'], colour: '#9FE0E6', science: 'Flight evolved at least four times: in insects, pterosaurs, birds and bats.' },
  warm: { name: 'Warm blood', max: 1, levels: ['cold-blooded', 'warm-blooded'], colour: '#E67E22', science: 'Warm-blooded animals stay active in the cold, but they need up to ten times more food than cold-blooded ones of the same size.' },
  coat: { name: 'Fur or feathers', max: 2, levels: ['bare', 'thin coat', 'thick coat'], colour: '#D9B26A' },
  heat: { name: 'Heat tolerance', max: 2, colour: '#D6336C' },
  armor: { name: 'Armour', max: 2, levels: ['none', 'plates', 'heavy armour'], colour: '#6A6157' },
  toxin: { name: 'Venom or poison', max: 2, colour: '#8E44AD' },
  eyes: { name: 'Eyes', max: 3, levels: ['none', 'simple eyes', 'colour vision', 'keen eyes'], colour: '#138A83' },
  hearing: { name: 'Hearing', max: 2, levels: ['none', 'feels vibration', 'keen hearing'], colour: '#2E86C1' },
  brain: { name: 'Brain', max: 6, levels: ['nerve cords', 'simple brain', 'complex brain', 'large brain', 'very large brain', 'reflective mind', 'sapient'], colour: '#FF5A1F', science: 'Large brains evolved independently in vertebrates, octopuses and others. Only one lineage on Earth has built cities, so far.' },
  social: { name: 'Social life', max: 2, levels: ['solitary', 'groups', 'cooperative societies'], colour: '#E0607E' },
  fecundity: { name: 'Offspring', max: 2, levels: ['few, cared for', 'many', 'very many'], colour: '#F7D777' },
}

export interface Adaptation { trait: PTrait; to: number }

/** can traits `t` take adaptation `a`? returns null when allowed, else the reason */
export function blocked(t: PTraits, a: Adaptation): string | null {
  const v = t[a.trait], to = a.to
  if (to === v || to < 0 || to > PDEF[a.trait].max) return 'no change'
  const producer = t.diet === 0
  const up = to > v
  switch (a.trait) {
    case 'diet':
      if (producer || to === 0) return 'producers and consumers do not swap'
      return Math.abs(to - v) === 1 ? null : 'diets change one step at a time'
    case 'skeleton':
      if (producer) return 'plants have no skeleton'
      return v === 0 ? null : 'a body plan, once set, does not change'
    case 'realm':
      if (Math.abs(to - v) !== 1) return 'habitats change one step at a time'
      if (!up) return null
      if (producer) return to === 3 ? 'plants cannot fly' : to === 2 && t.size < 1 ? 'land plants need stems (size 1)' : null
      if (to === 1) return t.limbs >= 1 || t.skeleton === 1 ? null : 'needs fins or a shell'
      if (to === 2) return t.limbs >= 2 || (t.skeleton === 1 && t.limbs >= 1) ? null : 'needs legs (or jointed fins and a shell)'
      return t.wings ? null : 'needs wings'
    case 'limbs':
      if (producer) return 'plants have no limbs'
      if (!up) return t.realm >= 2 && to < 2 && t.wings === 0 ? 'land animals need legs' : null
      if (to !== v + 1) return 'one step at a time'
      if (to === 1) return t.skeleton >= 1 ? null : 'needs a skeleton'
      if (to === 2) return null
      return t.brain >= 2 && t.skeleton === 2 ? null : 'hands need a backbone and a complex brain'
    case 'wings':
      if (producer) return 'plants cannot fly'
      return up ? (t.limbs >= 2 && t.size <= 3 ? null : 'needs legs and a body no bigger than medium') : t.realm === 3 ? 'flyers need their wings' : null
    case 'warm': return producer ? 'plants are not warm-blooded' : up ? (t.skeleton === 2 && t.realm >= 1 ? null : 'needs a backbone and air-breathing') : t.coat ? 'lose the coat first' : null
    case 'coat': return producer ? 'plants have no coat' : up ? (t.warm ? null : 'needs warm blood') : null
    case 'size':
      if (Math.abs(to - v) !== 1) return 'one step at a time'
      if (up && to >= 4 && t.skeleton === 0 && !producer) return 'big bodies need a skeleton'
      if (up && t.wings && to > 3) return 'flyers must stay light'
      return null
    case 'eyes': return producer ? 'plants have no eyes' : Math.abs(to - v) !== 1 ? 'one step at a time' : up && to === 3 && t.brain < 2 ? 'keen eyes need a complex brain' : null
    case 'hearing': return producer ? 'plants cannot hear' : Math.abs(to - v) !== 1 ? 'one step at a time' : null
    case 'brain': {
      if (producer) return 'plants have no brain'
      if (Math.abs(to - v) !== 1) return 'one step at a time'
      if (!up) return null
      const need = [null, t.skeleton >= 1 ? null : 'needs a skeleton', t.eyes >= 1 ? null : 'needs eyes', t.skeleton === 2 ? null : 'needs a backbone',
        t.warm || t.limbs === 3 ? null : 'needs warm blood or hands', t.social >= 1 && t.limbs === 3 ? null : 'needs hands and group life',
        t.social === 2 && t.limbs === 3 && t.realm >= 1 ? null : 'needs cooperative societies, hands and air']
      return need[to] ?? null
    }
    case 'social': return producer ? 'plants are not social' : Math.abs(to - v) !== 1 ? 'one step at a time' : up && t.brain < to + 1 ? `needs a ${PDEF.brain.levels![to + 1]}` : null
    default: return Math.abs(to - v) === 1 ? null : 'one step at a time'
  }
}

export function adaptations(t: PTraits): Adaptation[] {
  const out: Adaptation[] = []
  for (const k of PTRAITS) {
    const v = t[k]
    for (const to of k === 'skeleton' ? [1, 2] : [v + 1, v - 1]) {
      const a = { trait: k, to }
      if (!blocked(t, a)) out.push(a)
    }
  }
  return out
}

const PRO: Partial<Record<PTrait, string>> = {
  realm: 'Opens a new world to spread into, with less competition at first.', size: 'Harder to eat and can eat bigger prey.', skeleton: 'A body that can grow big and carry limbs.',
  limbs: 'New ways of moving: new places to live.', wings: 'Crosses seas and mountains; escapes most predators.', warm: 'Stays active in the cold.', coat: 'Shrugs off cold and ice ages.',
  heat: 'Survives hot climates and warming.', armor: 'Predators struggle to eat it.', toxin: 'Predators learn to leave it alone.', eyes: 'Finds food and spots danger.', hearing: 'Hears danger coming.',
  brain: 'Smarter behaviour; a step on the long road to thought.', social: 'Groups defend, share and learn.', fecundity: 'Bounces back fast after losses.',
}
const CON: Partial<Record<PTrait, string>> = {
  realm: 'Its old home slowly becomes a place it is not suited to.', size: 'Fewer individuals, slow to recover; first to die in catastrophes.', skeleton: 'A one-way choice: shells and backbones lead to very different futures.',
  limbs: 'Costly to build.', wings: 'Must stay light.', warm: 'Needs far more food.', coat: 'Overheats in hot climates.', heat: 'Copes worse with cold.', armor: 'Slow and heavy.',
  toxin: 'Costly to make.', eyes: 'Costly tissue.', hearing: 'A small cost.', brain: 'Brains are hungry and slow to grow.', social: 'Diseases and quarrels spread in groups.', fecundity: 'Each young gets less care; more die young.',
}

export function describeAdaptation(t: PTraits, a: Adaptation) {
  const d = PDEF[a.trait], up = a.to > t[a.trait]
  const lv = d.levels?.[a.to]
  if (a.trait === 'diet') return { title: `Become a ${lv}`, pro: a.to === 3 ? 'Eats other animals: rich food.' : a.to === 2 ? 'Eats almost anything.' : 'Plenty of plant food.', con: a.to === 3 ? 'Depends on prey numbers.' : 'Competes with many others.' }
  if (up) return { title: lv ? cap(lv) : `More ${d.name.toLowerCase()}`, pro: PRO[a.trait] ?? '', con: CON[a.trait] ?? '' }
  return { title: `Lose ${d.levels ? d.levels[t[a.trait]] : d.name.toLowerCase()}`, pro: `Saves energy. ${CON[a.trait] ?? ''}`.trim(), con: `Gives up: ${(PRO[a.trait] ?? '').toLowerCase()}` }
}
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

/** ecology derived from traits */
export function ecology(t: PTraits) {
  const producer = t.diet === 0
  return {
    producer,
    growth: (producer ? 0.55 : 0.4) * (1 + 0.35 * t.fecundity) / (1 + 0.22 * t.size) * (t.warm ? 1.1 : 1),
    hotWidth: 7 + 6 * t.heat - 3 * t.coat,
    coldWidth: 7 + 5 * t.coat + 7 * t.warm,
    oxygenNeed: 0.45 + 0.05 * t.size + 0.04 * t.brain + 0.08 * t.warm,
    disperse: 0.08 + 0.04 * t.limbs + (t.wings ? 0.12 : 0) + 0.02 * t.eyes,
    defence: 0.25 * t.armor + 0.3 * t.toxin + 0.1 * t.size + (t.wings ? 0.25 : 0) + 0.05 * t.hearing,
    attack: t.diet === 3 ? 0.35 + 0.06 * t.size + 0.05 * t.eyes + 0.05 * t.brain + 0.04 * t.social : t.diet === 2 ? 0.15 : 0,
    upkeep: 1 + 0.12 * t.brain + (t.warm ? 0.45 : 0) + 0.05 * (t.armor + t.toxin + t.eyes),
  }
}

export const smartness = (t: PTraits) => t.brain
export const isSapient = (t: PTraits) => t.brain >= 6
export function formName(t: PTraits): string {
  if (t.diet === 0) return t.realm >= 2 ? (t.size >= 4 ? 'Trees' : t.size >= 2 ? 'Shrubs' : 'Mosses') : t.size >= 2 ? 'Seaweeds' : 'Algae'
  if (t.wings) return t.skeleton === 2 ? (t.coat ? 'Feathered flyers' : 'Winged reptiles') : 'Winged insects'
  if (t.skeleton === 1) return t.realm >= 2 ? 'Land arthropods' : 'Shelled sea creatures'
  if (t.skeleton === 0) return t.size >= 2 ? 'Jellies and worms' : 'Soft-bodied crawlers'
  if (t.limbs <= 1) return t.realm >= 1 ? 'Lobe-finned fish' : 'Fish'
  if (t.limbs === 3) return t.brain >= 5 ? 'Thinking primates' : 'Grasping climbers'
  if (t.warm) return t.coat ? 'Mammal-like beasts' : 'Warm-blooded reptiles'
  return t.realm === 1 ? 'Amphibians' : 'Reptiles'
}
