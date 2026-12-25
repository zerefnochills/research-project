/**
 * Stage 2 simulation: species (not individuals) spread over a living planet.
 * Each species has a density on every tile; densities grow, compete, prey on
 * each other and spread, driven by climate, geography and food webs. Species
 * split when populations drift apart; the player chooses how daughter species of
 * their lineage adapt, and shapes the planet with costly tools.
 * The state is plain JSON (densities as base64 bytes), so it can be rewound,
 * branched into parallel worlds and saved.
 */
import type { Legacy } from '../core/stage'
import { chance, hash01, makeRng, pickWeighted, range, rint, rnd, type RngState } from '../core/rng'
import { EVENTS, UNLOCKS2, narrate, speciesName2 } from './text'
import { B, MH, MW, NT, components, computeTiles, driftPlates, latOf, makePlates, neighbours, regionName, type Climate, type Plate, type Tiles } from './planet'
import { PDEF, PTRAITS, adaptations, blocked, describeAdaptation, ecology, formName, type Adaptation, type PTraits } from './traits'

export const STATE2_VERSION = 1
export const START_MYR = -540
export const END_MYR = 250
const MAX_SPECIES = 34 // other lineages stop splitting here; yours may reach HARD_MAX
const HARD_MAX = 46
const EXTINCT_BELOW = 0.15

export interface PSpecies {
  id: number; name: string; clade: number; parent: number | null; born: number; extinct: number | null
  t: PTraits; t0: number; hue: number; pop: string; total: number; peak: number; via: string
}
export interface Event2 { kind: string; start: number; end: number; x: number; y: number }
export interface Log2 { epoch: number; kind: 'story' | 'milestone' | 'event' | 'choice' | 'species' | 'unlock' | 'tool' | 'era'; title: string; text: string; science?: string; key?: string }
export interface Choice2 { epoch: number; species: number; title: string; trait: string; to: number }
export interface Pending { parent: number; child: number; region: string; offers: Adaptation[] }

export interface S2 {
  version: number; stage: 'planet'; seed: number; epoch: number; rng: RngState
  originStory?: string[] // the Stage 1 story this planet started from
  plates: Plate[]; climate: Climate; base: { sea: number; co2: number }
  species: PSpecies[]; nextSpecies: number; clade: number; origin: string
  influence: number; pending: Pending | null; events: Event2[]; boosts: { species: number; until: number }[]; driftUntil: number
  log: Log2[]; choices: Choice2[]; milestones: string[]; unlocked: string[]
  history: { epoch: number; temp: number; sea: number; o2: number; species: number; mine: number }[]
  stats: { peakMine: number; mineEver: number; massExtinctions: number; survived: string[]; tools: Record<string, number> }
  over: { epoch: number; cause: string } | null
  parallel?: number // which parallel copy this is (for display)
}

export const myr = (s: S2) => START_MYR + s.epoch
export const fmtMyr = (m: number) => (m < 0 ? `${-m} million years ago` : m === 0 ? 'the present day' : `${m} million years from now`)

// ------------------------------------------------------------------ density encoding
const decodeCache = new Map<string, Float32Array>()
export function decode(pop: string): Float32Array {
  const hit = decodeCache.get(pop)
  if (hit) return hit
  const bin = atob(pop), a = new Float32Array(NT)
  for (let i = 0; i < NT; i++) a[i] = bin.charCodeAt(i) / 255
  if (decodeCache.size > 400) decodeCache.clear()
  decodeCache.set(pop, a)
  return a
}
export function encode(a: Float32Array): string {
  let s = ''
  for (let i = 0; i < NT; i++) s += String.fromCharCode(Math.max(0, Math.min(255, Math.round(a[i] * 255))))
  return btoa(s)
}

// tiles are derived; cached per (plates, climate) state
let tileKey = '', tileCache: Tiles | null = null
export function tiles(s: S2): Tiles {
  const key = `${s.seed}|${s.epoch}|${s.parallel ?? 0}|${s.climate.sea.toFixed(3)}|${s.climate.temp.toFixed(2)}|${s.climate.o2.toFixed(2)}|${s.plates.map((p) => p.x.toFixed(2) + p.y.toFixed(2)).join()}`
  if (key !== tileKey || !tileCache) { tileCache = computeTiles(s.plates, s.climate, s.seed); tileKey = key }
  return tileCache
}

// ------------------------------------------------------------------ helpers
export const alive = (s: S2) => s.species.filter((x) => x.extinct === null)
export const mine = (s: S2) => alive(s).filter((x) => x.clade === s.clade)
export const speciesById = (s: S2, id: number) => s.species.find((x) => x.id === id)
const level = (s: S2) => (s.unlocked.includes('language') ? 1 : 0)
export function say(s: S2, kind: Log2['kind'], title: string, text: string, extra: Partial<Log2> = {}) {
  s.log.push({ epoch: s.epoch, kind, title, text, ...extra })
  if (s.log.length > 300) s.log.splice(0, s.log.length - 300)
}
function milestone(s: S2, key: string, title: string, text: string, science?: string, era = false) {
  if (s.milestones.includes(key)) return
  s.milestones.push(key)
  say(s, era ? 'era' : 'milestone', title, text, { key, science })
}
/** the most advanced traits found anywhere in the player's lineage */
export function bestTraits(s: S2): PTraits {
  const out = Object.fromEntries(PTRAITS.map((k) => [k, 0])) as PTraits
  for (const sp of mine(s)) for (const k of PTRAITS) out[k] = Math.max(out[k], sp.t[k])
  return out
}

/** how well a species can live on a tile (0..1) */
export function suitability(s: S2, sp: PSpecies, i: number, t: Tiles): number {
  const tr = sp.t, eco = ecology(tr)
  const land = t.land[i] === 1
  let m: number
  if (eco.producer) m = tr.realm === 0 ? (land ? 0 : t.shallow[i] ? 1 : 0.35) : tr.realm === 1 ? (t.shallow[i] || t.coast[i] ? 0.9 : 0) : land ? 1 : 0
  else if (tr.realm === 0) m = land ? 0 : t.shallow[i] ? 1 : 0.6
  else if (tr.realm === 1) m = t.shallow[i] || t.coast[i] ? 1 : land ? 0.25 : 0
  else m = land ? 1 : 0
  if (m === 0) return 0
  const b = t.biome[i]
  if ((b === B.ICE || b === B.SEAICE) && tr.coat < 2 && !(eco.producer === false && tr.warm && tr.coat)) m *= 0.15
  const d = t.temp[i] - sp.t0
  const w = d > 0 ? eco.hotWidth : eco.coldWidth
  const fit = Math.exp(-((d / Math.max(3, w)) ** 2))
  const o2 = s.climate.o2 >= eco.oxygenNeed ? 1 : Math.max(0, 1 - (eco.oxygenNeed - s.climate.o2) * 4)
  return m * fit * o2
}

// ------------------------------------------------------------------ creation
function blankTraits(): PTraits { return Object.fromEntries(PTRAITS.map((k) => [k, 0])) as PTraits }

/** map a Stage 1 legacy onto Stage 2 traits */
export function traitsFromLegacy(l: Legacy | null): PTraits {
  const t = blankTraits()
  if (!l) { t.diet = 1; t.size = 1; return t }
  const g = l.traits
  t.size = Math.min(3, Math.max(0, Math.floor((g.size ?? 0) / 2)))
  t.diet = (g.chloro ?? 0) >= 2 && !(g.mouth ?? 0) ? 0 : (g.mouth ?? 0) >= 2 ? 3 : (g.mouth ?? 0) === 1 ? 2 : 1
  if (t.diet !== 0) {
    t.skeleton = (g.body ?? 0) >= 4 ? 1 : 0
    t.limbs = (g.body ?? 0) >= 5 ? 1 : 0
    t.eyes = Math.min(2, g.eyes ?? 0)
    t.hearing = Math.min(1, g.mechano ?? 0)
    t.brain = Math.min(2, Math.floor((g.nerves ?? 0) / 2))
    t.armor = Math.min(1, Math.max(g.membrane ?? 0, g.spikes ?? 0) >= 2 ? 1 : 0)
    t.toxin = Math.min(1, g.toxin ?? 0)
    t.social = (g.signal ?? 0) >= 1 && t.brain >= 1 ? 1 : 0
  }
  t.heat = Math.min(2, g.heat ?? 0)
  t.fecundity = Math.min(2, g.fertility ?? 0)
  return t
}

export function createPlanet(seed: number, legacy: Legacy | null = null): S2 {
  const r = makeRng(seed)
  const f = () => rnd(r)
  const s: S2 = {
    version: STATE2_VERSION, stage: 'planet', seed, epoch: 0, rng: r, plates: makePlates(f),
    climate: { temp: 4, sea: 0, o2: 0.8, co2: 1.4 }, base: { sea: 0, co2: 1.4 },
    originStory: legacy?.story ?? [], species: [], nextSpecies: 1, clade: 0, origin: legacy?.lineage ?? 'a small soft sea creature', influence: 4, pending: null, events: [], boosts: [], driftUntil: 0,
    log: [], choices: [], milestones: [], unlocked: [], history: [], stats: { peakMine: 1, mineEver: 1, massExtinctions: 0, survived: [], tools: {} }, over: null,
  }
  const t = tiles(s)
  const shallowTiles = Array.from({ length: NT }, (_, i) => i).filter((i) => t.shallow[i])
  const seedSpecies = (tr: PTraits, clade: number | null, spots: number[], density: number, hue: number, via: string) => {
    const id = s.nextSpecies++
    const a = new Float32Array(NT)
    let tsum = 0
    for (const i of spots) { a[i] = density; tsum += t.temp[i] }
    const sp: PSpecies = { id, name: speciesName2(id + seed, tr), clade: clade ?? id, parent: null, born: 0, extinct: null, t: tr, t0: spots.length ? tsum / spots.length : 15, hue, pop: encode(a), total: 0, peak: 0, via }
    s.species.push(sp)
    return sp
  }
  const near = (c: number, rad: number) => shallowTiles.filter((i) => { const dx = Math.min(Math.abs((i % MW) - (c % MW)), MW - Math.abs((i % MW) - (c % MW))); const dy = Math.floor(i / MW) - Math.floor(c / MW); return dx * dx + dy * dy <= rad * rad })
  const good = shallowTiles.filter((i) => t.temp[i] > 10 && t.temp[i] < 26)
  const pick = () => (good.length ? good : shallowTiles)[rint(r, (good.length ? good : shallowTiles).length)]
  // the base of the food web: sea algae everywhere it is shallow and not frozen
  const algae = { ...blankTraits(), diet: 0 }
  seedSpecies(algae, null, shallowTiles.filter((i) => t.temp[i] > -3 && t.temp[i] < 20), 0.6, 0.3, 'ancient algae')
  seedSpecies({ ...algae, heat: 1 }, null, shallowTiles.filter((i) => t.temp[i] >= 15), 0.6, 0.22, 'ancient algae')
  // other animal lineages
  const others: [Partial<PTraits>, number][] = [[{ diet: 1, size: 0 }, 0.08], [{ diet: 1, skeleton: 1, size: 1 }, 0.6], [{ diet: 3, size: 2 }, 0.95], [{ diet: 2, skeleton: 1, limbs: 1, size: 1, eyes: 1 }, 0.75]]
  let preyHome = pick()
  others.forEach(([tr, hue], k) => {
    const home = tr.diet === 3 ? preyHome : pick() // hunters start where there is prey
    if (k === 0) preyHome = home
    seedSpecies({ ...blankTraits(), ...tr }, null, near(home, 4), 0.25, hue + range(r, -0.03, 0.03), 'an ancient lineage')
  })
  // the player's lineage
  const home = pick()
  const me = seedSpecies(traitsFromLegacy(legacy), null, near(home, 4), 0.4, legacy ? range(r, 0, 1) : 0.05, legacy ? `your lineage from Stage 1 (${legacy.lineage})` : 'your first ancestor')
  s.clade = me.clade
  if (legacy) me.name = legacy.lineage
  census(s)
  say(s, 'story', 'A living planet', narrate('start', 0, {}, seed), { key: 'start' })
  return s
}

// ------------------------------------------------------------------ the epoch
export function step(s: S2) {
  if (s.over || s.pending) return
  const r = s.rng
  s.epoch++
  climate(s)
  driftPlates(s.plates, () => rnd(r), s.epoch < s.driftUntil ? 5 : 1)
  const t = tiles(s)
  const live = alive(s)
  const D = live.map((sp) => new Float32Array(decode(sp.pop)))
  const eco = live.map((sp) => ecology(sp.t))
  const suit = live.map((sp) => { const a = new Float32Array(NT); for (let i = 0; i < NT; i++) a[i] = suitability(s, sp, i, t); return a })
  const ev = activeEvents(s)
  const darkness = ev.some((e) => e.kind === 'asteroid') ? 0.45 : 1
  // food available on each tile
  const plantsSea = new Float32Array(NT), plantsLand = new Float32Array(NT), preyBy = new Float32Array(NT)
  live.forEach((sp, k) => {
    const d = D[k]
    for (let i = 0; i < NT; i++) {
      if (!d[i]) continue
      if (eco[k].producer) { if (t.land[i]) plantsLand[i] += d[i]; else plantsSea[i] += d[i] }
      else if (sp.t.diet <= 2) preyBy[i] += d[i] * (1 - Math.min(0.8, eco[k].defence))
    }
  })
  // niche overlap: species that differ in body plan and habits compete less
  const overlap = live.map((a) => live.map((b) => {
    if (a === b) return 1
    let diff = 0
    for (const k of PTRAITS) if (k !== 'size' && k !== 'fecundity') diff += Math.min(1, Math.abs(a.t[k] - b.t[k]))
    return 0.95 / (1 + 0.5 * Math.abs(a.t.size - b.t.size) + 0.45 * diff)
  }))
  const next = D.map((d) => new Float32Array(d))
  live.forEach((sp, k) => {
    const d = D[k], e = eco[k], n = next[k]
    const boost = s.boosts.some((b) => b.species === sp.id && b.until >= s.epoch) ? 1.6 : 1
    for (let i = 0; i < NT; i++) {
      const sx = suit[k][i]
      if (!d[i] && !sx) continue
      // carrying capacity from food
      let K: number
      if (e.producer) K = t.prod[i] * darkness * (sp.t.realm === 0 ? 1 : 0.9)
      else {
        const plants = t.land[i] ? plantsLand[i] + (sp.t.realm === 1 ? 0 : 0) : plantsSea[i]
        const herb = plants * 0.9
        const prey = preyBy[i] * 0.8
        K = sp.t.diet === 1 ? herb : sp.t.diet === 2 ? 0.6 * herb + 0.6 * prey : prey * (0.6 + e.attack)
        if (sp.t.realm === 1 && t.coast[i]) K += plantsSea[i] * 0.3
      }
      K = (K * sx) / Math.sqrt(e.upkeep)
      // competition within the same guild on this tile
      let crowd = 0
      for (let j = 0; j < live.length; j++) {
        const dj = D[j][i]
        if (!dj) continue
        if (eco[j].producer !== e.producer) continue
        if (!e.producer && (live[j].t.diet === 3) !== (sp.t.diet === 3)) continue
        crowd += dj * overlap[k][j]
      }
      let v = d[i]
      if (v > 0) {
        v += e.growth * boost * v * (1 - crowd / Math.max(0.001, K))
        // predation
        if (sp.t.diet <= 2) {
          let loss = 0
          for (let j = 0; j < live.length; j++) {
            if (live[j].t.diet < 2 || j === k || !D[j][i]) continue
            if (live[j].t.size + 1 < sp.t.size) continue
            loss += D[j][i] * eco[j].attack * 0.35
          }
          v -= v * loss * Math.max(0.1, 1 - e.defence)
        }
      }
      n[i] = Math.max(0, Math.min(1, v))
    }
    // dispersal to suitable neighbours (flyers jump further, sea life swims through sea)
    const out = new Float32Array(n)
    for (let i = 0; i < NT; i++) {
      if (n[i] < 0.02) continue
      const nb = neighbours(i)
      const far = sp.t.wings ? nb.flatMap((x) => neighbours(x)) : nb
      for (const j of far) {
        const sj = suit[k][j]
        if (sj < 0.08) continue
        const m = e.disperse * n[i] * sj * (sp.t.wings ? 0.5 : 1)
        out[j] += m / far.length * 2
      }
    }
    for (let i = 0; i < NT; i++) next[k][i] = out[i] < 0.012 ? 0 : Math.min(1, out[i])
  })
  // catastrophes
  for (const e of ev) {
    live.forEach((sp, k) => {
      const n = next[k], tr = sp.t, eco0 = eco[k]
      let f = 1
      if (e.kind === 'asteroid') f = eco0.producer ? 0.93 : tr.size >= 4 ? 0.7 : tr.size >= 2 ? 0.88 : 0.97
      if (e.kind === 'volcanism') f = tr.realm === 0 ? (tr.skeleton === 1 ? 0.9 : 0.93) : 0.97
      if (e.kind === 'anoxia') f = eco0.oxygenNeed > 0.6 ? 0.88 : 0.97
      if (f < 1) for (let i = 0; i < NT; i++) n[i] *= f
      if (e.kind === 'asteroid' && s.epoch === e.start) {
        for (let i = 0; i < NT; i++) { const x = i % MW, y = Math.floor(i / MW); let dx = Math.abs(x - e.x); dx = Math.min(dx, MW - dx); if (dx * dx + (y - e.y) ** 2 < 49) n[i] = 0 }
      }
    })
  }
  live.forEach((sp, k) => { sp.pop = encode(next[k]) })
  const before = live.length
  census(s)
  speciation(s, t)
  events(s)
  checkMilestones(s, before)
  s.influence = Math.min(10, s.influence + 0.2)
  s.boosts = s.boosts.filter((b) => b.until >= s.epoch)
  if (s.epoch % 2 === 0) {
    s.history.push({ epoch: s.epoch, temp: s.climate.temp, sea: s.climate.sea, o2: s.climate.o2, species: alive(s).length, mine: mine(s).length })
    if (s.history.length > 500) s.history.splice(0, 2)
  }
  if (!s.over && myr(s) >= END_MYR) { s.over = { epoch: s.epoch, cause: 'reached the far future' }; say(s, 'era', 'The far future', narrate('end', level(s), {}, s.epoch), { key: 'end' }) }
}

function activeEvents(s: S2) { return s.events.filter((e) => s.epoch >= e.start && s.epoch < e.end) }

function climate(s: S2) {
  const c = s.climate, r = s.rng
  const ev = activeEvents(s)
  // carbon dioxide relaxes toward its baseline; eruptions push it up
  if (ev.some((e) => e.kind === 'volcanism')) c.co2 += 0.06
  c.co2 += (s.base.co2 - c.co2) * 0.02
  const ice = ev.some((e) => e.kind === 'iceage') ? -7 : 0
  const dark = ev.some((e) => e.kind === 'asteroid') ? -5 : 0
  const target = 7 * Math.log2(Math.max(0.2, c.co2)) + ice + dark + 2 * Math.sin(s.epoch / 37)
  c.temp += (target - c.temp) * 0.12 + range(r, -0.25, 0.25)
  // seas rise when it is warm (less ice), plus whatever the player changed
  c.sea += (s.base.sea + c.temp * 0.012 - c.sea) * 0.15
  // plants on land raise oxygen; oxygen crashes lower it
  let landPlants = 0
  for (const sp of alive(s)) if (sp.t.diet === 0 && sp.t.realm >= 2) landPlants += sp.total
  const o2Target = 0.75 + Math.min(0.55, landPlants / 120) - (ev.some((e) => e.kind === 'anoxia') ? 0.35 : 0)
  c.o2 += (o2Target - c.o2) * 0.04
}

function census(s: S2) {
  for (const sp of alive(s)) {
    const d = decode(sp.pop)
    let tot = 0
    for (let i = 0; i < NT; i++) tot += d[i]
    sp.total = tot
    sp.peak = Math.max(sp.peak, tot)
    if (tot < EXTINCT_BELOW && s.epoch > 0) {
      sp.extinct = s.epoch
      sp.pop = encode(new Float32Array(NT))
      if (sp.clade === s.clade) say(s, 'species', `${sp.name} extinct`, narrate('extinct_mine', level(s), { name: sp.name }, s.epoch + sp.id), { key: 'extinct_mine' })
      else if (sp.peak > 4) say(s, 'species', `${sp.name} extinct`, narrate('extinct_other', level(s), { name: sp.name }, s.epoch + sp.id), { key: 'extinct_other' })
    }
  }
  const m = mine(s).length
  s.stats.peakMine = Math.max(s.stats.peakMine, m)
  if (m === 0 && !s.over && s.epoch > 0) {
    s.over = { epoch: s.epoch, cause: 'went extinct' }
    s.pending = null
    say(s, 'era', 'Your lineage is extinct', narrate('clade_extinct', level(s), {}, s.epoch), { key: 'clade_extinct' })
  }
}

// ------------------------------------------------------------------ speciation
function speciation(s: S2, t: Tiles) {
  const count = alive(s).length
  if (s.over || count >= HARD_MAX) return
  const r = s.rng
  for (const sp of alive(s)) {
    if (s.pending) return
    const mineSp = sp.clade === s.clade
    if (!mineSp && count >= MAX_SPECIES) continue
    const d = decode(sp.pop)
    const comps = components((i) => d[i] > 0.04)
    const occupied = comps.reduce((a, c) => a + c.length, 0)
    const isolated = comps.length >= 2 && comps[1].length >= 3
    // your lineage splits often while small and less as it grows, so decisions stay at a humane pace
    const mineCount = mineSp ? mine(s).length : 0
    const rate = mineSp ? 3 * Math.min(1, 2.5 / Math.max(1, mineCount)) : sp.t.diet === 0 ? 1 : 0.55
    const p = (isolated ? 0.07 : 0.012 * Math.min(1, occupied / 18)) * rate
    if (!chance(r, p)) continue
    // the daughter takes an isolated region, or one side of a split range
    let tilesNew: number[]
    if (isolated) tilesNew = comps[1 + rint(r, comps.length - 1)]
    else {
      const all = comps.flat()
      if (all.length < 6) continue
      const a = rnd(r) * Math.PI, cx = all.reduce((q, i) => q + (i % MW), 0) / all.length, cy = all.reduce((q, i) => q + Math.floor(i / MW), 0) / all.length
      tilesNew = all.filter((i) => ((i % MW) - cx) * Math.cos(a) + (Math.floor(i / MW) - cy) * Math.sin(a) > 0)
      if (tilesNew.length < 3 || tilesNew.length > all.length - 3) continue
    }
    const child = split(s, sp, tilesNew, t)
    if (sp.clade === s.clade) {
      const offers = offerAdaptations(s, child.t)
      s.pending = { parent: sp.id, child: child.id, region: regionName(tilesNew[0], t), offers }
      say(s, 'species', 'Your lineage splits', narrate('split', level(s), { region: s.pending.region, parent: sp.name }, s.epoch), { key: 'split' })
      return
    }
    // other lineages adapt blindly
    const opts = adaptations(child.t)
    const n = chance(r, 0.3) ? 2 : 1
    for (let k = 0; k < n && opts.length; k++) {
      const a = pickWeighted(r, adaptations(child.t), (x) => (x.to > child.t[x.trait] ? 2.5 : 1) * (x.trait === 'brain' ? 0.6 : 1) * (x.trait === 'realm' && x.to > child.t.realm ? (child.t.diet === 0 ? 8 : 2) : 1) * (child.t.diet === 0 && x.trait === 'size' && x.to > child.t.size ? 2.5 : 1))
      child.t[a.trait] = a.to
      child.via = describeAdaptation(sp.t, a).title
    }
    child.name = speciesName2(child.id + s.seed, child.t)
    relocate(s, child)
    if (sp.peak > 3) say(s, 'species', `New species: ${child.name}`, narrate('npc_split', level(s), { name: child.name, parent: sp.name }, s.epoch + child.id))
  }
}

function split(s: S2, sp: PSpecies, tilesNew: number[], t: Tiles): PSpecies {
  const d = new Float32Array(decode(sp.pop)), nd = new Float32Array(NT)
  let tsum = 0
  for (const i of tilesNew) { nd[i] = d[i]; d[i] = 0; tsum += t.temp[i] }
  sp.pop = encode(d)
  const id = s.nextSpecies++
  const child: PSpecies = { id, name: '', clade: sp.clade, parent: sp.id, born: s.epoch, extinct: null, t: { ...sp.t }, t0: (sp.t0 + tsum / tilesNew.length) / 2, hue: (sp.hue + range(s.rng, -0.06, 0.06) + 1) % 1, pop: encode(nd), total: 0, peak: 0, via: 'a split' }
  child.name = speciesName2(id + s.seed, child.t)
  s.species.push(child)
  if (child.clade === s.clade) s.stats.mineEver++
  return child
}

/** after an adaptation, move a species' population off tiles it can no longer live on, to the nearest suitable ones */
export function relocate(s: S2, sp: PSpecies) {
  const t = tiles(s)
  const d = new Float32Array(decode(sp.pop))
  const out = new Float32Array(NT)
  for (let i = 0; i < NT; i++) {
    if (!d[i]) continue
    if (suitability(s, sp, i, t) > 0.15) { out[i] += d[i]; continue }
    const ring = [...new Set(neighbours(i).flatMap((j) => [j, ...neighbours(j)]))]
    let best = -1, bs = 0.15
    for (const j of ring) { const v = suitability(s, sp, j, t); if (v > bs) { bs = v; best = j } }
    if (best >= 0) out[best] = Math.min(1, out[best] + d[i])
  }
  sp.pop = encode(out)
}

export function offerAdaptations(s: S2, t: PTraits): Adaptation[] {
  const pool = adaptations(t)
  const out: Adaptation[] = []
  // one card is always a step toward a frontier (backbone, limbs, land, warm blood, brain, group life), when possible
  const frontier = pool.filter((a) => a.to > t[a.trait] && ['skeleton', 'limbs', 'realm', 'warm', 'brain', 'social'].includes(a.trait) && !(a.trait === 'realm' && a.to === 3))
  if (frontier.length) { const a = frontier[rint(s.rng, frontier.length)]; out.push(a); pool.splice(pool.indexOf(a), 1) }
  while (out.length < 3 && pool.length) {
    const a = pickWeighted(s.rng, pool, (x) => (x.to > t[x.trait] ? (['realm', 'limbs', 'skeleton', 'brain', 'wings', 'warm'].includes(x.trait) ? 3.2 : 2.2) : 0.7))
    out.push(a)
    pool.splice(pool.indexOf(a), 1)
  }
  return out
}

/** resolve a pending split of the player's lineage */
export function adapt(s: S2, index: number | null) {
  const p = s.pending
  if (!p) return
  s.pending = null
  const child = speciesById(s, p.child)
  const parent = speciesById(s, p.parent)
  if (!child || !parent) return
  if (index !== null && p.offers[index] && !blocked(child.t, p.offers[index])) {
    const a = p.offers[index]
    const title = describeAdaptation(child.t, a).title
    child.t[a.trait] = a.to
    child.via = title
    child.name = speciesName2(child.id + s.seed, child.t)
    relocate(s, child)
    s.choices.push({ epoch: s.epoch, species: child.id, title, trait: a.trait, to: a.to })
    say(s, 'choice', title, narrate('adapted', level(s), { name: child.name, title: title.toLowerCase() }, s.epoch), { key: a.trait, science: PDEF[a.trait].science })
  } else {
    child.via = 'drifting apart'
    say(s, 'choice', 'No new adaptation', `The ${child.name} keep the body of their ancestors, in a new place.`)
  }
  checkUnlocks(s)
}

// ------------------------------------------------------------------ natural events and milestones
function events(s: S2) {
  const r = s.rng
  s.events = s.events.filter((e) => e.end > s.epoch - 1)
  const roll = (p: number, kind: string) => {
    if (!chance(r, p) || s.events.some((e) => e.kind === kind)) return
    startEvent(s, kind, rint(r, MW), 2 + rint(r, MH - 4))
  }
  if (s.epoch > 80) { roll(0.003, 'asteroid'); roll(0.004, 'volcanism'); roll(0.004, 'iceage'); roll(0.002, 'anoxia') }
}

export function startEvent(s: S2, kind: string, x: number, y: number, byPlayer = false) {
  const def = EVENTS[kind]
  s.events.push({ kind, start: s.epoch + 1, end: s.epoch + 1 + def.duration, x, y })
  say(s, 'event', byPlayer ? `${def.name} (your doing)` : def.name, def.text, { key: `event_${kind}`, science: def.science })
}

function checkMilestones(s: S2, aliveBefore: number) {
  const live = alive(s)
  const first = (pred: (sp: PSpecies) => boolean) => live.find(pred)
  const land = first((sp) => sp.t.realm >= 2 && sp.t.diet > 0)
  if (land) milestone(s, 'first_land', 'Animals on land', narrate('first_land', level(s), { name: land.name, who: land.clade === s.clade ? 'your lineage' : 'all animals' }, s.epoch), PDEF.realm.science, true)
  if (first((sp) => sp.t.diet === 0 && sp.t.realm >= 2)) milestone(s, 'first_plants', 'Plants on land', narrate('first_plants', level(s), {}, s.epoch), 'Land plants raised oxygen levels and built the first soils.', true)
  const fl = first((sp) => sp.t.wings === 1)
  if (fl) milestone(s, 'first_flight', 'The first flyers', narrate('first_flight', level(s), { name: fl.name }, s.epoch), PDEF.wings.science, true)
  const smart = first((sp) => sp.clade !== s.clade && sp.t.brain >= 4)
  if (smart) milestone(s, 'other_mind', 'Another kind of mind', narrate('intelligence_other', level(s), { name: smart.name }, s.epoch), PDEF.brain.science)
  for (const n of [5, 10, 20]) if (mine(s).length >= n) milestone(s, `mine_${n}`, `${n} species in your lineage`, `Your lineage now counts ${n} living species.`)
  if (myr(s) >= 0) milestone(s, 'present', 'The present day', narrate('present', level(s), {}, s.epoch), undefined, true)
  // mass extinction: a big share of species lost within 6 epochs
  const lost = s.species.filter((x) => x.extinct !== null && x.extinct > s.epoch - 6).length
  const recent = s.log.some((l) => l.key === 'mass_extinction' && l.epoch > s.epoch - 20)
  if (!recent && lost >= Math.max(4, Math.round(aliveBefore * 0.3))) {
    s.stats.massExtinctions++
    say(s, 'era', 'Mass extinction', narrate('mass_extinction', level(s), { lost }, s.epoch), { key: 'mass_extinction' })
    if (mine(s).length) s.stats.survived.push(`a mass extinction ${fmtMyr(myr(s))}`)
  }
  checkUnlocks(s)
}

export function checkUnlocks(s: S2) {
  const best = bestTraits(s)
  for (const u of UNLOCKS2) if (!s.unlocked.includes(u.key) && u.test(best)) {
    s.unlocked.push(u.key)
    say(s, 'unlock', u.title, u.text, { key: `unlock_${u.key}` })
    if (u.key === 'sapience') {
      const sp = mine(s).find((x) => x.t.brain >= 6)
      say(s, 'era', 'Thought', narrate('sapience', 1, { name: sp?.name ?? 'your kind' }, s.epoch), { key: 'sapience', science: PDEF.brain.science })
    }
  }
}

// ------------------------------------------------------------------ the player's planet tools
export interface Tool { key: string; name: string; cost: number; text: string; needsSpecies?: boolean; needsTile?: boolean }
export const TOOLS: Tool[] = [
  { key: 'warm', name: 'Warm the world', cost: 2, text: 'Release carbon dioxide: the climate warms over the next few million years and the seas rise.' },
  { key: 'cool', name: 'Cool the world', cost: 2, text: 'Draw down carbon dioxide: the climate cools, ice spreads and the seas fall.' },
  { key: 'seaUp', name: 'Raise the seas', cost: 2, text: 'Flood low coasts: more shallow sea, less land.' },
  { key: 'seaDown', name: 'Lower the seas', cost: 2, text: 'Drain the shallows: land bridges appear and reefs dry out.' },
  { key: 'drift', name: 'Speed up drift', cost: 3, text: 'Continents move fast for 20 million years, joining and splitting habitats.' },
  { key: 'oxygen', name: 'Oxygen pulse', cost: 3, text: 'More oxygen lets bigger and more active animals breathe.' },
  { key: 'volcano', name: 'Great eruptions', cost: 3, text: 'Lava floods: warming and dead zones in the sea. A gamble.', needsTile: true },
  { key: 'asteroid', name: 'Asteroid', cost: 6, text: 'Strike a place you choose. Big animals suffer most, everywhere.', needsTile: true },
  { key: 'nurture', name: 'Nurture a species', cost: 2, text: 'The selected species grows and spreads faster for 10 million years.', needsSpecies: true },
  { key: 'spur', name: 'Spur a split', cost: 3, text: 'The selected species of your lineage splits now, and you choose how the new one adapts.', needsSpecies: true },
]

export function applyTool(s: S2, key: string, opts: { species?: number; tile?: number } = {}): string | null {
  const tool = TOOLS.find((x) => x.key === key)
  if (!tool || s.over || s.pending) return 'not now'
  if (s.influence < tool.cost) return `needs ${tool.cost} influence`
  const sp = opts.species !== undefined ? speciesById(s, opts.species) : undefined
  if (tool.needsSpecies && (!sp || sp.extinct !== null)) return 'select a living species first'
  if (key === 'spur' && sp!.clade !== s.clade) return 'only species of your lineage'
  if (tool.needsTile && opts.tile === undefined) return 'choose a place on the map'
  s.influence -= tool.cost
  s.stats.tools[key] = (s.stats.tools[key] ?? 0) + 1
  const x = (opts.tile ?? 0) % MW, y = Math.floor((opts.tile ?? 0) / MW)
  switch (key) {
    case 'warm': s.base.co2 = Math.min(4, s.base.co2 + 0.5); break
    case 'cool': s.base.co2 = Math.max(0.35, s.base.co2 - 0.4); break
    case 'seaUp': s.base.sea = Math.min(0.35, s.base.sea + 0.1); break
    case 'seaDown': s.base.sea = Math.max(-0.35, s.base.sea - 0.1); break
    case 'drift': s.driftUntil = s.epoch + 20; break
    case 'oxygen': s.climate.o2 = Math.min(1.5, s.climate.o2 + 0.25); break
    case 'volcano': startEvent(s, 'volcanism', x, y, true); break
    case 'asteroid': startEvent(s, 'asteroid', x, y, true); break
    case 'nurture': s.boosts.push({ species: sp!.id, until: s.epoch + 10 }); break
    case 'spur': {
      const d = decode(sp!.pop)
      const occ = Array.from({ length: NT }, (_, i) => i).filter((i) => d[i] > 0.04)
      if (occ.length < 2) { s.influence += tool.cost; return 'too small a range to split' }
      const t = tiles(s)
      const half = occ.filter((i) => (i % MW) > occ.reduce((a, j) => a + (j % MW), 0) / occ.length)
      const part = half.length && half.length < occ.length ? half : occ.slice(0, Math.ceil(occ.length / 2))
      const child = split(s, sp!, part, t)
      s.pending = { parent: sp!.id, child: child.id, region: regionName(part[0], t), offers: offerAdaptations(s, child.t) }
      break
    }
  }
  if (key !== 'volcano' && key !== 'asteroid') say(s, 'tool', tool.name, narrate('tool', level(s), { text: tool.text }, s.epoch), { key: `tool_${key}` })
  return null
}

// ------------------------------------------------------------------ parallel worlds and the future
export function cloneState(s: S2): S2 { return JSON.parse(JSON.stringify(s)) as S2 }

/** copies of this planet that differ only in chance from here on (the butterfly effect) */
export function parallelWorlds(s: S2, n: number): S2[] {
  return Array.from({ length: n }, (_, k) => {
    const c = cloneState(s)
    c.rng = makeRng(Math.floor(hash01(s.seed, s.epoch, k + 1) * 2 ** 32))
    c.parallel = k + 1
    return c
  })
}

/** run a copy forward with blind choices; nothing here changes the real planet */
export function glimpse(s: S2, epochs: number): S2 {
  const c = cloneState(s)
  c.parallel = 99
  for (let k = 0; k < epochs && !c.over; k++) {
    if (c.pending) adapt(c, rint(c.rng, c.pending.offers.length))
    step(c)
  }
  if (c.pending) adapt(c, null)
  return c
}

/** how different two worlds have become (0 same, 1 nothing shared) */
export function divergence(a: S2, b: S2): number {
  const ia = new Set(alive(a).map((x) => x.id)), ib = new Set(alive(b).map((x) => x.id))
  const all = new Set([...ia, ...ib])
  let shared = 0
  for (const id of all) if (ia.has(id) && ib.has(id)) shared++
  return all.size ? 1 - shared / all.size : 0
}

export { formName, latOf }
export const describeTile = (s: S2, i: number) => { const t = tiles(s); return { biome: t.biome[i], temp: t.temp[i], land: t.land[i] === 1, region: regionName(i, t) } }
export const MAPSIZE = { MW, MH }
