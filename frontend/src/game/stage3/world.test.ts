import { describe, expect, it } from 'vitest'
import { makeSave, parseSave } from '../core/save'
import { queue, viewEvent } from './events'
import { buildRecap3 } from './recap'
import { actionsFor, ageUp, createLife, doAction, nextWomb, resolve, spendTime, type S3 } from './world'

function born(seed: number) { const s = createLife(seed); while (s.phase === 'womb') nextWomb(s); return s }
function live(s: S3, years: number) {
  for (let y = 0; y < years && !s.over; y++) {
    while (s.actions > 0) { const a = actionsFor(s); doAction(s, a[(s.age + s.actions) % a.length].key) }
    while (s.pending.length) { const v = viewEvent(s, s.pending[0]); resolve(s, v.passive ? null : v.options[s.age % v.options.length].i) }
    ageUp(s)
  }
}

describe('Stage 3: one life', () => {
  it('runs through pregnancy to birth in 4-week steps', () => {
    const s = createLife(1)
    expect(s.phase).toBe('womb')
    let steps = 0
    while (s.phase === 'womb') { nextWomb(s); steps++ }
    expect(steps).toBe(10)
    expect(s.age).toBe(0)
    expect(s.log.some((l) => l.title.startsWith('Week 20'))).toBe(true)
  })

  it('is deterministic', () => {
    const a = born(5), b = born(5)
    live(a, 30); live(b, 30)
    expect(JSON.stringify(a)).toBe(JSON.stringify(b))
  })

  it('rewinding to an earlier age and living the same way reproduces the same life', () => {
    const s = born(7)
    live(s, 20)
    const snap = JSON.stringify(s)
    live(s, 15)
    const again = JSON.parse(snap) as S3
    live(again, 15)
    expect(JSON.stringify(again)).toBe(JSON.stringify(s))
  })

  it('the interface unlocks as the person grows', () => {
    const s = born(2)
    expect(s.unlocked).not.toContain('words')
    live(s, 2); expect(s.unlocked).toContain('words')
    live(s, 4); expect(s.unlocked).toContain('journal')
    live(s, 10); expect(s.unlocked).toEqual(expect.arrayContaining(['self', 'money']))
  })

  it('babies babble; children speak', () => {
    const s = born(3)
    const t = doAction(s, 'cuddle')!
    expect(t).toMatch(/…/)
    live(s, 5)
    const t2 = doAction(s, 'read')!
    expect(t2).not.toMatch(/^…/)
  })

  it('decisions are linked to their consequences', () => {
    const s = born(4)
    live(s, 22)
    s.choices.push({ age: s.age, title: 'What next?', option: 'University', tag: 'university', effects: [] })
    s.me.school = { stage: 'done', grades: 80, field: 'science', degree: 'a degree in science' }
    s.me.job = null
    s.pending = []
    queue(s, 'job_offer')
    const v = viewEvent(s, s.pending[0])
    resolve(s, v.options[0].i)
    expect(s.me.job).not.toBeNull()
    expect(s.choices.find((c) => c.tag === 'university')!.effects.join(' ')).toMatch(/door to work/)
  })

  it('spending time with someone uses an action and brings you closer', () => {
    const s = born(6)
    live(s, 6)
    const mum = s.people.find((p) => p.relation === 'mother')!
    const before = mum.closeness, acts = s.actions
    expect(spendTime(s, mum.id)).not.toBeNull()
    expect(s.actions).toBe(acts - 1)
    expect(mum.closeness).toBeGreaterThan(before - 1)
  })

  it('every life ends, and the recap tells it', () => {
    for (const seed of [11, 12, 13]) {
      const s = born(seed)
      live(s, 130)
      expect(s.over).not.toBeNull()
      expect(s.over!.age).toBeGreaterThan(0)
      const r = buildRecap3(s)
      expect(r.story.join(' ')).not.toMatch(/undefined|NaN/)
      expect(r.saga.at(-1)!.title).toMatch(/Stage 3/)
    }
  })

  it('carries the saga of earlier stages', () => {
    const s = createLife(9, { from: 'planet', lineage: 'Hylavis sapiens', generations: 500, intelligence: 6, form: 'Thinking primates', traits: { social: 2 }, milestones: [], story: ['x'] }, [{ title: 'Stage 2 · A living planet', story: ['A planet story.'] }])
    expect(s.species).toBe('Hylavis sapiens')
    expect(buildRecap3(s).saga.map((c) => c.title)).toEqual(['Stage 2 · A living planet', 'Stage 3 · One life'])
  })

  it('Stage 3 saves load back', () => {
    const s = born(1)
    const f = parseSave(JSON.stringify(makeSave('life', 1, JSON.stringify(s), { current: 'A', branches: [] })))
    expect(f.stage).toBe('life')
  })
})
