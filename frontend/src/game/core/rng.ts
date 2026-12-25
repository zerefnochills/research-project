/**
 * Serializable seeded randomness. The whole generator state is one uint32 in a
 * plain object, so a game state containing it can be snapshotted with JSON and
 * restored exactly (rewind, alternate timelines, save files).
 */
export interface RngState { s: number }

export const makeRng = (seed: number): RngState => ({ s: seed >>> 0 })

/** mulberry32: next float in [0, 1); advances the state */
export function rnd(r: RngState): number {
  r.s = (r.s + 0x6d2b79f5) >>> 0
  let t = r.s
  t = Math.imul(t ^ (t >>> 15), t | 1)
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296
}
export const rint = (r: RngState, n: number) => Math.floor(rnd(r) * n)
/** a whole number from a to b inclusive */
export const between = (r: RngState, a: number, b: number) => a + Math.floor(rnd(r) * (b - a + 1))
export const chance = (r: RngState, p: number) => rnd(r) < p
export const pickOne = <T,>(r: RngState, a: readonly T[]): T => a[Math.floor(rnd(r) * a.length)]
export const range = (r: RngState, a: number, b: number) => a + rnd(r) * (b - a)
export function pickWeighted<T>(r: RngState, items: readonly T[], weight: (t: T) => number): T {
  let total = 0
  for (const it of items) total += Math.max(0, weight(it))
  let x = rnd(r) * total
  for (const it of items) { x -= Math.max(0, weight(it)); if (x <= 0) return it }
  return items[items.length - 1]
}

/** a stateless hash in [0, 1), for choices that must not disturb the simulation stream (narration, visuals) */
export function hash01(...xs: number[]): number {
  let h = 2166136261
  for (const x of xs) h = Math.imul(h ^ (Math.floor(x) | 0), 16777619) ^ (h >>> 13)
  h = Math.imul(h ^ (h >>> 16), 2246822507)
  return ((h ^ (h >>> 13)) >>> 0) / 4294967296
}
