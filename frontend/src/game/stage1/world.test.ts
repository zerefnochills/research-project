import { describe, expect, it } from 'vitest'
import { Timelines } from '../core/timeline'
import { makeSave, parseSave } from '../core/save'
import { buildLegacy, buildRecap } from './recap'
import { DISASTERS, UNLOCKS, narrate } from './text'
import { canGain, canLose, cloneGenome, emptyGenome, possibleMutations, stats } from './traits'
import { canDivide, chooseMutation, createWorld, isKin, player, requestDivision, speciesOf, st, step, takeControl, type Input, type S1 } from './world'

/** a scripted player: steer in a slow circle, divide when possible, always take the first offer */
function play(s: S1, ticks: number) {
  for (let i = 0; i < ticks && !s.over; i++) {
    const a = (s.tick / 200) * Math.PI * 2
    const inp: Input = { dx: Math.cos(a), dy: Math.sin(a), target: null }
    if (canDivide(s)) { requestDivision(s); chooseMutation(s, 0) }
    step(s, inp)
  }
}

describe('Stage 1 world', () => {
  it('is deterministic: same seed and same inputs give the same world', () => {
    const a = createWorld(11), b = createWorld(11)
    play(a, 2500); play(b, 2500)
    expect(JSON.stringify(a)).toBe(JSON.stringify(b))
  })

  it('rewinding to a snapshot and replaying reproduces the same future', () => {
    const s = createWorld(5)
    play(s, 1200)
    const snap = JSON.stringify(s)
    play(s, 1200)
    const restored = JSON.parse(snap) as S1
    play(restored, 1200)
    expect(JSON.stringify(restored)).toBe(JSON.stringify(s))
  })

  it('a different choice after a rewind leads to a different history (branching)', () => {
    const s = createWorld(8)
    play(s, 600)
    const p = player(s)!
    p.e = st(p.g).maxEnergy; p.age = Math.ceil(st(p.g).maturity)
    const snap = JSON.stringify(s)
    requestDivision(s); chooseMutation(s, 0)
    const other = JSON.parse(snap) as S1
    requestDivision(other); chooseMutation(other, null)
    expect(JSON.stringify(player(s)!.g)).not.toBe(JSON.stringify(player(other)!.g))
  })

  it('continues as a relative when the player dies, and ends in extinction with a recap', () => {
    const s = createWorld(3)
    const first = player(s)!.id
    player(s)!.e = -1
    step(s)
    expect(s.over).toBeNull()
    expect(s.player.id).not.toBe(first)
    expect(isKin(s, player(s)!)).toBe(true)
    for (const o of s.orgs) if (isKin(s, o)) o.e = -1e6
    step(s)
    expect(s.over).not.toBeNull()
    const r = buildRecap(s)
    expect(r.story.length).toBeGreaterThanOrEqual(3)
    expect(r.story.join(' ')).not.toMatch(/undefined|NaN|\{/)
    expect(buildLegacy(s).from).toBe('cell')
  })

  it('lets the player take control of other kin, but not of strangers', () => {
    const s = createWorld(4)
    const kin = s.orgs.find((o) => isKin(s, o) && o.id !== s.player.id)!
    const stranger = s.orgs.find((o) => !isKin(s, o))!
    expect(takeControl(s, stranger.id)).toBe(false)
    expect(takeControl(s, kin.id)).toBe(true)
    expect(s.player.id).toBe(kin.id)
  })

  it('heat shields matter during a heat wave', () => {
    const s = createWorld(21)
    // a protected and an unprotected group of the player's kin, side by side
    const base = player(s)!
    const ids = { 0: [] as number[], 2: [] as number[] }
    for (let i = 0; i < 16; i++) {
      const g = cloneGenome(base.g)
      if (i % 2) g.t.heat = 2
      const id = s.nextId++
      ids[i % 2 ? 2 : 0].push(id)
      s.orgs.push({ ...base, id, g, x: base.x + i, y: base.y, e: st(g).maxEnergy * 0.9, age: 0 })
    }
    s.disaster = { kind: 'heat', name: 'Heat wave', warnAt: s.tick, start: s.tick, end: s.tick + 900, x: 0, y: 0, r: 0, before: null }
    for (let i = 0; i < 400; i++) step(s)
    // mean remaining energy per group member (the dead count as zero)
    const score = (h: 0 | 2) => ids[h].reduce((a, id) => { const o = s.orgs.find((x) => x.id === id); return a + (o ? o.e / st(o.g).maxEnergy : 0) }, 0) / 8
    expect(score(2)).toBeGreaterThan(score(0))
  })

  it('kin that drift far enough genetically become a new species', () => {
    const s = createWorld(6)
    const o = s.orgs.find((x) => isKin(s, x) && x.id !== s.player.id)!
    o.g.t.flagella = 3; o.g.t.membrane = 2; o.g.t.size = 2 // far from the founder genome, but not yet re-labelled
    o.e = st(o.g).maxEnergy; o.age = Math.ceil(st(o.g).maturity)
    const before = s.species.length
    for (let i = 0; i < 5 && s.species.length === before; i++) step(s)
    const sp = s.species[s.species.length - 1]
    expect(s.species.length).toBeGreaterThan(before)
    expect(sp.parent).toBe(o.sp)
    expect(sp.lin).toBe(s.player.lin)
    expect(s.log.some((l) => l.key === 'branch')).toBe(true)
    expect(speciesOf(s, sp.id)?.name).toMatch(/^[A-Z][a-z]+ [a-z]+$/)
  })

  it('the interface unlocks as senses evolve', () => {
    const s = createWorld(9)
    expect(s.unlocked).toEqual([])
    player(s)!.g.t.eyes = 2
    step(s)
    expect(s.unlocked).toContain('colour')
    expect(s.log.some((l) => l.key === 'unlock_colour')).toBe(true)
  })

  it('other species keep evolving on their own', () => {
    const s = createWorld(12)
    const startGenomes = new Set(s.orgs.filter((o) => !isKin(s, o)).map((o) => JSON.stringify(o.g.t)))
    play(s, 3000)
    const now = s.orgs.filter((o) => !isKin(s, o)).map((o) => JSON.stringify(o.g.t))
    expect(now.some((g) => !startGenomes.has(g))).toBe(true)
  })
})

describe('genetics', () => {
  it('big transitions have prerequisites', () => {
    const g = emptyGenome()
    expect(canGain(g, 'body')).toBe(false) // a colony needs size 1
    g.t.size = 1
    expect(canGain(g, 'body')).toBe(true)
    expect(canGain(g, 'nerves')).toBe(false) // a nerve net needs a multicellular body
    g.t.body = 1
    expect(canLose(g, 'size')).toBe(false) // the colony depends on size
  })
  it('every mutation is a trade-off', () => {
    const g = emptyGenome(), f = cloneGenome(g)
    f.t.flagella = 2
    expect(stats(f).maxSpeed).toBeGreaterThan(stats(g).maxSpeed)
    expect(stats(f).upkeep).toBeGreaterThan(stats(g).upkeep)
    for (const m of possibleMutations(g)) expect(m.delta === 1 || m.delta === -1).toBe(true)
  })
})

describe('timelines and saves', () => {
  it('rewinding and resuming creates an alternate timeline that keeps the old future', () => {
    const tl = new Timelines()
    for (let t = 0; t <= 5; t++) tl.record(t * 100, '', `s${t}`, { tick: t * 100, summary: '', alive: true })
    expect(tl.rewind('A', 2)).toBe('s2')
    tl.resume()
    expect(tl.branches.length).toBe(2)
    const b = tl.branch
    expect(b.parent).toBe('A')
    expect(b.forkTick).toBe(200)
    expect(b.snapshots.map((x) => x.data)).toEqual(['s0', 's1', 's2'])
    expect(tl.branches[0].snapshots.length).toBe(6)
    expect(tl.switchTo('A')).toBe('s5')
  })
  it('save files round-trip and reject foreign files', () => {
    const s = createWorld(2)
    const tl = new Timelines()
    tl.record(0, 'start', JSON.stringify(s), { tick: 0, summary: '', alive: true })
    const text = JSON.stringify(makeSave('cell', s.seed, JSON.stringify(s), tl.toJSON()))
    const f = parseSave(text)
    expect(JSON.parse(f.state).seed).toBe(2)
    expect(() => parseSave('{"hello":1}')).toThrow()
    expect(() => parseSave('not json')).toThrow()
    expect(() => parseSave(JSON.stringify({ ...JSON.parse(text), version: 99 }))).toThrow()
  })
})

describe('narration', () => {
  it('fills every template at every language level', () => {
    const vars = { gen: 3, title: 'one whip', cause: 'starved', name: 'Protocyta velox', parent: 'X', survived: 4, what: 'w', n: 10 }
    for (const key of ['start', 'divide', 'choice', 'unexpected', 'death_continue', 'extinction', 'disaster_warn', 'disaster_start', 'disaster_end', 'mass_extinction', 'branch', 'rival_extinct', 'generation', 'immigrants', 'smart_rival', 'control'])
      for (const lv of [0, 1, 2]) for (const salt of [1, 2, 3]) {
        const t = narrate(key, lv, vars, salt)
        expect(t.length).toBeGreaterThan(0)
        expect(t).not.toMatch(/\{|undefined/)
      }
    expect(DISASTERS.length).toBeGreaterThanOrEqual(5)
    expect(UNLOCKS.map((u) => u.key)).toEqual(expect.arrayContaining(['colour', 'sound', 'minimap', 'language']))
  })
})
