/**
 * Stage 3: one life, from conception to death. Deterministic JSON state (seeded
 * randomness inside), so a life can be rewound into alternate lives and saved.
 * Each year the player spends a few actions and meets events with choices;
 * genes and choices shape stats, personality, relationships and legacy.
 */
import type { Legacy } from '../core/stage'
import { between, chance, makeRng, pickOne, range, rint, rnd, type RngState } from '../core/rng'
import { pickEvents, queue } from './events'
import { NAMES_F, NAMES_M, SURNAMES, WOMB, stageAt, voice } from './text'

export const STATE3_VERSION = 1
export type Stat = 'health' | 'happiness' | 'smarts' | 'fitness' | 'social' | 'stress'
export type Trait5 = 'open' | 'consc' | 'extra' | 'agree' | 'neuro'
export type Emotion = 'calm' | 'joy' | 'love' | 'pride' | 'fear' | 'sadness' | 'anger' | 'wonder'
export type Relation = 'mother' | 'father' | 'sibling' | 'friend' | 'partner' | 'spouse' | 'ex' | 'child' | 'grandchild' | 'mentor'

export interface Person { id: number; name: string; sex: 'f' | 'm'; born: number; relation: Relation; closeness: number; alive: boolean; died?: number; note?: string }
export interface Log3 { age: number; kind: 'story' | 'event' | 'choice' | 'milestone' | 'unlock' | 'stage' | 'death' | 'science'; title: string; text: string; emotion?: Emotion; science?: string }
export interface Chapter { title: string; story: string[] }
export interface Choice3 { age: number; title: string; option: string; tag?: string; effects: string[] }
export interface Pending3 { id: string; ctx: Record<string, string | number> }

export interface Me {
  name: string; sex: 'f' | 'm'; surname: string
  genes: { skin: number; hair: number; eyes: number; height: number; talent: Record<'music' | 'sport' | 'maths' | 'art' | 'people', number>; inherited: string[] }
  stats: Record<Stat, number>; personality: Record<Trait5, number>
  emotion: { kind: Emotion; intensity: number }
  money: number
  school: { stage: 'none' | 'primary' | 'secondary' | 'university' | 'graduate' | 'done'; grades: number; field: string | null; degree: string | null }
  job: { title: string; field: string; level: number; salary: number; years: number; performance: number } | null
  retired: boolean; pension?: number; habits: string[]; achievements: string[]; home: string
}

export interface S3 {
  version: number; stage: 'life'; seed: number; rng: RngState
  species: string; saga: Chapter[]; phase: 'womb' | 'life' | 'dead'; week: number; age: number; year: number
  me: Me; people: Person[]; nextPerson: number
  actions: number; pending: Pending3[]; log: Log3[]; choices: Choice3[]; milestones: string[]; unlocked: string[]
  history: { age: number; health: number; happiness: number; money: number }[]
  cool?: Record<string, number> // the age each event last happened (for cooldowns)
  over: { age: number; cause: string } | null
}

export const clamp = (v: number) => Math.max(0, Math.min(100, v))
export const ageOf = (s: S3, p: Person) => s.year - p.born
export const alivePeople = (s: S3, rel?: Relation[]) => s.people.filter((p) => p.alive && (!rel || rel.includes(p.relation)))
export const person = (s: S3, id: number) => s.people.find((p) => p.id === id)

export function adj(s: S3, k: Stat, d: number) { s.me.stats[k] = clamp(s.me.stats[k] + d) }
export function pers(s: S3, k: Trait5, d: number) { s.me.personality[k] = clamp(s.me.personality[k] + d) }
export function feel(s: S3, kind: Emotion, intensity: number) { s.me.emotion = { kind, intensity } }
export function say(s: S3, kind: Log3['kind'], title: string, text: string, extra: Partial<Log3> = {}) {
  s.log.push({ age: s.age, kind, title, text, ...extra })
  if (s.log.length > 500) s.log.splice(0, s.log.length - 500)
}
export function milestone(s: S3, key: string, title: string, text: string, science?: string) {
  if (s.milestones.includes(key)) return
  s.milestones.push(key)
  say(s, 'milestone', title, text, { science })
}
export function addPerson(s: S3, relation: Relation, opts: Partial<Person> = {}): Person {
  const sex = opts.sex ?? (chance(s.rng, 0.5) ? 'f' : 'm')
  const p: Person = { id: s.nextPerson++, name: pickOne(s.rng, sex === 'f' ? NAMES_F : NAMES_M), sex, born: s.year, relation, closeness: 60, alive: true, ...opts }
  s.people.push(p)
  return p
}
/** the most recent choice with this tag gets a consequence attached (for the recap) */
export function because(s: S3, tag: string, effect: string) {
  const c = [...s.choices].reverse().find((x) => x.tag === tag)
  if (c && !c.effects.includes(effect)) c.effects.push(effect)
}

// ------------------------------------------------------------------ creation
export function createLife(seed: number, legacy: Legacy | null = null, saga: Chapter[] = []): S3 {
  const r = makeRng(seed)
  const surname = pickOne(r, SURNAMES)
  const t = (n: number) => Math.round(range(r, 20, 80) * 0.7 + n * 0.3)
  const s: S3 = {
    version: STATE3_VERSION, stage: 'life', seed, rng: r, species: legacy?.lineage ?? 'humans', saga, phase: 'womb', week: 0, age: -1, year: 0,
    me: {
      name: '', sex: chance(r, 0.5) ? 'f' : 'm', surname,
      genes: { skin: rnd(r), hair: rnd(r), eyes: rnd(r), height: range(r, 0.2, 0.8), talent: { music: rint(r, 100), sport: rint(r, 100), maths: rint(r, 100), art: rint(r, 100), people: rint(r, 100) }, inherited: [] },
      stats: { health: 80, happiness: 70, smarts: 30, fitness: 40, social: 50, stress: 20 },
      personality: { open: t(50), consc: t(50), extra: t(50), agree: t(50), neuro: t(50) },
      emotion: { kind: 'calm', intensity: 0.4 }, money: 0,
      school: { stage: 'none', grades: 50, field: null, degree: null }, job: null, retired: false, habits: [], achievements: [], home: 'your parents\u2019 home',
    },
    people: [], nextPerson: 1, actions: 0, pending: [], log: [], choices: [], milestones: [], unlocked: [], history: [], over: null,
  }
  s.me.name = pickOne(r, s.me.sex === 'f' ? NAMES_F : NAMES_M)
  const mum = addPerson(s, 'mother', { sex: 'f', born: -between(r, 22, 38), closeness: 80, name: pickOne(r, NAMES_F) })
  const dad = addPerson(s, 'father', { sex: 'm', born: -between(r, 22, 42), closeness: 70, name: pickOne(r, NAMES_M) })
  if (chance(r, 0.45)) addPerson(s, 'sibling', { born: -between(r, 1, 7), closeness: 65 })
  // inheritance: which parent each visible trait came from
  const from = () => (chance(r, 0.5) ? mum.name : dad.name)
  s.me.genes.inherited = [`your eye colour from ${from()}`, `your hair from ${from()}`, `your height mostly from ${from()}`, `a knack for ${['music', 'sport', 'maths', 'art', 'people'].sort((a, b) => (s.me.genes.talent as Record<string, number>)[b] - (s.me.genes.talent as Record<string, number>)[a])[0]}`]
  if (legacy && legacy.traits) {
    // a lineage's evolved traits colour the life: social species start more sociable, keen senses more curious
    if ((legacy.traits.social ?? 0) >= 2) pers(s, 'extra', 8)
    if ((legacy.traits.eyes ?? 0) >= 3 || (legacy.traits.hearing ?? 0) >= 2) pers(s, 'open', 6)
  }
  say(s, 'science', WOMB[0].title, WOMB[0].body, { science: 'You share about 50% of your DNA with each parent and with each full sibling.' })
  return s
}

// ------------------------------------------------------------------ before birth
export function nextWomb(s: S3) {
  if (s.phase !== 'womb') return
  s.week += 4
  const w = WOMB.find((x) => x.week === s.week)
  if (w) { say(s, 'science', `Week ${w.week}: ${w.title}`, w.body, { science: w.senses }); return }
  if (s.week >= 40) birth(s)
}

function birth(s: S3) {
  s.phase = 'life'
  s.age = 0
  s.actions = 2
  feel(s, 'wonder', 0.9)
  say(s, 'stage', 'Born', `${s.me.name} ${s.me.surname} is born, one of the ${s.species}. Everything is bright, loud and blurry.`, { emotion: 'wonder', science: stageAt(0).note })
  milestone(s, 'born', 'Birth', 'Your first breath. Your lungs fill with air for the first time.')
  record(s)
}

// ------------------------------------------------------------------ one year
export const ACTIONS_PER_YEAR = (age: number) => (age < 2 ? 2 : age < 13 ? 3 : 4)

export function ageUp(s: S3) {
  if (s.phase !== 'life' || s.over || s.pending.length) return
  const r = s.rng
  s.age++
  s.year++
  const a = s.age
  s.actions = ACTIONS_PER_YEAR(a)
  // the body over time
  if (a > 25) adj(s, 'fitness', -0.8 - (a > 50 ? 0.8 : 0))
  // health recovers toward a ceiling that falls with age, smoking and low fitness
  const ceiling = 96 - Math.max(0, a - 35) * 0.75 - (s.me.habits.includes('smoking') ? 14 : 0) + (s.me.stats.fitness - 50) * 0.15 - Math.max(0, s.me.stats.stress - 60) * 0.2
  adj(s, 'health', (ceiling - s.me.stats.health) * 0.18)
  adj(s, 'stress', (30 - s.me.stats.stress) * 0.15)
  adj(s, 'happiness', (55 + (s.me.stats.social - 50) * 0.3 - s.me.stats.stress * 0.25 - s.me.personality.neuro * 0.1 + 10 - s.me.stats.happiness) * 0.25)
  if (a <= 20) adj(s, 'smarts', 2 + s.me.personality.open * 0.02)
  // people drift and age; friendships that fade to nothing leave your life
  s.people = s.people.filter((p) => !(p.relation === 'friend' && p.closeness < 8))
  for (const p of alivePeople(s)) {
    if (['friend', 'partner', 'spouse', 'sibling'].includes(p.relation)) p.closeness = clamp(p.closeness - range(r, 1, 5))
    const pa = ageOf(s, p)
    const risk = pa < 50 ? 0.001 : 0.0007 * Math.exp(0.085 * (pa - 30))
    if (p.relation !== 'child' && p.relation !== 'grandchild' && chance(r, Math.min(0.6, risk))) {
      p.alive = false; p.died = s.age
      const close = ['mother', 'father', 'spouse', 'partner', 'child', 'sibling'].includes(p.relation)
      if (close) { adj(s, 'happiness', -18); feel(s, 'sadness', 0.9) }
      say(s, 'event', `${p.name} died`, `Your ${p.relation} ${p.name} died at ${pa}.${close ? ' The loss stays with you.' : ''}`, { emotion: close ? 'sadness' : undefined })
    }
  }
  school(s)
  work(s)
  stageChanges(s)
  // a few events each year: news, and usually a decision
  const evs = pickEvents(s)
  for (const e of evs) s.pending.push(e)
  checkUnlocks(s)
  death(s)
  record(s)
}

function record(s: S3) {
  s.history.push({ age: s.age, health: s.me.stats.health, happiness: s.me.stats.happiness, money: s.me.money })
}

function stageChanges(s: S3) {
  const st = stageAt(s.age)
  if (st.from === s.age && s.age > 0) say(s, 'stage', st.name, `${s.me.name} is now a ${st.name.toLowerCase()}.`, { science: st.note })
  if (s.age === 2) milestone(s, 'words', 'First words', `Your first real words. The world gets names.`, 'Children understand far more words than they can say.')
  if (s.age === 18) milestone(s, 'adult', 'Coming of age', 'You are an adult now, in the eyes of the law at least.')
}

function school(s: S3) {
  const sc = s.me.school
  if (s.age === 6) { sc.stage = 'primary'; say(s, 'stage', 'First day of school', 'A new building, new faces, a backpack that is too big.'); feel(s, 'fear', 0.5) }
  if (s.age === 12) { sc.stage = 'secondary'; say(s, 'stage', 'Secondary school', 'Bigger school, harder lessons, louder corridors.') }
  if (sc.stage === 'primary' || sc.stage === 'secondary') sc.grades = clamp(sc.grades + (s.me.stats.smarts - 50) * 0.05 + (s.me.personality.consc - 50) * 0.05 - s.me.stats.stress * 0.03 + range(s.rng, -3, 3))
  if (s.age === 18 && sc.stage === 'secondary') { sc.stage = 'done'; queue(s, 'after_school'); say(s, 'stage', 'School is over', `You finish school with ${gradeWord(sc.grades)} grades.`) }
  if (sc.stage === 'university' && s.age >= 22 && !sc.degree) {
    sc.degree = `a degree in ${sc.field}`
    sc.stage = 'done'
    adj(s, 'smarts', 10)
    milestone(s, 'degree', 'Graduation', `You graduate with ${sc.degree}.`)
    because(s, 'university', `it led to ${sc.degree}`)
  }
  if (sc.stage === 'graduate' && s.age >= 25 && sc.degree && !sc.degree.startsWith('a doctorate')) { sc.degree = `a doctorate in ${sc.field}`; sc.stage = 'done'; adj(s, 'smarts', 10); milestone(s, 'phd', 'Doctorate', `Years of research: ${sc.degree}.`) }
}
export const gradeWord = (g: number) => (g > 80 ? 'excellent' : g > 62 ? 'good' : g > 45 ? 'average' : 'poor')

function work(s: S3) {
  const j = s.me.job
  if (j && !s.me.retired) {
    j.years++
    j.performance = clamp(j.performance + (s.me.personality.consc - 50) * 0.08 + (s.me.stats.smarts - 50) * 0.05 + range(s.rng, -6, 6) - s.me.stats.stress * 0.04)
    adj(s, 'stress', 2 + j.level)
    if (j.performance > 75 && j.years >= 2 && chance(s.rng, 0.35) && j.level < 5) queue(s, 'promotion')
    if (j.performance < 20 && chance(s.rng, 0.4)) { say(s, 'event', 'Let go', `You lost your job as ${j.title}.`, { emotion: 'sadness' }); feel(s, 'sadness', 0.7); adj(s, 'happiness', -12); s.me.job = null; because(s, 'job', 'you later lost that job') }
    if (s.age >= 65 && !s.me.retired && chance(s.rng, 0.5)) queue(s, 'retire')
  }
  // savings: a share of income, minus rent and children (who cost money until 18); no income costs a little
  if (s.age >= 18) {
    const kids = alivePeople(s, ['child']).filter((k) => ageOf(s, k) < 18).length
    const rent = s.me.home.includes('own') ? 0 : 3
    const studying = s.me.school.stage === 'university' || s.me.school.stage === 'graduate'
    if (s.me.job && !s.me.retired) s.me.money += 0.25 * s.me.job.salary - rent - 2 * kids
    else if (!s.me.retired) s.me.money -= (studying ? 2 : 5) + 2 * kids
    else s.me.money -= 2 * kids
  }
  if (s.me.retired) s.me.money += (s.me.pension ?? 6) - 4
  if (s.me.money < 0 && s.age >= 18) {
    adj(s, 'stress', 6); adj(s, 'happiness', -4)
    if (s.me.money < -15 && chance(s.rng, 0.5)) queue(s, 'debt')
  }
  if (s.age >= 18 && !j && !s.me.retired && s.me.school.stage === 'done' && chance(s.rng, 0.6)) queue(s, 'job_offer')
}

function death(s: S3) {
  const a = s.age, h = s.me.stats.health
  const p = 0.0004 * Math.exp(0.088 * Math.max(0, a - 20)) * (h < 20 ? 4 : h < 40 ? 2 : h > 80 ? 0.6 : 1) + (a < 1 ? 0.004 : 0)
  if (chance(s.rng, Math.min(0.9, p)) || h <= 0 || a >= 112) {
    const cause = h <= 10 ? 'after a long illness' : a > 80 ? 'peacefully, of old age' : h < 35 ? 'of an illness made worse by hard living' : a < 40 ? 'in an accident' : 'of a sudden illness'
    s.over = { age: a, cause }
    s.phase = 'dead'
    s.pending = []
    say(s, 'death', 'The end', `${s.me.name} ${s.me.surname} died ${cause}, aged ${a}.`, { emotion: 'calm' })
  }
}

// ------------------------------------------------------------------ the interface grows with the person
export const UNLOCKS3: { key: string; title: string; text: string; test: (s: S3) => boolean }[] = [
  { key: 'words', title: 'Language', text: 'The babble becomes words: the narrator speaks.', test: (s) => s.age >= 2 },
  { key: 'colour', title: 'Clear sight', text: 'Your eyes have matured: the world is sharp and in full colour.', test: (s) => s.age >= 1 },
  { key: 'journal', title: 'Reading and writing', text: 'You can read now: your journal is open.', test: (s) => s.age >= 6 },
  { key: 'self', title: 'Knowing yourself', text: 'You start to understand your own personality.', test: (s) => s.age >= 12 },
  { key: 'money', title: 'Money', text: 'Your own money: the bank panel is open.', test: (s) => s.age >= 16 },
]
function checkUnlocks(s: S3) {
  for (const u of UNLOCKS3) if (!s.unlocked.includes(u.key) && u.test(s)) { s.unlocked.push(u.key); say(s, 'unlock', u.title, u.text) }
}

// ------------------------------------------------------------------ actions: how you spend each year
export interface Action { key: string; name: string; text: string; ages: [number, number]; ok?: (s: S3) => boolean }
export const ACTIONS: Action[] = [
  { key: 'cry', name: 'Cry for attention', text: 'Someone always comes.', ages: [0, 1] },
  { key: 'cuddle', name: 'Cuddle', text: 'Warmth and a heartbeat.', ages: [0, 3] },
  { key: 'explore', name: 'Explore', text: 'Grab, taste and wobble toward everything.', ages: [0, 5] },
  { key: 'play', name: 'Play outside', text: 'Run, climb, fall, get up.', ages: [2, 14] },
  { key: 'read', name: 'Read', text: 'Books open other worlds.', ages: [5, 120] },
  { key: 'friends', name: 'See friends', text: 'Time with the people you like.', ages: [4, 120] },
  { key: 'practise', name: 'Practise a talent', text: 'Music, sport, maths or art: whatever you are best at.', ages: [6, 90] },
  { key: 'study', name: 'Study hard', text: 'Better grades, more stress.', ages: [8, 30], ok: (s) => ['primary', 'secondary', 'university', 'graduate'].includes(s.me.school.stage) },
  { key: 'party', name: 'Go out', text: 'Fun, new people, a few regrets.', ages: [15, 45] },
  { key: 'exercise', name: 'Exercise', text: 'Health and fitness, slowly.', ages: [12, 110] },
  { key: 'work', name: 'Work hard', text: 'Impress at work.', ages: [16, 75], ok: (s) => !!s.me.job && !s.me.retired },
  { key: 'family', name: 'Family time', text: 'Your partner, children or parents.', ages: [18, 120] },
  { key: 'create', name: 'Make something', text: 'Write, paint, build or compose.', ages: [10, 110] },
  { key: 'rest', name: 'Rest', text: 'Lower stress, recover.', ages: [0, 120] },
  { key: 'travel', name: 'Travel', text: 'See somewhere new (costs money).', ages: [18, 90], ok: (s) => s.me.money >= 10 },
]
export const actionsFor = (s: S3) => ACTIONS.filter((a) => s.age >= a.ages[0] && s.age <= a.ages[1] && (!a.ok || a.ok(s)))

export function doAction(s: S3, key: string): string | null {
  if (s.phase !== 'life' || s.actions <= 0 || s.over) return null
  const a = ACTIONS.find((x) => x.key === key)
  if (!a || !actionsFor(s).includes(a)) return null
  s.actions--
  const r = s.rng
  const best = (Object.entries(s.me.genes.talent) as [keyof Me['genes']['talent'], number][]).sort((x, y) => y[1] - x[1])[0][0]
  let text = ''
  switch (key) {
    case 'cry': adj(s, 'happiness', 3); for (const p of alivePeople(s, ['mother', 'father'])) p.closeness = clamp(p.closeness + 2); text = 'You cry. A face appears, and arms.'; break
    case 'cuddle': adj(s, 'happiness', 5); pers(s, 'neuro', -1); for (const p of alivePeople(s, ['mother', 'father'])) p.closeness = clamp(p.closeness + 3); text = 'Held close, you calm down.'; feel(s, 'love', 0.6); break
    case 'explore': adj(s, 'smarts', 2); pers(s, 'open', 1); text = 'You discover the taste of a sock, and the edge of the table.'; feel(s, 'wonder', 0.6); break
    case 'play': adj(s, 'fitness', 3); adj(s, 'happiness', 3); adj(s, 'social', 2); if (chance(r, 0.15)) { adj(s, 'health', -4); text = 'You fall and scrape your knee. It heals.' } else text = 'Mud, games and a lot of running.'; break
    case 'read': adj(s, 'smarts', 3); pers(s, 'open', 1.5); text = 'You lose yourself in a book.'; break
    case 'friends': {
      adj(s, 'social', 4); adj(s, 'happiness', 3); pers(s, 'extra', 1)
      const fr = alivePeople(s, ['friend'])
      if (fr.length) { const f = pickOne(r, fr); f.closeness = clamp(f.closeness + 10); text = `Time with ${f.name}. You feel closer.` }
      else if (chance(r, 0.6)) { const f = addPerson(s, 'friend', { born: s.year - s.age + between(r, -1, 2), closeness: 55 }); text = `You make a new friend: ${f.name}.` }
      else text = 'You try to make friends. It takes time.'
      break
    }
    case 'practise': s.me.genes.talent[best] = Math.min(150, s.me.genes.talent[best] + 4); adj(s, 'happiness', 2); text = `You practise ${best}. You are getting good.`; if (s.me.genes.talent[best] > 110) milestone(s, `master_${best}`, 'Mastery', `You have become exceptional at ${best}.`); break
    case 'study': s.me.school.grades = clamp(s.me.school.grades + 5); adj(s, 'smarts', 2); adj(s, 'stress', 5); pers(s, 'consc', 1.5); text = 'Hours with your books. Your grades improve.'; break
    case 'party': adj(s, 'happiness', 5); adj(s, 'social', 4); adj(s, 'health', -2); pers(s, 'extra', 1.5); s.me.money -= s.age >= 18 ? 1 : 0; if (chance(r, 0.25)) queue(s, 'party_offer'); text = 'A loud night with good people.'; break
    case 'exercise': adj(s, 'fitness', 5); adj(s, 'health', 2); adj(s, 'stress', -3); pers(s, 'consc', 0.5); text = 'Sweat, breath, sore legs: it adds up.'; break
    case 'work': if (s.me.job) s.me.job.performance = clamp(s.me.job.performance + 10); adj(s, 'stress', 5); pers(s, 'consc', 1); text = 'Long days. People notice.'; break
    case 'family': {
      const fam = alivePeople(s, ['partner', 'spouse', 'child', 'mother', 'father', 'grandchild'])
      for (const p of fam) p.closeness = clamp(p.closeness + 6)
      adj(s, 'happiness', 5); adj(s, 'stress', -3); pers(s, 'agree', 1); text = fam.length ? 'Time with the people who matter most.' : 'You miss having family close.'; feel(s, fam.length ? 'love' : 'sadness', 0.5); break
    }
    case 'create': adj(s, 'happiness', 4); pers(s, 'open', 1.5); s.me.genes.talent.art = Math.min(150, s.me.genes.talent.art + 2); if (chance(r, 0.04 + s.me.genes.talent.art / 2000)) { s.me.achievements.push(`made something people still remember (age ${s.age})`); milestone(s, 'masterpiece', 'A work that lasts', 'Something you made reaches far more people than you imagined.') } text = 'You make something that did not exist before.'; break
    case 'rest': adj(s, 'stress', -8); adj(s, 'health', 1); text = 'A quiet stretch. You breathe out.'; feel(s, 'calm', 0.5); break
    case 'travel': s.me.money -= 10; adj(s, 'happiness', 8); pers(s, 'open', 2); text = 'Somewhere new: different food, different light, different you.'; feel(s, 'wonder', 0.7); if (chance(r, 0.15)) queue(s, 'meet'); break
  }
  const out = voice(s.age, text, s.year * 7 + s.actions)
  say(s, 'story', a.name, out)
  return out
}

export { resolve, viewEvent, EVENTS3 } from './events'

/** spend one of this year's actions on one person */
export function spendTime(s: S3, id: number): string | null {
  const p = person(s, id)
  if (!p || !p.alive || s.actions <= 0 || s.phase !== 'life' || s.over) return null
  s.actions--
  p.closeness = clamp(p.closeness + 12)
  adj(s, 'happiness', 2)
  adj(s, 'social', 2)
  feel(s, 'love', 0.5)
  const text = voice(s.age, `Time with ${p.name}, just the two of you.`, s.year * 3 + id)
  say(s, 'story', `Time with ${p.name}`, text)
  return text
}
