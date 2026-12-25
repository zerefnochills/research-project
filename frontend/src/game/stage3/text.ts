/** Stage 3 words: names, pregnancy science, life-stage notes and template narration. */
import { hash01 } from '../core/rng'

export const NAMES_F = ['Amara', 'Lina', 'Sofia', 'Noor', 'Ines', 'Maya', 'Zara', 'Elena', 'Aiko', 'Priya', 'Leila', 'Rosa', 'Hana', 'Ada', 'Mira', 'Yara', 'Ivy', 'Nadia', 'Clara', 'Tessa', 'Asha', 'Freya', 'Luz', 'Imani']
export const NAMES_M = ['Kai', 'Omar', 'Leo', 'Ravi', 'Mateo', 'Ezra', 'Tomas', 'Kenji', 'Arjun', 'Felix', 'Idris', 'Noah', 'Hugo', 'Samir', 'Theo', 'Jonah', 'Emil', 'Tariq', 'Nico', 'Sven', 'Malik', 'Joel', 'Arlo', 'Kofi']
export const SURNAMES = ['Okafor', 'Lindqvist', 'Moreau', 'Haddad', 'Tanaka', 'Silva', 'Novak', 'Reyes', 'Kowalski', 'Mensah', 'Rossi', 'Andersen', 'Chen', 'Patel', 'Ibrahim', 'Walsh', 'Ferreira', 'Sato', 'Dubois', 'Nakamura']

/** pregnancy, four weeks at a time: what is happening and what it might feel like */
export const WOMB: { week: number; title: string; body: string; senses: string }[] = [
  { week: 0, title: 'Conception', body: 'One sperm cell reaches one egg cell. Half of your DNA comes from each parent, reshuffled, plus a few dozen brand-new mutations.', senses: 'Nothing yet. A single cell, dividing.' },
  { week: 4, title: 'A beating heart', body: 'You are about the size of a poppy seed. A simple tube of a heart has started to beat.', senses: 'No senses yet. Only growth.' },
  { week: 8, title: 'Every organ begun', body: 'All your major organs have started to form. Tiny fingers and toes are appearing.', senses: 'The first touch receptors form around the mouth.' },
  { week: 12, title: 'Moving', body: 'You kick and stretch, although nobody can feel it yet. You can open and close your fingers.', senses: 'Touch spreads over the body.' },
  { week: 16, title: 'Practising', body: 'You practise breathing movements and swallowing. Your skeleton is hardening from cartilage into bone.', senses: 'Taste buds work: you can taste what reaches you.' },
  { week: 20, title: 'Hearing', body: 'Halfway. The inner ear is complete: you start to hear your mother\u2019s heartbeat and voice.', senses: 'Muffled sound: a steady heartbeat, a voice, a rumble of the world.' },
  { week: 24, title: 'A chance outside', body: 'Your lungs are developing fast. Born now, you might survive with intensive care.', senses: 'You startle at loud sounds.' },
  { week: 28, title: 'Eyes open', body: 'Your eyes open. You sleep and wake in cycles, and you may even dream.', senses: 'Dim red light through the skin when the sun shines.' },
  { week: 32, title: 'Growing fast', body: 'You are putting on fat to stay warm after birth. Your brain is growing very quickly.', senses: 'You recognise your mother\u2019s voice.' },
  { week: 36, title: 'Getting ready', body: 'You turn head-down, ready for birth. There is hardly room to move.', senses: 'Squeezed, warm, rocked by every step.' },
]

export interface StageNote { from: number; name: string; note: string }
export const LIFE_STAGES: StageNote[] = [
  { from: 0, name: 'Baby', note: 'Newborns see only about 30 cm clearly, and colour vision develops over the first months.' },
  { from: 2, name: 'Toddler', note: 'Around age two, vocabulary explodes: toddlers can learn several new words a day.' },
  { from: 6, name: 'Child', note: 'Childhood is when the brain makes connections fastest, and later prunes the unused ones.' },
  { from: 13, name: 'Teenager', note: 'In adolescence the brain\u2019s reward system matures before self-control does, which is part of why teenagers take more risks.' },
  { from: 20, name: 'Young adult', note: 'The prefrontal cortex, which helps plan and weigh consequences, keeps maturing until about 25.' },
  { from: 35, name: 'Adult', note: 'Knowledge and vocabulary keep growing well into later life, even as raw speed slowly declines.' },
  { from: 65, name: 'Elder', note: 'Many people report being happier in old age than in middle age.' },
]
export const stageAt = (age: number) => [...LIFE_STAGES].reverse().find((s) => age >= s.from) ?? LIFE_STAGES[0]

const BABBLE = ['…warm…', '…mama…', '…milk…', '…bright…', '…dada…', '…loud…', '…soft…']
/** before language, narration is babble; afterwards full sentences */
export function voice(age: number, text: string, salt: number): string {
  if (age >= 2) return text
  const n = 2 + Math.floor(hash01(salt, 3) * 2)
  return Array.from({ length: n }, (_, k) => BABBLE[Math.floor(hash01(salt, k) * BABBLE.length)]).join(' ')
}

export const pick = <T,>(xs: readonly T[], salt: number) => xs[Math.floor(hash01(salt, xs.length) * xs.length)]
