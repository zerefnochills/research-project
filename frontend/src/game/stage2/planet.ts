/**
 * The planet: a 48 x 24 tile map (wrapping east-west) built from drifting
 * tectonic plates. Climate comes from latitude, height, the global temperature
 * and the distance to the sea. Everything here is derived from the state
 * (plates and climate), so it never needs to be saved.
 */
import { hash01 } from '../core/rng'

export const MW = 48, MH = 24, NT = MW * MH

export interface Plate { x: number; y: number; r: number; h: number; vx: number; vy: number }
export interface Climate { temp: number; sea: number; o2: number; co2: number }

export const BIOMES = ['deep ocean', 'shallow sea', 'sea ice', 'barren rock', 'ice sheet', 'tundra', 'conifer forest', 'grassland', 'forest', 'jungle', 'desert', 'mountains'] as const
export type Biome = number
export const B = { DEEP: 0, SHALLOW: 1, SEAICE: 2, BARREN: 3, ICE: 4, TUNDRA: 5, TAIGA: 6, GRASS: 7, FOREST: 8, JUNGLE: 9, DESERT: 10, MOUNTAIN: 11 } as const
/** how much plant life a biome can support (0..1) */
export const PROD = [0.35, 1, 0.08, 0.15, 0.02, 0.22, 0.55, 0.65, 0.85, 1, 0.12, 0.18]

export interface Tiles {
  elev: Float32Array; temp: Float32Array; moist: Float32Array
  land: Uint8Array; shallow: Uint8Array; coast: Uint8Array; biome: Uint8Array; prod: Float32Array
}

export const idx = (x: number, y: number) => y * MW + (((x % MW) + MW) % MW)
export const latOf = (y: number) => Math.abs((y + 0.5) / MH * 2 - 1) // 0 at the equator, 1 at the poles

export function neighbours(i: number): number[] {
  const x = i % MW, y = Math.floor(i / MW)
  const out = [idx(x - 1, y), idx(x + 1, y)]
  if (y > 0) out.push(idx(x, y - 1))
  if (y < MH - 1) out.push(idx(x, y + 1))
  return out
}

export function computeTiles(plates: Plate[], c: Climate, seed: number): Tiles {
  const elev = new Float32Array(NT), temp = new Float32Array(NT), moist = new Float32Array(NT)
  const land = new Uint8Array(NT), shallow = new Uint8Array(NT), coast = new Uint8Array(NT), biome = new Uint8Array(NT), prod = new Float32Array(NT)
  for (let y = 0; y < MH; y++) for (let x = 0; x < MW; x++) {
    let e = -0.55
    for (const p of plates) {
      let dx = Math.abs(x - p.x); dx = Math.min(dx, MW - dx)
      const dy = y - p.y
      e += p.h * Math.exp(-(dx * dx + dy * dy * 1.6) / (p.r * p.r))
    }
    e += (hash01(seed, x, y) - 0.5) * 0.12 + (hash01(seed, x >> 2, y >> 2) - 0.5) * 0.18
    elev[idx(x, y)] = e
  }
  for (let i = 0; i < NT; i++) {
    land[i] = elev[i] > c.sea ? 1 : 0
    shallow[i] = !land[i] && elev[i] > c.sea - 0.18 ? 1 : 0
  }
  // distance to the sea (for moisture), by breadth-first search over land
  const dist = new Int16Array(NT).fill(-1)
  const q: number[] = []
  for (let i = 0; i < NT; i++) if (!land[i]) { dist[i] = 0; q.push(i) }
  for (let h = 0; h < q.length; h++) for (const n of neighbours(q[h])) if (dist[n] < 0) { dist[n] = dist[q[h]] + 1; q.push(n) }
  for (let i = 0; i < NT; i++) {
    const y = Math.floor(i / MW), lat = latOf(y)
    const height = land[i] ? Math.max(0, elev[i] - c.sea) : 0
    temp[i] = 29 - 52 * Math.pow(lat, 1.25) - 22 * height + c.temp
    if (!land[i]) temp[i] = temp[i] * 0.75 + 4 // oceans soften the climate
    const d = Math.max(0, dist[i])
    // wet near coasts and at the equator; dry in the subtropics and deep inland
    moist[i] = Math.max(0, Math.min(1, 0.9 - d * 0.09 - 0.45 * Math.exp(-((lat - 0.33) ** 2) / 0.012) + (hash01(seed + 3, i) - 0.5) * 0.15 + (lat < 0.12 ? 0.2 : 0)))
    if (land[i]) for (const n of neighbours(i)) if (!land[n]) coast[i] = 1
    let b: number
    const t = temp[i]
    if (!land[i]) b = t < -3 ? B.SEAICE : shallow[i] ? B.SHALLOW : B.DEEP
    else if (t < -8) b = B.ICE
    else if (height > 0.55) b = B.MOUNTAIN
    else if (t < 1) b = B.TUNDRA
    else if (moist[i] < 0.22 && t > 12) b = B.DESERT
    else if (t < 9) b = moist[i] > 0.35 ? B.TAIGA : B.TUNDRA
    else if (t > 22 && moist[i] > 0.5) b = B.JUNGLE
    else if (moist[i] > 0.45) b = B.FOREST
    else b = B.GRASS
    biome[i] = b
    prod[i] = PROD[b] * (0.6 + 0.4 * Math.min(1, c.o2)) * Math.min(1.15, 0.85 + 0.15 * c.co2)
  }
  return { elev, temp, moist, land, shallow, coast, biome, prod }
}

export function makePlates(rng: () => number): Plate[] {
  const plates: Plate[] = []
  const n = 6 + Math.floor(rng() * 3)
  for (let k = 0; k < n; k++) plates.push({ x: rng() * MW, y: 4 + rng() * (MH - 8), r: 4 + rng() * 5, h: 0.55 + rng() * 0.55, vx: (rng() - 0.5) * 0.06, vy: (rng() - 0.5) * 0.03 })
  return plates
}

export function driftPlates(plates: Plate[], rng: () => number, kick = 1) {
  for (const p of plates) {
    p.vx += (rng() - 0.5) * 0.004 * kick
    p.vy += (rng() - 0.5) * 0.002 * kick
    p.vx = Math.max(-0.12, Math.min(0.12, p.vx)); p.vy = Math.max(-0.06, Math.min(0.06, p.vy))
    p.x = (p.x + p.vx + MW) % MW
    p.y += p.vy
    if (p.y < 3 || p.y > MH - 3) { p.vy *= -1; p.y = Math.max(3, Math.min(MH - 3, p.y)) }
  }
}

/** connected groups of tiles (for regions and isolation) */
export function components(occupied: (i: number) => boolean): number[][] {
  const seen = new Uint8Array(NT), out: number[][] = []
  for (let i = 0; i < NT; i++) {
    if (seen[i] || !occupied(i)) continue
    const comp = [i]; seen[i] = 1
    for (let h = 0; h < comp.length; h++) for (const n of neighbours(comp[h])) if (!seen[n] && occupied(n)) { seen[n] = 1; comp.push(n) }
    out.push(comp)
  }
  return out.sort((a, b) => b.length - a.length)
}

export function regionName(i: number, t: Tiles): string {
  const y = Math.floor(i / MW), lat = latOf(y)
  const zone = lat < 0.25 ? 'tropical' : lat < 0.6 ? 'temperate' : 'polar'
  const half = y < MH / 2 ? 'northern' : 'southern'
  return `the ${lat < 0.25 ? '' : half + ' '}${zone} ${BIOMES[t.biome[i]]}`.replace('  ', ' ')
}
