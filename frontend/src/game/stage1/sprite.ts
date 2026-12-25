/**
 * Pixel-art organisms for Stage 1, drawn from the genome alone. Sprites face +x.
 * Every inherited trait is visible: body plan, size, membrane, pattern, flagella,
 * cilia, spikes, eyes, mouth, chloroplasts, toxin, glow, signals and nerves.
 */
import { hash01 } from '../core/rng'
import { stats, type Genome } from './traits'

type RGB = [number, number, number]
const hsl = (h: number, s: number, l: number): RGB => {
  const f = (n: number) => { const k = (n + h * 12) % 12; return l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1)) }
  return [f(0) * 255, f(8) * 255, f(4) * 255]
}
const mix = (a: RGB, b: RGB, t: number): RGB => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]
const INK: RGB = [30, 27, 22], WHITE: RGB = [255, 250, 240]

const E = 0, BODY = 1, PAT = 2, EDGE = 3, LIMB = 4, EYE = 5, PUPIL = 6, MOUTH = 7, CHLORO = 8, TOX = 9, GLOW = 10, NERVE = 11, HI = 12, HEAT = 13, COLD = 14, WHITE_TOOTH = 15

class Mask {
  w: number; h: number; m: Uint8Array
  constructor(w: number, h: number) { this.w = w; this.h = h; this.m = new Uint8Array(w * h) }
  get(x: number, y: number) { x = Math.round(x); y = Math.round(y); return x < 0 || y < 0 || x >= this.w || y >= this.h ? E : this.m[y * this.w + x] }
  set(x: number, y: number, v: number) { x = Math.round(x); y = Math.round(y); if (x >= 0 && y >= 0 && x < this.w && y < this.h) this.m[y * this.w + x] = v }
  paint(x: number, y: number, v: number) { const c = this.get(x, y); if (c === BODY || c === PAT) this.set(x, y, v) }
  disc(cx: number, cy: number, rx: number, ry: number, v: number, wob?: (a: number) => number) {
    for (let y = Math.floor(cy - ry - 2); y <= cy + ry + 2; y++) for (let x = Math.floor(cx - rx - 2); x <= cx + rx + 2; x++) {
      const dx = (x + 0.5 - cx) / rx, dy = (y + 0.5 - cy) / ry
      const k = wob ? wob(Math.atan2(dy, dx)) : 1
      if (dx * dx + dy * dy <= k * k) this.set(x, y, v)
    }
  }
  line(x0: number, y0: number, x1: number, y1: number, v: number, onlyEmpty = true) {
    const n = Math.max(1, Math.ceil(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0))))
    for (let i = 0; i <= n; i++) { const x = x0 + ((x1 - x0) * i) / n, y = y0 + ((y1 - y0) * i) / n; if (!onlyEmpty || this.get(x, y) === E) this.set(x, y, v) }
  }
  inside(x: number, y: number) { const c = this.get(x, y); return c !== E && c !== LIMB && c !== GLOW && c !== EDGE }
}

export interface Sprite { canvas: HTMLCanvasElement; w: number; h: number; ox: number; oy: number }
const cache = new Map<string, Sprite>()
export const genomeKey = (g: Genome) => `${Object.values(g.t).join('')}|${g.hue.toFixed(2)}|${g.hue2.toFixed(2)}|${g.pattern}`

/** body outline points along the axis, used to place limbs, spikes and cilia */
interface Body { cx: number; cy: number; front: number; back: number; halfH: number; segs: { x: number; r: number }[] }

export function organismSprite(g: Genome, frame = 0): Sprite {
  const key = `${genomeKey(g)}|${frame}`
  const hit = cache.get(key)
  if (hit) return hit
  const t = g.t
  const sx = stats(g)
  const R = Math.max(3, Math.round(sx.radius))
  const pad = 4 + t.flagella * 3 + t.spikes * 2 + (t.body >= 5 ? 4 : 0) + t.glow * 2
  const W = Math.ceil(R * 2.8 + pad * 2), H = Math.ceil(R * 2.2 + pad * 2)
  const m = new Mask(W, H)
  const cx = W / 2, cy = H / 2
  const salt = Math.floor(g.hue * 1000)
  const wob = (s: number) => (a: number) => 1 + 0.12 * Math.sin(3 * a + hash01(salt, s) * 6) + 0.06 * Math.sin(5 * a + s)
  const flap = frame ? 1 : -1
  let body: Body
  // ---------------- body plan
  switch (t.body) {
    case 0: m.disc(cx, cy, R * 1.08, R * 0.92, BODY, wob(1)); body = { cx, cy, front: cx + R * 1.08, back: cx - R * 1.08, halfH: R * 0.92, segs: [{ x: cx, r: R }] }; break
    case 1: {
      const r = Math.max(2, R * 0.48), n = 5
      m.disc(cx, cy, r, r, BODY)
      for (let k = 0; k < n; k++) { const a = (k / n) * Math.PI * 2 + 0.3; m.disc(cx + Math.cos(a) * r * 1.35, cy + Math.sin(a) * r * 1.35, r, r, k % 2 ? PAT : BODY) }
      body = { cx, cy, front: cx + r * 2.4, back: cx - r * 2.4, halfH: r * 2.3, segs: [{ x: cx, r: r * 2.3 }] }
      break
    }
    case 2: m.disc(cx, cy, R * 1.15, R * 0.95, BODY, wob(2)); body = { cx, cy, front: cx + R * 1.15, back: cx - R * 1.15, halfH: R * 0.95, segs: [{ x: cx, r: R }] }; break
    case 3: m.disc(cx, cy, R * 1.35, R * 0.7, BODY); m.disc(cx + R * 0.9, cy, R * 0.55, R * 0.6, BODY); body = { cx, cy, front: cx + R * 1.45, back: cx - R * 1.35, halfH: R * 0.7, segs: [{ x: cx - R * 0.5, r: R * 0.7 }, { x: cx + R * 0.5, r: R * 0.65 }] }; break
    default: {
      const n = 5, segs: { x: number; r: number }[] = []
      for (let k = 0; k < n; k++) {
        const r = R * (0.42 + 0.28 * (k / (n - 1))) // tail small, head big
        const x = cx - R * 1.3 + (k / (n - 1)) * R * 2.6
        const y = cy + Math.sin(k * 1.2 + frame * Math.PI) * 0.6
        m.disc(x, y, r * 0.9, r, k % 2 && g.pattern ? PAT : BODY)
        segs.push({ x, r })
      }
      body = { cx, cy, front: cx + R * 1.3 + segs[n - 1].r * 0.9, back: cx - R * 1.3 - segs[0].r, halfH: R * 0.7, segs }
    }
  }
  // ---------------- pattern
  if (g.pattern && t.body !== 1) {
    const step = Math.max(2, Math.round(R / 3))
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      if (m.get(x, y) !== BODY) continue
      const dx = x - cx, dy = y - cy
      const on = g.pattern === 1 ? (x % (step + 1) === 1 && y % (step + 1) === 1) : g.pattern === 2 ? Math.floor(x / step) % 2 === 0 && Math.abs(dy) < R * 0.8 : Math.round(Math.hypot(dx, dy * 1.2)) % (step + 1) === 0
      if (on) m.set(x, y, PAT)
    }
  }
  if (t.body === 2) for (let y = 0; y < H; y += 3) for (let x = (y / 3) % 2 ? 0 : 1; x < W; x += 3) m.paint(x, y, EDGE) // tissue: many small cells
  // ---------------- internals
  const inner: [number, number][] = []
  for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) if (m.inside(x, y) && m.inside(x + 1, y) && m.inside(x - 1, y) && m.inside(x, y + 1) && m.inside(x, y - 1)) inner.push([x, y])
  const place = (n: number, v: number, s: number, rearOnly = false) => {
    let placed = 0
    for (let i = 0; i < 200 && placed < n && inner.length; i++) {
      const [x, y] = inner[Math.floor(hash01(salt, s, i) * inner.length)]
      if (rearOnly && x > cx) continue
      if (m.get(x, y) === BODY || m.get(x, y) === PAT) { m.set(x, y, v); placed++ }
    }
  }
  place(t.chloro * 3, CHLORO, 3)
  if (t.chloro >= 2) place(t.chloro * 2, CHLORO, 4)
  place(t.toxin * 3, TOX, 5)
  place(t.heat * 2, HEAT, 6)
  place(t.cold * 2, COLD, 7)
  if (t.nerves >= 1) {
    // a nerve cord along the body; a brain at the front from level 3
    for (let x = Math.round(body.back + 2); x < body.front - 2; x += 2) m.paint(x, cy, NERVE)
    if (t.nerves >= 3) m.disc(body.front - R * 0.5, cy, Math.max(1.2, R * 0.22 + t.nerves * 0.3), Math.max(1.2, R * 0.2 + t.nerves * 0.3), NERVE)
  }
  if (t.body === 0) { m.disc(cx - R * 0.2, cy + R * 0.1, Math.max(1, R * 0.3), Math.max(1, R * 0.28), PAT) } // nucleus
  m.paint(Math.round(cx - R * 0.3), Math.round(cy - R * 0.5), HI)
  // ---------------- edge (membrane thickness)
  const edge = () => {
    const out: [number, number][] = []
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (m.get(x, y) === E && [m.get(x - 1, y), m.get(x + 1, y), m.get(x, y - 1), m.get(x, y + 1)].some((v) => v !== E && v !== LIMB && v !== GLOW && v !== EDGE)) out.push([x, y])
    for (const [x, y] of out) m.set(x, y, EDGE)
  }
  edge()
  if (t.membrane >= 2) edge()
  // ---------------- appendages
  for (let k = 0; k < t.flagella; k++) {
    const y0 = cy + (k - (t.flagella - 1) / 2) * Math.max(2, R * 0.5)
    let x = body.back - 1, y = y0
    const len = 6 + 2 * t.flagella + R * 0.6
    for (let i = 0; i < len; i++) { x -= 1; y += Math.sin(i * 0.8 + frame * Math.PI + k) * 0.9; if (m.get(x, y) === E) m.set(x, y, LIMB) }
  }
  if (t.cilia > 0) {
    for (let a = 0; a < Math.PI * 2; a += (Math.PI * 2) / (10 + 6 * t.cilia)) {
      for (let rr = R * 1.1; rr < R * 1.1 + 6; rr += 0.5) {
        const x = cx + Math.cos(a + frame * 0.1) * rr * (t.body >= 3 ? 1.2 : 1), y = cy + Math.sin(a + frame * 0.1) * rr * (t.body >= 3 ? 0.7 : 1)
        if (m.get(x, y) === EDGE) { const ox = Math.cos(a + flap * 0.25) * (1 + t.cilia), oy = Math.sin(a + flap * 0.25) * (1 + t.cilia); m.line(x + Math.cos(a), y + Math.sin(a), x + ox + Math.cos(a), y + oy + Math.sin(a), LIMB); break }
      }
    }
  }
  if (t.spikes > 0) {
    const n = 6 + 4 * t.spikes
    for (let k = 0; k < n; k++) {
      const a = (k / n) * Math.PI * 2 + 0.2
      let ex = cx, ey = cy
      for (let rr = 0; rr < R * 3; rr += 0.5) { const x = cx + Math.cos(a) * rr, y = cy + Math.sin(a) * rr; if (m.get(x, y) === E) { ex = x; ey = y; break } }
      m.line(ex, ey, ex + Math.cos(a) * (1.5 + 1.5 * t.spikes), ey + Math.sin(a) * (1.5 + 1.5 * t.spikes), EDGE)
    }
  }
  if (t.body >= 5) for (const sgm of body.segs.slice(0, -1)) {
    for (const side of [-1, 1]) {
      const bx = sgm.x, by = cy + side * sgm.r
      m.line(bx, by + side, bx + flap * side * 1.5, by + side * (3 + sgm.r * 0.4), LIMB)
    }
  }
  if (t.signal >= 1) for (const side of [-1, 1]) m.line(body.front, cy + side, body.front + 3 + t.signal, cy + side * (2 + t.signal), LIMB)
  // ---------------- face: mouth and eyes
  if (t.mouth > 0) {
    const mx = Math.round(body.front)
    for (let k = 0; k < t.mouth + 1; k++) { m.set(mx - k, cy, MOUTH); if (t.mouth >= 2) { m.set(mx - k, cy - 1, MOUTH) } }
    if (t.mouth >= 3) { m.set(mx, cy - 2, WHITE_TOOTH); m.set(mx, cy + 1, WHITE_TOOTH) }
  }
  const ex = Math.round(body.front - Math.max(2, R * 0.45))
  if (t.eyes === 1) m.set(ex, cy - Math.max(1, Math.round(R * 0.4)), PUPIL)
  else if (t.eyes >= 2) {
    const sides = t.eyes >= 3 ? [-1, 1] : [-1]
    for (const sd of sides) {
      const ey = Math.round(cy + sd * Math.max(1.5, R * 0.42))
      m.set(ex, ey, EYE); m.set(ex - 1, ey, EYE); m.set(ex, ey + sd, EYE); m.set(ex - 1, ey + sd, EYE)
      m.set(ex, ey, PUPIL)
    }
  }
  if (t.glow) for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (m.get(x, y) === E && (x + y) % 2 === 0 && [m.get(x - 2, y), m.get(x + 2, y), m.get(x, y - 2), m.get(x, y + 2)].some((v) => v === EDGE)) m.set(x, y, GLOW)

  // ---------------- colour
  const c1 = hsl(g.hue, 0.5, 0.56), c2 = hsl(g.hue2, 0.55, 0.42)
  const pal: Record<number, [RGB, number]> = {
    [BODY]: [c1, 255], [PAT]: [c2, 255], [EDGE]: [mix(c1, INK, 0.62), 255], [LIMB]: [mix(c1, INK, 0.45), 255], [EYE]: [WHITE, 255], [PUPIL]: [INK, 255],
    [MOUTH]: [mix(INK, [120, 20, 40], 0.4), 255], [CHLORO]: [[76, 154, 42], 255], [TOX]: [[142, 68, 173], 255], [GLOW]: [[190, 240, 245], 150], [NERVE]: [mix(c1, [255, 214, 196], 0.7), 255],
    [HI]: [mix(c1, WHITE, 0.6), 255], [HEAT]: [[230, 126, 34], 255], [COLD]: [[175, 220, 240], 255], [WHITE_TOOTH]: [WHITE, 255],
  }
  const canvas = document.createElement('canvas')
  canvas.width = W; canvas.height = H
  const ctx = canvas.getContext('2d')!
  const img = ctx.createImageData(W, H)
  for (let i = 0; i < W * H; i++) {
    const v = m.m[i]
    if (v === E) continue
    const [col, a] = pal[v]
    img.data[i * 4] = col[0]; img.data[i * 4 + 1] = col[1]; img.data[i * 4 + 2] = col[2]; img.data[i * 4 + 3] = a
  }
  ctx.putImageData(img, 0, 0)
  const out: Sprite = { canvas, w: W, h: H, ox: cx, oy: cy }
  if (cache.size > 3000) cache.clear()
  cache.set(key, out)
  return out
}
