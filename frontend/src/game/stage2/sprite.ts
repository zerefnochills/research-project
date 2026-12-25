/**
 * Side-view pixel creatures for Stage 2, generated from a species' traits:
 * plants (algae to trees), soft-bodied animals, shelled arthropods, fish,
 * four-legged animals, upright thinkers and flyers. Faces right.
 */
import { hash01 } from '../core/rng'
import type { PTraits } from './traits'

type RGB = [number, number, number]
const hsl = (h: number, s: number, l: number): RGB => {
  const f = (n: number) => { const k = (n + h * 12) % 12; return l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1)) }
  return [f(0) * 255, f(8) * 255, f(4) * 255]
}
const mix = (a: RGB, b: RGB, t: number): RGB => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]
const INK: RGB = [30, 27, 22], WHITE: RGB = [255, 250, 240]

const E = 0, BODY = 1, DARK = 2, LIGHT = 3, EYE = 4, PUPIL = 5, LEG = 6, WING = 7, ARMOR = 8, WARN = 9, FUR = 10, LEAF = 11, TRUNK = 12, OUT = 13

class Px {
  w: number; h: number; m: Uint8Array
  constructor(w: number, h: number) { this.w = w; this.h = h; this.m = new Uint8Array(w * h) }
  get(x: number, y: number) { x = Math.round(x); y = Math.round(y); return x < 0 || y < 0 || x >= this.w || y >= this.h ? E : this.m[y * this.w + x] }
  set(x: number, y: number, v: number) { x = Math.round(x); y = Math.round(y); if (x >= 0 && y >= 0 && x < this.w && y < this.h) this.m[y * this.w + x] = v }
  ell(cx: number, cy: number, rx: number, ry: number, v: number) {
    for (let y = Math.floor(cy - ry - 1); y <= cy + ry + 1; y++) for (let x = Math.floor(cx - rx - 1); x <= cx + rx + 1; x++) { const dx = (x + 0.5 - cx) / rx, dy = (y + 0.5 - cy) / ry; if (dx * dx + dy * dy <= 1) this.set(x, y, v) }
  }
  line(x0: number, y0: number, x1: number, y1: number, v: number, w = 1) {
    const n = Math.max(1, Math.ceil(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0))))
    for (let i = 0; i <= n; i++) { const x = x0 + ((x1 - x0) * i) / n, y = y0 + ((y1 - y0) * i) / n; for (let k = 0; k < w; k++) this.set(x, y + k, v) }
  }
  paint(x: number, y: number, v: number) { if (this.get(x, y) === BODY) this.set(x, y, v) }
}

export interface Sprite2 { canvas: HTMLCanvasElement; w: number; h: number; parts: string[] }
const cache = new Map<string, Sprite2>()

export function creatureSprite(t: PTraits, hue: number, id = 0, frame = 0): Sprite2 {
  const key = `${Object.values(t).join('')}|${hue.toFixed(2)}|${frame}`
  const hit = cache.get(key)
  if (hit) return hit
  const u = 3 + t.size * 2 // size unit in pixels
  const W = Math.ceil(u * 6 + 14), H = Math.ceil(u * 5 + 12)
  const p = new Px(W, H)
  const ground = H - 3
  const parts: string[] = []
  const salt = Math.floor(hue * 997) + id
  const flap = frame ? 1 : -1
  if (t.diet === 0) {
    plant(p, t, u, ground, frame, parts)
  } else if (t.skeleton === 0) {
    if (t.size >= 2 && t.realm === 0) { // a jelly: bell and tentacles
      const cx = W / 2, cy = H * 0.35
      p.ell(cx, cy, u * 1.4, u * 0.9, BODY)
      for (let y = Math.floor(cy); y < cy + u; y++) for (let x = 0; x < W; x++) if (p.get(x, y) === BODY && y > cy + u * 0.3) p.set(x, y, E)
      for (let k = -2; k <= 2; k++) p.line(cx + k * u * 0.5, cy + u * 0.3, cx + k * u * 0.5 + flap, cy + u * 2.6, LEG)
      parts.push('soft bell', 'stinging tentacles')
    } else { // a worm
      const n = 4 + t.size
      for (let k = 0; k < n; k++) p.ell(W * 0.2 + k * u * 0.8, ground - u * 0.6 + Math.sin(k + frame * 2) * 0.8, u * 0.6, u * 0.55, k % 2 ? DARK : BODY)
      parts.push('soft segmented body')
    }
  } else if (t.skeleton === 1) {
    // an arthropod: a segmented shell, jointed legs, antennae
    const cx = W * 0.45, cy = t.realm === 0 ? H * 0.5 : ground - u * 1.3
    const segs = 3
    for (let k = 0; k < segs; k++) p.ell(cx - u * 1.2 + k * u * 1.1, cy, u * 0.75 + (k === 1 ? 0.3 : 0), u * 0.6, k === 2 ? BODY : DARK)
    p.ell(cx + u * 1.9, cy - 1, u * 0.55, u * 0.5, BODY)
    const legs = t.realm >= 2 ? 3 : 4 + (t.limbs >= 1 ? 1 : 0)
    for (let k = 0; k < legs; k++) {
      const lx = cx - u + (k * u * 2) / Math.max(1, legs - 1), kick = (k + frame) % 2 ? 1 : -1
      p.line(lx, cy + u * 0.5, lx + kick, cy + u * 1.3, LEG); p.line(lx + kick, cy + u * 1.3, lx + kick * 2, t.realm === 0 ? cy + u * 1.6 : ground, LEG)
    }
    p.line(cx + u * 2.3, cy - u * 0.4, cx + u * 3.3, cy - u * 1.4, LEG)
    if (t.limbs >= 1 && t.realm === 0) p.ell(cx - u * 2.1, cy, u * 0.4, u * 0.7, LEG) // tail fan
    if (t.wings) { for (let k = 0; k < 2; k++) p.ell(cx - u * 0.2 + k * u * 0.6, cy - u * 1.2 - (frame ? 1 : 0), u * 0.9, u * 0.45, WING); parts.push('wings') }
    eye(p, cx + u * 2.1, cy - 2, t.eyes)
    parts.push(t.realm >= 2 ? 'six jointed legs' : 'many jointed legs', 'shell (exoskeleton)', 'antennae')
  } else if (t.limbs <= 1 && t.realm <= 1 && !t.wings) {
    // a fish
    const cx = W * 0.45, cy = H * 0.5
    p.ell(cx, cy, u * 1.9, u * 0.9, BODY)
    for (let x = Math.floor(cx - u * 1.9); x < cx + u * 1.4; x++) p.paint(x, Math.round(cy + u * 0.6), LIGHT)
    for (let k = 0; k <= u; k++) p.line(cx - u * 1.9 - k, cy, cx - u * 1.9 - k, cy - (k + 1) * 0.9 + flap * 0.5, LEG), p.line(cx - u * 1.9 - k, cy, cx - u * 1.9 - k, cy + (k + 1) * 0.9 + flap * 0.5, LEG)
    p.line(cx - u * 0.3, cy - u * 0.9, cx - u * 0.9, cy - u * 1.6, LEG, 2)
    if (t.limbs >= 1) { p.ell(cx + u * 0.6, cy + u * 1.0, u * 0.6, u * 0.3, LEG); p.ell(cx - u * 0.6, cy + u * 1.0, u * 0.5, u * 0.3, LEG); parts.push('fleshy lobed fins') } else parts.push('fins')
    eye(p, cx + u * 1.3, cy - u * 0.3, t.eyes)
    parts.push('backbone', 'gills')
  } else if (t.wings) {
    // a flyer
    const cx = W * 0.5, cy = H * 0.45
    p.ell(cx, cy, u * 1.1, u * 0.7, BODY)
    p.ell(cx + u * 1.2, cy - u * 0.5, u * 0.6, u * 0.55, BODY)
    p.line(cx + u * 1.7, cy - u * 0.5, cx + u * 2.5, cy - u * 0.2, LEG) // beak
    const wy = frame ? cy - u * 1.8 : cy + u * 0.4
    for (let k = 0; k < u * 2; k++) p.line(cx - u * 0.6 + k * 0.4, cy - u * 0.2, cx - u * 1.2 + k * 0.5, wy + k * 0.15, t.coat ? FUR : WING)
    p.line(cx - u * 1.1, cy, cx - u * 2, cy + u * 0.3, LEG)
    p.line(cx, cy + u * 0.6, cx, cy + u * 1.2, LEG)
    eye(p, cx + u * 1.4, cy - u * 0.6, t.eyes)
    parts.push(t.coat ? 'feathered wings' : 'skin wings', 'hollow bones', 'beak')
  } else {
    // four-legged or upright land animals
    const upright = t.limbs === 3 && t.brain >= 4
    if (upright) {
      const cx = W * 0.5, top = ground - u * 3.6
      p.ell(cx, top + u * 1.7, u * 0.75, u * 1.1, BODY)
      p.ell(cx + u * 0.2, top + u * 0.4, u * 0.55, u * 0.55, BODY) // big head
      p.line(cx - u * 0.3, top + u * 2.6, cx - u * 0.4 - flap, ground, LEG, 2); p.line(cx + u * 0.3, top + u * 2.6, cx + u * 0.4 + flap, ground, LEG, 2)
      p.line(cx + u * 0.5, top + u * 1.1, cx + u * 1.3, top + u * 1.8, LEG); p.set(cx + u * 1.4, top + u * 1.9, LIGHT)
      p.line(cx - u * 0.5, top + u * 1.1, cx - u * 1.0, top + u * 2.0, LEG)
      eye(p, cx + u * 0.45, top + u * 0.3, t.eyes)
      parts.push('upright walk', 'grasping hands', 'large brain')
    } else {
      const cx = W * 0.45, cy = ground - u * 1.5
      p.ell(cx, cy, u * 1.6, u * 0.8, BODY)
      const hx = cx + u * 1.9, hy = cy - u * (t.limbs === 3 ? 0.9 : 0.5)
      p.ell(hx, hy, u * 0.65, u * 0.5, BODY)
      p.line(cx + u * 1.3, cy - u * 0.3, hx - u * 0.3, hy, BODY, 2)
      p.line(cx - u * 1.5, cy, cx - u * 2.8, cy + u * 0.4 + (t.warm ? -u * 0.6 : 0), DARK, 2) // tail
      for (const lx of [cx - u * 1.0, cx + u * 1.0]) for (const side of [0, 1]) p.line(lx + side, cy + u * 0.6, lx + side + (side ? flap : -flap), ground, side ? DARK : LEG, 1)
      if (t.limbs === 3) parts.push('grasping forelimbs')
      eye(p, hx + u * 0.25, hy - 1, t.eyes)
      parts.push(t.realm === 1 ? 'moist skin, four legs' : 'four strong legs', t.warm ? 'warm blood' : 'scaly skin')
    }
  }
  // armour plates, warning colours and fur
  if (t.diet !== 0) {
    if (t.armor) { for (let x = 0; x < W; x++) for (let y = 0; y < H; y++) if (p.get(x, y) === BODY && p.get(x, y - 1) === E && x % 3 !== 0) { p.set(x, y, ARMOR); if (t.armor >= 2) p.set(x, y - 1, ARMOR) } parts.push(t.armor >= 2 ? 'heavy armour' : 'armour plates') }
    if (t.toxin) { for (let k = 0; k < 6 + 4 * t.toxin; k++) { const x = Math.floor(hash01(salt, k) * W), y = Math.floor(hash01(salt, k + 50) * H); p.paint(x, y, WARN) } parts.push('warning colours (poison)') }
    if (t.coat) { for (let x = 0; x < W; x++) for (let y = 1; y < H; y++) if (p.get(x, y) === BODY && p.get(x, y - 1) === E && (x + y) % 2 === 0) p.set(x, y - 1, FUR); parts.push(t.coat >= 2 ? 'thick fur' : 'fur') }
    if (t.hearing >= 2) parts.push('keen ears')
    if (t.social) parts.push(t.social >= 2 ? 'lives in cooperative societies' : 'lives in groups')
  }
  // outline
  const out: number[] = []
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (p.get(x, y) === E && [p.get(x - 1, y), p.get(x + 1, y), p.get(x, y - 1), p.get(x, y + 1)].some((v) => v === BODY || v === DARK || v === ARMOR || v === FUR || v === LIGHT)) out.push(y * W + x)
  for (const i of out) p.m[i] = OUT

  const c1 = t.diet === 0 ? hsl(0.27 + (hue - 0.3) * 0.15, 0.45, 0.42) : hsl(hue, 0.42, 0.55)
  const pal: Record<number, RGB> = {
    [BODY]: c1, [DARK]: mix(c1, INK, 0.25), [LIGHT]: mix(c1, WHITE, 0.45), [EYE]: WHITE, [PUPIL]: INK, [LEG]: mix(c1, INK, 0.4), [WING]: [205, 232, 236],
    [ARMOR]: mix(c1, [120, 110, 95], 0.6), [WARN]: [242, 183, 5], [FUR]: mix(c1, [217, 178, 106], 0.4), [LEAF]: hsl(0.28 + (hue - 0.3) * 0.2, 0.5, 0.4), [TRUNK]: [122, 74, 42], [OUT]: mix(c1, INK, 0.7),
  }
  const canvas = document.createElement('canvas')
  canvas.width = W; canvas.height = H
  const ctx = canvas.getContext('2d')!
  const img = ctx.createImageData(W, H)
  for (let i = 0; i < W * H; i++) { const v = p.m[i]; if (!v) continue; const c = pal[v]; img.data[i * 4] = c[0]; img.data[i * 4 + 1] = c[1]; img.data[i * 4 + 2] = c[2]; img.data[i * 4 + 3] = v === WING ? 190 : 255 }
  ctx.putImageData(img, 0, 0)
  const res = { canvas, w: W, h: H, parts }
  if (cache.size > 800) cache.clear()
  cache.set(key, res)
  return res
}

function eye(p: Px, x: number, y: number, level: number) {
  if (level <= 0) return
  p.set(x, y, level >= 2 ? EYE : PUPIL)
  if (level >= 2) { p.set(x + 1, y, EYE); p.set(x + 1, y, PUPIL) }
  if (level >= 3) { p.set(x, y - 1, EYE); p.set(x + 1, y - 1, EYE) }
}

function plant(p: Px, t: PTraits, u: number, ground: number, frame: number, parts: string[]) {
  const cx = p.w / 2
  if (t.realm === 0) {
    if (t.size === 0) { for (let k = 0; k < 7; k++) p.ell(cx - u + (k % 4) * u * 0.6, ground - u - Math.floor(k / 4) * u * 0.6, u * 0.35, u * 0.35, k % 2 ? LEAF : BODY); parts.push('floating algae cells') }
    else { for (let k = -1; k <= 1; k++) for (let y = 0; y < u * 3; y++) p.set(cx + k * u * 0.8 + Math.sin(y * 0.4 + k + frame) * 1.2, ground - y, y % 3 ? LEAF : BODY); parts.push('swaying fronds', 'holdfast') }
    return
  }
  if (t.size <= 1) { p.ell(cx, ground - u * 0.4, u * 1.6, u * 0.6, LEAF); for (let k = 0; k < 5; k++) p.set(cx - u + k * u * 0.5, ground - u, BODY); parts.push('low green mat', 'spores') }
  else if (t.size <= 3) { p.line(cx, ground, cx, ground - u * 1.2, TRUNK); p.ell(cx, ground - u * 1.6, u * 1.3, u * 0.9, LEAF); p.ell(cx - u * 0.6, ground - u * 1.3, u * 0.7, u * 0.6, BODY); parts.push('woody stems', 'leaves') }
  else { p.line(cx, ground, cx, ground - u * 2.4, TRUNK, 1); p.line(cx + 1, ground, cx + 1, ground - u * 2.4, TRUNK); p.ell(cx, ground - u * 3, u * 1.8, u * 1.3, LEAF); p.ell(cx + u * 0.6, ground - u * 3.4, u * 0.9, u * 0.7, BODY); parts.push('tall trunk', 'canopy', 'deep roots') }
}
