export const MAGIC = 0x31424d45

export interface Frame {
  tick: number
  width: number
  height: number
  ids: Uint32Array
  /** per organism: x, y, heading, speedFrac, energyFrac */
  org: Float32Array
  food: Float32Array
  index: Map<number, number>
  received: number
}

/** Decode a binary snapshot produced by the server (see ARCHITECTURE.md). */
export function decodeFrame(buf: ArrayBuffer, received = performance.now()): Frame {
  const dv = new DataView(buf)
  if (dv.getUint32(0, true) !== MAGIC) throw new Error('bad frame magic')
  const tick = dv.getUint32(4, true)
  const n = dv.getUint32(8, true)
  const nf = dv.getUint32(12, true)
  const width = dv.getFloat32(16, true)
  const height = dv.getFloat32(20, true)
  let off = 24
  const ids = new Uint32Array(buf.slice(off, off + n * 4))
  off += n * 4
  const org = new Float32Array(buf.slice(off, off + n * 20))
  off += n * 20
  const food = new Float32Array(buf.slice(off, off + nf * 8))
  const index = new Map<number, number>()
  for (let i = 0; i < n; i++) index.set(ids[i], i)
  return { tick, width, height, ids, org, food, index, received }
}

/** Shortest signed displacement on a torus of size `size`. */
export function wrapDelta(d: number, size: number): number {
  return d - size * Math.round(d / size)
}

export function lerpAngle(a: number, b: number, t: number): number {
  const d = wrapDelta(b - a, Math.PI * 2)
  return a + d * t
}
