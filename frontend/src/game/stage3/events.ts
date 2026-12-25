/**
 * Life events: each has conditions, a weight and either choices or a plain
 * outcome. Choices change stats, personality and relationships, and tag the
 * decision so later consequences can point back to it in the recap.
 */
import { between, chance, pickOne, range } from '../core/rng'
import { voice } from './text'
import { addPerson, adj, alivePeople, ageOf, because, clamp, feel, milestone, pers, person, say, type Emotion, type Pending3, type S3 } from './world'

type Ctx = Record<string, string | number>
interface Outcome { text: string; emotion?: Emotion; tag?: string }
interface Option { label: string; hint?: string; apply: (s: S3, c: Ctx) => Outcome; show?: (s: S3, c: Ctx) => boolean }
export interface EventDef {
  id: string; title: (s: S3, c: Ctx) => string; text: (s: S3, c: Ctx) => string
  when?: (s: S3) => boolean; weight?: number | ((s: S3) => number); once?: boolean
  ctx?: (s: S3) => Ctx | null; options?: Option[]; passive?: (s: S3, c: Ctx) => Outcome
  /** years before this event can happen again (default 3) */
  cool?: number
}

const name = (s: S3, c: Ctx, k = 'p') => person(s, Number(c[k]))?.name ?? 'someone'
const FIELDS = ['science', 'medicine', 'engineering', 'art', 'teaching', 'law', 'business', 'music']
const JOBS: Record<string, string[]> = {
  science: ['lab assistant', 'researcher', 'senior scientist', 'lab director', 'renowned scientist'],
  medicine: ['junior doctor', 'doctor', 'specialist', 'consultant', 'head of medicine'],
  engineering: ['junior engineer', 'engineer', 'lead engineer', 'chief engineer', 'famous inventor'],
  art: ['illustrator', 'designer', 'art director', 'acclaimed artist', 'celebrated artist'],
  teaching: ['teaching assistant', 'teacher', 'head of department', 'head teacher', 'beloved educator'],
  law: ['paralegal', 'lawyer', 'senior lawyer', 'partner', 'judge'],
  business: ['assistant', 'manager', 'senior manager', 'director', 'chief executive'],
  music: ['session player', 'musician', 'band leader', 'composer', 'legendary musician'],
  trade: ['apprentice', 'craftsperson', 'master craftsperson', 'workshop owner', 'master of the trade'],
  work: ['shop assistant', 'supervisor', 'store manager', 'regional manager', 'business owner'],
}
const SALARY = [18, 26, 36, 50, 70]

export function jobFor(field: string, level: number) { return { title: JOBS[field][level], field, level, salary: SALARY[level] + (['medicine', 'law', 'engineering', 'business'].includes(field) ? 8 : 0), years: 0, performance: 50 } }

export const EVENTS3: EventDef[] = [
  // ---------------------------------------------------------------- early life (passive moments)
  { id: 'first_steps', once: true, when: (s) => s.age === 1, title: () => 'First steps', text: () => '', passive: (s) => { adj(s, 'fitness', 4); milestone(s, 'steps', 'First steps', 'You stand, wobble, and walk.', 'Most children walk between 9 and 18 months.'); return { text: 'Three wobbly steps, then a bump. Everyone cheers.', emotion: 'pride' } } },
  { id: 'sibling_born', once: true, when: (s) => s.age >= 1 && s.age <= 8 && alivePeople(s, ['mother']).some((m) => ageOf(s, m) < 42), weight: 0.6, title: () => 'A new baby', text: () => '', passive: (s) => { const b = addPerson(s, 'sibling', { closeness: 55 }); return { text: `A little ${b.sex === 'f' ? 'sister' : 'brother'}, ${b.name}, arrives. Suddenly you are not the centre of everything.`, emotion: 'wonder' } } },
  { id: 'pet', once: true, when: (s) => s.age >= 4 && s.age <= 12, weight: 0.5, title: () => 'A pet', text: () => 'Your family can take in a stray animal. Do you beg to keep it?',
    options: [{ label: 'Keep it and look after it', apply: (s) => { adj(s, 'happiness', 8); pers(s, 'consc', 3); pers(s, 'agree', 2); return { text: 'Feeding, walking, cleaning up. It sleeps at the end of your bed.', emotion: 'love', tag: 'pet' } } },
      { label: 'Let someone else take it', apply: (s) => { pers(s, 'consc', -1); return { text: 'You watch it go. Maybe it is for the best.', emotion: 'sadness' } } }] },
  { id: 'bully', when: (s) => s.age >= 7 && s.age <= 15, weight: (s) => 0.4 + (60 - s.me.stats.social) / 200, once: true, title: () => 'Picked on', text: () => 'An older kid has been picking on you every break time.',
    options: [{ label: 'Tell a teacher', apply: (s) => { pers(s, 'agree', 1); adj(s, 'stress', -5); return { text: 'It stops, mostly. You feel a bit braver.', emotion: 'calm', tag: 'bully_told' } } },
      { label: 'Stand up to them', apply: (s) => { pers(s, 'extra', 3); pers(s, 'neuro', -2); adj(s, chance(s.rng, 0.5) ? 'health' : 'happiness', -6); return { text: 'You stand your ground. It is scary, and it works.', emotion: 'pride', tag: 'bully_stood' } } },
      { label: 'Keep your head down', apply: (s) => { pers(s, 'neuro', 4); pers(s, 'extra', -2); adj(s, 'happiness', -8); return { text: 'It goes on for months. You learn to be invisible.', emotion: 'fear', tag: 'bully_hid' } } }] },
  { id: 'school_friend', cool: 2, when: (s) => s.age >= 5 && s.age <= 17, weight: (s) => 0.6 + s.me.personality.extra / 150, title: () => 'Someone new', text: (s, c) => `${name(s, c)}, a new kid in your class, sits next to you.`,
    ctx: (s) => ({ p: addPerson(s, 'friend', { closeness: 40, born: s.year - s.age }).id }),
    options: [{ label: 'Say hello', apply: (s, c) => { const p = person(s, Number(c.p))!; p.closeness = 65; pers(s, 'extra', 1); adj(s, 'social', 4); return { text: `You talk all lunch. ${p.name} becomes a real friend.`, emotion: 'joy', tag: 'friendship' } } },
      { label: 'Keep to yourself', apply: (s, c) => { const p = person(s, Number(c.p))!; p.closeness = 25; pers(s, 'extra', -1); return { text: 'You nod and look away. Maybe another time.' } } }] },
  { id: 'gifted', once: true, when: (s) => s.age >= 7 && s.age <= 14 && Math.max(...Object.values(s.me.genes.talent)) > 80, weight: 0.8, title: () => 'A talent noticed', text: (s) => `A teacher notices you have a real gift for ${Object.entries(s.me.genes.talent).sort((a, b) => b[1] - a[1])[0][0]}. There is a special club after school.`,
    options: [{ label: 'Join, even though it eats your free time', apply: (s) => { const k = Object.entries(s.me.genes.talent).sort((a, b) => b[1] - a[1])[0][0] as keyof S3['me']['genes']['talent']; s.me.genes.talent[k] += 15; pers(s, 'consc', 2); addPerson(s, 'mentor', { born: s.year - 45, closeness: 60 }); return { text: 'A mentor takes you seriously for the first time.', emotion: 'pride', tag: 'talent' } } },
      { label: 'Keep your free time', apply: (s) => { adj(s, 'happiness', 3); return { text: 'You keep doing it for fun, at your own pace.', tag: 'talent_skip' } } }] },
  { id: 'cheat', once: true, when: (s) => s.age >= 13 && s.age <= 17, weight: 0.5, title: () => 'The answers', text: () => 'Someone is passing around the answers to tomorrow\u2019s big exam.',
    options: [{ label: 'Look at them', apply: (s) => { if (chance(s.rng, 0.3)) { s.me.school.grades = clamp(s.me.school.grades - 15); pers(s, 'agree', -2); return { text: 'You get caught. Zero marks, and a letter home.', emotion: 'fear', tag: 'cheated' } } s.me.school.grades = clamp(s.me.school.grades + 6); pers(s, 'consc', -3); return { text: 'Top marks. It feels hollow.', tag: 'cheated' } } },
      { label: 'Study instead', apply: (s) => { s.me.school.grades = clamp(s.me.school.grades + 3); pers(s, 'consc', 3); return { text: 'You stay up late and earn your mark honestly.', emotion: 'pride', tag: 'honest' } } }] },
  { id: 'smoke', once: true, when: (s) => s.age >= 13 && s.age <= 25, weight: 0.5, title: () => 'A cigarette', text: () => 'Friends behind the bike sheds are passing a cigarette around.',
    options: [{ label: 'Try it', apply: (s) => { if (chance(s.rng, 0.5)) s.me.habits.push('smoking'); pers(s, 'open', 1); return { text: s.me.habits.includes('smoking') ? 'One becomes a habit before you notice.' : 'You cough and never try again.', tag: 'smoked' } } },
      { label: 'No thanks', apply: (s) => { adj(s, 'health', 2); return { text: 'You shrug it off. Nobody really minds.', tag: 'no_smoke' } } }] },
  { id: 'party_offer', cool: 2, title: () => 'A long night', text: () => 'The party is getting wild and someone offers you something strong.',
    options: [{ label: 'Go along with it', apply: (s) => { adj(s, 'health', -6); adj(s, 'happiness', 4); if (chance(s.rng, 0.15)) { adj(s, 'health', -15); return { text: 'You wake up in hospital. A real scare.', emotion: 'fear', tag: 'risk' } } return { text: 'A blur of lights and laughter.', emotion: 'joy', tag: 'risk' } } },
      { label: 'Head home', apply: (s) => { pers(s, 'consc', 1); return { text: 'You walk home under the streetlights, clear-headed.', emotion: 'calm' } } }] },
  // ---------------------------------------------------------------- the big crossroads after school
  { id: 'after_school', title: () => 'What next?', text: (s) => `School is over and your grades were ${s.me.school.grades > 62 ? 'good' : s.me.school.grades > 45 ? 'average' : 'poor'}. What will you do?`,
    options: [
      ...FIELDS.slice(0, 4).map((f): Option => ({ label: `University: ${f}`, show: (s) => s.me.school.grades > (f === 'medicine' ? 72 : 55), apply: (s) => { s.me.school.stage = 'university'; s.me.school.field = f; s.me.home = 'student housing'; adj(s, 'stress', 6); pers(s, 'open', 2); because(s, 'honest', 'honest study helped you into university'); return { text: `You leave home to study ${f}.`, emotion: 'wonder', tag: 'university' } } })),
      ...FIELDS.slice(4).map((f): Option => ({ label: `University: ${f}`, show: (s) => s.me.school.grades > 55, apply: (s) => { s.me.school.stage = 'university'; s.me.school.field = f; s.me.home = 'student housing'; adj(s, 'stress', 6); pers(s, 'open', 2); return { text: `You leave home to study ${f}.`, emotion: 'wonder', tag: 'university' } } })),
      { label: 'Learn a trade', apply: (s) => { s.me.job = jobFor('trade', 0); pers(s, 'consc', 2); return { text: 'An apprenticeship: real work with your hands from day one.', emotion: 'pride', tag: 'trade' } } },
      { label: 'Start working now', apply: (s) => { s.me.job = jobFor('work', 0); s.me.money += 5; return { text: 'A job and your own money, straight away.', tag: 'job' } } },
      { label: 'Travel for a year first', apply: (s) => { adj(s, 'happiness', 10); pers(s, 'open', 5); s.me.money -= 5; return { text: 'A year on the road. You come back changed.', emotion: 'wonder', tag: 'gap_year' } } },
    ] },
  { id: 'grad_school', once: true, when: (s) => s.age === 22 && s.me.school.degree !== null && s.me.school.grades > 70, title: () => 'Further study?', text: (s) => `A professor invites you to stay on for a doctorate in ${s.me.school.field}.`,
    options: [{ label: 'Stay and research', apply: (s) => { s.me.school.stage = 'graduate'; pers(s, 'open', 2); adj(s, 'stress', 5); return { text: 'Three more years of deep questions.', emotion: 'wonder', tag: 'doctorate' } } },
      { label: 'Get a job', apply: () => ({ text: 'Enough studying: time to work.', tag: 'skip_doctorate' }) }] },
  { id: 'job_offer', cool: 2, title: () => 'A job offer', text: (_s, c) => `You are offered a job as ${c.title}.`,
    ctx: (s) => { const f = s.me.school.field && s.me.school.degree ? s.me.school.field : chance(s.rng, 0.5) ? 'work' : 'trade'; return { field: f, title: JOBS[f][s.me.school.degree?.startsWith('a doctorate') ? 1 : 0] } },
    options: [{ label: 'Take it', apply: (s, c) => { s.me.job = jobFor(String(c.field), s.me.school.degree?.startsWith('a doctorate') ? 1 : 0); s.me.home = 'a rented flat'; because(s, 'university', `it opened the door to work as ${c.title}`); because(s, 'doctorate', `the doctorate got you hired as ${c.title}`); milestone(s, 'first_job', 'First real job', `You start work as ${c.title}.`); return { text: `You start as ${c.title}.`, emotion: 'pride', tag: 'job' } } },
      { label: 'Wait for something better', apply: (s) => { adj(s, 'stress', 4); return { text: 'You turn it down and keep looking.' } } }] },
  { id: 'promotion', cool: 2, title: () => 'Promotion', text: (s) => `Your work has been noticed: you can move up from ${s.me.job?.title}.`,
    options: [{ label: 'Accept: more money, more pressure', apply: (s) => { const j = s.me.job!; const n = Math.min(4, j.level + 1); Object.assign(s.me.job!, { ...jobFor(j.field, n), years: j.years, performance: 50 }); adj(s, 'stress', 8); because(s, 'job', `you rose to ${s.me.job!.title}`); because(s, 'trade', `you rose to ${s.me.job!.title}`); if (n === 4) { s.me.achievements.push(`became ${s.me.job!.title}`); milestone(s, 'top', 'The top of your field', `You are now ${s.me.job!.title}.`) } return { text: `You are now ${s.me.job!.title}.`, emotion: 'pride', tag: 'promoted' } } },
      { label: 'Stay where you are happy', apply: (s) => { adj(s, 'stress', -5); adj(s, 'happiness', 3); return { text: 'You keep the work you enjoy and your evenings free.', emotion: 'calm', tag: 'balance' } } }] },
  { id: 'retire', title: () => 'Retirement', text: () => 'You could stop working now.',
    options: [{ label: 'Retire', apply: (s) => { s.me.retired = true; s.me.pension = Math.round(4 + 0.12 * (s.me.job?.salary ?? 0)); adj(s, 'stress', -20); adj(s, 'happiness', 6); milestone(s, 'retired', 'Retired', 'No more alarm clocks.'); return { text: 'A farewell cake and a long, quiet morning.', emotion: 'calm' } } },
      { label: 'Keep going a while', apply: (s) => { pers(s, 'consc', 1); return { text: 'You are not ready to stop yet.' } } }] },
  { id: 'startup', once: true, when: (s) => s.age >= 24 && s.age <= 50 && !!s.me.job && s.me.money > 20, weight: (s) => 0.3 + s.me.personality.open / 300, title: () => 'Your own thing', text: () => 'You have an idea for your own business. It would mean quitting your job and risking your savings.',
    options: [{ label: 'Go for it', apply: (s) => { s.me.money -= 20; if (chance(s.rng, 0.25 + s.me.personality.consc / 400 + s.me.stats.smarts / 500)) { s.me.money += 120; s.me.job = { ...jobFor('business', 4), title: 'company founder' }; s.me.achievements.push('built a successful company'); milestone(s, 'founder', 'It worked', 'Your business takes off.'); return { text: 'It works. Customers, staff, a name people know.', emotion: 'pride', tag: 'startup' } } s.me.job = null; adj(s, 'happiness', -10); return { text: 'It fails after two hard years. You learned a lot, and lost a lot.', emotion: 'sadness', tag: 'startup' } } },
      { label: 'Keep the steady job', apply: () => ({ text: 'You file the idea away. Sometimes you wonder.', tag: 'safe' }) }] },
  // ---------------------------------------------------------------- love and family
  { id: 'meet', cool: 2, when: (s) => s.age >= 16 && s.age <= 70 && !alivePeople(s, ['partner', 'spouse']).length, weight: (s) => 0.7 + s.me.stats.social / 150 + s.me.personality.extra / 200, title: () => 'Someone special', text: (s, c) => `You keep running into ${name(s, c)}. There is something between you.`,
    ctx: (s) => ({ p: addPerson(s, 'friend', { born: s.year - s.age + between(s.rng, -4, 4), closeness: 50 }).id }),
    options: [{ label: 'Ask them out', apply: (s, c) => { const p = person(s, Number(c.p))!; if (alivePeople(s, ['partner', 'spouse']).length) { p.closeness = 55; return { text: `You realise your heart is already taken. ${p.name} stays a friend.` } } if (chance(s.rng, 0.45 + s.me.stats.social / 250)) { p.relation = 'partner'; p.closeness = 75; adj(s, 'happiness', 10); milestone(s, 'love', 'Falling in love', `You and ${p.name} are together.`); return { text: `${p.name} says yes. Everything feels new.`, emotion: 'love', tag: 'love' } } adj(s, 'happiness', -5); return { text: `${p.name} just wants to be friends. It stings.`, emotion: 'sadness' } } },
      { label: 'Stay friends', apply: (s, c) => { person(s, Number(c.p))!.closeness = 60; return { text: 'You keep it as a friendship.' } } }] },
  { id: 'propose', cool: 2, once: false, when: (s) => alivePeople(s, ['partner']).some((p) => p.closeness > 70) && s.age >= 20, weight: 0.7, title: () => 'Forever?', text: (s, c) => `You have been with ${name(s, c)} for a while now.`, ctx: (s) => ({ p: alivePeople(s, ['partner'])[0].id }),
    options: [{ label: 'Propose', apply: (s, c) => { const p = person(s, Number(c.p))!; if (chance(s.rng, p.closeness / 100)) { p.relation = 'spouse'; p.closeness = clamp(p.closeness + 10); s.me.money -= 8; adj(s, 'happiness', 12); milestone(s, 'wedding', 'Wedding', `You marry ${p.name}.`); because(s, 'love', `you married ${p.name}`); return { text: `A wedding, a long dinner, a terrible speech. You marry ${p.name}.`, emotion: 'love', tag: 'married' } } p.closeness -= 20; return { text: `${p.name} is not ready. Things are awkward for a while.`, emotion: 'sadness' } } },
      { label: 'Not yet', apply: () => ({ text: 'There is no hurry.' }) }] },
  { id: 'breakup', cool: 2, when: (s) => alivePeople(s, ['partner', 'spouse']).some((p) => p.closeness < 35), weight: 1.2, title: () => 'Drifting apart', text: (s, c) => `You and ${name(s, c)} argue more than you laugh.`, ctx: (s) => ({ p: alivePeople(s, ['partner', 'spouse']).find((p) => p.closeness < 35)!.id }),
    options: [{ label: 'Work on it together', apply: (s, c) => { const p = person(s, Number(c.p))!; p.closeness = clamp(p.closeness + 25); pers(s, 'agree', 2); return { text: 'Long talks and small kindnesses. It gets better.', emotion: 'love', tag: 'worked_on_it' } } },
      { label: 'End it', apply: (s, c) => { const p = person(s, Number(c.p))!; p.relation = 'ex'; p.closeness = 20; adj(s, 'happiness', -12); return { text: `You and ${p.name} separate.`, emotion: 'sadness', tag: 'breakup' } } }] },
  { id: 'baby', cool: 2, when: (s) => s.age >= 21 && s.age <= 45 && alivePeople(s, ['partner', 'spouse']).length > 0, weight: (s) => 0.5 - alivePeople(s, ['child']).length * 0.16, title: () => 'A child?', text: (s, c) => `You and ${name(s, c)} talk about having a child.`, ctx: (s) => ({ p: alivePeople(s, ['partner', 'spouse'])[0].id }),
    options: [{ label: 'Have a child', apply: (s) => { const k = addPerson(s, 'child', { closeness: 85 }); s.me.money -= 6; adj(s, 'stress', 8); adj(s, 'happiness', 10); pers(s, 'agree', 2); pers(s, 'consc', 2); milestone(s, 'parent', 'Parent', `${k.name} is born. You will never sleep properly again.`); because(s, 'married', `you had a child, ${k.name}`); because(s, 'love', `you had a child, ${k.name}`); return { text: `${k.name} is born: tiny, loud and yours.`, emotion: 'love', tag: 'child' } } },
      { label: 'Not now', apply: () => ({ text: 'Maybe later. Maybe never. Both are fine.' }) }] },
  { id: 'child_grows', when: (s) => alivePeople(s, ['child']).some((k) => ageOf(s, k) === 18), weight: 2, title: () => 'Leaving home', text: (s, c) => `${name(s, c)} is grown up and leaving home.`, ctx: (s) => ({ p: alivePeople(s, ['child']).find((k) => ageOf(s, k) === 18)!.id }), passive: (s, c) => { const k = person(s, Number(c.p))!; return { text: `${k.name} packs a bag and goes out into the world. The house is quiet.`, emotion: 'pride' } } },
  { id: 'grandchild', cool: 2, when: (s) => alivePeople(s, ['child']).some((k) => ageOf(s, k) >= 25), weight: (s) => 0.25 - alivePeople(s, ['grandchild']).length * 0.04, title: () => 'A grandchild', text: () => '', passive: (s) => { const g = addPerson(s, 'grandchild', { closeness: 75 }); milestone(s, 'grandparent', 'Grandparent', `${g.name}, your first grandchild, is born.`); return { text: `${g.name} is born: the next generation of the family.`, emotion: 'love' } } },
  { id: 'parent_care', cool: 5, when: (s) => alivePeople(s, ['mother', 'father']).some((p) => ageOf(s, p) > 75), weight: 0.4, title: () => 'An ageing parent', text: (s, c) => `${name(s, c)} is getting frail and needs help.`, ctx: (s) => ({ p: alivePeople(s, ['mother', 'father']).find((p) => ageOf(s, p) > 75)!.id }),
    options: [{ label: 'Move closer and help', apply: (s, c) => { person(s, Number(c.p))!.closeness = 95; adj(s, 'stress', 10); pers(s, 'agree', 3); return { text: 'Hard years, and some of the best conversations of your life.', emotion: 'love', tag: 'cared' } } },
      { label: 'Pay for care', apply: (s, c) => { s.me.money -= 10; person(s, Number(c.p))!.closeness -= 5; return { text: 'Good care, at a distance.', tag: 'paid_care' } } }] },
  // ---------------------------------------------------------------- health and chance
  { id: 'illness', cool: 4, when: (s) => s.age >= 30, weight: (s) => 0.1 + (100 - s.me.stats.health) / 250 + (s.me.habits.includes('smoking') ? 0.2 : 0), title: () => 'Worrying symptoms', text: () => 'You have felt unwell for weeks.',
    options: [{ label: 'See a doctor now', apply: (s) => { adj(s, 'health', -4); s.me.money -= 2; return { text: 'Caught early. Treatment works.', emotion: 'calm', tag: 'doctor' } } },
      { label: 'Wait and see', apply: (s) => { if (chance(s.rng, 0.5)) { adj(s, 'health', -22); because(s, 'smoked', 'smoking took a toll on your health'); return { text: 'It was serious. By the time you get help, it has taken a toll.', emotion: 'fear', tag: 'ignored_illness' } } return { text: 'It passes on its own. Lucky.' } } }] },
  { id: 'quit', cool: 3, when: (s) => s.me.habits.includes('smoking') && s.age >= 25, weight: 0.5, title: () => 'Quit?', text: () => 'Your doctor says smoking is catching up with you.',
    options: [{ label: 'Quit for good', apply: (s) => { if (chance(s.rng, 0.4 + s.me.personality.consc / 200)) { s.me.habits = s.me.habits.filter((h) => h !== 'smoking'); adj(s, 'health', 6); because(s, 'smoked', 'you later quit'); return { text: 'The hardest thing you have done. You breathe easier.', emotion: 'pride', tag: 'quit' } } return { text: 'You try, and slip back.', emotion: 'sadness' } } },
      { label: 'Not now', apply: (s) => { adj(s, 'health', -3); return { text: 'Maybe next year.' } } }] },
  { id: 'accident', cool: 6, when: (s) => s.age >= 6, weight: 0.08, title: () => 'An accident', text: () => '', passive: (s) => { adj(s, 'health', -range(s.rng, 5, 15)); return { text: pickOne(s.rng, ['You break your arm falling off a bike.', 'A car clips you at a crossing. Bruises and a long recovery.', 'You slip on ice and hurt your back.']), emotion: 'fear' } } },
  { id: 'windfall', cool: 8, when: (s) => s.age >= 18, weight: 0.12, title: () => 'Good luck', text: () => '', passive: (s) => { const n = between(s.rng, 5, 25); s.me.money += n; return { text: `An unexpected inheritance from a distant relative: ${n} thousand.`, emotion: 'joy' } } },
  { id: 'house', once: true, when: (s) => s.age >= 25 && s.me.money >= 50, weight: 0.8, title: () => 'A home of your own', text: () => 'You could buy a home instead of renting.',
    options: [{ label: 'Buy one', apply: (s) => { s.me.money -= 45; s.me.home = 'a home you own'; adj(s, 'happiness', 6); milestone(s, 'home', 'Your own front door', 'Keys to a home of your own.'); return { text: 'Keys, boxes and a creaky floorboard you will learn to love.', emotion: 'pride', tag: 'house' } } },
      { label: 'Keep renting and saving', apply: () => ({ text: 'Freedom to move, and money in the bank.' }) }] },
  { id: 'volunteer', when: (s) => s.age >= 16, weight: (s) => 0.12 + s.me.personality.agree / 600, once: true, title: () => 'Helping out', text: () => 'A local shelter is looking for volunteers.',
    options: [{ label: 'Give your time', apply: (s) => { pers(s, 'agree', 3); adj(s, 'happiness', 5); s.me.achievements.push('helped hundreds of people as a volunteer'); return { text: 'Years later, people still stop you in the street to say thank you.', emotion: 'joy', tag: 'volunteer' } } },
      { label: 'Too busy', apply: () => ({ text: 'Perhaps one day.' }) }] },
  { id: 'friend_trouble', cool: 6, when: (s) => alivePeople(s, ['friend']).some((f) => f.closeness > 55), weight: 0.3, title: () => 'A friend in trouble', text: (s, c) => `${name(s, c)} is going through a terrible time and asks to stay with you.`, ctx: (s) => ({ p: pickOne(s.rng, alivePeople(s, ['friend']).filter((f) => f.closeness > 55)).id }),
    options: [{ label: 'Of course', apply: (s, c) => { person(s, Number(c.p))!.closeness = 95; adj(s, 'stress', 6); pers(s, 'agree', 3); return { text: 'Weeks on your sofa. A friendship for life.', emotion: 'love', tag: 'loyal' } } },
      { label: 'You cannot right now', apply: (s, c) => { person(s, Number(c.p))!.closeness -= 25; return { text: 'You say no. Something between you cools.', emotion: 'sadness' } } }] },
  { id: 'debt', cool: 2, title: () => 'Money trouble', text: (s) => `You owe ${Math.round(-s.me.money)} thousand and the letters keep coming.`,
    options: [{ label: 'Cut back hard', apply: (s) => { s.me.money += 12; adj(s, 'happiness', -6); pers(s, 'consc', 2); return { text: 'No holidays, no meals out. Slowly the numbers improve.', emotion: 'calm', tag: 'frugal' } } },
      { label: 'Ask family for help', show: (s) => alivePeople(s, ['mother', 'father', 'sibling', 'child']).length > 0, apply: (s) => { s.me.money += 20; for (const p of alivePeople(s, ['mother', 'father', 'sibling', 'child'])) p.closeness = clamp(p.closeness - 8); return { text: 'They help. Nobody mentions it, but everyone remembers.', emotion: 'sadness', tag: 'borrowed' } } },
      { label: 'Ignore it', apply: (s) => { adj(s, 'stress', 12); adj(s, 'health', -4); return { text: 'You stop opening the envelopes. The worry does not stop.', emotion: 'fear', tag: 'debt' } } }] },
  { id: 'wonder', cool: 5, when: (s) => s.age >= 4, weight: 0.12, title: () => 'A moment', text: () => '', passive: (s) => ({ text: pickOne(s.rng, ['You watch a thunderstorm roll in over the hills.', 'A stranger\u2019s kindness on a bad day.', 'The night sky away from the city lights, full of stars.', 'A song you hear once and never forget.', 'The smell of rain on hot stone, and a memory you cannot place.', 'A long walk that ends somewhere you have never been.', 'You laugh until you cry at something nobody else finds funny.', 'First snow. Everything goes quiet.', 'An old letter in a book, in handwriting you know.', 'A bird lands on the windowsill and looks at you for a while.']), emotion: 'wonder' }) },
  { id: 'grief_elder', cool: 6, when: (s) => s.age >= 70, weight: 0.3, title: () => 'Looking back', text: () => 'Old photographs fall out of a drawer.',
    options: [{ label: 'Call someone from the photos', apply: (s) => { const fr = alivePeople(s, ['friend', 'sibling', 'child']); if (fr.length) { const f = pickOne(s.rng, fr); f.closeness = clamp(f.closeness + 20); return { text: `You call ${f.name}. You talk for hours.`, emotion: 'love' } } return { text: 'Nobody answers. You sit with the photos a while.', emotion: 'sadness' } } },
      { label: 'Put them away', apply: () => ({ text: 'Some things are better remembered than revisited.', emotion: 'calm' }) }] },
]

/** choose this year's events */
export function pickEvents(s: S3): Pending3[] {
  const out: Pending3[] = []
  const ready = (e: EventDef) => s.cool?.[e.id] === undefined || s.age - s.cool[e.id] >= (e.cool ?? 3)
  const pool = EVENTS3.filter((e) => (!e.when || e.when(s)) && ready(e) && !(e.once && s.milestones.includes(`e:${e.id}`)) && !['after_school', 'promotion', 'job_offer', 'retire', 'party_offer', 'debt'].includes(e.id))
  // some years are quiet; most bring one event, some two
  const roll = range(s.rng, 0, 1)
  const n = s.age < 3 ? 1 : roll < 0.25 ? 0 : roll < 0.8 ? 1 : 2
  for (let k = 0; k < n && pool.length; k++) {
    const total = pool.reduce((a, e) => a + Math.max(0, typeof e.weight === 'function' ? e.weight(s) : e.weight ?? 1), 0)
    let x = range(s.rng, 0, total)
    let pick = pool[0]
    for (const e of pool) { x -= Math.max(0, typeof e.weight === 'function' ? e.weight(s) : e.weight ?? 1); if (x <= 0) { pick = e; break } }
    pool.splice(pool.indexOf(pick), 1)
    if (s.age < 2 && pick.options) continue // babies do not make choices
    const ctx = pick.ctx ? pick.ctx(s) : {}
    if (ctx === null) continue
    out.push({ id: pick.id, ctx })
  }
  return out
}

export const eventDef = (id: string) => EVENTS3.find((e) => e.id === id)

/** queue an event now, building its context at this moment */
export function queue(s: S3, id: string) {
  const e = eventDef(id)
  if (!e) return
  if (e.cool && s.cool?.[id] !== undefined && s.age - s.cool[id] < e.cool) return
  if (s.pending.some((p) => p.id === id)) return
  const ctx = e.ctx ? e.ctx(s) : {}
  if (ctx !== null) s.pending.push({ id, ctx })
}

/** what the player sees for a pending event */
export function viewEvent(s: S3, p: Pending3) {
  const e = eventDef(p.id)!
  return { title: e.title(s, p.ctx), text: e.text(s, p.ctx), options: (e.options ?? []).map((o, i) => ({ i, label: o.label, show: !o.show || o.show(s, p.ctx) })).filter((o) => o.show), passive: !e.options }
}

/** resolve the first pending event with option `i` (ignored for passive events) */
export function resolve(s: S3, i: number | null): string {
  const p = s.pending.shift()
  if (!p) return ''
  const e = eventDef(p.id)
  if (!e) return ''
  let out: Outcome
  if (e.options && i !== null && e.options[i]) {
    const opt = e.options[i]
    out = opt.apply(s, p.ctx)
    s.choices.push({ age: s.age, title: e.title(s, p.ctx), option: opt.label, tag: out.tag, effects: [] })
  } else if (e.passive) out = e.passive(s, p.ctx)
  else { out = { text: 'You let the moment pass.' } }
  if (e.once) s.milestones.push(`e:${e.id}`)
  s.cool = { ...(s.cool ?? {}), [e.id]: s.age }
  if (out.emotion) feel(s, out.emotion, 0.7)
  const text = voice(s.age, out.text, s.year * 13 + s.log.length)
  say(s, e.options ? 'choice' : 'event', e.title(s, p.ctx), text, { emotion: out.emotion })
  return text
}
