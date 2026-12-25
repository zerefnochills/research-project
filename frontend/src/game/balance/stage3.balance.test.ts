import { it } from 'vitest'

/** Balance playtest: scripted player styles over several worlds. Run with `npm run playtest` (skipped otherwise). */
const RUN = !!(globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env.PLAYTEST
import { viewEvent } from '../stage3/events'
import { actionsFor, ageUp, createLife, doAction, nextWomb, resolve, type S3 } from '../stage3/world'

const PLANS: Record<string, { acts: string[]; pick: (labels: string[]) => number }> = {
  random: { acts: [], pick: (l) => Math.floor(Math.random() * l.length) },
  careful: { acts: ['study', 'read', 'exercise', 'friends', 'family', 'work', 'practise', 'rest', 'cuddle', 'explore', 'play'], pick: (l) => { const good = ['Study instead', 'No thanks', 'See a doctor now', 'Say hello', 'Tell a teacher', 'Ask them out', 'Propose', 'Take it', 'Accept: more money, more pressure', 'Quit for good', 'Work on it together', 'Have a child', 'Of course', 'Buy one', 'Head home']; const i = l.findIndex((x) => good.includes(x) || x.startsWith('University')); return i >= 0 ? i : 0 } },
  hedonist: { acts: ['party', 'friends', 'travel', 'create', 'play', 'rest', 'explore', 'cuddle'], pick: (l) => { const fun = ['Try it', 'Go along with it', 'Look at them', 'Wait and see', 'Go for it', 'Not now', 'Travel for a year first', 'Stand up to them']; const i = l.findIndex((x) => fun.includes(x)); return i >= 0 ? i : l.length - 1 } },
}
it.skipIf(!RUN)('stage 3 balance', () => {
  for (const [name, plan] of Object.entries(PLANS)) {
    const rows: string[] = []
    const seen: Record<string, number> = {}
    let decisions = 0, years = 0
    for (const seed of [301, 302, 303, 304, 305, 306, 307, 308]) {
      const s: S3 = createLife(seed)
      while (s.phase === 'womb') nextWomb(s)
      while (!s.over && s.age < 130) {
        while (s.actions > 0) { const a = actionsFor(s); const pref = plan.acts.find((k) => a.some((x) => x.key === k)); doAction(s, pref ?? a[Math.floor(Math.random() * a.length)].key) }
        while (s.pending.length) { const v = viewEvent(s, s.pending[0]); seen[s.pending[0].id] = (seen[s.pending[0].id] ?? 0) + 1; if (!v.passive) decisions++; resolve(s, v.passive ? null : v.options[plan.pick(v.options.map((o) => o.label))]?.i ?? v.options[0].i) }
        ageUp(s)
        years++
      }
      const kids = s.people.filter((p) => p.relation === 'child').length
      rows.push(`died ${s.over?.age} (${s.over?.cause}) | ${s.me.school.degree ?? 'no degree'} | ${s.me.job?.title ?? (s.me.retired ? 'retired' : 'no job')} | money ${Math.round(s.me.money)} | kids ${kids} | people ${s.people.length} | achievements ${s.me.achievements.length} | choices ${s.choices.length} effects ${s.choices.reduce((a, c) => a + c.effects.length, 0)} | health50 ${s.history.find((h) => h.age === 50)?.health.toFixed(0) ?? '-'} happy ${Math.round(s.me.stats.happiness)}`)
    }
    const top = Object.entries(seen).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([k, v]) => `${k}:${(v / 8).toFixed(1)}`).join(' ')
    console.log(`\n${name}: decisions/year ${(decisions / years).toFixed(2)} | per-life most frequent events ${top}\n  ` + rows.join('\n  '))
  }
}, 300000)
