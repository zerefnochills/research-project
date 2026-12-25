/**
 * Stage 1 simulation: a microscopic sea where the player's lineage and other
 * species live, eat, reproduce with mutation and die. Deterministic: the state
 * is plain JSON (random generator included), so it can be snapshotted, rewound,
 * branched and saved. The player's inputs are the only outside influence.
 */
import { chance, makeRng, pickOne, pickWeighted, range, rint, rnd, type RngState } from '../core/rng'
import { DISASTERS, FORM_NAMES, UNLOCKS, narrate, speciesName } from './text'
import {
  DEF, TRAITS, applyMutation, canEat, cloneGenome, describeMutation, distance, emptyGenome, languageLevel, levelName,
  possibleMutations, stats, type Genome, type Mutation, type Stats, type Trait,
} from './traits'

export const STATE_VERSION = 1
export const W = 1400, H = 900
export const ORG_CAP = 450
const FOOD_CAP = 700
const SPECIATION_DISTANCE = 4.5
const GRID = 48
/** the player may divide from this share of full energy (dividing is the player's main decision) */
const DIVIDE_AT = 0.35
/** the player's own divisions may exceed the population cap by this much (the cap stops everyone else) */
const PLAYER_MARGIN = 40

export interface Org {
  id: number; sp: number; lin: number; parent: number; gen: number
  x: number; y: number; vx: number; vy: number; dir: number
  e: number; age: number; g: Genome; born: number
  tx: number; ty: number; mode: number // AI: 0 wander, 1 food, 2 prey, 3 flee, 4 rally, 5 hazard
  cool: number; dead?: string
}
export interface Food { x: number; y: number; k: 0 | 1 | 2; e: number } // algae, vent minerals, remains
export interface Zone { kind: 'vent' | 'sun' | 'dark' | 'cold' | 'toxic'; x: number; y: number; r: number; vx: number; vy: number }
export interface Species { id: number; name: string; parent: number | null; founded: number; extinct: number | null; rep: Genome; lin: number; count: number; peak: number; smart: boolean }
export interface LogEntry { tick: number; kind: 'milestone' | 'disaster' | 'choice' | 'species' | 'unlock' | 'death' | 'era' | 'story'; title: string; text: string; science?: string; key?: string }
export interface Choice { tick: number; gen: number; m: Mutation; level: number; title: string; carriers: number }
export interface Disaster {
  kind: string; name: string; warnAt: number; start: number; end: number; x: number; y: number; r: number
  before: { all: number; kin: number; withIds: number[]; withoutIds: number[] } | null
}
export interface Form { tick: number; gen: number; g: Genome; sp: number }

export interface S1 {
  version: number; stage: 'cell'; seed: number; tick: number; rng: RngState
  orgs: Org[]; food: Food[]; zones: Zone[]; species: Species[]; nextId: number; nextSpecies: number
  player: { id: number | null; lin: number; gen: number; rally: boolean; meals: number; kills: number; divisions: number; deaths: number; switches: number }
  climate: { temp: number; light: number; food: number; toxic: number }
  disaster: Disaster | null; nextDisasterAt: number
  offers: Mutation[] | null
  choices: Choice[]; log: LogEntry[]; forms: Form[]
  unlocked: string[]; milestones: string[]
  stats: { peakKin: number; kinBorn: number; kinSpecies: number; survived: string[]; massExtinctions: number; maxGen: number; peakSpecies: number }
  over: { tick: number; cause: string } | null
}

export interface Input { dx: number; dy: number; target: { x: number; y: number } | null }
export const NO_INPUT: Input = { dx: 0, dy: 0, target: null }

// stats are derived from genomes; cached outside the (serialisable) state
const statCache = new WeakMap<Genome, Stats>()
export function st(g: Genome): Stats {
  let s = statCache.get(g)
  if (!s) { s = stats(g); statCache.set(g, s) }
  return s
}

// ------------------------------------------------------------------ creation
function randomGenome(r: RngState, archetype: string): Genome {
  const g = emptyGenome()
  g.hue = rnd(r); g.hue2 = rnd(r); g.pattern = rint(r, 4)
  const t = g.t
  switch (archetype) {
    case 'grazer': t.chloro = 1 + rint(r, 2); t.cilia = rint(r, 2); break
    case 'hunter': t.mouth = 1 + rint(r, 2); t.size = 1 + rint(r, 2); t.flagella = 1; break
    case 'sprinter': t.flagella = 2; t.eyes = rint(r, 2); break
    case 'armoured': t.membrane = 2; t.spikes = rint(r, 2); t.size = 1; break
    case 'toxic': t.toxin = 1; t.membrane = 1; t.chloro = rint(r, 2); break
    case 'vent': t.heat = 2; t.size = rint(r, 2); break
    default: t.flagella = rint(r, 2); t.cilia = rint(r, 2)
  }
  return g
}

function newSpecies(s: S1, g: Genome, parent: number | null, lin: number): Species {
  const id = s.nextSpecies++
  const sp: Species = { id, name: speciesName(id + s.seed, g.t), parent, founded: s.tick, extinct: null, rep: cloneGenome(g), lin, count: 0, peak: 0, smart: false }
  s.species.push(sp)
  return sp
}

function spawnOrg(s: S1, g: Genome, sp: number, lin: number, x: number, y: number, parent = 0, gen = 0, e?: number): Org {
  const o: Org = { id: s.nextId++, sp, lin, parent, gen, x, y, vx: 0, vy: 0, dir: rnd(s.rng) * Math.PI * 2, e: e ?? st(g).maxEnergy * 0.55, age: 0, g, born: s.tick, tx: x, ty: y, mode: 0, cool: 0 }
  s.orgs.push(o)
  return o
}

export function createWorld(seed: number): S1 {
  const r = makeRng(seed)
  const s: S1 = {
    version: STATE_VERSION, stage: 'cell', seed, tick: 0, rng: r, orgs: [], food: [], zones: [], species: [], nextId: 1, nextSpecies: 1,
    player: { id: null, lin: 0, gen: 0, rally: false, meals: 0, kills: 0, divisions: 0, deaths: 0, switches: 0 },
    climate: { temp: 0, light: 1, food: 1, toxic: 1 }, disaster: null, nextDisasterAt: 6000 + rint(r, 2400), offers: null,
    choices: [], log: [], forms: [], unlocked: [], milestones: [],
    stats: { peakKin: 0, kinBorn: 0, kinSpecies: 1, survived: [], massExtinctions: 0, maxGen: 0, peakSpecies: 0 }, over: null,
  }
  // the environment: sunlit shallows, dark deeps, hot vents, cold currents, toxic seeps
  const add = (kind: Zone['kind'], n: number, rmin: number, rmax: number) => {
    for (let i = 0; i < n; i++) s.zones.push({ kind, x: range(r, 80, W - 80), y: range(r, 80, H - 80), r: range(r, rmin, rmax), vx: range(r, -0.04, 0.04), vy: range(r, -0.04, 0.04) })
  }
  add('sun', 3, 160, 260); add('dark', 2, 150, 230); add('vent', 3, 50, 80); add('cold', 2, 110, 170); add('toxic', 2, 60, 100)
  for (let i = 0; i < 240; i++) s.food.push({ x: range(r, 0, W), y: range(r, 0, H), k: 0, e: 6 })
  // other species
  for (const a of ['grazer', 'grazer', 'hunter', 'sprinter', 'armoured', 'toxic', 'vent']) {
    const g = randomGenome(r, a)
    const sp = newSpecies(s, g, null, 0)
    const cx = range(r, 100, W - 100), cy = range(r, 100, H - 100)
    const n = a === 'hunter' ? 8 : 22
    for (let i = 0; i < n; i++) spawnOrg(s, cloneGenome(g), sp.id, 0, cx + range(r, -60, 60), cy + range(r, -60, 60)).age = rint(r, 400)
  }
  // the player: a simple single cell (with a fringe of cilia: a small head start), and its sisters
  const g = emptyGenome()
  g.hue = rnd(r); g.hue2 = (g.hue + 0.5) % 1
  g.t.cilia = 1
  const sp = newSpecies(s, g, null, 0)
  // start somewhere sunlit and safe: comfortable water, no poison, away from hunters
  let home = { x: W / 2, y: H / 2 }, best = -Infinity
  for (let k = 0; k < 80; k++) {
    const x = range(r, 120, W - 120), y = range(r, 120, H - 120)
    const e = envAt(s, x, y)
    const hunters = s.orgs.filter((o) => o.g.t.mouth > 0 && Math.hypot(o.x - x, o.y - y) < 200).length
    const score = e.light - Math.abs(e.temp - 20) * 0.05 - e.toxic * 3 - hunters * 0.15
    if (score > best) { best = score; home = { x, y } }
  }
  const me = spawnOrg(s, cloneGenome(g), sp.id, 0, home.x, home.y, 0, 0, st(g).maxEnergy * 0.7)
  me.lin = me.id
  sp.lin = me.id
  for (let i = 0; i < 13; i++) spawnOrg(s, cloneGenome(g), sp.id, me.id, home.x + range(r, -45, 45), home.y + range(r, -45, 45)).age = rint(r, 700) // staggered ages, so they do not all die at once
  s.player.id = me.id
  s.player.lin = me.id
  s.forms.push({ tick: 0, gen: 0, g: cloneGenome(g), sp: sp.id })
  say(s, 'story', 'The beginning', narrate('start', 0, {}, 1))
  return s
}

// ------------------------------------------------------------------ helpers
export const player = (s: S1) => (s.player.id === null ? undefined : s.orgs.find((o) => o.id === s.player.id && !o.dead))
export const speciesOf = (s: S1, id: number) => s.species.find((x) => x.id === id)
export const isKin = (s: S1, o: Org) => o.lin === s.player.lin && s.player.lin !== 0
const lang = (s: S1) => { const p = player(s); return p ? languageLevel(p.g) : 0 }

export function say(s: S1, kind: LogEntry['kind'], title: string, text: string, extra: Partial<LogEntry> = {}) {
  s.log.push({ tick: s.tick, kind, title, text, ...extra })
  if (s.log.length > 400) s.log.splice(0, s.log.length - 400)
}
function milestone(s: S1, key: string, title: string, text: string, science?: string) {
  if (s.milestones.includes(key)) return false
  s.milestones.push(key)
  say(s, 'milestone', title, text, { key, science })
  return true
}

/** local environment at a point */
export function envAt(s: S1, x: number, y: number) {
  let temp = 20 + s.climate.temp, light = 0.5, toxic = 0
  for (const z of s.zones) {
    const d = Math.hypot(x - z.x, y - z.y)
    const r = z.kind === 'toxic' ? z.r * s.climate.toxic : z.r
    if (d >= r) continue
    const k = 1 - d / r
    if (z.kind === 'vent') temp += 45 * k
    else if (z.kind === 'cold') temp -= 32 * k
    else if (z.kind === 'sun') light += 0.75 * k
    else if (z.kind === 'dark') light -= 0.45 * k
    else toxic = Math.max(toxic, k)
  }
  return { temp, light: Math.max(0.04, light) * s.climate.light, toxic }
}

export const comfort = (g: Genome) => ({ lo: 4 - 14 * g.t.cold, hi: 34 + 14 * g.t.heat })
function stress(o: Org, sx: Stats, env: ReturnType<typeof envAt>) {
  const { lo, hi } = comfort(o.g)
  const over = env.temp > hi ? env.temp - hi : env.temp < lo ? lo - env.temp : 0
  const tox = env.toxic * Math.max(0, 1 - 0.45 * o.g.t.detox - 0.1 * o.g.t.membrane)
  return sx.maxEnergy * (over * 0.0005 + tox * 0.0035)
}

// spatial grid (rebuilt every tick; not part of the state)
interface Grid { cols: number; rows: number; cells: number[][] }
function grid(items: { x: number; y: number }[]): Grid {
  const cols = Math.ceil(W / GRID), rows = Math.ceil(H / GRID)
  const cells: number[][] = Array.from({ length: cols * rows }, () => [])
  items.forEach((it, i) => {
    const c = Math.min(cols - 1, Math.max(0, Math.floor(it.x / GRID))), rr = Math.min(rows - 1, Math.max(0, Math.floor(it.y / GRID)))
    cells[rr * cols + c].push(i)
  })
  return { cols, rows, cells }
}
function near(gr: Grid, x: number, y: number, rad: number, f: (i: number) => void) {
  const c0 = Math.max(0, Math.floor((x - rad) / GRID)), c1 = Math.min(gr.cols - 1, Math.floor((x + rad) / GRID))
  const r0 = Math.max(0, Math.floor((y - rad) / GRID)), r1 = Math.min(gr.rows - 1, Math.floor((y + rad) / GRID))
  for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) for (const i of gr.cells[r * gr.cols + c]) f(i)
}

// ------------------------------------------------------------------ the tick
export function step(s: S1, input: Input = NO_INPUT) {
  if (s.over || s.offers) return
  const r = s.rng
  s.tick++
  climate(s)
  for (const z of s.zones) {
    z.x += z.vx; z.y += z.vy
    if (z.x < 60 || z.x > W - 60) z.vx *= -1
    if (z.y < 60 || z.y > H - 60) z.vy *= -1
  }
  // food grows: algae everywhere (more in sunlight), minerals at vents
  if (s.food.length < FOOD_CAP) {
    const n = 1.0 * s.climate.food
    for (let k = 0; k < Math.floor(n) + (chance(r, n % 1) ? 1 : 0); k++) {
      const sun = s.zones.filter((z) => z.kind === 'sun')
      if (sun.length && chance(r, 0.6)) { const z = pickOne(r, sun); const a = rnd(r) * 6.283, d = Math.sqrt(rnd(r)) * z.r; s.food.push({ x: clamp(z.x + Math.cos(a) * d, 0, W), y: clamp(z.y + Math.sin(a) * d, 0, H), k: 0, e: 6 }) }
      else s.food.push({ x: rnd(r) * W, y: rnd(r) * H, k: 0, e: 5 })
    }
    for (const z of s.zones) if (z.kind === 'vent' && chance(r, 0.15)) { const a = rnd(r) * 6.283, d = z.r * range(r, 0.75, 1.1); // minerals settle on the rim, where the water is bearable
      s.food.push({ x: clamp(z.x + Math.cos(a) * d, 0, W), y: clamp(z.y + Math.sin(a) * d, 0, H), k: 1, e: 9 }) }
  }

  const og = grid(s.orgs), fg = grid(s.food)
  const eaten = new Set<number>()
  const me = player(s)
  const births: [Org, Mutation | null][] = []

  for (let i = 0; i < s.orgs.length; i++) {
    const o = s.orgs[i]
    if (o.dead) continue
    const sx = st(o.g)
    const env = envAt(s, o.x, o.y)
    const isMe = me === o
    // --- decide
    let ax = 0, ay = 0, throttle = 0.6
    const steering = isMe && (input.dx || input.dy || input.target)
    if (steering) {
      if (input.target) { ax = input.target.x - o.x; ay = input.target.y - o.y; throttle = Math.hypot(ax, ay) > 4 ? 1 : 0 }
      else { ax = input.dx; ay = input.dy; throttle = 1 }
    } else {
      if ((s.tick + o.id) % 5 === 0) think(s, o, sx, env, og, fg, me)
      ax = o.tx - o.x; ay = o.ty - o.y
      throttle = o.mode === 3 || o.mode === 2 ? 1 : o.mode === 0 ? 0.45 : 0.8
      if (Math.hypot(ax, ay) < 2) throttle = 0
    }
    // --- move
    const len = Math.hypot(ax, ay)
    const tvx = len ? (ax / len) * sx.maxSpeed * throttle : 0, tvy = len ? (ay / len) * sx.maxSpeed * throttle : 0
    o.vx += (tvx - o.vx) * sx.turn
    o.vy += (tvy - o.vy) * sx.turn
    o.x += o.vx; o.y += o.vy
    if (o.x < sx.radius) { o.x = sx.radius; o.vx = Math.abs(o.vx) } else if (o.x > W - sx.radius) { o.x = W - sx.radius; o.vx = -Math.abs(o.vx) }
    if (o.y < sx.radius) { o.y = sx.radius; o.vy = Math.abs(o.vy) } else if (o.y > H - sx.radius) { o.y = H - sx.radius; o.vy = -Math.abs(o.vy) }
    const sp2 = o.vx * o.vx + o.vy * o.vy
    if (sp2 > 0.01) o.dir = Math.atan2(o.vy, o.vx)
    // --- energy
    o.e -= sx.upkeep + 0.012 * sp2 * Math.pow(sx.mass, 0.6) + stress(o, sx, env)
    if (sx.photo > 0) {
      // crowded photosynthesisers shade each other
      const c = Math.min(og.cols - 1, Math.max(0, Math.floor(o.x / GRID))), rr = Math.min(og.rows - 1, Math.max(0, Math.floor(o.y / GRID)))
      const crowd = og.cells[rr * og.cols + c].length
      o.e += (sx.photo * env.light * Math.pow(sx.mass, 0.7)) / (1 + Math.max(0, crowd - 3) * 0.3)
    }
    // --- eat food
    if (o.e < sx.maxEnergy) {
      near(fg, o.x, o.y, sx.reach + 2, (j) => {
        if (eaten.has(j)) return
        const f = s.food[j]
        if ((f.x - o.x) ** 2 + (f.y - o.y) ** 2 > sx.reach * sx.reach) return
        eaten.add(j)
        o.e = Math.min(sx.maxEnergy, o.e + f.e * (f.k === 0 ? sx.plantDigest : 1))
        if (isMe) { s.player.meals++; if (s.player.meals === 1) milestone(s, 'first_meal', 'First meal', narrate('first_meal', lang(s), {}, s.tick)) }
      })
    }
    // --- predation (an attack every 12 ticks at most)
    if (o.g.t.mouth > 0 && o.cool <= 0 && (isMe || o.mode === 2 || o.e < sx.maxEnergy * 0.9)) {
      near(og, o.x, o.y, sx.radius + 30, (j) => {
        const p = s.orgs[j]
        if (p === o || p.dead || p.sp === o.sp || o.cool > 0) return
        const sp = st(p.g)
        const d = Math.hypot(p.x - o.x, p.y - o.y)
        if (d > sx.radius + sp.radius * 0.6 || !canEat(o.g, sx, p.g, sp)) return
        o.cool = 15 // a failed lunge costs a moment
        if (p.g.t.spikes > 0) o.e -= p.g.t.spikes * 0.07 * sx.maxEnergy
        // prey can wriggle free: more often if it is quick, agile or spiky
        if (chance(r, Math.min(0.85, 0.35 + 0.1 * (p.g.t.flagella + p.g.t.cilia) + 0.25 * p.g.t.spikes))) return
        p.dead = isMe ? 'was eaten by you' : 'was eaten'
        o.cool = 120 // digesting: no new kill for a while
        o.e = Math.min(sx.maxEnergy * 1.1, o.e + 0.35 * p.e + 3 * sp.mass)
        if (p.g.t.toxin > o.g.t.detox) {
          o.e -= (p.g.t.toxin - o.g.t.detox) * 0.3 * sx.maxEnergy
          if (isMe) say(s, 'story', 'Poisoned', narrate('poisoned', lang(s), {}, s.tick))
        }
        if (p === me) p.dead = `was eaten by ${speciesOf(s, o.sp)?.name ?? 'a predator'}`
        if (isMe) { s.player.kills++; if (s.player.kills === 1) milestone(s, 'first_kill', 'First kill', narrate('first_kill', lang(s), {}, s.tick)) }
      })
    }
    if (o.cool > 0) o.cool--
    // --- age and death
    o.age++
    if (!o.dead && o.e <= 0) { const c = comfort(o.g); o.dead = env.temp > c.hi ? 'cooked in the heat' : env.temp < c.lo ? 'froze' : env.toxic > 0.2 ? 'was poisoned by the water' : 'starved' }
    if (!o.dead && o.age > sx.lifespan) o.dead = 'died of old age'
    // --- reproduce (everyone but the player, who chooses when)
    if (!o.dead && !isMe && o.e >= sx.maxEnergy * 0.56 && o.age >= sx.maturity) births.push([o, null])
  }

  // remove eaten food and the dead; the dead feed the sea
  if (eaten.size) s.food = s.food.filter((_, j) => !eaten.has(j))
  for (const o of s.orgs) if (o.dead && s.food.length < FOOD_CAP) { const sx = st(o.g); s.food.push({ x: o.x, y: o.y, k: 2, e: 3 + 3 * sx.mass }) }
  const died = s.orgs.filter((o) => o.dead)
  if (died.length) s.orgs = s.orgs.filter((o) => !o.dead)
  for (const [o] of births) if (s.orgs.length < ORG_CAP) reproduce(s, o, null)

  // the player's body died: continue as a relative, or the lineage is extinct
  const meDead = me && died.includes(me) ? me : null
  if (meDead) continueAfterDeath(s, meDead)

  if (s.tick % 30 === 0) census(s)
  disasters(s)
  checkUnlocks(s)
}

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v))

function climate(s: S1) {
  const base = 3 * Math.sin((s.tick / 12000) * Math.PI * 2)
  let temp = base, light = 1, food = 1, toxic = 1
  const d = s.disaster
  if (d && s.tick >= d.start && s.tick < d.end) {
    const k = Math.min(1, (s.tick - d.start) / 150, (d.end - s.tick) / 150)
    if (d.kind === 'heat') temp += 17 * k
    else if (d.kind === 'ice') temp -= 21 * k
    else if (d.kind === 'toxic') toxic = 1 + 1.8 * k
    else if (d.kind === 'drought') food = 1 - 0.9 * k
    else if (d.kind === 'dark') { light = 1 - 0.8 * k; temp -= 9 * k }
    else if (d.kind === 'meteor') { light = 1 - 0.75 * k; temp -= 6 * k; food = 1 - 0.6 * k }
  }
  s.climate = { temp, light, food, toxic }
}

function think(s: S1, o: Org, sx: Stats, env: ReturnType<typeof envAt>, og: Grid, fg: Grid, me: Org | undefined) {
  const r = s.rng
  const dark = env.light < 0.25 && o.g.t.eyes < 3 && o.g.t.glow === 0
  const sense = sx.sense * (dark ? 0.55 : 1)
  // threats first
  let threat: Org | null = null, td = Infinity, prey: Org | null = null, pd = Infinity
  near(og, o.x, o.y, sense, (j) => {
    const p = s.orgs[j]
    if (p === o || p.dead || p.sp === o.sp) return
    const d = Math.hypot(p.x - o.x, p.y - o.y)
    const visible = d < sense * (p.g.t.glow ? 1.6 : 1)
    if (!visible) return
    const sp = st(p.g)
    if (d < td && canEat(p.g, sp, o.g, sx)) { threat = p; td = d }
    else if (d < pd && canEat(o.g, sx, p.g, sp) && !(p.g.t.toxin > o.g.t.detox && o.g.t.nerves + o.g.t.eyes > 0)) { prey = p; pd = d }
  })
  const t = threat as Org | null
  if (t && td < sense * (o.g.t.mechano >= 2 ? 1 : 0.75)) {
    o.mode = 3; o.tx = o.x - (t.x - o.x) * 3; o.ty = o.y - (t.y - o.y) * 3
    return
  }
  const st0 = stress(o, sx, env)
  const { lo, hi } = comfort(o.g)
  const harmful = (x: number, y: number) => { const e = envAt(s, x, y); return e.temp > hi + 2 || e.temp < lo - 2 || e.toxic * (1 - 0.45 * o.g.t.detox) > 0.15 }
  if (st0 > sx.maxEnergy * 0.0008) {
    const local = (k: Zone['kind']) => s.zones.filter((z) => z.kind === k && Math.hypot(o.x - z.x, o.y - z.y) < z.r)
    const nearestOf = (k: Zone['kind']) => s.zones.filter((z) => z.kind === k).reduce<Zone | null>((a, z) => (!a || Math.hypot(o.x - z.x, o.y - z.y) < Math.hypot(o.x - a.x, o.y - a.y) ? z : a), null)
    // too hot or too cold: get out of a local vent/cold current, else seek the opposite refuge
    const bad = env.toxic > 0.05 ? local('toxic') : env.temp > hi ? local('vent') : env.temp < lo ? local('cold') : []
    if (bad.length) { const z = bad[0]; o.mode = 5; o.tx = o.x + (o.x - z.x) * 2 + range(r, -20, 20); o.ty = o.y + (o.y - z.y) * 2 + range(r, -20, 20); return }
    const refuge = env.temp > hi ? nearestOf('cold') : env.temp < lo ? nearestOf('vent') : null
    if (refuge) {
      // aim for the refuge's mild outer band, not its extreme centre
      const a = Math.atan2(o.y - refuge.y, o.x - refuge.x) + range(r, -0.4, 0.4), d = refuge.r * 0.8
      o.mode = 5; o.tx = refuge.x + Math.cos(a) * d; o.ty = refuge.y + Math.sin(a) * d
      return
    }
  }
  if (s.player.rally && me && me !== o && isKin(s, o) && Math.hypot(me.x - o.x, me.y - o.y) < 320) {
    o.mode = 4; o.tx = me.x + range(r, -25, 25); o.ty = me.y + range(r, -25, 25)
    return
  }
  if (o.e < sx.maxEnergy * 0.92) {
    const p = prey as Org | null
    let fx = 0, fy = 0, fd = Infinity
    near(fg, o.x, o.y, sense, (j) => {
      const f = s.food[j]
      const d = (f.x - o.x) ** 2 + (f.y - o.y) ** 2
      if (d < fd && !harmful(f.x, f.y)) { fd = d; fx = f.x; fy = f.y }
    })
    fd = Math.sqrt(fd)
    if (p && (pd < fd * 1.8 || sx.plantDigest < 0.7)) { o.mode = 2; o.tx = p.x; o.ty = p.y; return }
    if (fd < Infinity) { o.mode = 1; o.tx = fx; o.ty = fy; return }
  }
  // photosynthesisers drift toward light; others wander
  if (o.g.t.chloro > 0 && env.light < 0.9 && chance(r, 0.5)) {
    const sun = s.zones.filter((z) => z.kind === 'sun')
    if (sun.length) { const z = sun.reduce((a, b) => (Math.hypot(a.x - o.x, a.y - o.y) < Math.hypot(b.x - o.x, b.y - o.y) ? a : b)); o.mode = 0; o.tx = z.x + range(r, -40, 40); o.ty = z.y + range(r, -40, 40); return }
  }
  if (o.mode !== 0 || Math.hypot(o.tx - o.x, o.ty - o.y) < 6) { o.mode = 0; o.tx = clamp(o.x + range(r, -90, 90), 10, W - 10); o.ty = clamp(o.y + range(r, -90, 90), 10, H - 10) }
}

// ------------------------------------------------------------------ reproduction and speciation
function reproduce(s: S1, parent: Org, chosen: Mutation | null): Org[] {
  const r = s.rng
  const sx = st(parent.g)
  const n = Math.min(sx.offspring, ORG_CAP + (parent.id === s.player.id ? PLAYER_MARGIN : 0) - s.orgs.length)
  if (n <= 0) return []
  const e0 = parent.e
  parent.e = e0 * 0.42
  const kids: Org[] = []
  const playerChild = parent.id === s.player.id
  for (let k = 0; k < n; k++) {
    const g = cloneGenome(parent.g)
    const notes: string[] = []
    if (chosen) applyMutation(g, chosen)
    // blind mutation: frequent for everyone, rarer surprises for the player's chosen line
    if (chance(r, playerChild ? 0.08 : 0.14)) {
      const opts = possibleMutations(g)
      if (opts.length) {
        const m = pickWeighted(r, opts, (x) => (x.delta > 0 ? 3 : 1.2))
        notes.push(describeMutation(g, m).title)
        applyMutation(g, m)
      }
    }
    g.hue = (g.hue + range(r, -0.025, 0.025) + 1) % 1
    g.hue2 = (g.hue2 + range(r, -0.04, 0.04) + 1) % 1
    if (chance(r, 0.03)) g.pattern = rint(r, 4)
    let sp = speciesOf(s, parent.sp)!
    if (distance(g, sp.rep) >= SPECIATION_DISTANCE) {
      const old = sp
      sp = newSpecies(s, g, old.id, parent.lin)
      if (parent.lin && parent.lin === s.player.lin) {
        s.stats.kinSpecies++
        say(s, 'species', `New species: ${sp.name}`, narrate('branch', lang(s), { name: sp.name, parent: old.name }, s.tick), { key: 'branch' })
        milestone(s, 'branch', 'Your lineage branched', `Your kin split into more than one species. Each branch can take its own path.`)
      }
    }
    const a = rnd(r) * 6.283
    const c = spawnOrg(s, g, sp.id, parent.lin, clamp(parent.x + Math.cos(a) * sx.radius * 1.6, 2, W - 2), clamp(parent.y + Math.sin(a) * sx.radius * 1.6, 2, H - 2), parent.id, parent.gen + 1, (e0 * 0.5) / n)
    if (notes.length && playerChild && k === 0) say(s, 'story', 'Unexpected mutation', narrate('unexpected', lang(s), { title: notes[0] }, s.tick))
    if (c.lin && c.lin === s.player.lin) {
      s.stats.kinBorn++
      for (const ch of s.choices) if (ch.m.delta > 0 && c.g.t[ch.m.trait] >= ch.level) ch.carriers++
    }
    kids.push(c)
  }
  return kids
}

// ------------------------------------------------------------------ player actions
export function canDivide(s: S1): boolean {
  const p = player(s)
  if (!p || s.offers || s.over) return false
  const sx = st(p.g)
  return p.e >= sx.maxEnergy * DIVIDE_AT && p.age >= sx.maturity * 0.6 && s.orgs.length < ORG_CAP + PLAYER_MARGIN
}
export function divideProgress(s: S1) {
  const p = player(s)
  if (!p) return { energy: 0, age: 0 }
  const sx = st(p.g)
  return { energy: Math.min(1, p.e / (sx.maxEnergy * DIVIDE_AT)), age: Math.min(1, p.age / (sx.maturity * 0.6)) }
}

/** ask for division: offers three possible mutations (the game waits for a choice) */
export function requestDivision(s: S1): boolean {
  if (!canDivide(s)) return false
  const p = player(s)!
  const opts = possibleMutations(p.g)
  const offers: Mutation[] = []
  const pool = [...opts]
  // one card is always a step toward a new form, when one is possible (a body plan, nerves, or the size they need)
  const progress = pool.filter((m) => m.delta > 0 && (m.trait === 'body' || m.trait === 'nerves' || (m.trait === 'size' && p.g.t.size < 4 && !pool.some((x) => x.trait === 'body' && x.delta > 0))))
  if (progress.length) { const m = pickOne(s.rng, progress); offers.push(m); pool.splice(pool.indexOf(m), 1) }
  while (offers.length < 3 && pool.length) {
    const m = pickWeighted(s.rng, pool, (x) => (x.delta > 0 ? (x.trait === 'body' || x.trait === 'nerves' ? 4 : 3) : 0.8))
    offers.push(m)
    pool.splice(pool.indexOf(m), 1)
  }
  s.offers = offers
  return true
}

/** resolve division with offer `index`, or null to keep the genome as it is */
export function chooseMutation(s: S1, index: number | null) {
  const p = player(s)
  const m = index === null || !s.offers ? null : s.offers[index]
  s.offers = null
  if (!p) return
  const before = p.g
  const title = m ? describeMutation(before, m).title : ''
  const kids = reproduce(s, p, m)
  if (!kids.length) return
  const child = kids[0]
  // single cells and colonies divide by fission: the parent becomes a second daughter, with the same change
  if (p.g.t.body <= 1) {
    const g = cloneGenome(child.g)
    g.hue = p.g.hue
    p.g = g
    p.age = 0
    p.gen = child.gen
    p.born = s.tick
    if (p.lin === s.player.lin) s.stats.kinBorn++
  }
  s.player.id = child.id
  s.player.divisions++
  s.player.gen = child.gen
  if (m) {
    s.choices.push({ tick: s.tick, gen: child.gen, m, level: child.g.t[m.trait], title, carriers: kids.length })
    say(s, 'choice', title, narrate('choice', lang(s), { title: title.toLowerCase(), gen: child.gen }, s.tick), { key: `${m.trait}` })
    const d = DEF[m.trait]
    if (m.delta > 0 && d.science && !s.milestones.includes(`trait_${m.trait}`)) { s.milestones.push(`trait_${m.trait}`); say(s, 'milestone', d.name, d.pro, { science: d.science, key: `trait_${m.trait}` }) }
    if (m.trait === 'body' && m.delta > 0) eraChange(s, 'body', child.g.t.body)
    if (m.trait === 'nerves' && m.delta > 0) eraChange(s, 'nerves', child.g.t.nerves)
  } else say(s, 'story', `Generation ${child.gen}`, narrate('divide', lang(s), { gen: child.gen }, s.tick))
  if (s.player.divisions === 1) milestone(s, 'first_division', 'First division', 'You made copies of yourself. Each will live its own life.')
  recordForm(s, child)
  checkUnlocks(s)
}

function eraChange(s: S1, kind: 'body' | 'nerves', level: number) {
  const key = `${kind}_${level}`
  if (s.milestones.includes(key)) return
  s.milestones.push(key)
  const name = kind === 'body' ? FORM_NAMES[level] : levelName('nerves', level)
  say(s, 'era', kind === 'body' ? `A new form: ${name}` : `A new mind: ${name}`, kind === 'body' ? DEF.body.pro : DEF.nerves.pro, { key, science: kind === 'body' ? DEF.body.science : DEF.nerves.science })
}

function recordForm(s: S1, o: Org) {
  const last = s.forms[s.forms.length - 1]
  if (last && distance(last.g, o.g) < 0.2 && last.sp === o.sp) return
  s.forms.push({ tick: s.tick, gen: o.gen, g: cloneGenome(o.g), sp: o.sp })
  if (s.forms.length > 80) s.forms.splice(1, 1)
}

/** become another living member of your lineage */
export function takeControl(s: S1, id: number): boolean {
  const o = s.orgs.find((x) => x.id === id)
  if (!o || !isKin(s, o) || s.over) return false
  if (o.id === s.player.id) return true
  s.player.id = o.id
  s.player.gen = o.gen
  s.player.switches++
  s.offers = null
  say(s, 'story', 'A different body', narrate('control', lang(s), { name: speciesOf(s, o.sp)?.name ?? '', gen: o.gen }, s.tick))
  recordForm(s, o)
  return true
}

export function toggleRally(s: S1) {
  const p = player(s)
  if (p && p.g.t.signal >= 1) s.player.rally = !s.player.rally
}

function continueAfterDeath(s: S1, dead: Org) {
  s.player.deaths++
  const kin = s.orgs.filter((o) => isKin(s, o))
  if (!kin.length) {
    s.over = { tick: s.tick, cause: dead.dead ?? 'died' }
    s.player.id = null
    say(s, 'death', 'Extinction', narrate('extinction', lang(s), { cause: dead.dead ?? 'died' }, s.tick), { key: 'extinction' })
    return
  }
  // the closest relative by genes (so the changes you chose stay with you), then the nearest
  const score = (o: Org) => distance(o.g, dead.g) * 100 + Math.hypot(o.x - dead.x, o.y - dead.y) * 0.2 - o.gen
  const next = kin.reduce((a, b) => (score(b) < score(a) ? b : a))
  s.player.id = next.id
  s.player.gen = next.gen
  s.offers = null
  say(s, 'death', 'You died', narrate('death_continue', lang(s), { cause: (dead.dead ?? 'died').replace(/^was /, 'were '), gen: next.gen }, s.tick))
  recordForm(s, next)
}

// ------------------------------------------------------------------ census, milestones, unlocks
function census(s: S1) {
  const counts = new Map<number, number>()
  let kin = 0, maxGen = 0
  for (const o of s.orgs) {
    counts.set(o.sp, (counts.get(o.sp) ?? 0) + 1)
    if (isKin(s, o)) { kin++; maxGen = Math.max(maxGen, o.gen) }
  }
  s.stats.peakKin = Math.max(s.stats.peakKin, kin)
  s.stats.maxGen = Math.max(s.stats.maxGen, maxGen)
  let alive = 0
  for (const sp of s.species) {
    if (sp.extinct !== null) continue
    sp.count = counts.get(sp.id) ?? 0
    sp.peak = Math.max(sp.peak, sp.count)
    if (sp.count === 0) {
      sp.extinct = s.tick
      const mine = sp.lin === s.player.lin
      if (sp.peak >= 8 && !mine && !s.over) say(s, 'species', `${sp.name} extinct`, narrate('rival_extinct', lang(s), { name: sp.name }, s.tick), { key: 'rival_extinct' })
      continue
    }
    alive++
    // independent paths to intelligence
    if (!sp.smart && sp.lin !== s.player.lin) {
      const any = s.orgs.find((o) => o.sp === sp.id && o.g.t.nerves >= 2)
      if (any) { sp.smart = true; say(s, 'species', `${sp.name} are getting smarter`, narrate('smart_rival', lang(s), { name: sp.name }, s.tick), { key: 'smart_rival' }) }
    }
  }
  s.stats.peakSpecies = Math.max(s.stats.peakSpecies, alive)
  for (const n of [5, 10, 25, 50, 100, 200, 400]) if (s.player.gen >= n) milestone(s, `gen_${n}`, `Generation ${n}`, narrate('generation', lang(s), { n }, n))
  if (kin >= 100) milestone(s, 'kin_100', 'A hundred kin', narrate('kin_100', lang(s), {}, s.tick))
  // immigration keeps an emptied sea from staying empty
  if (s.orgs.length < 40 && s.tick % 900 === 0) {
    const r = s.rng
    const g = randomGenome(r, pickOne(r, ['grazer', 'hunter', 'sprinter', 'armoured', 'toxic', 'vent', 'drifter']))
    const sp = newSpecies(s, g, null, 0)
    const x = rnd(r) < 0.5 ? 30 : W - 30, y = range(r, 60, H - 60)
    for (let i = 0; i < 10; i++) spawnOrg(s, cloneGenome(g), sp.id, 0, x + range(r, -20, 20), y + range(r, -40, 40))
    say(s, 'species', 'Newcomers', narrate('immigrants', lang(s), { name: sp.name }, s.tick))
  }
}

function checkUnlocks(s: S1) {
  const p = player(s)
  if (!p) return
  for (const u of UNLOCKS) if (!s.unlocked.includes(u.key) && u.test(p.g.t)) {
    s.unlocked.push(u.key)
    say(s, 'unlock', u.title, u.text, { key: `unlock_${u.key}` })
  }
}

// ------------------------------------------------------------------ disasters
function disasters(s: S1) {
  const r = s.rng
  const d = s.disaster
  if (!d && s.tick >= s.nextDisasterAt - 600) {
    const def = pickWeighted(r, DISASTERS, (x) => x.weight)
    const start = s.nextDisasterAt
    s.disaster = { kind: def.kind, name: def.name, warnAt: start - (s.unlocked.includes('forecast') ? 600 : 240), start, end: start + def.duration, x: range(r, 200, W - 200), y: range(r, 150, H - 150), r: 230, before: null }
    return
  }
  if (!d) return
  const def = DISASTERS.find((x) => x.kind === d.kind)!
  if (s.tick === d.warnAt) say(s, 'disaster', s.unlocked.includes('forecast') ? `Coming: ${d.name}` : 'Something is coming', narrate('disaster_warn', lang(s), { name: d.name }, s.tick), { key: 'warn' })
  if (s.tick === d.start) {
    const kin = s.orgs.filter((o) => isKin(s, o))
    const resist = def.resist
    d.before = { all: s.orgs.length, kin: kin.length, withIds: resist ? kin.filter((o) => o.g.t[resist] > 0).map((o) => o.id) : [], withoutIds: resist ? kin.filter((o) => o.g.t[resist] === 0).map((o) => o.id) : [] }
    say(s, 'disaster', d.name, narrate('disaster_start', 2, { name: d.name, what: def.what }, s.tick), { key: `disaster_${d.kind}`, science: def.science })
    if (d.kind === 'meteor') {
      // the impact: everything near it dies at once
      for (const o of s.orgs) if (Math.hypot(o.x - d.x, o.y - d.y) < d.r) o.dead = 'was killed by the meteor impact'
      const me = player(s)
      const meDead = me?.dead ? me : null
      s.orgs = s.orgs.filter((o) => !o.dead)
      s.food = s.food.filter((f) => Math.hypot(f.x - d.x, f.y - d.y) > d.r)
      if (meDead) continueAfterDeath(s, meDead)
    }
  }
  if (s.tick === d.end) {
    const alive = new Set(s.orgs.map((o) => o.id))
    const b = d.before
    const kinNow = s.orgs.filter((o) => isKin(s, o)).length
    if (b) {
      const surv = (ids: number[]) => ids.filter((id) => alive.has(id)).length
      say(s, 'disaster', `${d.name} over`, narrate('disaster_end', lang(s), { name: d.name.toLowerCase(), survived: kinNow }, s.tick), { key: 'disaster_end' })
      if (def.resist && b.withIds.length >= 3 && b.withoutIds.length >= 3) {
        const a = surv(b.withIds) / b.withIds.length, c = surv(b.withoutIds) / b.withoutIds.length
        const choice = s.choices.find((x) => x.m.trait === def.resist && x.m.delta > 0)
        if (a > c + 0.15) say(s, 'story', 'A choice that mattered', `${Math.round(a * 100)}% of your kin with ${DEF[def.resist].name.toLowerCase()} survived the ${d.name.toLowerCase()}, against ${Math.round(c * 100)}% of those without${choice ? ` (you chose it in generation ${choice.gen})` : ''}.`, { key: 'consequence' })
      }
      if (b.all > 30 && s.orgs.length < b.all * 0.5) {
        s.stats.massExtinctions++
        say(s, 'disaster', 'Mass extinction', narrate('mass_extinction', lang(s), {}, s.tick), { key: 'mass_extinction' })
      }
      if (!s.over && kinNow > 0) {
        s.stats.survived.push(d.name)
        milestone(s, `survived_${d.kind}`, `Survived: ${d.name}`, `Your lineage made it through the ${d.name.toLowerCase()}.`, def.science)
      }
    }
    s.disaster = null
    s.nextDisasterAt = s.tick + 1800 + rint(r, 2600)
  }
}

// ------------------------------------------------------------------ summaries for the interface
export function kinCount(s: S1) { return s.orgs.reduce((n, o) => n + (isKin(s, o) ? 1 : 0), 0) }
export function aliveSpecies(s: S1) { return s.species.filter((x) => x.extinct === null) }
export function formName(g: Genome) { return FORM_NAMES[g.t.body] }
export { TRAITS, type Genome, type Mutation, type Trait }
