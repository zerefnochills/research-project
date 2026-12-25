/**
 * Pixel-art organisms, generated deterministically from the phenotype.
 *
 * Every visual choice is a pure function of genes, so relatives look alike and
 * genetic clusters read as species. The body plan is a coarse class of the
 * genome (elongation, radial symmetry, appendage count); nothing here affects
 * the simulation: it is rendering only.
 *
 * Sprites face right (+x) and are seen from above; renderers flip them
 * horizontally instead of rotating, as pixel art does.
 */
import type { Phenotype } from './types'

export type BodyPlan = 'cell' | 'worm' | 'fish' | 'bug' | 'star' | 'jelly'
export type Stage = 'baby' | 'adult' | 'elder'

export const PLAN_NAMES: Record<BodyPlan, string> = {
  cell: 'Drifter (cell-like)', worm: 'Crawler (worm-like)', fish: 'Glider (fish-like)',
  bug: 'Walker (many legs)', star: 'Radial (star-like)', jelly: 'Bell (jelly-like)',
}

/** Pixels of an adult sprite per world unit of `size`: an adult cell body is ~7 px in radius. */
export const PX_PER_SIZE = 7

export function bodyPlan(p: Phenotype): BodyPlan {
  const rs = Math.round(p.radial_symmetry), n = Math.round(p.appendage_count)
  if (rs >= 6 && n >= 5) return 'jelly'
  if (rs >= 5) return 'star'
  if (p.elongation > 0.7 && n <= 3) return 'worm'
  if (p.elongation > 0.5) return 'fish'
  if (n >= 6) return 'bug'
  return 'cell'
}

/**
 * Life stage from real quantities: before `maturity` an organism cannot reproduce
 * (engine rule); "elder" is a display bucket for the last part of its genetic lifespan.
 */
export function lifeStage(age: number, maturity: number, lifespan: number, elderFraction = 0.8): Stage {
  if (age < maturity) return 'baby'
  if (age > lifespan * elderFraction) return 'elder'
  return 'adult'
}

export function stageOf(p: Phenotype, tick: number): Stage {
  if (p.birth_tick === undefined || p.lifespan === undefined || p.maturity_age === undefined) return 'adult'
  return lifeStage(tick - p.birth_tick, p.maturity_age, p.lifespan, p.elder_fraction)
}

/** A pronounceable, deterministic name for a species id (a label, not a taxonomic claim). */
export function speciesName(id: number): string {
  const a = ['Ka', 'Mo', 'Ri', 'Ze', 'Lu', 'Ta', 'Vi', 'No', 'Pe', 'Su', 'Xa', 'Do', 'Fe', 'Gi', 'Ho', 'Ju']
  const b = ['ra', 'lo', 'mi', 'ne', 'ko', 'pu', 'si', 'ta', 'vo', 'zi', 'ba', 'de']
  const c = ['x', 'n', 'th', 'r', 'l', 's', '', 'k']
  let h = Math.imul(id ^ 0x9e3779b9, 2654435761) >>> 0
  const pick = <T,>(arr: T[]) => { const v = arr[h % arr.length]; h = Math.floor(h / arr.length) + 7919; return v }
  return pick(a) + pick(b) + pick(c)
}

// ------------------------------------------------------------------ colour helpers
type RGB = [number, number, number]
const hex = (h: string): RGB => { const n = parseInt(h.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255] }
const mix = (a: RGB, b: RGB, t: number): RGB => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]
const grey = (a: RGB, t: number): RGB => { const l = 0.3 * a[0] + 0.59 * a[1] + 0.11 * a[2]; return mix(a, [l, l, l], t) }
const INK: RGB = [11, 6, 24], PAPER: RGB = [255, 246, 229], WHITE: RGB = [255, 255, 255]

// mask codes
const E = 0, BODY = 1, PAT = 2, HI = 3, EYE = 4, PUPIL = 5, GLOW = 6, LIMB = 7, BELLY = 8, LINE = 9

class Grid {
  w: number; h: number; m: Uint8Array
  constructor(w: number, h: number) { this.w = w; this.h = h; this.m = new Uint8Array(w * h) }
  get(x: number, y: number) { return x < 0 || y < 0 || x >= this.w || y >= this.h ? E : this.m[y * this.w + x] }
  set(x: number, y: number, v: number) { x = Math.round(x); y = Math.round(y); if (x >= 0 && y >= 0 && x < this.w && y < this.h) this.m[y * this.w + x] = v }
  /** set (x,y) and its mirror across the horizontal midline (top-down bilateral symmetry) */
  sym(x: number, y: number, v: number) { this.set(x, y, v); this.set(x, this.h - 1 - Math.round(y), v) }
  ellipse(cx: number, cy: number, rx: number, ry: number, v: number, wobble?: (a: number) => number) {
    for (let y = Math.floor(cy - ry - 2); y <= cy + ry + 2; y++) for (let x = Math.floor(cx - rx - 2); x <= cx + rx + 2; x++) {
      const dx = (x + 0.5 - cx) / rx, dy = (y + 0.5 - cy) / ry
      const k = wobble ? wobble(Math.atan2(dy, dx)) : 1
      if (dx * dx + dy * dy <= k * k) this.set(x, y, v)
    }
  }
  line(x0: number, y0: number, x1: number, y1: number, v: number, sym = false) {
    const n = Math.max(1, Math.ceil(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0))))
    for (let i = 0; i <= n; i++) { const x = x0 + ((x1 - x0) * i) / n, y = y0 + ((y1 - y0) * i) / n; if (sym) this.sym(x, y, v); else this.set(x, y, v) }
  }
  /** recolour existing body pixels only */
  paint(x: number, y: number, v: number) { if (this.get(Math.round(x), Math.round(y)) === BODY) this.set(x, y, v) }
}

/** deterministic hash from genes (not id), so near-identical genomes get identical details */
function geneHash(p: Phenotype, salt: number) {
  let h = 2166136261 ^ salt
  for (const v of [p.body_deformation, p.pattern_frequency, p.appendage_curvature, p.ornament_size]) {
    h = Math.imul(h ^ Math.round(v * 8), 16777619)
  }
  return (h >>> 0) / 4294967296
}

function patternize(g: Grid, p: Phenotype, cx: number, cy: number) {
  const type = Math.round(p.pattern_type)
  if (type === 0 || p.pattern_complexity < 0.08) return
  const step = Math.max(2, Math.round(5 - 3 * p.pattern_frequency))
  for (let y = 0; y < g.h; y++) for (let x = 0; x < g.w; x++) {
    if (g.get(x, y) !== BODY) continue
    const dx = x - cx, dy = y - cy
    let on = false
    if (type === 1) on = Math.floor(x / step) % 2 === 0 && Math.abs(dy) < g.h * 0.4          // stripes across
    else if (type === 2) on = (x % (step + 1) === 1) && (Math.abs(dy) % (step + 1) === 1)    // spots
    else if (type === 3) on = Math.round(Math.hypot(dx, dy)) % (step + 1) === 0              // rings
    else on = Math.abs(dy) <= Math.max(1, Math.round(1 + p.pattern_complexity))              // a band down the back
    if (on) g.set(x, y, PAT)
  }
}

function glowSpots(g: Grid, p: Phenotype) {
  const n = Math.round(p.bioluminescence * 6)
  let placed = 0
  for (let i = 0; placed < n && i < 200; i++) {
    const x = Math.floor(geneHash(p, i * 7 + 1) * g.w), y = Math.floor(geneHash(p, i * 7 + 3) * (g.h / 2))
    if (g.get(x, y) === BODY || g.get(x, y) === PAT) { g.sym(x, y, GLOW); placed++ }
  }
}

function eyes(g: Grid, x: number, y: number, big: boolean) {
  g.sym(x, y, EYE)
  if (big) { g.sym(x - 1, y, EYE); g.sym(x, y + 1, EYE) }
  g.sym(x + (big ? 0 : 0), y, PUPIL)
  if (big) g.sym(x, y, PUPIL)
}

function ornaments(g: Grid, p: Phenotype, x0: number, x1: number, topY: (x: number) => number) {
  const L = Math.round(p.ornament_size * 3)
  if (L < 1) return
  for (let x = x0; x <= x1; x += 2) {
    const y = topY(x)
    for (let k = 1; k <= L; k++) g.sym(x - (k > 1 ? 1 : 0), y - k, PAT)
  }
}

// ------------------------------------------------------------------ body plans
function build(p: Phenotype, plan: BodyPlan, s: number, frame: number): Grid {
  const big = s < 1 // babies get bigger eyes, relative to body
  const n = Math.round(p.appendage_count)
  const L = p.appendage_length
  const wob = (salt: number) => (a: number) => 1 + 0.18 * p.body_deformation * Math.sin(3 * a + geneHash(p, salt) * 6.28) * (1 - 0.6 * p.body_symmetry)
  switch (plan) {
    case 'cell': {
      const r = Math.round(7 * s), W = 2 * r + 9, H = 2 * r + 9, g = new Grid(W, H), cx = W / 2, cy = H / 2
      g.ellipse(cx, cy, r, r * (0.9 - 0.15 * p.elongation), BODY, wob(1))
      patternize(g, p, cx, cy)
      g.ellipse(cx - 1, cy, Math.max(1.4, r * 0.32), Math.max(1.4, r * 0.32), PAT) // nucleus
      g.set(Math.round(cx - 1), Math.round(cy - 1), HI)
      const hairs = Math.max(n, 4)
      for (let k = 0; k < hairs; k++) {
        const a = (2 * Math.PI * k) / hairs + (frame ? 0.18 : -0.18)
        const len = 1 + Math.round(L)
        g.line(cx + Math.cos(a) * (r + 0.5), cy + Math.sin(a) * (r + 0.5), cx + Math.cos(a) * (r + len), cy + Math.sin(a) * (r + len), LIMB)
      }
      eyes(g, Math.round(cx + r * 0.55), Math.round(cy - r * 0.35), big)
      glowSpots(g, p)
      return g
    }
    case 'worm': {
      const segs = Math.round((4 + 3 * p.elongation) * (s < 1 ? 0.7 : 1)), R = Math.max(2, Math.round(3 * s))
      const W = segs * (R + 1) + R * 2 + 6, H = R * 2 + 9, g = new Grid(W, H), cy = H / 2
      for (let i = 0; i < segs; i++) {
        const x = 3 + R + i * (R + 1), y = cy + Math.sin(i * 1.1 + frame * Math.PI) * 1.2
        g.ellipse(x, y, R + (i === segs - 1 ? 0.6 : 0), R, i % 2 && Math.round(p.pattern_type) ? PAT : BODY)
      }
      const hx = 3 + R + (segs - 1) * (R + 1)
      eyes(g, Math.round(hx + 1), Math.round(cy - R * 0.5), big)
      if (L > 0.6) { g.line(hx + R, cy - 1, hx + R + 2, cy - 3, LIMB); g.line(hx + R, cy + 1, hx + R + 2, cy + 3, LIMB) }
      glowSpots(g, p)
      return g
    }
    case 'fish': {
      const rx = Math.round(7 * s), ry = Math.max(2, Math.round((4.5 - 1.5 * p.elongation) * s))
      const tail = Math.max(2, Math.round(3 * s)), W = rx * 2 + tail + 8, H = ry * 2 + 10, g = new Grid(W, H), cx = tail + 3 + rx, cy = H / 2
      g.ellipse(cx, cy, rx, ry, BODY, wob(2))
      patternize(g, p, cx, cy)
      for (let x = Math.round(cx - rx * 0.6); x < cx + rx * 0.6; x++) g.paint(x, cy + ry - 1, BELLY)
      const flap = frame ? 1 : -1
      for (let k = 0; k <= tail; k++) { g.line(cx - rx - k, cy, cx - rx - k, cy - (k + 1) + flap, LIMB); g.line(cx - rx - k, cy, cx - rx - k, cy + (k + 1) + flap, LIMB) }
      const fins = Math.min(3, Math.ceil(n / 2))
      for (let f = 0; f < fins; f++) g.line(cx - f * 3, cy - ry, cx - f * 3 - 2, cy - ry - 1 - Math.round(L), LIMB, true)
      ornaments(g, p, Math.round(cx - rx * 0.4), Math.round(cx + rx * 0.3), () => Math.round(cy - ry))
      eyes(g, Math.round(cx + rx * 0.55), Math.round(cy - ry * 0.35), big)
      glowSpots(g, p)
      return g
    }
    case 'bug': {
      const rx = Math.round(5.5 * s), ry = Math.round(5 * s), legLen = 2 + Math.round(L * 1.2)
      const W = rx * 2 + 12, H = ry * 2 + legLen * 2 + 6, g = new Grid(W, H), cx = W / 2 - 1, cy = H / 2
      const pairs = Math.min(4, Math.ceil(n / 2))
      for (let i = 0; i < pairs; i++) {
        const x = cx - rx * 0.6 + (i * (rx * 1.2)) / Math.max(1, pairs - 1)
        const kick = ((i + frame) % 2) ? 1 : -1
        g.line(x, cy - ry + 1, x + kick, cy - ry - legLen, LIMB, true)
      }
      g.ellipse(cx, cy, rx, ry, BODY, wob(3))
      patternize(g, p, cx, cy)
      for (let x = Math.round(cx - rx); x <= cx + rx - 2; x++) if (g.get(x, Math.round(cy)) !== E) g.set(x, Math.floor(cy), LINE) // shell seam
      const hr = Math.max(1.6, 2.4 * s)
      g.ellipse(cx + rx + hr * 0.6, cy, hr, hr, BODY)
      if (L > 0.8) g.line(cx + rx + hr, cy - 1, cx + rx + hr + 3, cy - 3 - (frame ? 1 : 0), LIMB, true)
      ornaments(g, p, Math.round(cx - rx * 0.5), Math.round(cx + rx * 0.3), () => Math.round(cy - ry))
      eyes(g, Math.round(cx + rx + hr * 0.8), Math.round(cy - 1), big)
      glowSpots(g, p)
      return g
    }
    case 'star': {
      const arms = Math.round(p.radial_symmetry), R = Math.round((5 + 2 * p.appendage_length) * s), core = Math.max(2, Math.round(2.6 * s))
      const S = R * 2 + 7, g = new Grid(S, S), c = S / 2
      const turn = frame ? 0.12 : 0
      for (let k = 0; k < arms; k++) {
        const a = (2 * Math.PI * k) / arms + turn + p.appendage_curvature * 0.2
        for (let r = 0; r <= R; r += 0.5) {
          const w = Math.max(0.6, (core * (1 - r / (R + 1))) * 0.9)
          const x = c + Math.cos(a) * r, y = c + Math.sin(a) * r
          g.ellipse(x, y, w, w, BODY)
        }
      }
      g.ellipse(c, c, core + 0.5, core + 0.5, BODY)
      patternize(g, p, c, c)
      g.ellipse(c, c, Math.max(1, core * 0.5), Math.max(1, core * 0.5), PAT)
      g.set(Math.round(c), Math.round(c), PUPIL)
      glowSpots(g, p)
      return g
    }
    case 'jelly': {
      const r = Math.round(6 * s), tl = Math.round((4 + 2 * L) * s), W = r * 2 + tl + 7, H = r * 2 + 8, g = new Grid(W, H), cx = tl + 3 + r, cy = H / 2
      const tent = Math.min(7, n)
      for (let k = 0; k < tent; k++) {
        const y0 = cy - r * 0.8 + (k * (r * 1.6)) / Math.max(1, tent - 1)
        for (let i = 0; i <= tl; i++) g.set(cx - r * 0.6 - i, y0 + Math.round(Math.sin(i * 0.9 + k + frame * Math.PI) * 0.8), LIMB)
      }
      g.ellipse(cx, cy, r, r, BODY, wob(4))
      g.ellipse(cx + 1, cy, r * 0.55, r * 0.55, PAT)
      g.ellipse(cx + 1, cy, Math.max(1, r * 0.3), Math.max(1, r * 0.3), BODY)
      g.set(Math.round(cx + r * 0.5), Math.round(cy - r * 0.5), HI)
      glowSpots(g, p)
      return g
    }
  }
}

function outline(g: Grid) {
  const out = new Uint8Array(g.m)
  for (let y = 0; y < g.h; y++) for (let x = 0; x < g.w; x++) {
    if (g.get(x, y) !== E) continue
    if ([g.get(x - 1, y), g.get(x + 1, y), g.get(x, y - 1), g.get(x, y + 1)].some((v) => v !== E && v !== LINE && v !== LIMB)) out[y * g.w + x] = LINE
  }
  g.m = out
}

export interface SpriteImage { canvas: HTMLCanvasElement; w: number; h: number; plan: BodyPlan }

const cache = new Map<string, SpriteImage>()

/** The organism as a small pixel canvas (1 canvas pixel = 1 art pixel). Cached. */
export function pixelSprite(p: Phenotype, stage: Stage = 'adult', frame = 0): SpriteImage {
  const key = `${p.primary_rgb}${p.secondary_rgb}${p.elongation.toFixed(2)}${p.radial_symmetry}${p.appendage_count}${p.appendage_length.toFixed(1)}${p.pattern_type}${p.pattern_frequency.toFixed(1)}${p.bioluminescence.toFixed(1)}${p.ornament_size.toFixed(1)}${p.body_deformation.toFixed(1)}${p.transparency.toFixed(1)}|${stage}|${frame}`
  const hit = cache.get(key)
  if (hit) return hit
  const plan = bodyPlan(p)
  const g = build(p, plan, stage === 'baby' ? 0.62 : 1, frame)
  outline(g)

  let c1 = hex(p.primary_rgb), c2 = hex(p.secondary_rgb)
  if (stage === 'elder') { c1 = grey(c1, 0.45); c2 = grey(c2, 0.45) }
  const pal: Record<number, RGB> = {
    [BODY]: c1, [PAT]: c2, [HI]: mix(c1, WHITE, 0.55), [EYE]: PAPER, [PUPIL]: INK,
    [GLOW]: mix(c2, WHITE, 0.6), [LIMB]: mix(c1, INK, 0.25), [BELLY]: mix(c1, WHITE, 0.3), [LINE]: mix(c1, INK, 0.72),
  }
  const canvas = document.createElement('canvas')
  canvas.width = g.w
  canvas.height = g.h
  const ctx = canvas.getContext('2d')!
  const img = ctx.createImageData(g.w, g.h)
  const holey = p.transparency > 0.45
  for (let y = 0; y < g.h; y++) for (let x = 0; x < g.w; x++) {
    const v = g.m[y * g.w + x]
    if (v === E) continue
    const col = pal[v]
    const i = (y * g.w + x) * 4
    img.data[i] = col[0]; img.data[i + 1] = col[1]; img.data[i + 2] = col[2]
    // see-through bodies are dithered, the pixel-art way of showing transparency
    img.data[i + 3] = holey && v === BODY && (x + y) % 2 === 0 ? 110 : 255
  }
  ctx.putImageData(img, 0, 0)
  const out = { canvas, w: g.w, h: g.h, plan }
  if (cache.size > 6000) cache.clear()
  cache.set(key, out)
  return out
}

/** Draw a sprite centred at (x, y) with `px` screen pixels per art pixel, flipped when facing left. */
export function drawSprite(ctx: CanvasRenderingContext2D, s: SpriteImage, x: number, y: number, px: number, faceLeft = false) {
  ctx.imageSmoothingEnabled = false
  const w = s.w * px, h = s.h * px
  if (faceLeft) {
    ctx.save()
    ctx.translate(Math.round(x), Math.round(y))
    ctx.scale(-1, 1)
    ctx.drawImage(s.canvas, Math.round(-w / 2), Math.round(-h / 2), Math.round(w), Math.round(h))
    ctx.restore()
  } else ctx.drawImage(s.canvas, Math.round(x - w / 2), Math.round(y - h / 2), Math.round(w), Math.round(h))
}
