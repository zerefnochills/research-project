import { it } from 'vitest'

/** Balance playtest: scripted player styles over several worlds. Run with `npm run playtest` (skipped otherwise). */
const RUN = !!(globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env.PLAYTEST
import { canDivide, chooseMutation, createWorld, kinCount, player, requestDivision, step } from '../stage1/world'
import type { Mutation } from '../stage1/traits'

type Persona = (offers: Mutation[]) => number | null
const PREF = (order: string[]): Persona => (o) => { let bi: number | null = null, br = 99; o.forEach((m, i) => { const r = order.indexOf(m.trait); if (m.delta > 0 && r >= 0 && r < br) { br = r; bi = i } }); return bi }
const ONLY = ['idle', 'random', 'sensible', 'builder']
const PERSONAS: Record<string, Persona | 'idle'> = {
  idle: 'idle',
  random: (o) => Math.floor(Math.random() * o.length),
  sensible: PREF(['flagella', 'eyes', 'cilia', 'size', 'membrane', 'mechano', 'body', 'nerves', 'heat', 'cold']),
  builder: PREF(['body', 'nerves', 'size', 'eyes', 'signal', 'flagella', 'membrane', 'mechano']),
}
const MIN = 1800
it.skipIf(!RUN)('stage 1 balance', () => {
  const rows: string[] = []
  for (const [name, persona] of Object.entries(PERSONAS).filter(([n]) => ONLY.includes(n))) {
    const res: Record<string, number[]> = { min: [], gens: [], choices: [], firstDiv: [], colour: [], multi: [], peakKin: [], species: [], deaths: [] }
    const causes: Record<string, number> = {}
    let ms = 0, ticks = 0
    for (const seed of [101, 102, 103, 104, 105, 106]) {
      const s = createWorld(seed)
      const t0 = performance.now()
      let firstDiv = -1, colour = -1, multi = -1
      for (let i = 0; i < 20 * MIN && !s.over; i++) {
        if (persona !== 'idle' && canDivide(s)) { requestDivision(s); chooseMutation(s, persona(s.offers!)); if (firstDiv < 0) firstDiv = s.tick }
        step(s)
        if (colour < 0 && s.unlocked.includes('colour')) colour = s.tick
        if (multi < 0 && s.unlocked.includes('planet')) multi = s.tick
      }
      ms += performance.now() - t0; ticks += s.tick
      for (const l of s.log) if (l.kind === 'death' && l.title === 'You died') { const c = l.text.replace(/.*You (were |)/, '').split('.')[0]; causes[c.slice(0, 24)] = (causes[c.slice(0, 24)] ?? 0) + 1 }
      if (s.over) causes['EXTINCT:' + s.over.cause.slice(0, 20)] = (causes['EXTINCT:' + s.over.cause.slice(0, 20)] ?? 0) + 1
      res.min.push(+(s.tick / MIN).toFixed(1)); res.gens.push(s.player.gen); res.choices.push(s.choices.length)
      res.firstDiv.push(firstDiv < 0 ? -1 : +(firstDiv / 30).toFixed(0)); res.colour.push(colour < 0 ? -1 : +(colour / MIN).toFixed(1)); res.multi.push(multi < 0 ? -1 : +(multi / MIN).toFixed(1))
      res.peakKin.push(s.stats.peakKin); res.species.push(s.species.filter((x) => x.extinct === null).length); res.deaths.push(s.player.deaths)
      void kinCount; void player
    }
    rows.push(`${name.padEnd(9)} ${Object.entries(res).map(([k, v]) => `${k}=${v.join('/')}`).join('  ')}  ms/tick=${(ms / ticks).toFixed(3)}\n          causes ${JSON.stringify(causes)}`)
  }
  console.log('\n' + rows.join('\n'))
}, 900000)
