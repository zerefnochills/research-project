/**
 * Stage 1 genetics: traits, what each level does, what it costs, and which
 * mutations are possible from a given genome. Every trait has an advantage and
 * a disadvantage; the big transitions (multicellularity, nervous systems) have
 * prerequisites, so lineages take different routes and most never reach a brain.
 */

export const TRAITS = [
  'size', 'flagella', 'cilia', 'membrane', 'spikes', 'toxin', 'mouth', 'chloro', 'eyes', 'mechano',
  'heat', 'cold', 'detox', 'body', 'nerves', 'signal', 'fertility', 'longevity', 'glow',
] as const
export type Trait = (typeof TRAITS)[number]

export interface Genome {
  t: Record<Trait, number>
  hue: number // body pigment, 0..1
  hue2: number // pattern pigment, 0..1
  pattern: number // 0 none, 1 spots, 2 stripes, 3 rings
}

export interface TraitDef {
  name: string
  max: number
  levels?: string[] // names per level (index = level)
  pro: string
  con: string
  /** can this genome gain one more level? */
  can?: (g: Genome) => boolean
  why?: string // what is required, in plain words
  science?: string // a short, accurate note shown the first time the trait appears
  colour: string // DNA viewer colour
}

const L = (g: Genome, t: Trait) => g.t[t]

export const DEF: Record<Trait, TraitDef> = {
  size: { name: 'Body size', max: 6, pro: 'Stores more energy and can swallow bigger prey.', con: 'Slower, and needs more food to stay alive.', colour: '#C98A5A',
    science: 'Bigger cells have less surface for their volume, so they absorb food more slowly per unit of body; size is always a trade-off.' },
  flagella: { name: 'Flagella', max: 3, levels: ['none', 'one whip', 'two whips', 'three whips'], pro: 'Swims faster.', con: 'Every stroke burns energy.', colour: '#4B5BD6',
    science: 'Flagella are whip-like motors. Bacteria spin theirs like propellers; cells like ours beat them like a tail.' },
  cilia: { name: 'Cilia', max: 2, pro: 'Turns sharply and sweeps food in from further away.', con: 'A small constant energy cost.', colour: '#6FA8DC' },
  membrane: { name: 'Tough membrane', max: 3, pro: 'Harder to swallow and resists poisons.', con: 'Heavier, so you swim slower.', colour: '#8A6A4F' },
  spikes: { name: 'Spikes', max: 2, pro: 'Attackers get hurt and often let go.', con: 'Costs energy to grow and carry.', colour: '#B83C10',
    can: (g) => L(g, 'membrane') >= 1, why: 'needs a tough membrane' },
  toxin: { name: 'Toxin glands', max: 2, pro: 'Whatever eats you is poisoned; smart predators learn to stay away.', con: 'Making poison is costly.', colour: '#8E44AD',
    science: 'Many real microbes and animals defend themselves chemically. Warning colours often evolve alongside poison.' },
  mouth: { name: 'Engulfing mouth', max: 3, levels: ['none', 'gullet', 'jaw-like gullet', 'hunter\u2019s maw'], pro: 'Lets you eat smaller organisms.', con: 'Costly to keep, and plants and algae digest less well.', colour: '#D6336C',
    science: 'Swallowing other cells (phagocytosis) is how predation began. It is also how mitochondria and chloroplasts first got inside cells.' },
  chloro: { name: 'Chloroplasts', max: 3, pro: 'Makes energy from sunlight, even while resting.', con: 'Slows you down; useless in the dark.', colour: '#4C9A2A',
    science: 'Chloroplasts descend from free-living bacteria that were swallowed and kept: one of evolution\u2019s great partnerships.' },
  eyes: { name: 'Eyes', max: 3, levels: ['blind', 'eyespot', 'colour vision', 'sharp eyes'], pro: 'See further. Level 2 brings colour, level 3 sees in the dark.', con: 'Eyes and the processing behind them cost energy.', colour: '#138A83',
    can: (g) => L(g, 'eyes') < 2 || L(g, 'nerves') >= 2, why: 'sharp eyes need ganglia (nerves 2)',
    science: 'The simplest eye is a light-sensitive spot. Eyes evolved independently many times, starting from patches like this.' },
  mechano: { name: 'Vibration sense', max: 2, levels: ['none', 'feels ripples', 'senses danger'], pro: 'Feel movement in the water: you can hear, and later sense threats behind you.', con: 'A small energy cost.', colour: '#2E86C1' },
  heat: { name: 'Heat shield', max: 2, pro: 'Survives hot water and heat waves.', con: 'Heat proteins cost energy.', colour: '#E67E22' },
  cold: { name: 'Antifreeze', max: 2, pro: 'Survives cold currents and ice ages.', con: 'A small energy cost.', colour: '#85C1E9' },
  detox: { name: 'Detox enzymes', max: 2, pro: 'Resists toxic water and poisoned prey.', con: 'A small energy cost.', colour: '#7DCEA0' },
  body: { name: 'Body plan', max: 5, levels: ['single cell', 'colony', 'multicellular', 'bilateral', 'segmented', 'limbed'],
    pro: 'A bigger, tougher body with new abilities.', con: 'Matures slowly and needs much more food.', colour: '#F2B705',
    can: (g) => [L(g, 'size') >= 1, L(g, 'size') >= 2, L(g, 'nerves') >= 1, L(g, 'nerves') >= 2, L(g, 'nerves') >= 2 && L(g, 'size') >= 4][L(g, 'body')] ?? false,
    why: 'colony needs size 1, multicellular size 2, bilateral a nerve net, segments ganglia, limbs ganglia and size 4',
    science: 'Multicellularity evolved at least 25 times. Cells that stayed stuck together after dividing could share work and grow large.' },
  nerves: { name: 'Nervous system', max: 5, levels: ['none', 'nerve net', 'ganglia', 'brain', 'complex brain', 'spark of thought'],
    pro: 'Smarter instincts, and your senses of the world (and this screen) expand.', con: 'Brains are the most expensive tissue there is.', colour: '#FF5A1F',
    can: (g) => [L(g, 'body') >= 2, L(g, 'body') >= 3, L(g, 'body') >= 3 && L(g, 'eyes') >= 1, L(g, 'body') >= 4 && L(g, 'signal') >= 1, L(g, 'body') >= 5 && L(g, 'signal') >= 2 && L(g, 'size') >= 4][L(g, 'nerves')] ?? false,
    why: 'a nerve net needs a multicellular body; a brain needs a bilateral body and eyes; more needs segments, signals and more',
    science: 'The first nervous systems were diffuse nets, like a jellyfish\u2019s. Brains appeared when bodies gained a front end.' },
  signal: { name: 'Signals', max: 2, levels: ['none', 'chemical calls', 'proto-language'], pro: 'Call your kin to you; later, something like language.', con: 'Signals can be overheard by predators.', colour: '#E0607E',
    can: (g) => (L(g, 'signal') === 0 ? L(g, 'nerves') >= 1 : L(g, 'nerves') >= 3), why: 'calls need a nerve net; language needs a brain' },
  fertility: { name: 'Fertility', max: 2, pro: 'More offspring each time you reproduce.', con: 'Each offspring starts with less energy.', colour: '#F7D777' },
  longevity: { name: 'Longevity', max: 2, pro: 'Lives longer.', con: 'Takes longer to mature.', colour: '#A39684' },
  glow: { name: 'Bioluminescence', max: 1, pro: 'Lights up the dark around you.', con: 'Predators can see you coming from far away.', colour: '#9FE0E6' },
}

export const emptyGenome = (): Genome => ({ t: Object.fromEntries(TRAITS.map((t) => [t, 0])) as Record<Trait, number>, hue: 0.5, hue2: 0.1, pattern: 0 })
export const cloneGenome = (g: Genome): Genome => ({ t: { ...g.t }, hue: g.hue, hue2: g.hue2, pattern: g.pattern })

export const levelName = (t: Trait, lv: number) => DEF[t].levels?.[lv] ?? `level ${lv}`
export const canGain = (g: Genome, t: Trait) => g.t[t] < DEF[t].max && (DEF[t].can ? DEF[t].can!(g) : true)
/** a level can be lost unless something else depends on it (keeps genomes consistent) */
export function canLose(g: Genome, t: Trait): boolean {
  if (g.t[t] <= 0) return false
  const h = cloneGenome(g)
  h.t[t]--
  // every trait must still satisfy the requirement for its current level
  for (const k of TRAITS) {
    if (!DEF[k].can || h.t[k] === 0) continue
    const probe = cloneGenome(h)
    probe.t[k]--
    if (!DEF[k].can!(probe)) return false
  }
  return true
}

export interface Mutation { trait: Trait; delta: 1 | -1 }
export const mutationKey = (m: Mutation) => `${m.trait}${m.delta > 0 ? '+' : '-'}`

export function possibleMutations(g: Genome): Mutation[] {
  const out: Mutation[] = []
  for (const t of TRAITS) {
    if (canGain(g, t)) out.push({ trait: t, delta: 1 })
    if (canLose(g, t)) out.push({ trait: t, delta: -1 })
  }
  return out
}

export function applyMutation(g: Genome, m: Mutation) {
  g.t[m.trait] = Math.max(0, Math.min(DEF[m.trait].max, g.t[m.trait] + m.delta))
}

export function describeMutation(g: Genome, m: Mutation) {
  const d = DEF[m.trait], lv = g.t[m.trait] + m.delta
  if (m.delta > 0) return { title: d.levels ? capital(levelName(m.trait, lv)) : `${d.name} ${lv}`, pro: d.pro, con: d.con, gain: true }
  return { title: `Lose ${d.levels ? levelName(m.trait, g.t[m.trait]) : d.name.toLowerCase()}`, pro: `Saves energy: ${lowerFirst(d.con)}`, con: `Gives up: ${lowerFirst(d.pro)}`, gain: false }
}
const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)
const lowerFirst = (s: string) => s.charAt(0).toLowerCase() + s.slice(1)

/** genetic distance used for speciation: trait levels plus pigment */
export function distance(a: Genome, b: Genome): number {
  let d = 0
  for (const t of TRAITS) d += Math.abs(a.t[t] - b.t[t])
  const dh = Math.abs(a.hue - b.hue)
  return d + Math.min(dh, 1 - dh) * 4 + (a.pattern !== b.pattern ? 0.5 : 0)
}

// ------------------------------------------------------------------ derived physiology
export const BODY_MULT = [1, 1.7, 2.6, 3.8, 5.2, 7]

export function stats(g: Genome) {
  const t = g.t
  const bm = BODY_MULT[t.body]
  const mass = (1 + 0.45 * t.size) * bm
  const radius = (3 + 1.1 * t.size) * Math.sqrt(bm) * 0.9
  const limbs = t.body >= 5 ? 0.6 : t.body >= 4 ? 0.25 : 0
  const maxSpeed = (0.55 + 0.42 * t.flagella + 0.12 * t.cilia + limbs) / (1 + 0.1 * t.size) * (1 - 0.07 * t.membrane) * (1 - 0.06 * t.chloro)
  const extras = t.flagella + t.cilia + t.spikes * 1.2 + t.toxin * 1.3 + t.eyes + t.mechano * 0.6 + t.heat * 0.6 + t.cold * 0.5 + t.detox * 0.5 + t.glow * 0.6 + t.signal * 0.5 + t.mouth * 0.9 + t.membrane * 0.4
  const upkeep = 0.012 * Math.pow(mass, 0.8) * (1 + 0.05 * extras + 0.11 * t.nerves * t.nerves)
  const sense = 34 + 34 * t.eyes + 16 * t.mechano + 8 * t.nerves + radius * 2
  return {
    mass, radius, maxSpeed,
    maxEnergy: 60 * mass,
    upkeep,
    sense,
    turn: 0.12 + 0.08 * t.cilia + 0.03 * t.nerves,
    reach: radius + 2 + 3 * t.cilia,
    lifespan: (1800 + 800 * t.longevity) * Math.pow(bm, 0.55),
    maturity: (220 + 120 * t.longevity) * Math.pow(bm, 0.45),
    plantDigest: 1 - 0.18 * t.mouth,
    photo: 0.006 * t.chloro,
    offspring: 1 + t.fertility,
    toughness: 1 + 0.25 * t.membrane + 0.3 * t.body,
  }
}
export type Stats = ReturnType<typeof stats>

/** can a eat b? predators need a mouth and must be clearly bigger than a well-armoured prey */
export function canEat(a: Genome, sa: Stats, _b: Genome, sb: Stats): boolean {
  if (a.t.mouth === 0) return false
  const power = sa.mass * (0.55 + 0.25 * a.t.mouth)
  return power > sb.mass * sb.toughness * 1.05
}

/** intelligence tier drives what the interface reveals */
export const intelligence = (g: Genome) => g.t.nerves
export const languageLevel = (g: Genome) => (g.t.nerves >= 3 || g.t.signal >= 2 ? 2 : g.t.nerves >= 1 ? 1 : 0)
