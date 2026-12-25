/**
 * Phenotype -> geometry. A pure, deterministic function of the phenotype
 * (which is itself a deterministic function of the genome) and time.
 * Units: body radius = 1, organism faces +x. Both renderers (Canvas2D and
 * PixiJS) draw from this single description, so every view of an organism
 * is consistent.
 */
import type { Phenotype } from './types'

export interface Stroke { pts: number[]; width: number; color: number; alpha: number }
export interface Circle { x: number; y: number; r: number; color: number; alpha: number; stroke?: number }

export interface Specimen {
  extent: number
  halo: { r: number; color: number; alpha: number } | null
  appendages: Stroke[]
  ornaments: Stroke[]
  bulbs: Circle[]
  membrane: number[]
  fill: { color: number; alpha: number }
  edge: { color: number; alpha: number; width: number }
  inner: number[]
  innerFill: { color: number; alpha: number }
  patternStrokes: Stroke[]
  patternDots: Circle[]
  nucleus: Circle
  nucleolus: Circle
  photophores: Circle[]
}

const GOLDEN = 2.399963229728653
const SEG = 72

export function hexToNum(hex: string): number {
  return parseInt(hex.replace('#', ''), 16)
}

export function mix(a: number, b: number, t: number): number {
  const ar = (a >> 16) & 255, ag = (a >> 8) & 255, ab = a & 255
  const br = (b >> 16) & 255, bg = (b >> 8) & 255, bb = b & 255
  const r = Math.round(ar + (br - ar) * t), g = Math.round(ag + (bg - ag) * t), bl = Math.round(ab + (bb - ab) * t)
  return (r << 16) | (g << 8) | bl
}

export function numToCss(n: number, alpha = 1): string {
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${alpha})`
}

/** Angular frequency (rad/s) of pulsation and membrane waves. */
export function pulseOmega(p: Phenotype): number {
  return 0.6 + 3.2 * p.pulsation_frequency
}

export function radius(p: Phenotype, theta: number, t: number): number {
  const a = 1 + 0.8 * p.elongation
  const b = 1 - 0.35 * p.elongation
  const c = Math.cos(theta), s = Math.sin(theta)
  let r = 1 / Math.sqrt((c / a) ** 2 + (s / b) ** 2)
  const n = p.radial_symmetry
  if (n >= 2) r *= 1 + 0.09 * Math.cos(n * theta)
  const asym = 1 - p.body_symmetry
  r *= 1 + asym * 0.22 * (0.7 * Math.sin(theta + 0.4) + 0.3 * Math.sin(3 * theta + 1.9))
  const w = pulseOmega(p)
  r *= 1 + p.body_deformation * 0.09 * Math.sin(4 * theta - t * w)
  r *= 1 + 0.045 * p.pulsation_frequency * Math.sin(t * w)
  return r
}

function outline(p: Phenotype, t: number, scale: number): number[] {
  const pts: number[] = []
  for (let i = 0; i < SEG; i++) {
    const th = (i / SEG) * Math.PI * 2
    const r = radius(p, th, t) * scale
    pts.push(Math.cos(th) * r, Math.sin(th) * r)
  }
  return pts
}

/** Point inside the body at polar position scaled by the inner boundary. */
function inside(p: Phenotype, theta: number, frac: number): [number, number] {
  const r = radius(p, theta, 0) * 0.78 * frac
  return [Math.cos(theta) * r, Math.sin(theta) * r]
}

export function buildSpecimen(p: Phenotype, t = 0): Specimen {
  const c1 = hexToNum(p.primary_rgb)
  const c2 = hexToNum(p.secondary_rgb)
  const light1 = mix(c1, 0x1e1b16, 0.35)
  const light2 = mix(c2, 0xffffff, 0.3)
  const w = pulseOmega(p)
  const a = 1 + 0.8 * p.elongation
  const b = 1 - 0.35 * p.elongation
  let extent = 1.4 * a

  // appendages (behind the membrane)
  const appendages: Stroke[] = []
  const N = Math.round(p.appendage_count)
  const L = p.appendage_length
  if (N > 0 && L > 0.02) {
    const radial = p.radial_symmetry >= 3 && N >= 3
    for (let k = 0; k < N; k++) {
      const th = radial ? (2 * Math.PI * k) / N + Math.PI / N : Math.PI + (N === 1 ? 0 : (k - (N - 1) / 2) * (1.8 / (N - 1)) * Math.min(1, N / 4))
      const r0 = radius(p, th, t) * 0.96
      let x = Math.cos(th) * r0, y = Math.sin(th) * r0, ang = th
      const pts = [x, y]
      const S = 10, ds = L / S
      for (let s = 1; s <= S; s++) {
        const sway = Math.sin(t * w * 0.8 + k * 1.7 + s * 0.55) * 0.13 * (1 - 0.7 * p.movement_smoothness)
        ang += p.appendage_curvature * 0.22 * (k % 2 === 0 || radial ? 1 : -1) + sway * 0.35
        x += Math.cos(ang) * ds
        y += Math.sin(ang) * ds
        pts.push(x, y)
      }
      appendages.push({ pts, width: 0.045 + 0.02 * (1 - L / 2.5), color: light1, alpha: 0.5 })
      extent = Math.max(extent, Math.hypot(x, y) + 0.1)
    }
  }

  // ornaments: frontal filaments with terminal bulbs
  const ornaments: Stroke[] = []
  const bulbs: Circle[] = []
  if (p.ornament_size > 0.04) {
    const M = 2 + Math.round(p.ornament_size * 5)
    const spread = 0.25 + 0.5 * p.ornament_size
    const len = 0.4 + 1.4 * p.ornament_size
    for (let k = 0; k < M; k++) {
      const th = M === 1 ? 0 : -spread + (2 * spread * k) / (M - 1)
      const r0 = radius(p, th, t)
      let x = Math.cos(th) * r0, y = Math.sin(th) * r0, ang = th
      const pts = [x, y]
      for (let s = 1; s <= 6; s++) {
        ang += th * 0.18 + Math.sin(t * w * 0.6 + k) * 0.03
        x += Math.cos(ang) * (len / 6)
        y += Math.sin(ang) * (len / 6)
        pts.push(x, y)
      }
      ornaments.push({ pts, width: 0.035, color: light2, alpha: 0.7 })
      bulbs.push({ x, y, r: 0.05 + 0.09 * p.ornament_size, color: light2, alpha: 0.85 })
      extent = Math.max(extent, Math.hypot(x, y) + 0.2)
    }
  }

  // membrane
  const membrane = outline(p, t, 1)
  const inner = outline(p, t, 0.8)
  const opacity = 1 - p.transparency
  const fill = { color: c1, alpha: 0.12 + 0.6 * opacity }
  const edge = { color: light1, alpha: 0.55 + 0.4 * opacity, width: 0.05 }
  const innerFill = { color: mix(c1, c2, 0.5), alpha: 0.08 + 0.18 * opacity }

  // pigment pattern
  const patternStrokes: Stroke[] = []
  const patternDots: Circle[] = []
  const pc = p.pattern_complexity
  const pf = p.pattern_frequency
  const pAlpha = 0.35 + 0.45 * pc
  switch (Math.round(p.pattern_type)) {
    case 1: { // transverse bands
      const k = 2 + Math.round(pf * 7)
      for (let i = 0; i < k; i++) {
        const x = -a * 0.72 + ((i + 0.5) * 1.44 * a) / k
        const h = b * 0.78 * Math.sqrt(Math.max(0, 1 - (x / (a * 0.8)) ** 2))
        const pts: number[] = []
        for (let j = 0; j <= 8; j++) {
          const y = -h + (2 * h * j) / 8
          pts.push(x + Math.sin(j * 1.3 + i) * pc * 0.06, y)
        }
        patternStrokes.push({ pts, width: ((1.44 * a) / k) * (0.18 + 0.25 * pc), color: c2, alpha: pAlpha })
      }
      break
    }
    case 2: { // spots on a golden-angle spiral
      const m = 4 + Math.round(pf * 26)
      const rr = 0.05 + 0.11 * (1 - pf)
      for (let i = 0; i < m; i++) {
        const [x, y] = inside(p, i * GOLDEN, Math.sqrt((i + 0.5) / m) * 0.95)
        patternDots.push({ x, y, r: rr * (0.8 + 0.4 * ((i * 7) % 5) / 5), color: c2, alpha: pAlpha })
        if (pc > 0.45) patternDots.push({ x, y, r: rr * 1.7, color: c2, alpha: pAlpha * 0.6, stroke: 0.02 })
      }
      break
    }
    case 3: { // concentric rings
      const k = 1 + Math.round(pf * 4)
      for (let i = 0; i < k; i++) {
        const pts = outline(p, t, 0.8 * ((i + 1) / (k + 1)) * 1.15)
        pts.push(pts[0], pts[1])
        patternStrokes.push({ pts, width: 0.03 + 0.05 * pc, color: c2, alpha: pAlpha })
      }
      break
    }
    case 4: { // reticulate network
      const m = 6 + Math.round(pf * 20)
      const nodes: [number, number][] = []
      for (let i = 0; i < m; i++) nodes.push(inside(p, i * GOLDEN, Math.sqrt((i + 0.5) / m)))
      for (let i = 0; i < m; i++) {
        const d = nodes.map((q, j) => [Math.hypot(q[0] - nodes[i][0], q[1] - nodes[i][1]), j]).sort((u, v) => u[0] - v[0])
        for (const [, j] of d.slice(1, 3)) {
          if (j > i) patternStrokes.push({ pts: [...nodes[i], ...nodes[j]], width: 0.02 + 0.025 * pc, color: c2, alpha: pAlpha })
        }
        if (pc > 0.5) patternDots.push({ x: nodes[i][0], y: nodes[i][1], r: 0.035, color: c2, alpha: pAlpha })
      }
      break
    }
    default: { // unpatterned: faint granules scale with complexity
      const m = Math.round(pc * 12)
      for (let i = 0; i < m; i++) {
        const [x, y] = inside(p, i * GOLDEN + 1, Math.sqrt((i + 0.5) / Math.max(m, 1)))
        patternDots.push({ x, y, r: 0.03, color: c2, alpha: 0.35 })
      }
    }
  }

  const nucleus: Circle = { x: 0.18 * a - 0.12, y: 0, r: 0.26, color: mix(c2, 0xe2eee9, 0.25), alpha: 0.55 + 0.35 * opacity }
  const nucleolus: Circle = { x: nucleus.x + 0.04, y: -0.03, r: 0.085, color: light2, alpha: 0.85 }

  const photophores: Circle[] = []
  const nph = Math.round(p.bioluminescence * 14)
  for (let i = 0; i < nph; i++) {
    const th = (i / nph) * Math.PI * 2 + 0.3
    const r = radius(p, th, t) * 0.64
    const flick = 0.55 + 0.45 * Math.sin(t * w * 1.3 + i * 2.1)
    photophores.push({ x: Math.cos(th) * r, y: Math.sin(th) * r, r: 0.035 + 0.035 * p.bioluminescence, color: light2, alpha: flick * (0.4 + 0.6 * p.bioluminescence) })
  }

  const halo = p.glow_intensity > 0.03 ? { r: 1.5 + 1.3 * p.glow_intensity, color: c2, alpha: 0.4 * p.glow_intensity } : null
  if (halo) extent = Math.max(extent, halo.r)

  return { extent, halo, appendages, ornaments, bulbs, membrane, fill, edge, inner, innerFill, patternStrokes, patternDots, nucleus, nucleolus, photophores }
}
