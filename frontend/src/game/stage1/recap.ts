/** The personalised story of a lineage, built from what actually happened in the game. */
import type { Legacy } from '../core/stage'
import { FORM_NAMES } from './text'
import { DEF, TRAITS, levelName, type Genome } from './traits'
import { speciesOf, type Form, type LogEntry, type S1 } from './world'

export interface Recap {
  title: string
  founder: string
  last: string
  minutes: number
  generations: number
  peakKin: number
  kinBorn: number
  branches: number
  survived: string[]
  massExtinctions: number
  cause: string | null
  forms: Form[]
  decisions: { gen: number; title: string; carriers: number }[]
  moments: LogEntry[]
  story: string[]
  rivals: { outlived: number; smart: string[] }
}

export function describeTraits(g: Genome, n = 3): string[] {
  return TRAITS.filter((t) => t !== 'body' && g.t[t] > 0)
    .sort((a, b) => g.t[b] / DEF[b].max - g.t[a] / DEF[a].max)
    .slice(0, n)
    .map((t) => (DEF[t].levels ? levelName(t, g.t[t]) : DEF[t].name.toLowerCase()))
}

const list = (xs: string[]) => (xs.length <= 1 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`)

export function buildRecap(s: S1): Recap {
  const first = s.forms[0], lastForm = s.forms[s.forms.length - 1]
  const founder = speciesOf(s, first.sp)?.name ?? 'your species'
  const last = speciesOf(s, lastForm.sp)?.name ?? founder
  const minutes = Math.max(1, Math.round(s.tick / 30 / 60))
  const gens = Math.max(s.stats.maxGen, s.player.gen)
  const decisions = [...s.choices].sort((a, b) => b.carriers - a.carriers).slice(0, 6).map((c) => ({ gen: c.gen, title: c.title, carriers: c.carriers }))
  const mine = s.species.filter((x) => x.lin === s.player.lin)
  const outlived = s.species.filter((x) => x.lin !== s.player.lin && x.extinct !== null && x.peak >= 8).length
  const smart = s.species.filter((x) => x.smart).map((x) => x.name)
  const traits = describeTraits(lastForm.g)
  const story: string[] = []
  story.push(`Your lineage began as ${founder}, a plain single cell in a sunlit shallow.`)
  if (gens > 0) story.push(`Over ${gens} generation${gens === 1 ? '' : 's'} it became ${FORM_NAMES[lastForm.g.t.body].toLowerCase() === 'single cell' ? 'a single cell' : `a ${FORM_NAMES[lastForm.g.t.body].toLowerCase()} organism`}${traits.length ? ` with ${list(traits)}` : ''}.`)
  if (decisions[0] && decisions[0].carriers > 1) story.push(`Your most far-reaching choice was ${decisions[0].title.toLowerCase()} in generation ${decisions[0].gen}: ${decisions[0].carriers} descendants were born carrying it.`)
  const consequence = s.log.filter((l) => l.key === 'consequence').pop()
  if (consequence) story.push(consequence.text)
  if (s.stats.survived.length) story.push(`It lived through ${list([...new Set(s.stats.survived)].map((x) => `the ${x.toLowerCase()}`))}.`)
  if (s.stats.massExtinctions) story.push(`It saw ${s.stats.massExtinctions === 1 ? 'a mass extinction' : `${s.stats.massExtinctions} mass extinctions`}.`)
  if (mine.length > 1) story.push(`It branched into ${mine.length} species, each going its own way.`)
  if (s.stats.peakKin > 1) story.push(`At its height, ${s.stats.peakKin} of your kin were alive at once; ${s.stats.kinBorn} were born in all.`)
  if (outlived) story.push(`It outlived ${outlived} rival species.`)
  if (s.over) story.push(`In the end, after ${minutes} minute${minutes === 1 ? '' : 's'}, the last of your kind ${s.over.cause}.`)
  const others = smart.filter((n) => !mine.some((m) => m.name === n))
  if (s.over && others.length) story.push(`Life went on without you. The ${others[0]} were growing nervous systems of their own.`)
  else if (s.over) story.push('The sea went on without you, as it always does.')
  const pick = (f: Form[], n: number) => (f.length <= n ? f : Array.from({ length: n }, (_, i) => f[Math.round((i * (f.length - 1)) / (n - 1))]))
  return {
    title: `The story of the ${founder}`,
    founder, last, minutes, generations: gens, peakKin: s.stats.peakKin, kinBorn: s.stats.kinBorn, branches: mine.length,
    survived: [...new Set(s.stats.survived)], massExtinctions: s.stats.massExtinctions, cause: s.over?.cause ?? null,
    forms: pick(s.forms, 10), decisions,
    moments: s.log.filter((l) => l.kind === 'era' || l.kind === 'milestone' || l.key === 'branch' || l.key === 'mass_extinction').slice(-14),
    story, rivals: { outlived, smart: others },
  }
}

/** what Stage 2 will start from */
export function buildLegacy(s: S1): Legacy {
  const r = buildRecap(s)
  const g = s.forms[s.forms.length - 1].g
  return { from: 'cell', lineage: r.last, generations: r.generations, intelligence: g.t.nerves, form: FORM_NAMES[g.t.body], traits: { ...g.t }, milestones: [...s.milestones], story: r.story }
}
