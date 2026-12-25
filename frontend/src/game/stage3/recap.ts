/** Stage 3 recap: one life, the decisions that shaped it, and the whole saga. */
import { stageAt } from './text'
import { alivePeople, type Choice3, type Person, type S3 } from './world'

export interface Recap3 {
  title: string; span: string; age: number; cause: string | null
  portraits: number[] // ages to draw
  story: string[]; turning: Choice3[]; people: Person[]; legacy: string[]; personality: string[]
  saga: { title: string; story: string[] }[]
}

const P_WORDS: Record<string, [string, string]> = { open: ['curious', 'down-to-earth'], consc: ['dependable', 'easy-going'], extra: ['outgoing', 'quiet'], agree: ['kind', 'blunt'], neuro: ['anxious', 'steady'] }

export function buildRecap3(s: S3): Recap3 {
  const me = s.me
  const age = s.over?.age ?? s.age
  const kids = s.people.filter((p) => p.relation === 'child'), grand = s.people.filter((p) => p.relation === 'grandchild')
  const spouse = s.people.find((p) => p.relation === 'spouse' || p.relation === 'partner')
  const personality = Object.entries(me.personality).filter(([, v]) => v > 62 || v < 38).map(([k, v]) => P_WORDS[k][v > 50 ? 0 : 1])
  const story: string[] = []
  story.push(`${me.name} ${me.surname} was born one of the ${s.species}, to ${s.people.filter((p) => p.relation === 'mother' || p.relation === 'father').map((p) => p.name).join(' and ')}.`)
  if (personality.length) story.push(`They grew into someone ${personality.slice(0, 3).join(', ')}.`)
  if (me.school.degree) story.push(`They earned ${me.school.degree}.`)
  if (me.job || s.milestones.includes('first_job')) story.push(`They worked${me.job ? ` as ${me.job.title}` : ''}${me.retired ? ', and later retired' : ''}.`)
  if (spouse) story.push(`They shared their life with ${spouse.name}.`)
  if (kids.length) story.push(`They raised ${kids.length} ${kids.length === 1 ? 'child' : 'children'}${grand.length ? ` and saw ${grand.length} grandchild${grand.length === 1 ? '' : 'ren'} born` : ''}.`)
  for (const a of me.achievements.slice(0, 3)) story.push(`They ${a}.`)
  story.push(s.over ? `They died ${s.over.cause}, aged ${age}.` : `They are ${age} and still living.`)
  const legacy: string[] = []
  if (kids.length) legacy.push(`${kids.length} children${grand.length ? `, ${grand.length} grandchildren` : ''}`)
  legacy.push(...me.achievements)
  if (me.money > 0) legacy.push(`left ${Math.round(me.money)} thousand to those who follow`)
  const remember = alivePeople(s).filter((p) => p.closeness > 50).length
  legacy.push(`${remember} people who remember them fondly`)
  const turning = s.choices.filter((c) => c.effects.length).concat(s.choices.filter((c) => !c.effects.length && c.tag && ['university', 'trade', 'job', 'love', 'married', 'child', 'startup', 'smoked', 'gap_year', 'doctorate'].includes(c.tag))).slice(0, 8)
  const marks = [0, 4, 10, 16, 25, 40, 60, 80].filter((a) => a <= age)
  return {
    title: `The life of ${me.name} ${me.surname}`, span: `${stageAt(0).name} to ${stageAt(age).name.toLowerCase()} · ${age} years`, age, cause: s.over?.cause ?? null,
    portraits: marks, story, turning, people: [...s.people].sort((a, b) => b.closeness - a.closeness).slice(0, 6), legacy, personality,
    saga: [...s.saga, { title: 'Stage 3 · One life', story }],
  }
}
