import { describe, expect, it } from 'vitest'
import { advance, census, createWorld, familyOf, prune, YEAR } from './engine'

describe('Life Story engine', () => {
  it('replays the same story from the same seed', () => {
    const a = createWorld(42), b = createWorld(42)
    advance(a, YEAR * 40); advance(b, YEAR * 40)
    expect(a.log.map((l) => l.text)).toEqual(b.log.map((l) => l.text))
    expect(census(a)).toEqual(census(b))
  })

  it('moves through the eras and keeps family records consistent', () => {
    const w = createWorld(7)
    const seen: number[] = []
    for (let y = 0; y < 420; y++) {
      advance(w, YEAR)
      prune(w)
      if (!seen.includes(w.era)) seen.push(w.era)
    }
    expect(seen).toEqual([0, 1, 2, 3, 4])
    for (const b of w.beings.filter((x) => x.kind === 'human')) {
      for (const p of familyOf(w, b).parents) expect(p.children).toContain(b.id)
      const partner = familyOf(w, b).partner
      if (b.alive && partner?.alive) expect(partner.partner).toBe(b.id)
    }
  })
})
