import { it } from 'vitest'

/** Balance playtest: scripted player styles over several worlds. Run with `npm run playtest` (skipped otherwise). */
const RUN = !!(globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env.PLAYTEST
import { adapt, alive, applyTool, createPlanet, mine, myr, step } from '../stage2/world'
import type { Adaptation } from '../stage2/traits'

const PREF = ['brain', 'limbs', 'skeleton', 'realm', 'warm', 'social', 'eyes', 'coat', 'hearing']
const ambitious = (o: Adaptation[], t: Record<string, number>) => { let bi: number | null = null, br = 99; o.forEach((a, i) => { const r = PREF.indexOf(a.trait); if (a.to > t[a.trait] && r >= 0 && r < br && !(a.trait === 'skeleton' && a.to === 1)) { br = r; bi = i } }); return bi }
it.skipIf(!RUN)('stage 2 balance', () => {
  for (const persona of ['handsoff', 'random', 'ambitious']) {
    const rows: string[] = []
    let ms = 0, ep = 0
    for (const seed of [201, 202, 203, 204, 205, 206]) {
      const s = createPlanet(seed)
      const t0 = performance.now()
      let landAnimal: number | null = null, sapient: number | null = null, landPlant: number | null = null
      for (let e = 0; e < 790 && !s.over; e++) {
        if (s.pending) {
          const child = s.species.find((x) => x.id === s.pending!.child)!
          adapt(s, persona === 'handsoff' ? null : persona === 'random' ? Math.floor(Math.random() * s.pending.offers.length) : ambitious(s.pending.offers, child.t))
        }
        if (persona === 'ambitious' && s.influence >= 3 && !s.pending) {
          const best = mine(s).reduce((a, x) => (x.t.brain * 3 + x.t.limbs + x.t.realm > a.t.brain * 3 + a.t.limbs + a.t.realm ? x : a), mine(s)[0])
          if (best) applyTool(s, 'spur', { species: best.id })
          const pend = (s as { pending: { child: number; offers: Adaptation[] } | null }).pending; if (pend) { const child = s.species.find((x) => x.id === pend.child)!; adapt(s, ambitious(pend.offers, child.t)) }
        }
        step(s)
        if (landAnimal === null && mine(s).some((x) => x.t.realm >= 2 && x.total > 1)) landAnimal = myr(s)
        if (landPlant === null && alive(s).some((x) => x.t.diet === 0 && x.t.realm >= 2 && x.total > 1)) landPlant = myr(s)
        if (sapient === null && s.unlocked.includes('sapience')) sapient = myr(s)
      }
      ms += performance.now() - t0; ep += s.epoch
      const best = Math.max(0, ...s.species.filter((x) => x.clade === s.clade).map((x) => x.t.brain))
      rows.push(`end ${myr(s)} ${s.over?.cause ?? '-'} | choices ${s.choices.length} (${(s.choices.length / Math.max(1, s.epoch) * 60).toFixed(1)}/min@1x) | mine peak ${s.stats.peakMine} ever ${s.stats.mineEver} | land animals ${landAnimal ?? '-'} plants ${landPlant ?? '-'} | best brain ${best} sapient ${sapient ?? '-'} | mass ${s.stats.massExtinctions} events ${s.log.filter((l) => l.kind === 'event').length}`)
    }
    console.log(`\n${persona} (ms/epoch ${(ms / ep).toFixed(1)})\n  ` + rows.join('\n  '))
  }
}, 900000)
