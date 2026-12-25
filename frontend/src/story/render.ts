/**
 * Side-on pixel renderer for the Life Story game: sky with day and night, clouds,
 * parallax mountains, sea with waves, land with grass and forests, soil and stone
 * underground, and the people, animals, camps and villages on top.
 * One art pixel = `zoom` CSS pixels; a world column/row is 4 art pixels.
 */
import { ERAS, ROWS, SEA_LEVEL, T, stageOf, type Being, type World } from './engine'

export const TILE = 4
export const WORLD_PX_H = ROWS * TILE
/**
 * Where world row 0 sits in a view of height VH: the visible ground is placed
 * about 60% of the way down, so there is plenty of sky and a slice of underground.
 */
export function groundOffset(w: World, VH: number, cam: number, span: number): number {
  let sum = 0, n = 0
  for (let x = Math.max(0, Math.floor(cam)); x < Math.min(w.W, cam + span); x++) { sum += Math.min(w.surface[x], SEA_LEVEL + 6); n++ }
  const target = VH * 0.6 - (n ? sum / n : SEA_LEVEL) * TILE
  return Math.round(Math.max(VH - WORLD_PX_H, Math.min(target, VH * 0.75 - SEA_LEVEL * TILE)))
}

// a 3x5 bitmap font, so labels stay crisp at any zoom
const GLYPHS: Record<string, string> = {
  A: '010101111101101', B: '110101110101110', C: '011100100100011', D: '110101101101110', E: '111100110100111', F: '111100110100100',
  G: '011100101101011', H: '101101111101101', I: '111010010010111', J: '001001001101010', K: '101101110101101', L: '100100100100111',
  M: '101111111101101', N: '110101101101101', O: '010101101101010', P: '110101110100100', Q: '010101101110011', R: '110101110101101',
  S: '011100010001110', T: '111010010010010', U: '101101101101111', V: '101101101101010', W: '101101111111101', X: '101101010101101',
  Y: '101101010010010', Z: '111001010100111', ' ': '000000000000000', "'": '010010000000000', '-': '000000111000000',
}
export function pixelText(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, col: string, shadow = '#0B0618') {
  const t = text.toUpperCase()
  const w = t.length * 4 - 1
  let cx = Math.round(x - w / 2)
  for (const ch of t) {
    const g = GLYPHS[ch] ?? GLYPHS[' ']
    for (let i = 0; i < 15; i++) if (g[i] === '1') {
      const px = cx + (i % 3), py = y + Math.floor(i / 3)
      ctx.fillStyle = shadow; ctx.fillRect(px + 1, py + 1, 1, 1)
      ctx.fillStyle = col; ctx.fillRect(px, py, 1, 1)
    }
    cx += 4
  }
}

type RGB = [number, number, number]
const hex = (h: string): RGB => { const n = parseInt(h.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255] }
const css = (c: RGB, a = 1) => (a === 1 ? `rgb(${c[0] | 0},${c[1] | 0},${c[2] | 0})` : `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a})`)
const mix = (a: RGB, b: RGB, t: number): RGB => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]
const hash = (x: number, y = 0) => { let h = Math.imul(x * 374761393 + y * 668265263, 1274126177); h ^= h >>> 13; return ((h * 1103515245) >>> 0) / 4294967296 }
const strHash = (s: string) => { let h = 2166136261; for (const ch of s) h = Math.imul(h ^ ch.charCodeAt(0), 16777619); return (h >>> 0) / 4294967296 }
const hsl = (h: number, s: number, l: number): RGB => {
  const f = (n: number) => { const k = (n + h * 12) % 12; return l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1)) }
  return [f(0) * 255, f(8) * 255, f(4) * 255]
}

const C = {
  dayTop: hex('#2E8BFF'), dayLow: hex('#9FE8FF'), duskTop: hex('#5B2A9E'), duskLow: hex('#FF7A59'), nightTop: hex('#0B0618'), nightLow: hex('#2A1B5E'),
  far: hex('#8B5CFF'), near: hex('#4B2A8F'), grass: hex('#3FCB5E'), grassTop: hex('#A6FF3A'), forest: hex('#1F9E5A'), beach: hex('#FFD98A'),
  rock: hex('#9A8BC9'), soil: hex('#8A4B2D'), soil2: hex('#6E3A22'), stone: hex('#4A3F6B'), stone2: hex('#3A3157'), bedrock: hex('#1C1433'),
  waterTop: hex('#19E3FF'), water: hex('#1A8FE0'), deep: hex('#1B3E9E'), abyss: hex('#121A55'), seabed: hex('#D9B26A'),
  trunk: hex('#7A4A2A'), leaf: hex('#2FBF5B'), leafDark: hex('#178A45'), fire: hex('#FF5A1F'), fire2: hex('#FFE14D'), ink: hex('#0B0618'),
}
const SKIN = ['#F5D0B0', '#E0AC7E', '#C68642', '#8D5524', '#5C3A21'].map(hex)
const HAIR = ['#1B1B1B', '#4A2C17', '#8B5A2B', '#D9A441', '#B33A1F'].map(hex)
const HERD = [hex('#FFB347'), hex('#E9E3D5'), hex('#B07CFF'), hex('#7FD1FF')]
const CELL = [hex('#FF2E88'), hex('#A6FF3A'), hex('#FFE14D'), hex('#19E3FF')]

export interface View { cam: number; oy: number; zoom: number; selected: number | null; dayPhase: number; reduceMotion: boolean; time: number }

/** static ground: soil, stone, seabed and ores, rendered once per world */
export function bakeGround(w: World): HTMLCanvasElement {
  const c = document.createElement('canvas')
  c.width = w.W * TILE
  c.height = WORLD_PX_H
  const ctx = c.getContext('2d')!
  const img = ctx.createImageData(c.width, c.height)
  const put = (x: number, y: number, col: RGB) => { const i = (y * c.width + x) * 4; img.data[i] = col[0]; img.data[i + 1] = col[1]; img.data[i + 2] = col[2]; img.data[i + 3] = 255 }
  for (let cx = 0; cx < w.W; cx++) {
    const s = w.surface[cx], sea = w.terrain[cx] === T.SEA
    for (let py = s * TILE; py < WORLD_PX_H; py++) for (let px = cx * TILE; px < cx * TILE + TILE; px++) {
      const depth = py / TILE - s
      const d = hash(px, py)
      let col: RGB
      if (sea && depth < 2) col = d < 0.15 ? mix(C.seabed, C.ink, 0.15) : C.seabed
      else if (!sea && depth < 0.75) col = C.soil // overdrawn by the live surface layer
      else if (depth < 6 + 2 * hash(cx)) col = (px + py) % 3 === 0 || d < 0.12 ? C.soil2 : C.soil
      else if (py > WORLD_PX_H - 14) col = d < 0.3 ? C.ink : C.bedrock
      else {
        col = (px >> 1) % 2 === (py >> 1) % 2 && d < 0.5 ? C.stone2 : C.stone
        if (d > 0.996) col = [hex('#19E3FF'), hex('#FF2E88'), hex('#FFE14D')][Math.floor(hash(py, px) * 3)] // ore glints
      }
      put(px, py, col)
    }
    // fossils and roots, a few per world
    if (!sea && hash(cx, 7) > 0.985) {
      const fy = (s + 9 + Math.floor(hash(cx, 9) * 8)) * TILE, fx = cx * TILE
      for (const [dx, dy] of [[0, 0], [1, 0], [2, 1], [3, 1], [1, 2], [3, 3], [0, 3]]) if (fy + dy < WORLD_PX_H) put(fx + dx, fy + dy, hex('#E9E3D5'))
    }
  }
  ctx.putImageData(img, 0, 0)
  return c
}

function skyColours(phase: number): [RGB, RGB] {
  // phase 0..1: 0 dawn, 0.25 noon, 0.5 dusk, 0.75 midnight
  const day = Math.max(0, Math.sin(phase * Math.PI * 2))
  const dusk = Math.max(0, 1 - Math.abs(Math.sin(phase * Math.PI * 2)) * 2.2)
  const top = mix(mix(C.nightTop, C.dayTop, day), C.duskTop, dusk * 0.8)
  const low = mix(mix(C.nightLow, C.dayLow, day), C.duskLow, dusk * 0.9)
  return [top, low]
}

export function draw(ctx: CanvasRenderingContext2D, w: World, ground: HTMLCanvasElement, v: View) {
  const VW = ctx.canvas.width, VH = ctx.canvas.height
  ctx.imageSmoothingEnabled = false
  const oy = v.oy
  const camPx = Math.round(v.cam * TILE)
  const x0 = Math.max(0, Math.floor(v.cam) - 1), x1 = Math.min(w.W, Math.ceil(v.cam + VW / TILE) + 1)
  const wx = (col: number) => Math.round(col * TILE - camPx)
  const wy = (row: number) => Math.round(row * TILE + oy)
  const night = Math.max(0, -Math.sin(v.dayPhase * Math.PI * 2))

  // ---- sky, stepped bands
  const [top, low] = skyColours(v.dayPhase)
  // the sky reaches down to the visible ground line (or the sea surface, whichever is higher)
  let gsum = 0, gn = 0
  for (let x = x0; x < x1; x++) { gsum += Math.min(w.surface[x], SEA_LEVEL); gn++ }
  const horizon = Math.min(wy(SEA_LEVEL), wy(gn ? gsum / gn : SEA_LEVEL) + 6)
  const bands = 10
  for (let i = 0; i < bands; i++) {
    ctx.fillStyle = css(mix(top, low, i / (bands - 1)))
    const y0 = Math.floor((horizon * i) / bands), y1 = Math.floor((horizon * (i + 1)) / bands)
    ctx.fillRect(0, y0, VW, y1 - y0 + 1)
  }
  // stars
  if (night > 0.05) for (let i = 0; i < 90; i++) {
    const sx = ((hash(i, 1) * 2000 - camPx * 0.05) % VW + VW) % VW, sy = hash(i, 2) * horizon * 0.8
    const tw = v.reduceMotion ? 1 : 0.5 + 0.5 * Math.sin(v.time * 2 + i)
    ctx.fillStyle = css([255, 246, 229], night * tw)
    ctx.fillRect(Math.round(sx), Math.round(sy), hash(i, 3) > 0.9 ? 2 : 1, hash(i, 3) > 0.9 ? 2 : 1)
  }
  // sun and moon travel across the sky
  const arc = (p: number) => ({ x: VW * (0.1 + 0.8 * p), y: horizon - Math.sin(p * Math.PI) * horizon * 0.75 + 6 })
  const sunP = (v.dayPhase + 1) % 1
  if (sunP < 0.5) { const s = arc(sunP * 2); disc(ctx, s.x, s.y, 7, C.fire2); disc(ctx, s.x, s.y, 5, hex('#FFF6B0')) }
  else { const m = arc(sunP * 2 - 1); disc(ctx, m.x, m.y, 5, hex('#E9E3F5')); disc(ctx, m.x + 2, m.y - 1, 4, mix(top, low, 0.3)) }

  // ---- clouds (parallax 0.15)
  for (let i = 0; i < 14; i++) {
    const span = 2600
    const cx = (((hash(i, 11) * span - camPx * 0.15 + (v.reduceMotion ? 0 : v.time * (2 + hash(i, 12) * 4))) % span) + span) % span - 120
    const cy = 10 + hash(i, 13) * horizon * 0.45
    cloud(ctx, Math.round(cx), Math.round(cy), 1 + Math.floor(hash(i, 14) * 3), mix([255, 246, 229], top, 0.25 + 0.5 * night))
  }

  // ---- parallax mountains (far, halftone) and hills
  ridge(ctx, VW, camPx * 0.3, horizon, 46, 0.006, mix(C.far, top, 0.35 + 0.3 * night), 17, true)
  ridge(ctx, VW, camPx * 0.55, horizon, 26, 0.013, mix(C.near, top, 0.2 + 0.3 * night), 31, false)

  // ---- sea water
  for (let cx = x0; cx < x1; cx++) {
    if (w.terrain[cx] !== T.SEA) continue
    const s = w.surface[cx]
    for (let r = SEA_LEVEL; r < s; r++) {
      const d = (r - SEA_LEVEL) / 14
      ctx.fillStyle = css(d < 0.15 ? C.water : d < 0.6 ? mix(C.water, C.deep, (d - 0.15) / 0.45) : mix(C.deep, C.abyss, Math.min(1, (d - 0.6) / 0.6)))
      ctx.fillRect(wx(cx), wy(r), TILE, TILE)
    }
    // light rays and bubbles
    if (hash(cx, 3) > 0.93) { ctx.fillStyle = css([255, 255, 255], 0.07); ctx.fillRect(wx(cx), wy(SEA_LEVEL), 2, (s - SEA_LEVEL) * TILE) }
  }

  // ---- ground (baked) and its live surface
  ctx.drawImage(ground, camPx, 0, VW, WORLD_PX_H, 0, oy, VW, WORLD_PX_H)
  for (let cx = x0; cx < x1; cx++) {
    const t = w.terrain[cx], s = w.surface[cx], X = wx(cx), Y = wy(s)
    if (t === T.SEA) continue
    const f = Math.min(1, w.food[cx])
    const base = t === T.BEACH ? C.beach : t === T.FOREST ? C.forest : t === T.HILLS ? C.rock : mix(hex('#B9A35A'), C.grass, f)
    ctx.fillStyle = css(base)
    ctx.fillRect(X, Y, TILE, TILE)
    if (t !== T.BEACH) {
      ctx.fillStyle = css(t === T.HILLS ? mix(C.grass, C.rock, 0.4) : mix(hex('#D8C76A'), C.grassTop, f))
      ctx.fillRect(X, Y, TILE, 1)
      if (hash(cx, 5) > 0.5) ctx.fillRect(X + Math.floor(hash(cx, 6) * 3), Y - 1, 1, 1) // grass blades
    }
    // fill gaps where the next column is lower, so cliffs look solid
    const sn = w.surface[Math.min(w.W - 1, cx + 1)], sp = w.surface[Math.max(0, cx - 1)]
    const low = Math.max(sn, sp)
    if (low > s + 1) { ctx.fillStyle = css(mix(base, C.soil, 0.6)); ctx.fillRect(X, Y + TILE, TILE, (Math.min(low, s + 3) - s - 1) * TILE) }
    // berries and plants when food is plentiful
    if (f > 0.65 && (t === T.FOREST || t === T.GRASS) && hash(cx, 8) > 0.55) {
      ctx.fillStyle = css(hash(cx, 9) > 0.5 ? hex('#FF2E88') : hex('#FFE14D'))
      ctx.fillRect(X + 1, Y - 2, 1, 1)
      ctx.fillStyle = css(C.leafDark)
      ctx.fillRect(X, Y - 1, 3, 1)
    }
  }
  // waves on top of the sea
  for (let cx = x0; cx < x1; cx++) {
    if (w.terrain[cx] !== T.SEA) continue
    const ph = v.reduceMotion ? 0 : v.time * 3
    for (let k = 0; k < TILE; k++) {
      const px = cx * TILE + k
      const up = Math.sin(px * 0.35 + ph) > 0.6 ? 1 : 0
      ctx.fillStyle = css(C.waterTop)
      ctx.fillRect(wx(cx) + k, wy(SEA_LEVEL) - up, 1, 1 + up)
      if (Math.sin(px * 0.35 + ph) > 0.92) { ctx.fillStyle = 'rgb(255,246,229)'; ctx.fillRect(wx(cx) + k, wy(SEA_LEVEL) - 1, 1, 1) }
    }
  }

  // ---- trees
  for (let cx = x0; cx < x1; cx++) {
    const h = w.trees[cx]
    if (!h) continue
    const X = wx(cx) + 1, Y = wy(w.surface[cx])
    const sway = v.reduceMotion ? 0 : Math.round(Math.sin(v.time * 1.3 + cx) * 0.6)
    ctx.fillStyle = css(C.trunk)
    ctx.fillRect(X, Y - h, 2, h)
    const pine = w.terrain[cx] === T.HILLS || hash(cx, 21) > 0.6
    const leaf = mix(C.leaf, C.leafDark, hash(cx, 22))
    if (pine) {
      for (let k = 0; k < h - 1; k++) { const half = Math.floor((h - 1 - k) / 2.2) + 1; ctx.fillStyle = css(k % 3 === 0 ? mix(leaf, C.ink, 0.25) : leaf); ctx.fillRect(X + 1 - half + sway * (k > h / 2 ? 1 : 0), Y - 2 - k, half * 2, 1) }
    } else {
      blob(ctx, X + 1 + sway, Y - h, Math.max(3, Math.floor(h / 2)), leaf)
      ctx.fillStyle = css(mix(leaf, [255, 255, 255], 0.25))
      ctx.fillRect(X + sway - 1, Y - h - 2, 2, 1)
    }
  }

  // ---- fields, homes and fires
  for (const band of w.bands) {
    if (!band.alive) continue
    for (const f of band.fields) {
      const cx = Math.floor(f.x)
      for (let dx = -1; dx <= 1; dx++) {
        const c2 = cx + dx
        if (c2 < x0 || c2 >= x1) continue
        const X = wx(c2), Y = wy(w.surface[c2])
        ctx.fillStyle = css(C.soil2); ctx.fillRect(X, Y, TILE, 2)
        const ripe = Math.min(1, w.food[c2] / 1.4)
        ctx.fillStyle = css(mix(hex('#6EDB4B'), hex('#FFD34D'), ripe))
        for (let k = 0; k < TILE; k += 2) ctx.fillRect(X + k, Y - 2 - (hash(c2, k) > 0.5 ? 1 : 0), 1, 3)
      }
    }
    for (const h of band.homes) {
      const cx = Math.floor(h.x)
      if (cx < x0 - 3 || cx >= x1 + 3) continue
      const col = hsl(strHash(h.family), 0.75, 0.6)
      const X = wx(h.x), Y = wy(w.surface[cx])
      if (band.settled) hut(ctx, X, Y, col)
      else tent(ctx, X, Y, col)
    }
    if (w.era >= 2) {
      const cx = Math.floor(band.cx)
      if (cx >= x0 - 2 && cx < x1 + 2) {
        const X = wx(band.cx), Y = wy(w.surface[cx])
        const fl = v.reduceMotion ? 0 : Math.floor(v.time * 8) % 2
        ctx.fillStyle = css(C.trunk); ctx.fillRect(X - 2, Y - 1, 5, 1)
        ctx.fillStyle = css(C.fire); ctx.fillRect(X - 1, Y - 3 - fl, 3, 2 + fl)
        ctx.fillStyle = css(C.fire2); ctx.fillRect(X, Y - 3 - fl, 1, 2)
        if (night > 0.1) { ctx.fillStyle = css(C.fire, 0.18 * night); ctx.fillRect(X - 10, Y - 10, 21, 11); ctx.fillStyle = css(C.fire2, 0.12 * night); ctx.fillRect(X - 5, Y - 6, 11, 6) }
        pixelText(ctx, band.name, X, Y - 24, band.settled ? '#FFE14D' : '#FFF6E5')
      }
    }
  }

  // ---- living things
  let sel: { x: number; y: number; b: Being } | null = null
  for (const b of w.beings) {
    if (!b.alive) continue
    if (b.x < x0 - 1 || b.x > x1 + 1) continue
    const X = wx(b.x), st = stageOf(w, b)
    const moving = Math.abs(b.tx - b.x) > 0.05
    const step = v.reduceMotion || !moving ? 0 : Math.floor(v.time * 6 + b.id) % 2
    if (b.kind === 'cell') {
      const Y = wy(b.y)
      const col = CELL[b.species % CELL.length]
      const r = st === 'baby' ? 1 : 2
      ctx.fillStyle = css(col, 0.35); ctx.fillRect(X - r, Y - r, r * 2 + 1, r * 2 + 1)
      ctx.fillStyle = css(col); ctx.fillRect(X - r + 1, Y - r + 1, r * 2 - 1, r * 2 - 1)
      if (b.id === v.selected) sel = { x: X, y: Y - 3, b }
      continue
    }
    const Y = wy(w.surface[Math.floor(b.x)])
    const face = b.tx < b.x ? -1 : 1
    if (b.kind === 'animal') {
      animal(ctx, X, Y, HERD[b.species % HERD.length], st, step, face)
      if (b.id === v.selected) sel = { x: X, y: Y - 7, b }
    } else {
      person(ctx, X, Y, b, st, step, face)
      if (b.id === v.selected) sel = { x: X, y: Y - (st === 'baby' ? 4 : st === 'child' ? 8 : 11), b }
    }
  }

  // ---- night tint over the land
  if (night > 0.02) { ctx.fillStyle = css(hex('#1A0F40'), 0.42 * night); ctx.fillRect(0, horizon - 60, VW, VH) }

  // ---- selection marker and name
  if (sel) {
    const bob = v.reduceMotion ? 0 : Math.floor(v.time * 3) % 2
    ctx.fillStyle = '#FFE14D'
    ctx.fillRect(sel.x - 2, sel.y - 5 - bob, 5, 1); ctx.fillRect(sel.x - 1, sel.y - 4 - bob, 3, 1); ctx.fillRect(sel.x, sel.y - 3 - bob, 1, 1)
    if (sel.b.kind === 'human') {
      pixelText(ctx, sel.b.name, sel.x, sel.y - 12 - bob, '#FFF6E5')
    }
  }
  return { oy }
}

// ------------------------------------------------------------------ sprite helpers
function disc(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, c: RGB) {
  ctx.fillStyle = css(c)
  for (let dy = -r; dy <= r; dy++) { const half = Math.round(Math.sqrt(r * r - dy * dy)); ctx.fillRect(Math.round(x - half), Math.round(y + dy), half * 2 + 1, 1) }
}
function blob(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, c: RGB) {
  disc(ctx, x, y, r, mix(c, C.ink, 0.3))
  disc(ctx, x - 0.5, y - 0.5, r - 1, c)
}
function cloud(ctx: CanvasRenderingContext2D, x: number, y: number, size: number, c: RGB) {
  ctx.fillStyle = css(c)
  const w = 14 * size, h = 4 * size
  ctx.fillRect(x, y, w, h)
  ctx.fillRect(x + 3 * size, y - 2 * size, 5 * size, 2 * size)
  ctx.fillRect(x + 7 * size, y - 3 * size, 4 * size, 3 * size)
  ctx.fillStyle = css(mix(c, C.ink, 0.12))
  ctx.fillRect(x, y + h - 1, w, 1)
}
function ridge(ctx: CanvasRenderingContext2D, VW: number, off: number, base: number, amp: number, freq: number, c: RGB, salt: number, halftone: boolean) {
  for (let x = 0; x < VW; x++) {
    const u = (x + off) * freq
    const n = Math.sin(u + salt) * 0.5 + Math.sin(u * 2.3 + salt * 2) * 0.3 + Math.sin(u * 5.1 + salt) * 0.2
    const h = Math.round(amp * (0.55 + 0.45 * n))
    ctx.fillStyle = css(c)
    ctx.fillRect(x, base - h, 1, h)
    if (halftone) {
      ctx.fillStyle = css(mix(c, [255, 255, 255], 0.25))
      for (let y = base - h + 2; y < base; y += 3) if ((x + Math.floor(off) + y) % 3 === 0) ctx.fillRect(x, y, 1, 1)
      if (h > amp * 0.85) { ctx.fillStyle = 'rgb(255,246,229)'; ctx.fillRect(x, base - h, 1, 2) } // snowy peaks
    }
  }
}
function tent(ctx: CanvasRenderingContext2D, X: number, Y: number, c: RGB) {
  for (let k = 0; k < 6; k++) { ctx.fillStyle = css(k === 0 ? mix(c, C.ink, 0.4) : c); ctx.fillRect(X - k, Y - 6 + k, k * 2 + 1, 1) }
  ctx.fillStyle = css(C.ink); ctx.fillRect(X, Y - 3, 1, 3)
  ctx.fillStyle = css(C.trunk); ctx.fillRect(X, Y - 8, 1, 2)
}
function hut(ctx: CanvasRenderingContext2D, X: number, Y: number, c: RGB) {
  ctx.fillStyle = css(hex('#D9B26A')); ctx.fillRect(X - 4, Y - 6, 9, 6)
  ctx.fillStyle = css(hex('#A9813F')); ctx.fillRect(X - 4, Y - 1, 9, 1)
  ctx.fillStyle = css(C.ink); ctx.fillRect(X, Y - 4, 2, 4)
  ctx.fillStyle = css(hex('#FFE14D'), 0.9); ctx.fillRect(X - 3, Y - 5, 2, 2)
  for (let k = 0; k < 5; k++) { ctx.fillStyle = css(k === 4 ? mix(c, C.ink, 0.35) : c); ctx.fillRect(X - 1 - k, Y - 11 + k, 3 + 2 * k, 1) }
  ctx.fillStyle = css(c); ctx.fillRect(X - 6, Y - 7, 13, 1)
}
function animal(ctx: CanvasRenderingContext2D, X: number, Y: number, c: RGB, st: string, step: number, face: number) {
  const s = st === 'baby' ? 0.6 : 1
  const bw = Math.round(6 * s), bh = Math.round(3 * s) + 1
  const x0 = X - (bw >> 1), top = Y - 2 - bh
  const col = st === 'elder' ? mix(c, hex('#9A9A9A'), 0.45) : c
  ctx.fillStyle = css(mix(col, C.ink, 0.45))
  ctx.fillRect(x0 + (step ? 0 : 1), Y - 2, 1, 2); ctx.fillRect(x0 + bw - (step ? 1 : 2), Y - 2, 1, 2)
  ctx.fillStyle = css(col)
  ctx.fillRect(x0, top, bw, bh)
  const hx = face > 0 ? x0 + bw : x0 - 2
  ctx.fillRect(hx, top - 1, 2, 2)
  ctx.fillStyle = css(C.ink); ctx.fillRect(face > 0 ? hx + 1 : hx, top - 1, 1, 1)
  ctx.fillStyle = css(mix(col, [255, 255, 255], 0.35)); ctx.fillRect(x0 + 1, top, bw - 2, 1)
}
function person(ctx: CanvasRenderingContext2D, X: number, Y: number, b: Being, st: string, step: number, face: number) {
  const fh = strHash(b.family)
  const skin = SKIN[Math.floor(fh * SKIN.length)]
  const hair = st === 'elder' ? hex('#D9D4E8') : HAIR[Math.floor(hash(b.id) * HAIR.length)]
  const cloth = hsl(fh, 0.8, b.sex === 'f' ? 0.62 : 0.5)
  if (st === 'baby') {
    ctx.fillStyle = css(hex('#FFF6E5')); ctx.fillRect(X - 1, Y - 2, 3, 2)
    ctx.fillStyle = css(skin); ctx.fillRect(X, Y - 3, 2, 2)
    return
  }
  const tall = st === 'child' ? 6 : 9
  const legs = st === 'child' ? 2 : 3
  const top = Y - tall
  // legs
  ctx.fillStyle = css(mix(cloth, C.ink, 0.55))
  if (step) { ctx.fillRect(X - 1, Y - legs, 1, legs); ctx.fillRect(X + 1, Y - legs, 1, legs - 1) }
  else { ctx.fillRect(X - 1, Y - legs, 1, legs - 1); ctx.fillRect(X + 1, Y - legs, 1, legs) }
  // body
  ctx.fillStyle = css(cloth)
  ctx.fillRect(X - 1, top + 3, 3, tall - 3 - legs + (b.sex === 'f' ? 1 : 0))
  // head
  ctx.fillStyle = css(skin); ctx.fillRect(X - 1, top, 3, 3)
  ctx.fillStyle = css(hair); ctx.fillRect(X - 1, top, 3, 1)
  if (b.sex === 'f' && st !== 'child') ctx.fillRect(face > 0 ? X - 1 : X + 1, top + 1, 1, 2)
  ctx.fillStyle = css(C.ink); ctx.fillRect(face > 0 ? X + 1 : X - 1, top + 1, 1, 1)
  // tools by job
  if (b.job === 'farmer') { ctx.fillStyle = css(C.trunk); ctx.fillRect(X + 2 * face, top + 1, 1, 6) }
  else if (b.job === 'hunter') { ctx.fillStyle = css(hex('#C9C2E0')); ctx.fillRect(X + 2 * face, top - 1, 1, 7) }
  else if (st === 'elder') { ctx.fillStyle = css(C.trunk); ctx.fillRect(X + 2 * face, top + 3, 1, tall - 3) }
}

export const eraName = (w: World) => ERAS[w.era].name
