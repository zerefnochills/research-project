/** Stage 3 pixel art: people at every age, the unborn, and the places of a life. */
import { hash01 } from '../core/rng'
import { ageOf, alivePeople, type Emotion, type Person, type S3 } from './world'

type RGB = [number, number, number]
const css = (c: RGB) => `rgb(${c[0] | 0},${c[1] | 0},${c[2] | 0})`
const hex = (h: string): RGB => { const n = parseInt(h.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255] }
const mix = (a: RGB, b: RGB, t: number): RGB => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]
const SKIN = ['#F5D0B0', '#E8B88E', '#C68642', '#8D5524', '#5C3A21'].map(hex)
const HAIR = ['#1E1B16', '#4A2C17', '#8B5A2B', '#D9A441', '#B33A1F'].map(hex)
const EYES = ['#4A2C17', '#7A5A2A', '#3E7A55', '#4C9BD6', '#8A8F98'].map(hex)
const CLOTH = ['#FF5A1F', '#138A83', '#4B5BD6', '#4C9A2A', '#D6336C', '#F2B705', '#8A6A4F', '#6A6157'].map(hex)
const INK: RGB = [30, 27, 22]

export interface Look { skin: number; hair: number; eyes: number; sex: 'f' | 'm'; age: number; emotion: Emotion; seed: number }

export function lookOf(s: S3): Look { return { skin: s.me.genes.skin, hair: s.me.genes.hair, eyes: s.me.genes.eyes, sex: s.me.sex, age: Math.max(0, s.age), emotion: s.me.emotion.kind, seed: s.seed } }
export function lookOfPerson(s: S3, p: Person): Look {
  const relSkin = p.relation === 'mother' || p.relation === 'father' || p.relation === 'sibling' || p.relation === 'child' || p.relation === 'grandchild' ? s.me.genes.skin + (hash01(p.id, 1) - 0.5) * 0.25 : hash01(p.id, 2)
  return { skin: Math.max(0, Math.min(0.99, relSkin)), hair: hash01(p.id, 3), eyes: hash01(p.id, 4), sex: p.sex, age: Math.max(0, ageOf(s, p)), emotion: p.closeness > 70 ? 'joy' : p.closeness < 30 ? 'sadness' : 'calm', seed: p.id }
}

/** draw a person standing on (x, footY); returns its height */
export function drawPerson(ctx: CanvasRenderingContext2D, l: Look, x: number, footY: number): number {
  const skin = SKIN[Math.floor(l.skin * SKIN.length)]
  const hair = l.age >= 65 ? hex('#D9D4CC') : l.age >= 50 ? mix(HAIR[Math.floor(l.hair * HAIR.length)], hex('#D9D4CC'), 0.4) : HAIR[Math.floor(l.hair * HAIR.length)]
  const eye = EYES[Math.floor(l.eyes * EYES.length)]
  const cloth = CLOTH[Math.floor(hash01(l.seed, Math.floor(l.age / 8)) * CLOTH.length)]
  const f = (c: RGB, px: number, py: number, w: number, h: number) => { ctx.fillStyle = css(c); ctx.fillRect(Math.round(px), Math.round(py), w, h) }
  x = Math.round(x)
  if (l.age < 2) {
    // a swaddled baby
    f(hex('#FFFAF0'), x - 4, footY - 6, 9, 6); f(mix(hex('#FFFAF0'), INK, 0.2), x - 4, footY - 1, 9, 1)
    f(skin, x - 2, footY - 9, 5, 4); f(hair, x - 2, footY - 9, 5, 1)
    f(INK, x - 1, footY - 7, 1, 1); f(INK, x + 1, footY - 7, 1, 1)
    face(f, l.emotion, x, footY - 6, skin)
    return 9
  }
  const k = l.age < 6 ? 0.55 : l.age < 13 ? 0.72 : l.age < 18 ? 0.9 : 1
  const H = Math.round(24 * k), headH = Math.max(4, Math.round(6 * Math.min(1, k + 0.15)))
  const top = footY - H
  const stoop = l.age >= 75 ? 1 : 0
  // legs and body
  const legH = Math.round(H * 0.38)
  f(mix(cloth, INK, 0.5), x - 2, footY - legH, 2, legH); f(mix(cloth, INK, 0.5), x + 1, footY - legH, 2, legH)
  const bodyTop = top + headH, bodyH = H - headH - legH
  f(cloth, x - 3 + stoop, bodyTop, 7, bodyH + (l.sex === 'f' && l.age >= 13 && hash01(l.seed, 9) > 0.5 ? 3 : 0))
  f(skin, x - 4 + stoop, bodyTop + 1, 1, Math.round(bodyH * 0.8)); f(skin, x + 4 + stoop, bodyTop + 1, 1, Math.round(bodyH * 0.8))
  // head
  f(skin, x - 2 + stoop, top, 5, headH)
  f(hair, x - 2 + stoop, top - 1, 5, 2)
  const longHair = (l.sex === 'f' ? 0.75 : 0.2) > hash01(l.seed, 5)
  if (longHair && l.age < 70) { f(hair, x - 3 + stoop, top, 1, headH + 2); f(hair, x + 3 + stoop, top, 1, headH + 2) }
  if (l.age >= 65 && l.sex === 'm' && hash01(l.seed, 6) > 0.5) f(skin, x - 1 + stoop, top - 1, 3, 1) // a bald spot
  f(eye, x - 1 + stoop, top + 2, 1, 1); f(eye, x + 1 + stoop, top + 2, 1, 1)
  face(f, l.emotion, x + stoop, top + headH - 1, skin)
  if (l.age >= 75) { f(hex('#7A4A2A'), x + 6, footY - Math.round(H * 0.6), 1, Math.round(H * 0.6)) } // a cane
  return H + 1
}

function face(f: (c: RGB, x: number, y: number, w: number, h: number) => void, e: Emotion, x: number, y: number, skin: RGB) {
  const m = mix(skin, INK, 0.6)
  if (e === 'joy' || e === 'love' || e === 'pride') { f(m, x - 1, y - 1, 1, 1); f(m, x, y, 1, 1); f(m, x + 1, y - 1, 1, 1) }
  else if (e === 'sadness') { f(m, x - 1, y, 1, 1); f(m, x, y - 1, 1, 1); f(m, x + 1, y, 1, 1) }
  else if (e === 'fear' || e === 'wonder') f(m, x, y - 1, 1, 2)
  else if (e === 'anger') { f(m, x - 1, y - 1, 3, 1); f(m, x - 1, y - 4, 1, 1); f(m, x + 1, y - 4, 1, 1) }
  else f(m, x - 1, y - 1, 3, 1)
}

/** the unborn, by week */
export function drawUnborn(ctx: CanvasRenderingContext2D, week: number, cx: number, cy: number, t: number) {
  const skin: RGB = hex('#F2B9A0')
  ctx.fillStyle = css(skin)
  if (week < 4) { const n = 1 + Math.floor(week * 2); for (let i = 0; i < n; i++) ctx.fillRect(cx + Math.round(Math.cos(i * 2.4) * Math.sqrt(i) * 2), cy + Math.round(Math.sin(i * 2.4) * Math.sqrt(i) * 2), 2, 2); return }
  const s = Math.min(1, week / 36)
  const r = 4 + s * 20
  // curled body and big head
  for (let a = 0; a < Math.PI * 1.6; a += 0.05) {
    const rr = r * (0.55 + 0.25 * Math.sin(a))
    const px = cx + Math.cos(a + 1.2) * rr * 0.7, py = cy + Math.sin(a + 1.2) * rr * 0.7
    const th = Math.max(1, r * 0.32 * (1 - a / 6))
    ctx.fillRect(Math.round(px - th / 2), Math.round(py - th / 2), Math.ceil(th), Math.ceil(th))
  }
  const hr = r * 0.42
  for (let dy = -hr; dy <= hr; dy++) { const w = Math.sqrt(hr * hr - dy * dy); ctx.fillRect(Math.round(cx + r * 0.35 - w), Math.round(cy - r * 0.45 + dy), Math.ceil(w * 2), 1) }
  ctx.fillStyle = css(mix(skin, INK, 0.6))
  if (week >= 8) ctx.fillRect(Math.round(cx + r * 0.5), Math.round(cy - r * 0.5), 1, 1)
  // the heart beats from week 4
  if (Math.sin(t * 8) > 0.3) { ctx.fillStyle = '#D6336C'; ctx.fillRect(Math.round(cx), Math.round(cy), Math.max(1, Math.round(r * 0.12)), Math.max(1, Math.round(r * 0.12))) }
}

export type Place = 'womb' | 'home' | 'school' | 'campus' | 'work' | 'garden'
export function placeOf(s: S3): Place {
  if (s.phase === 'womb') return 'womb'
  if (s.age < 6) return 'home'
  if (s.age < 18) return 'school'
  if (s.me.school.stage === 'university' || s.me.school.stage === 'graduate') return 'campus'
  if (s.me.retired || s.age >= 70) return 'garden'
  return s.me.job ? 'work' : 'home'
}

/** a scene of the current place with the people closest to you */
export function drawScene(ctx: CanvasRenderingContext2D, s: S3, t: number) {
  const W = ctx.canvas.width, H = ctx.canvas.height
  ctx.imageSmoothingEnabled = false
  const place = placeOf(s)
  const floor = H - 18
  if (place === 'womb') {
    for (let r = Math.max(W, H); r > 0; r -= 6) { const k = r / Math.max(W, H); ctx.fillStyle = css(mix(hex('#E0607E'), hex('#5A1426'), k)); ctx.beginPath(); ctx.arc(W / 2, H / 2, r * (1 + 0.02 * Math.sin(t * 8)), 0, Math.PI * 2); ctx.fill() }
    drawUnborn(ctx, s.week, W / 2, H / 2, t)
    return
  }
  const wall: Record<Place, RGB> = { womb: [0, 0, 0], home: hex('#F2D9B8'), school: hex('#CFE3D4'), campus: hex('#E3DCCB'), work: hex('#DCE3EA'), garden: hex('#BFE3F2') }
  ctx.fillStyle = css(wall[place]); ctx.fillRect(0, 0, W, floor)
  ctx.fillStyle = css(place === 'garden' ? hex('#7DAF5A') : mix(wall[place], hex('#8A6A4F'), 0.55)); ctx.fillRect(0, floor, W, H - floor)
  const f = (c: string, x: number, y: number, w: number, h: number) => { ctx.fillStyle = c; ctx.fillRect(x, y, w, h) }
  if (place === 'home') { f('#BFE3F2', 20, 14, 30, 22); f('#FFFAF0', 34, 14, 2, 22); f('#FFFAF0', 20, 24, 30, 2); f('#8A6A4F', W - 60, floor - 16, 40, 16); f('#E0607E', W - 58, floor - 20, 36, 5) }
  if (place === 'school') { f('#3E5A4A', 40, 10, 100, 34); f('#FFFAF0', 50, 20, 30, 1); f('#FFFAF0', 50, 26, 50, 1); for (let i = 0; i < 4; i++) f('#A9813F', 20 + i * 44, floor - 8, 26, 3) }
  if (place === 'campus') { for (let i = 0; i < 5; i++) { f('#8A6A4F', 14 + i * 36, 12, 24, 40); for (let j = 0; j < 5; j++) f(css(mix(CLOTH[(i + j) % CLOTH.length], INK, 0.2)), 16 + i * 36 + j * 4, 16, 3, 10) } }
  if (place === 'work') {
    const field = s.me.job?.field ?? 'work'
    if (field === 'medicine') { f('#FFFAF0', 30, floor - 14, 60, 6); f('#4C9BD6', 110, 12, 20, 14) }
    else if (field === 'science') { f('#A39684', 20, floor - 18, 80, 3); for (let i = 0; i < 5; i++) f(['#4C9A2A', '#4B5BD6', '#D6336C'][i % 3], 28 + i * 14, floor - 26, 4, 8) }
    else if (field === 'art' || field === 'music') { f('#8A6A4F', 30, floor - 40, 2, 40); f('#FFFAF0', 22, floor - 44, 30, 22); f('#FF5A1F', 26, floor - 40, 10, 8) }
    else if (field === 'trade') { f('#6A6157', 20, floor - 12, 90, 12); f('#C98A5A', 30, floor - 18, 30, 6) }
    else { for (let i = 0; i < 3; i++) { f('#6A6157', 20 + i * 52, floor - 10, 36, 3); f('#1E1B16', 28 + i * 52, floor - 22, 18, 12); f('#4C9BD6', 30 + i * 52, floor - 20, 14, 8) } }
  }
  if (place === 'garden') { f('#FFFAF0', 0, 6, 40, 6); f('#FFFAF0', W - 70, 12, 50, 5); f('#8A6A4F', W - 70, floor - 8, 40, 3); f('#8A6A4F', W - 66, floor - 6, 2, 6); f('#8A6A4F', W - 36, floor - 6, 2, 6); for (let i = 0; i < 8; i++) f(['#D6336C', '#F2B705', '#FFFAF0'][i % 3], 12 + i * 9, floor + 4 + (i % 2) * 3, 2, 2) }
  // people: you in the middle, the closest people around you
  const close = alivePeople(s).filter((p) => p.closeness > 35 && (place !== 'school' || ['friend', 'sibling'].includes(p.relation)) && (place !== 'work' || p.relation !== 'mother')).sort((a, b) => b.closeness - a.closeness).slice(0, 4)
  const xs = [W / 2 - 30, W / 2 + 30, W / 2 - 58, W / 2 + 58]
  close.forEach((p, i) => drawPerson(ctx, lookOfPerson(s, p), xs[i] + Math.round(Math.sin(t * 0.8 + i) * 2), floor + 4 + (i % 2)))
  drawPerson(ctx, lookOf(s), W / 2, floor + 6)
}

/** how the senses shape what you see at this age */
export function senseFilter(s: S3): { css: string; note: string } {
  if (s.phase === 'womb') return { css: s.week >= 28 ? 'blur(1px)' : 'blur(3px)', note: s.week >= 20 ? 'Muffled: a heartbeat, a voice, the rumble of the world.' : 'No sight or sound yet.' }
  const a = s.age
  if (a < 1) return { css: 'blur(2.5px) grayscale(0.75)', note: 'A newborn sees only blurry shapes, mostly in grey, clear at about 30 cm.' }
  if (a < 2) return { css: 'blur(0.8px)', note: 'Colour has arrived; detail is still coming.' }
  if (a >= 80) return { css: 'blur(0.6px) sepia(0.35)', note: 'Eyes cloud a little with age and high sounds fade.' }
  if (a >= 65) return { css: 'sepia(0.15)', note: 'Reading glasses live in every pocket.' }
  return { css: 'none', note: '' }
}
