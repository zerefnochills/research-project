/**
 * Life Story: a scripted life-simulation GAME. It is not the research simulation.
 *
 * - The march of eras (cells -> animals -> tribes -> nomads -> villages) is a
 *   script triggered by time and head-count, not an evolutionary outcome.
 * - Individual lives (births, couples, deaths, moves) come from simple seeded
 *   rules, so a seed always replays the same story.
 * - Nothing here is stored on the server or mixed with experiment data.
 */

export type Kind = 'cell' | 'animal' | 'human'
export type Sex = 'f' | 'm'
export type LifeStage = 'baby' | 'child' | 'adult' | 'elder'
/** Column types of the side-on world: sea, beach, grass, forest, hills. */
export const T = { SEA: 0, BEACH: 1, GRASS: 2, FOREST: 3, HILLS: 4 } as const
/** Rows are counted from the top of the sky; the sea surface is at this row. */
export const SEA_LEVEL = 40
export const ROWS = 68

export const ERAS = [
  { key: 'cells', name: 'Cells', blurb: 'Tiny cells drift in a warm shallow sea, feeding and splitting in two.' },
  { key: 'animals', name: 'Animals', blurb: 'Life has crawled onto land. Grazing animals roam the grass in herds.' },
  { key: 'tribes', name: 'Tribes', blurb: 'The first people gather around a fire, gathering berries and hunting.' },
  { key: 'nomads', name: 'Nomads', blurb: 'Bands carry their tents across the land, moving on when food runs low.' },
  { key: 'villages', name: 'Villages', blurb: 'Families settle down, build huts and farm fields around their village.' },
] as const

export const YEAR = 24 // ticks per year

export interface Being {
  id: number
  kind: Kind
  name: string
  family: string
  sex: Sex
  species: number // animals: herd species; humans: 0
  x: number; tx: number // column (land creatures walk along the surface)
  y: number; ty: number // depth row, used only by cells swimming in the sea
  born: number // tick
  maxAge: number // years
  energy: number // 0..1
  alive: boolean
  died: number | null
  cause: string | null
  parents: number[]
  partner: number | null
  children: number[]
  band: number | null
  job: string | null
  life: string[] // this being's own story, newest last
}

export interface Band {
  id: number
  name: string
  cx: number
  settled: boolean
  founded: number
  movedAt: number
  homes: { x: number; family: string }[]
  fields: { x: number }[]
  alive: boolean
}

export interface LogEntry { tick: number; text: string; who?: number; kind: 'birth' | 'death' | 'couple' | 'era' | 'band' | 'move' }

export interface World {
  seed: number
  W: number
  terrain: Uint8Array // per column, T.*
  surface: Uint8Array // per column: row of the ground (or seabed) top
  trees: Uint8Array // per column: 0 none, else tree height in rows
  food: Float32Array // per column
  tick: number
  era: number
  beings: Being[]
  byId: Map<number, Being>
  bands: Band[]
  log: LogEntry[]
  nextId: number
  rng: () => number
}

// ------------------------------------------------------------------ randomness and names
export function mulberry32(seed: number) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
const pick = <X,>(r: () => number, a: readonly X[]): X => a[Math.floor(r() * a.length)]
const ON = ['A', 'E', 'I', 'O', 'U', 'Ka', 'Ta', 'Ri', 'Mo', 'Na', 'Le', 'Sa', 'Ve', 'Do', 'Ju', 'Ha', 'Zi', 'Bo', 'Fe', 'Ny']
const MID = ['ra', 'li', 'mo', 'na', 'ke', 'su', 'vi', 'to', 'ba', 'ri', 'en', 'el', 'an']
const END_F = ['a', 'ia', 'e', 'is', 'ra', 'na', 'ya']
const END_M = ['o', 'an', 'ek', 'us', 'ir', 'on', 'am']
const FAM_A = ['Ash', 'Bran', 'Cor', 'Dun', 'Esk', 'Fen', 'Gal', 'Hol', 'Ivr', 'Kesh', 'Lom', 'Mar', 'Nor', 'Orr', 'Pell', 'Rud', 'Sol', 'Tam', 'Vel', 'Wyn']
const FAM_B = ['', 'a', 'en', 'is', 'ar', 'o', 'ik', 'ell']
const BAND_A = ['Ora', 'Tel', 'Sun', 'Riv', 'Kal', 'Mesa', 'Ahn', 'Bel', 'Cael', 'Doro', 'Ena', 'Fal']
const BAND_B = ['', 'ka', 'ven', 'dor', 'mira', 'thal', 'su', 'ra']
const firstName = (r: () => number, sex: Sex) => pick(r, ON) + (r() < 0.6 ? pick(r, MID) : '') + pick(r, sex === 'f' ? END_F : END_M)
const familyName = (r: () => number) => pick(r, FAM_A) + pick(r, FAM_B)
const bandName = (r: () => number) => pick(r, BAND_A) + pick(r, BAND_B)

// ------------------------------------------------------------------ terrain
function noise1(W: number, r: () => number, cell: number): Float32Array {
  const g = Float32Array.from({ length: Math.ceil(W / cell) + 2 }, () => r())
  const out = new Float32Array(W)
  for (let x = 0; x < W; x++) {
    const f = x / cell, i = Math.floor(f), u = f - i, s = u * u * (3 - 2 * u)
    out[x] = g[i] + (g[i + 1] - g[i]) * s
  }
  return out
}

function makeLand(W: number, r: () => number) {
  const n1 = noise1(W, r, 60), n2 = noise1(W, r, 17), n3 = noise1(W, r, 5), nf = noise1(W, r, 23)
  const surface = new Uint8Array(W), terrain = new Uint8Array(W), trees = new Uint8Array(W)
  const shore = 46
  for (let x = 0; x < W; x++) {
    // a continent between two seas
    const e = Math.min(x, W - 1 - x)
    const land = Math.min(1, Math.max(0, (e - shore) / 40))
    const h = SEA_LEVEL + 9 - land * (8 + 14 * n1[x] + 6 * n2[x]) - 1.5 * n3[x]
    surface[x] = Math.round(Math.max(18, Math.min(ROWS - 8, h)))
  }
  for (let x = 0; x < W; x++) {
    const s = surface[x]
    if (s >= SEA_LEVEL) terrain[x] = T.SEA
    else if (s >= SEA_LEVEL - 2 && (surface[Math.max(0, x - 6)] >= SEA_LEVEL || surface[Math.min(W - 1, x + 6)] >= SEA_LEVEL)) terrain[x] = T.BEACH
    else if (s < 26) terrain[x] = T.HILLS
    else terrain[x] = nf[x] > 0.58 ? T.FOREST : T.GRASS
  }
  for (let x = 1; x < W - 1; x++) {
    const t = terrain[x]
    const chance = t === T.FOREST ? 0.45 : t === T.GRASS ? 0.05 : t === T.HILLS ? 0.04 : 0
    if (r() < chance && !trees[x - 1]) trees[x] = 5 + Math.floor(r() * 6)
  }
  return { surface, terrain, trees }
}

// ------------------------------------------------------------------ helpers
export const ageYears = (w: World, b: Being) => ((b.died ?? w.tick) - b.born) / YEAR

export function stageOf(w: World, b: Being): LifeStage {
  const a = ageYears(w, b)
  if (b.kind === 'human') return a < 3 ? 'baby' : a < 14 ? 'child' : a < 56 ? 'adult' : 'elder'
  if (b.kind === 'animal') return a < 1 ? 'baby' : a < b.maxAge * 0.8 ? 'adult' : 'elder'
  return a < 0.3 ? 'baby' : 'adult'
}

const col = (w: World, x: number) => Math.max(0, Math.min(w.W - 1, Math.floor(x)))
const ter = (w: World, x: number) => w.terrain[col(w, x)]
const wet = (t: number) => t === T.SEA
const land = (t: number) => t !== T.SEA
const year = (w: World) => Math.floor(w.tick / YEAR)

function say(w: World, kind: LogEntry['kind'], text: string, who?: number) {
  w.log.push({ tick: w.tick, text, who, kind })
  if (w.log.length > 400) w.log.splice(0, w.log.length - 400)
}
function note(w: World, b: Being, text: string) {
  b.life.push(`Year ${year(w)}: ${text}`)
}

function spawn(w: World, kind: Kind, x: number, y: number, o: Partial<Being> = {}): Being {
  // y matters only for cells (a depth row in the sea)
  const r = w.rng
  const sex: Sex = r() < 0.5 ? 'f' : 'm'
  const b: Being = {
    id: w.nextId++, kind, sex, species: 0, x, y, tx: x, ty: y, born: w.tick,
    name: kind === 'human' ? firstName(r, o.sex ?? sex) : '', family: '',
    maxAge: kind === 'human' ? 58 + r() * 30 : kind === 'animal' ? 9 + r() * 8 : 3 + r() * 4,
    energy: 0.7, alive: true, died: null, cause: null, parents: [], partner: null, children: [], band: null, job: null, life: [],
    ...o,
  }
  w.beings.push(b)
  w.byId.set(b.id, b)
  return b
}

/** a random column of an acceptable type, optionally near a column */
function randomCol(w: World, ok: (t: number) => boolean, near?: { x: number; r: number }): number | null {
  for (let k = 0; k < 200; k++) {
    const x = near ? near.x + (w.rng() * 2 - 1) * near.r : w.rng() * w.W
    if (x < 0 || x >= w.W) continue
    if (ok(ter(w, x))) return Math.floor(x) + 0.5
  }
  return null
}
const seaDepth = (w: World, x: number) => SEA_LEVEL + 1 + w.rng() * Math.max(1, w.surface[col(w, x)] - SEA_LEVEL - 2)

function die(w: World, b: Being, cause: string) {
  b.alive = false
  b.died = w.tick
  b.cause = cause
  if (b.partner !== null) {
    const p = w.byId.get(b.partner)
    if (p?.alive) { p.partner = null; note(w, p, `lost their partner ${b.name}.`) }
  }
  if (b.kind === 'human') {
    const kids = b.children.length
    const grand = b.children.reduce((s, c) => s + (w.byId.get(c)?.children.length ?? 0), 0)
    const age = Math.floor(ageYears(w, b))
    note(w, b, `died ${cause} at ${age}.`)
    say(w, 'death', `${b.name} ${b.family} died ${cause} at ${age}${kids ? `, leaving ${kids} ${kids === 1 ? 'child' : 'children'}${grand ? ` and ${grand} grandchildren` : ''}` : ''}.`, b.id)
  }
}

// ------------------------------------------------------------------ creation
export function createWorld(seed: number, W = 480): World {
  const rng = mulberry32(seed)
  const { surface, terrain, trees } = makeLand(W, rng)
  const food = new Float32Array(W)
  for (let i = 0; i < W; i++) food[i] = terrain[i] === T.GRASS ? 0.6 : terrain[i] === T.FOREST ? 0.8 : terrain[i] === T.HILLS ? 0.3 : 0
  const w: World = { seed, W, terrain, surface, trees, food, tick: 0, era: 0, beings: [], byId: new Map(), bands: [], log: [], nextId: 1, rng }
  for (let k = 0; k < 24; k++) {
    const x = randomCol(w, wet, { x: k % 2 ? 24 : W - 24, r: 22 })
    if (x !== null) spawn(w, 'cell', x, seaDepth(w, x), { species: Math.floor(rng() * 3) })
  }
  say(w, 'era', 'Year 0: the story begins in a warm, shallow sea.')
  return w
}

// ------------------------------------------------------------------ the era script
function advanceEra(w: World) {
  const living = (k: Kind) => w.beings.filter((b) => b.alive && b.kind === k)
  const y = year(w)
  if (w.era === 0 && (y >= 25 || living('cell').length >= 140)) {
    w.era = 1
    say(w, 'era', `Year ${y}: some cells near the shore have become the first land animals.`)
    const shore = living('cell').filter((c) => land(ter(w, c.x - 6)) || land(ter(w, c.x + 6)))
    for (let s = 0; s < 3; s++) {
      const at = randomCol(w, (t) => t === T.GRASS)
      if (at === null) continue
      for (let k = 0; k < 6; k++) {
        const x = randomCol(w, (t) => t === T.GRASS || t === T.FOREST, { x: at, r: 6 }) ?? at
        spawn(w, 'animal', x, 0, { species: s })
      }
    }
    for (const c of shore.slice(0, 6)) die(w, c, 'crawling ashore')
  } else if (w.era === 1 && (y >= 70 || living('animal').length >= 90)) {
    w.era = 2
    const at = randomCol(w, (t) => t === T.GRASS) ?? w.W / 2
    const band = newBand(w, at)
    say(w, 'era', `Year ${y}: the first people gather around a fire. They call their tribe ${band.name}.`)
    const fams = [familyName(w.rng), familyName(w.rng), familyName(w.rng)]
    for (let k = 0; k < 10; k++) {
      const sex: Sex = k % 2 ? 'm' : 'f'
      const x = randomCol(w, land, { x: at, r: 4 }) ?? at
      const b = spawn(w, 'human', x, 0, { sex, family: fams[k % 3], band: band.id, energy: 0.8 })
      b.born = w.tick - Math.floor((16 + w.rng() * 14) * YEAR)
      b.name = firstName(w.rng, sex)
      note(w, b, `was one of the first people of ${band.name}.`)
    }
  } else if (w.era === 2 && (y >= 150 || living('human').length >= 32)) {
    w.era = 3
    say(w, 'era', `Year ${y}: food near camp runs short, so the people pack their tents and become nomads.`)
  } else if (w.era === 3 && (y >= 260 || living('human').length >= 60)) {
    w.era = 4
    say(w, 'era', `Year ${y}: the bands find good land by the water and settle into villages.`)
    for (const band of w.bands.filter((b) => b.alive)) settle(w, band)
  }
}

function newBand(w: World, x: number): Band {
  const b: Band = { id: w.bands.length + 1, name: bandName(w.rng), cx: x, settled: false, founded: w.tick, movedAt: w.tick, homes: [], fields: [], alive: true }
  w.bands.push(b)
  return b
}

function settle(w: World, band: Band) {
  // the flattest stretch of grass nearby, with water or forest within reach, becomes the village
  let best = band.cx, score = -1e9
  for (let k = 0; k < 60; k++) {
    const x = randomCol(w, (t) => t === T.GRASS, { x: band.cx, r: 30 })
    if (x === null || w.bands.some((o) => o !== band && o.alive && o.settled && Math.abs(o.cx - x) < 36)) continue
    let s = 0
    for (let dx = -10; dx <= 10; dx++) {
      const t = ter(w, x + dx)
      s += t === T.GRASS ? 1 : t === T.FOREST ? 0.6 : t === T.BEACH ? 0.8 : t === T.SEA ? 0.4 : 0
      s -= Math.abs(w.surface[col(w, x + dx)] - w.surface[col(w, x)]) * 0.4
    }
    if (s > score) { score = s; best = x }
  }
  band.cx = best
  band.settled = true
  say(w, 'band', `${band.name} became a village.`)
}

function buildHomes(w: World, band: Band) {
  const members = w.beings.filter((b) => b.alive && b.band === band.id && b.kind === 'human')
  const fams = [...new Set(members.filter((m) => stageOf(w, m) !== 'child' && stageOf(w, m) !== 'baby').map((m) => m.family))]
  const used = (x: number, gap: number) => band.homes.some((h) => Math.abs(h.x - x) < gap) || band.fields.some((f) => Math.abs(f.x - x) < gap)
  for (const f of fams) {
    if (band.homes.some((h) => h.family === f)) continue
    const x = randomCol(w, (t) => t === T.GRASS || t === T.BEACH || t === T.FOREST, { x: band.cx, r: (band.settled ? 6 : 4) + band.homes.length * 2.2 })
    if (x !== null && !used(x, band.settled ? 4 : 3)) band.homes.push({ x, family: f })
  }
  band.homes = band.homes.filter((h) => fams.includes(h.family))
  if (band.settled && band.fields.length < band.homes.length) {
    const x = randomCol(w, (t) => t === T.GRASS, { x: band.cx, r: 10 + band.homes.length * 3 })
    if (x !== null && !used(x, 4)) band.fields.push({ x })
  }
}

// ------------------------------------------------------------------ one tick
export function step(w: World) {
  const r = w.rng
  w.tick++
  const isYear = w.tick % YEAR === 0
  // plants regrow; village fields yield extra
  for (let i = 0; i < w.food.length; i++) {
    const t = w.terrain[i]
    if (t === T.GRASS) w.food[i] = Math.min(1, w.food[i] + 0.012)
    else if (t === T.FOREST) w.food[i] = Math.min(1, w.food[i] + 0.016)
    else if (t === T.HILLS) w.food[i] = Math.min(0.6, w.food[i] + 0.005)
    else if (t === T.BEACH) w.food[i] = Math.min(0.4, w.food[i] + 0.004) // shellfish and seaweed
  }
  for (const band of w.bands) for (const f of band.fields) for (let dx = -1; dx <= 1; dx++) { const i = col(w, f.x + dx); w.food[i] = Math.min(1.6, w.food[i] + 0.012) }

  const alive = w.beings.filter((b) => b.alive)
  const counts = { cell: 0, animal: 0, human: 0 }
  for (const b of alive) counts[b.kind]++

  for (const b of alive) {
    if (!b.alive) continue
    const st = stageOf(w, b)
    const age = ageYears(w, b)
    // --- choose where to go
    if (r() < 0.08 || Math.hypot(b.tx - b.x, b.ty - b.y) < 0.3) chooseTarget(w, b, st)
    const sp = b.kind === 'cell' ? 0.05 : b.kind === 'animal' ? 0.09 : st === 'baby' ? 0.05 : st === 'elder' ? 0.06 : 0.1
    if (b.kind === 'cell') {
      const dx = b.tx - b.x, dy = b.ty - b.y, d = Math.hypot(dx, dy)
      if (d > 0.01) {
        const nx = b.x + (dx / d) * Math.min(sp, d), ny = b.y + (dy / d) * Math.min(sp, d)
        if (wet(ter(w, nx)) && ny > SEA_LEVEL && ny < w.surface[col(w, nx)]) { b.x = nx; b.y = ny } else { b.tx = b.x; b.ty = b.y }
      }
    } else {
      const dx = b.tx - b.x
      // steep slopes slow walkers down
      const climb = Math.abs(w.surface[col(w, b.x + Math.sign(dx))] - w.surface[col(w, b.x)])
      const nx = b.x + Math.sign(dx) * Math.min(sp / (1 + climb * 0.6), Math.abs(dx))
      if (Math.abs(dx) > 0.01 && land(ter(w, nx))) b.x = nx
      else b.tx = b.x
    }
    // --- eat and spend
    b.energy -= b.kind === 'cell' ? 0.002 : b.kind === 'animal' ? 0.004 : 0.0035
    if (b.kind === 'cell') {
      const shallow = b.y < SEA_LEVEL + 8 ? 1 : 0.6 // sunlit water near the surface feeds more
      b.energy = Math.min(1, b.energy + 0.014 * shallow * Math.max(0.1, 1 - counts.cell / 150))
    } else {
      const i = col(w, b.x)
      const take = Math.min(w.food[i], b.kind === 'animal' ? 0.05 : 0.04)
      if (b.energy < 0.95 && take > 0.01) { w.food[i] -= take; b.energy = Math.min(1, b.energy + take * (b.kind === 'animal' ? 0.5 : 0.55)) }
      if (b.kind === 'human' && st !== 'baby' && st !== 'child' && b.energy < 0.5 && r() < 0.02) hunt(w, b)
    }
    // babies and children are fed by their family
    if (b.kind === 'human' && (st === 'baby' || st === 'child')) {
      const carer = b.parents.map((id) => w.byId.get(id)).find((p) => p?.alive && p.energy > 0.35)
      if (carer && b.energy < 0.6) { carer.energy -= 0.003; b.energy += 0.0045 }
    }
    // --- death
    if (b.energy <= 0) { die(w, b, b.kind === 'human' ? 'of hunger' : 'starving'); continue }
    if (age > b.maxAge) { die(w, b, 'of old age'); continue }
    if (isYear && b.kind === 'human') {
      const risk = st === 'baby' ? 0.025 : st === 'elder' ? 0.015 + (age - 56) * 0.004 : 0.0015
      if (r() < risk) { die(w, b, st === 'baby' ? 'of a fever' : 'of an illness'); continue }
    }
    // --- growing up
    if (b.kind === 'human' && isYear) {
      if (Math.floor(age) === 14) note(w, b, 'came of age.')
      if (Math.floor(age) === 56) note(w, b, 'became an elder.')
    }
    // --- reproduction
    reproduce(w, b, st, counts)
  }

  if (isYear) {
    for (const band of w.bands.filter((x) => x.alive)) yearlyBand(w, band)
    advanceEra(w)
  }
}

function chooseTarget(w: World, b: Being, st: LifeStage) {
  const r = w.rng
  if (b.kind === 'cell') {
    const x = randomCol(w, wet, { x: b.x, r: 4 })
    if (x !== null) { b.tx = x; b.ty = seaDepth(w, x) }
    return
  }
  const band = b.band !== null ? w.bands[b.band - 1] : null
  const homeR = band ? (band.settled ? 18 + band.homes.length * 2 : 14) : 30
  // young children stay near a parent
  if (b.kind === 'human' && (st === 'baby' || st === 'child')) {
    const p = b.parents.map((id) => w.byId.get(id)).find((q) => q?.alive)
    if (p) { b.tx = p.x + (r() - 0.5) * 3; return }
  }
  // herd animals keep close to their kind
  if (b.kind === 'animal' && r() < 0.5) {
    const mate = w.beings.find((o) => o.alive && o.kind === 'animal' && o.species === b.species && o !== b && Math.abs(o.x - b.x) < 14)
    if (mate) { b.tx = mate.x + (r() - 0.5) * 5; return }
  }
  // look around for the richest food
  let best: number | null = null, bf = -1
  const around = b.energy < 0.4 || !band ? b.x : band.cx
  for (let k = 0; k < 6; k++) {
    const x = randomCol(w, land, { x: around, r: band ? homeR : 14 })
    if (x === null) continue
    const f = w.food[col(w, x)]
    if (f > bf) { bf = f; best = x }
  }
  if (band && b.energy > 0.7 && r() < 0.5) best = band.cx + (r() - 0.5) * 8 // go home and rest
  if (best !== null) b.tx = best
}

function hunt(w: World, b: Being) {
  const prey = w.beings.find((o) => o.alive && o.kind === 'animal' && Math.abs(o.x - b.x) < 6)
  if (!prey) return
  if (w.rng() < 0.01) { die(w, b, 'in a hunting accident'); return }
  die(w, prey, 'hunted')
  // the catch is shared with the hunter's family
  const fam = w.beings.filter((o) => o.alive && o.kind === 'human' && o.band === b.band && o.family === b.family)
  for (const m of fam) m.energy = Math.min(1, m.energy + 0.6 / Math.max(1, fam.length) + 0.1)
  if (w.rng() < 0.15) note(w, b, 'brought home a catch for the family.')
}

function reproduce(w: World, b: Being, st: LifeStage, counts: Record<Kind, number>) {
  const r = w.rng
  if (b.kind === 'cell') {
    if (b.energy > 0.85 && counts.cell < 180 && r() < 0.08) {
      b.energy *= 0.5
      const c = spawn(w, 'cell', b.x, b.y, { species: b.species, energy: b.energy, parents: [b.id] })
      b.children.push(c.id)
      counts.cell++
    }
    return
  }
  if (b.kind === 'animal') {
    if (st === 'adult' && b.sex === 'f' && b.energy > 0.7 && counts.animal < 120 && r() < 0.03) {
      const mate = w.beings.find((o) => o.alive && o.kind === 'animal' && o.sex === 'm' && o.species === b.species && Math.abs(o.x - b.x) < 8 && stageOf(w, o) === 'adult')
      if (mate) {
        b.energy -= 0.3
        const c = spawn(w, 'animal', b.x, b.y, { species: b.species, energy: 0.5, parents: [b.id, mate.id] })
        b.children.push(c.id); mate.children.push(c.id)
        counts.animal++
      }
    }
    return
  }
  // humans: couples form, then have children
  const age = ageYears(w, b)
  if (st === 'adult' && b.partner === null && age > 17 && r() < 0.03) {
    const p = w.beings.find((o) => o.alive && o.kind === 'human' && o.partner === null && o.sex !== b.sex && o.band === b.band && stageOf(w, o) === 'adult'
      && ageYears(w, o) > 17 && Math.abs(ageYears(w, o) - age) < 12 && !o.parents.some((x) => b.parents.includes(x)) && !b.parents.includes(o.id) && !o.parents.includes(b.id)
      && Math.abs(o.x - b.x) < 20)
    if (p) {
      b.partner = p.id; p.partner = b.id
      note(w, b, `became partners with ${p.name} ${p.family}.`)
      note(w, p, `became partners with ${b.name} ${b.family}.`)
      say(w, 'couple', `${b.name} ${b.family} and ${p.name} ${p.family} became partners.`, b.id)
    }
  }
  if (b.sex === 'f' && b.partner !== null && age >= 18 && age <= 42 && b.energy > 0.5 && counts.human < 220 && b.children.filter((c) => w.byId.get(c)?.alive).length < 7 && r() < 0.009) {
    const dad = w.byId.get(b.partner)
    if (!dad?.alive) return
    const sex: Sex = r() < 0.5 ? 'f' : 'm'
    const c = spawn(w, 'human', b.x, b.y, { sex, name: firstName(r, sex), family: r() < 0.5 ? b.family : dad.family, band: b.band, parents: [b.id, dad.id], energy: 0.6 })
    b.children.push(c.id); dad.children.push(c.id)
    b.energy -= 0.25
    counts.human++
    note(w, c, `was born to ${b.name} and ${dad.name}.`)
    note(w, b, `had a ${sex === 'f' ? 'daughter' : 'son'}, ${c.name}.`)
    note(w, dad, `had a ${sex === 'f' ? 'daughter' : 'son'}, ${c.name}.`)
    say(w, 'birth', `${b.name} and ${dad.name} had a ${sex === 'f' ? 'daughter' : 'son'}, ${c.name} ${c.family}.`, c.id)
  }
}

function yearlyBand(w: World, band: Band) {
  const members = w.beings.filter((b) => b.alive && b.kind === 'human' && b.band === band.id)
  if (members.length === 0) {
    band.alive = false
    say(w, 'band', `The last of ${band.name} is gone.`)
    return
  }
  // jobs in villages
  if (band.settled) for (const m of members) {
    const st = stageOf(w, m)
    const job = st === 'baby' || st === 'child' ? null : st === 'elder' ? 'storyteller' : band.fields.length && m.id % 3 === 0 ? 'farmer' : m.id % 3 === 1 ? 'gatherer' : 'hunter'
    if (job !== m.job) { if (job) note(w, m, `began work as a ${job}.`); m.job = job }
  }
  // nomads move camp when the land around them is grazed out
  if (w.era === 3 && !band.settled) {
    let f = 0, n = 0
    for (let dx = -14; dx <= 14; dx++) {
      const x = Math.floor(band.cx + dx)
      if (x >= 0 && x < w.W && land(w.terrain[x])) { f += w.food[x]; n++ }
    }
    if ((n && f / n < 0.45) || w.tick - band.movedAt > YEAR * 12) {
      const x = randomCol(w, (t) => t === T.GRASS, { x: band.cx, r: 50 })
      if (x !== null) {
        band.cx = x; band.movedAt = w.tick; band.homes = []
        say(w, 'move', `${band.name} packed up their tents and moved on.`)
      }
    }
  }
  // now and then a stranger from beyond the map joins the band, bringing a new family name
  if (w.era >= 3 && w.rng() < 0.12) {
    const sex: Sex = w.rng() < 0.5 ? 'f' : 'm'
    const edge = w.rng() < 0.5 ? band.cx - 30 : band.cx + 30
    const x = randomCol(w, land, { x: edge, r: 5 }) ?? band.cx
    const s = spawn(w, 'human', x, 0, { sex, family: familyName(w.rng), band: band.id })
    s.born = w.tick - Math.floor((17 + w.rng() * 10) * YEAR)
    s.name = firstName(w.rng, sex)
    note(w, s, `arrived from far away and joined ${band.name}.`)
    say(w, 'band', `A traveller, ${s.name} ${s.family}, arrived and joined ${band.name}.`, s.id)
  }
  // big bands split: a young family leaves to found their own
  if (w.era >= 3 && members.length > 26) {
    const leaders = members.filter((m) => m.partner !== null && stageOf(w, m) === 'adult' && ageYears(w, m) < 35)
    if (leaders.length) {
      const lead = leaders[Math.floor(w.rng() * leaders.length)]
      const x = randomCol(w, (t) => t === T.GRASS, { x: band.cx, r: 70 })
      if (x !== null && !w.bands.some((o) => o.alive && Math.abs(o.cx - x) < 25)) {
        const nb = newBand(w, x)
        const goers = new Set([lead.id, lead.partner!, ...lead.children])
        for (const m of members) if (goers.has(m.id) || (m.family === lead.family && w.rng() < 0.5)) { m.band = nb.id; note(w, m, `left ${band.name} to help found ${nb.name}.`) }
        say(w, 'band', `${lead.name} ${lead.family} led a group away from ${band.name} to found ${nb.name}.`, lead.id)
        if (w.era === 4) settle(w, nb)
      }
    }
  }
  if (w.era >= 3) buildHomes(w, band)
}

/** run several ticks */
export function advance(w: World, n: number) {
  for (let i = 0; i < n; i++) step(w)
}

export function familyOf(w: World, b: Being) {
  const get = (id: number | null) => (id === null ? undefined : w.byId.get(id))
  const grand = b.children.flatMap((c) => get(c)?.children ?? [])
  return {
    parents: b.parents.map(get).filter(Boolean) as Being[],
    partner: get(b.partner),
    children: b.children.map(get).filter(Boolean) as Being[],
    grandchildren: grand.length,
    siblings: b.parents.length ? (get(b.parents[0])?.children ?? []).filter((c) => c !== b.id).map(get).filter(Boolean) as Being[] : [],
  }
}

export function census(w: World) {
  const c = { cell: 0, animal: 0, human: 0, households: 0, bands: w.bands.filter((b) => b.alive).length, villages: w.bands.filter((b) => b.alive && b.settled).length }
  for (const b of w.beings) if (b.alive) {
    c[b.kind]++
    if (b.kind === 'human' && b.partner !== null && b.sex === 'f') c.households++
  }
  return c
}

/** drop long-dead beings that nobody living refers to, to keep memory bounded */
export function prune(w: World) {
  if (w.beings.length < 1500) return
  const keep = new Set<number>()
  for (const b of w.beings) if (b.alive && b.kind === 'human') { keep.add(b.id); b.parents.forEach((p) => keep.add(p)); if (b.partner) keep.add(b.partner); for (const p of b.parents) w.byId.get(p)?.parents.forEach((g) => keep.add(g)) }
  w.beings = w.beings.filter((b) => b.alive || keep.has(b.id) || (b.died !== null && w.tick - b.died < YEAR * 5))
  w.byId = new Map(w.beings.map((b) => [b.id, b]))
}
