import { describe, expect, it } from 'vitest'
import { plainEvent } from './events'

describe('plainEvent', () => {
  it('rewrites a trait shift in everyday words and keeps the measured text', () => {
    const e = { tick: 10, kind: 'trait_shift', title: 'Trait shift: max speed', detail: 'Population mean increased by 3.0 initial SDs (1 → 2).', data: { gene: 'max_speed', z: 3.1 } }
    const p = plainEvent(e)
    expect(p.title).toBe('Top speed is rising')
    expect(p.detail).toContain('3 steps above')
    expect(p.technical).toBe(e.detail)
  })
  it('falls back to the original text for unknown kinds', () => {
    const e = { tick: 1, kind: 'something_new', title: 'T', detail: 'D', data: {} }
    expect(plainEvent(e)).toMatchObject({ title: 'T', detail: 'D' })
  })
})

describe('speciation', () => {
  it('names parent and daughter species in plain words', () => {
    const out = plainEvent({ tick: 500, kind: 'speciation', title: 'New species', detail: 'x', data: { parent: 3, species: 9, size: 7 } })
    expect(out.title).toBe('A new species appeared')
    expect(out.detail).toContain('7 creatures')
  })
})
