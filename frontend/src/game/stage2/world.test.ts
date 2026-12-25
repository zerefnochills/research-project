import { describe, expect, it } from 'vitest'
import { makeSave, parseSave } from '../core/save'
import { Timelines } from '../core/timeline'
import { NT } from './planet'
import { buildLegacy2, buildRecap2 } from './recap'
import { adaptations, blocked, type PTraits } from './traits'
import {
  adapt, alive, applyTool, createPlanet, decode, divergence, encode, glimpse, mine, parallelWorlds, speciesById, step, tiles, traitsFromLegacy, type S2,
} from './world'

function run(s: S2, n: number) {
  for (let i = 0; i < n && !s.over; i++) { if (s.pending) adapt(s, 0); step(s) }
}

describe('Stage 2 planet', () => {
  it('is deterministic', () => {
    const a = createPlanet(7), b = createPlanet(7)
    run(a, 120); run(b, 120)
    expect(JSON.stringify(a)).toBe(JSON.stringify(b))
  })

  it('rewinding to a snapshot reproduces the same future', () => {
    const s = createPlanet(9)
    run(s, 50)
    const snap = JSON.stringify(s)
    run(s, 60)
    const back = JSON.parse(snap) as S2
    run(back, 60)
    expect(JSON.stringify(back)).toBe(JSON.stringify(s))
  })

  it('parallel worlds start identical and diverge by chance alone', () => {
    const s = createPlanet(4)
    run(s, 40)
    const [a, b, c] = parallelWorlds(s, 3)
    expect(a.epoch).toBe(s.epoch)
    run(a, 120); run(b, 120); run(c, 120)
    const differs = [divergence(a, b), divergence(b, c), divergence(a, c)].some((d) => d > 0) || JSON.stringify(a.climate) !== JSON.stringify(b.climate)
    expect(differs).toBe(true)
  })

  it('glimpsing the future leaves the real planet untouched', () => {
    const s = createPlanet(5)
    run(s, 30)
    const before = JSON.stringify(s)
    const f = glimpse(s, 40)
    expect(f.epoch).toBeGreaterThan(s.epoch)
    expect(JSON.stringify(s)).toBe(before)
  })

  it('offers only allowed adaptations and applies the choice to the new species only', () => {
    const s = createPlanet(3)
    const me = speciesById(s, s.clade)!
    s.influence = 10
    expect(applyTool(s, 'spur', { species: me.id })).toBeNull()
    const p = s.pending!
    for (const a of p.offers) expect(blocked(speciesById(s, p.child)!.t, a)).toBeNull()
    const parentBefore = JSON.stringify(me.t)
    const a = p.offers[0]
    adapt(s, 0)
    expect(speciesById(s, p.child)!.t[a.trait]).toBe(a.to)
    expect(JSON.stringify(me.t)).toBe(parentBefore)
    expect(s.choices.length).toBe(1)
  })

  it('planet tools cost influence and have effects', () => {
    const s = createPlanet(2)
    s.influence = 3
    const co2 = s.base.co2
    expect(applyTool(s, 'warm')).toBeNull()
    expect(s.base.co2).toBeGreaterThan(co2)
    expect(s.influence).toBeCloseTo(1)
    expect(applyTool(s, 'asteroid', { tile: 100 })).toMatch(/influence/)
    s.influence = 10
    expect(applyTool(s, 'asteroid', { tile: 100 })).toBeNull()
    expect(s.events.some((e) => e.kind === 'asteroid')).toBe(true)
    const other = alive(s).find((x) => x.clade !== s.clade)!
    expect(applyTool(s, 'spur', { species: other.id })).toMatch(/your lineage/)
  })

  it('land plants raise oxygen', () => {
    const s = createPlanet(11)
    const t = tiles(s)
    const d = new Float32Array(NT)
    for (let i = 0; i < NT; i++) if (t.land[i] && t.temp[i] > 0) d[i] = 0.8
    const moss: PTraits = { ...speciesById(s, 1)!.t, realm: 2, size: 1 }
    s.species.push({ id: 999, name: 'Test moss', clade: 999, parent: null, born: 0, extinct: null, t: moss, t0: 12, hue: 0.3, pop: encode(d), total: 50, peak: 50, via: 'test' })
    const o2 = s.climate.o2
    run(s, 40)
    expect(s.climate.o2).toBeGreaterThan(o2)
  })

  it('maps a Stage 1 legacy onto the planet', () => {
    const plant = traitsFromLegacy({ from: 'cell', lineage: 'X', generations: 10, intelligence: 0, form: 'Multicellular', traits: { chloro: 2, mouth: 0, size: 2, body: 2 }, milestones: [], story: [] })
    expect(plant.diet).toBe(0)
    const hunter = traitsFromLegacy({ from: 'cell', lineage: 'Y', generations: 10, intelligence: 2, form: 'Segmented', traits: { mouth: 2, size: 4, body: 4, eyes: 2, nerves: 2 }, milestones: [], story: [] })
    expect(hunter.diet).toBe(3)
    expect(hunter.skeleton).toBe(1)
    const s = createPlanet(6, { from: 'cell', lineage: 'Velocyta velox', generations: 12, intelligence: 1, form: 'Multicellular', traits: { size: 2, body: 2, flagella: 2 }, milestones: [], story: [] })
    expect(speciesById(s, s.clade)!.name).toBe('Velocyta velox')
  })

  it('ends with a recap when the lineage dies out', () => {
    const s = createPlanet(8)
    run(s, 20)
    for (const sp of mine(s)) sp.pop = encode(new Float32Array(NT))
    step(s)
    expect(s.over?.cause).toBe('went extinct')
    const r = buildRecap2(s)
    expect(r.story.join(' ')).not.toMatch(/undefined|NaN/)
    expect(buildLegacy2(s).from).toBe('planet')
  })

  it('densities round-trip through the compact encoding', () => {
    const a = new Float32Array(NT).map((_, i) => (i % 7) / 6)
    const b = decode(encode(a))
    for (let i = 0; i < NT; i += 37) expect(Math.abs(a[i] - b[i])).toBeLessThan(0.003)
  })

  it('save files for Stage 2 load back', () => {
    const s = createPlanet(1)
    const tl = new Timelines()
    tl.record(0, 'start', JSON.stringify(s), { tick: 0, summary: '', alive: true })
    const f = parseSave(JSON.stringify(makeSave('planet', 1, JSON.stringify(s), tl.toJSON())))
    expect(f.stage).toBe('planet')
    expect(JSON.parse(f.state).clade).toBe(s.clade)
  })
})

describe('Stage 2 adaptations', () => {
  const base = (): PTraits => ({ realm: 0, size: 1, diet: 1, skeleton: 0, limbs: 0, wings: 0, warm: 0, coat: 0, heat: 0, armor: 0, toxin: 0, eyes: 0, hearing: 0, brain: 0, social: 0, fecundity: 0 })
  it('legs need a skeleton, land needs legs, minds need a long road', () => {
    const t = base()
    expect(blocked(t, { trait: 'limbs', to: 1 })).toMatch(/skeleton/)
    expect(blocked(t, { trait: 'realm', to: 1 })).not.toBeNull()
    t.skeleton = 2; t.limbs = 2
    expect(blocked(t, { trait: 'realm', to: 1 })).toBeNull()
    t.brain = 5
    expect(blocked(t, { trait: 'brain', to: 6 })).not.toBeNull()
    expect(adaptations(t).every((a) => blocked(t, a) === null)).toBe(true)
  })
  it('plants and animals do not swap', () => {
    const t = { ...base(), diet: 0 }
    expect(blocked(t, { trait: 'diet', to: 1 })).not.toBeNull()
    expect(blocked(t, { trait: 'brain', to: 1 })).not.toBeNull()
  })
})
