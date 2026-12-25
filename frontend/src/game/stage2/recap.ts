/** Stage 2 recap: the planetary story of the player's lineage, built from what happened. */
import type { Legacy } from '../core/stage'
import { PDEF, formName, type PTraits } from './traits'
import { END_MYR, START_MYR, alive, fmtMyr, mine, myr, speciesById, type Log2, type PSpecies, type S2 } from './world'

export interface Recap2 {
  title: string; span: string; myrs: number; peak: number; ever: number; living: number
  forms: { name: string; form: string; t: PTraits; hue: number; id: number; born: number }[]
  decisions: { title: string; species: string; myr: number; descendants: number }[]
  moments: Log2[]; story: string[]; sapient: string | null; cause: string | null
}

const list = (xs: string[]) => (xs.length <= 1 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`)

function descendants(s: S2, id: number): number {
  let n = 0
  const kids = (p: number) => s.species.filter((x) => x.parent === p)
  const walk = (p: number) => { for (const k of kids(p)) { n++; walk(k.id) } }
  walk(id)
  return n
}

export function buildRecap2(s: S2): Recap2 {
  const lineage = s.species.filter((x) => x.clade === s.clade)
  const founder = speciesById(s, s.clade)!
  const end = myr(s)
  const myrs = end - START_MYR
  const forms = [...new Map(lineage.map((x) => [formName(x.t), x])).values()].sort((a, b) => a.born - b.born).slice(0, 10)
    .map((x) => ({ name: x.name, form: formName(x.t), t: x.t, hue: x.hue, id: x.id, born: START_MYR + x.born }))
  const decisions = s.choices.map((c) => ({ title: c.title, species: speciesById(s, c.species)?.name ?? '', myr: START_MYR + c.epoch, descendants: descendants(s, c.species) }))
    .sort((a, b) => b.descendants - a.descendants).slice(0, 6)
  const living = mine(s)
  const sapient = lineage.find((x) => x.t.brain >= 6)?.name ?? null
  const furthest = lineage.reduce<PSpecies>((a, x) => (x.t.brain * 2 + x.t.realm + x.t.limbs > a.t.brain * 2 + a.t.realm + a.t.limbs ? x : a), founder)
  const story: string[] = []
  story.push(`Your lineage began ${fmtMyr(START_MYR)} as ${s.origin}, the ${founder.name}.`)
  story.push(`Over ${myrs} million years it gave rise to ${lineage.length} species${s.stats.peakMine > 1 ? `, up to ${s.stats.peakMine} alive at once` : ''}.`)
  const realms = [...new Set(lineage.map((x) => PDEF.realm.levels![x.t.realm]))]
  if (realms.length > 1) story.push(`It lived in ${list(realms.map((r) => `the ${r}`))}.`)
  story.push(`Its most remarkable branch was the ${furthest.name}: ${formName(furthest.t).toLowerCase()}${furthest.t.brain >= 2 ? ` with a ${PDEF.brain.levels![furthest.t.brain]}` : ''}.`)
  if (decisions[0] && decisions[0].descendants > 0) story.push(`Your most far-reaching choice was "${decisions[0].title}" for the ${decisions[0].species}, ${fmtMyr(decisions[0].myr)}: ${decisions[0].descendants} species descend from it.`)
  if (s.stats.massExtinctions) story.push(`The planet suffered ${s.stats.massExtinctions === 1 ? 'a mass extinction' : `${s.stats.massExtinctions} mass extinctions`}${s.stats.survived.length ? ', and your lineage came through' : ''}.`)
  const tools = Object.entries(s.stats.tools)
  if (tools.length) story.push(`You reshaped the planet ${tools.reduce((a, [, n]) => a + n, 0)} times${s.stats.tools.asteroid ? `, including ${s.stats.tools.asteroid} asteroid${s.stats.tools.asteroid > 1 ? 's' : ''}` : ''}.`)
  const minds = alive(s).filter((x) => x.clade !== s.clade && x.t.brain >= 4)
  if (minds.length) story.push(`Another lineage, the ${minds[0].name}, evolved a mind of its own.`)
  if (sapient) story.push(`The ${sapient} became sapient. Their story continues in Stage 3.`)
  if (s.over?.cause === 'went extinct') story.push(`${fmtMyr(end).replace(/^./, (c) => c.toUpperCase())}, the last of your lineage died out. The planet carried on.`)
  else if (s.over) story.push(`It lasted to the far future, ${END_MYR} million years from now, with ${living.length} species still alive.`)
  return {
    title: `${founder.name}: a planetary history`, span: `${fmtMyr(START_MYR)} to ${fmtMyr(end)}`, myrs, peak: s.stats.peakMine, ever: lineage.length, living: living.length,
    forms, decisions, moments: s.log.filter((l) => l.kind === 'era' || l.kind === 'milestone').slice(-14), story, sapient, cause: s.over?.cause ?? null,
  }
}

export function buildLegacy2(s: S2): Legacy {
  const r = buildRecap2(s)
  const best = s.species.filter((x) => x.clade === s.clade).reduce((a, x) => (x.t.brain > a.t.brain ? x : a))
  return { from: 'planet', lineage: r.sapient ?? best.name, generations: r.myrs, intelligence: best.t.brain, form: formName(best.t), traits: { ...best.t }, milestones: [...s.milestones], story: r.story }
}
