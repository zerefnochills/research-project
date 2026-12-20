import { describe, expect, it } from 'vitest'
import { decodeFrame, lerpAngle, MAGIC, wrapDelta } from './frame'

function makeFrame(ids: number[], org: number[], food: number[]): ArrayBuffer {
  const buf = new ArrayBuffer(24 + ids.length * 24 + food.length * 4)
  const dv = new DataView(buf)
  dv.setUint32(0, MAGIC, true)
  dv.setUint32(4, 42, true)
  dv.setUint32(8, ids.length, true)
  dv.setUint32(12, food.length / 2, true)
  dv.setFloat32(16, 1600, true)
  dv.setFloat32(20, 1000, true)
  new Uint32Array(buf, 24, ids.length).set(ids)
  new Float32Array(buf, 24 + ids.length * 4, org.length).set(org)
  new Float32Array(buf, 24 + ids.length * 24, food.length).set(food)
  return buf
}

describe('frame decoding', () => {
  it('decodes header, ids, organisms and food', () => {
    const f = decodeFrame(makeFrame([7, 9], [1, 2, 3, 0.5, 0.25, 4, 5, 6, 0.1, 0.9], [10, 11]))
    expect(f.tick).toBe(42)
    expect(Array.from(f.ids)).toEqual([7, 9])
    expect(f.org[5]).toBe(4)
    expect(f.index.get(9)).toBe(1)
    expect(Array.from(f.food)).toEqual([10, 11])
    expect(f.width).toBe(1600)
  })
  it('rejects bad magic', () => {
    expect(() => decodeFrame(new ArrayBuffer(24))).toThrow()
  })
})

describe('torus math', () => {
  it('wraps displacements to the shortest path', () => {
    expect(wrapDelta(1590, 1600)).toBe(-10)
    expect(wrapDelta(-790, 1600)).toBe(-790)
    expect(wrapDelta(810, 1600)).toBe(-790)
  })
  it('interpolates angles across 2π', () => {
    const a = lerpAngle(6.2, 0.1, 0.5)
    expect(Math.abs(wrapDelta(a - (6.2 + (0.1 + 2 * Math.PI - 6.2) / 2), 2 * Math.PI))).toBeLessThan(1e-9)
  })
})
