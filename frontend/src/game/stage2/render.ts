/** Stage 2 rendering: the planet as a pixel map and a turning globe, and a species' view of its world. */
import { hash01 } from '../core/rng'
import { B, MH, MW, NT, latOf } from './planet'
import { creatureSprite } from './sprite'
import { alive, decode, speciesById, tiles, type PSpecies, type S2 } from './world'

export const TILE_PX = 5
type RGB = [number, number, number]
const css = (c: RGB, a = 1) => `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a})`
const mix = (a: RGB, b: RGB, t: number): RGB => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]
const hex = (h: string): RGB => { const n = parseInt(h.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255] }

const BIOME_RGB: RGB[] = ['#2D5F9E', '#4C9BD6', '#DCEAF2', '#9A8E7E', '#F3F6F8', '#B8B49A', '#3E7A55', '#B9C46A', '#4E9A4A', '#2F7D3A', '#E3C98A', '#857A6C'].map(hex)
const BARREN: RGB = hex('#A39684')

/** colour of one tile; land is bare rock until plants live there */
export function tileColour(s: S2, i: number, plantCover: Float32Array): RGB {
  const t = tiles(s)
  const b = t.biome[i]
  let c = BIOME_RGB[b]
  if (t.land[i] && b !== B.ICE && b !== B.MOUNTAIN) c = mix(BARREN, c, Math.min(1, plantCover[i] * 1.6))
  if (!t.land[i] && b !== B.SEAICE) c = mix(c, hex('#1F3A66'), Math.max(0, Math.min(0.5, (t.elev[i] - s.climate.sea) * -0.6)))
  return c
}

export function plantCover(s: S2): Float32Array {
  const cover = new Float32Array(NT)
  for (const sp of alive(s)) if (sp.t.diet === 0 && sp.t.realm >= 2) { const d = decode(sp.pop); for (let i = 0; i < NT; i++) cover[i] += d[i] }
  return cover
}

export interface MapView { overlay: 'none' | 'mine' | 'species'; species: number | null; hover: number | null; time: number; target: boolean }

/** the flat map: MW x MH tiles, TILE_PX pixels each */
export function drawMap(ctx: CanvasRenderingContext2D, s: S2, v: MapView) {
  const t = tiles(s)
  const cover = plantCover(s)
  ctx.imageSmoothingEnabled = false
  for (let i = 0; i < NT; i++) {
    const x = (i % MW) * TILE_PX, y = Math.floor(i / MW) * TILE_PX
    const c = tileColour(s, i, cover)
    ctx.fillStyle = css(c)
    ctx.fillRect(x, y, TILE_PX, TILE_PX)
    // texture: a lighter pixel for shallow water and forests, snow on mountains
    if (t.biome[i] === B.SHALLOW && hash01(i, 1) > 0.5) { ctx.fillStyle = css(mix(c, [255, 255, 255], 0.25)); ctx.fillRect(x + 1, y + 2, 2, 1) }
    if ((t.biome[i] === B.FOREST || t.biome[i] === B.JUNGLE || t.biome[i] === B.TAIGA) && cover[i] > 0.2) { ctx.fillStyle = css(mix(c, [0, 0, 0], 0.25)); ctx.fillRect(x + 1, y + 1, 1, 2); ctx.fillRect(x + 3, y + 2, 1, 2) }
    if (t.biome[i] === B.MOUNTAIN) { ctx.fillStyle = 'rgb(243,246,248)'; ctx.fillRect(x + 2, y + 1, 1, 1) }
    // coastline
    if (t.land[i]) {
      ctx.fillStyle = 'rgba(30,27,22,0.55)'
      const xx = i % MW, yy = Math.floor(i / MW)
      if (yy > 0 && !t.land[i - MW]) ctx.fillRect(x, y, TILE_PX, 1)
      if (yy < MH - 1 && !t.land[i + MW]) ctx.fillRect(x, y + TILE_PX - 1, TILE_PX, 1)
      if (!t.land[yy * MW + ((xx - 1 + MW) % MW)]) ctx.fillRect(x, y, 1, TILE_PX)
      if (!t.land[yy * MW + ((xx + 1) % MW)]) ctx.fillRect(x + TILE_PX - 1, y, 1, TILE_PX)
    }
  }
  // where life lives: dots sized by density
  const show: PSpecies[] = v.overlay === 'mine' ? alive(s).filter((x) => x.clade === s.clade) : v.overlay === 'species' && v.species !== null ? [speciesById(s, v.species)].filter((x): x is PSpecies => !!x && x.extinct === null) : []
  if (show.length) {
    const sum = new Float32Array(NT)
    for (const sp of show) { const d = decode(sp.pop); for (let i = 0; i < NT; i++) sum[i] = Math.max(sum[i], d[i]) }
    ctx.fillStyle = v.overlay === 'mine' ? '#FF5A1F' : '#1E1B16'
    for (let i = 0; i < NT; i++) {
      if (sum[i] < 0.04) continue
      const x = (i % MW) * TILE_PX, y = Math.floor(i / MW) * TILE_PX
      const n = sum[i] > 0.5 ? 3 : sum[i] > 0.2 ? 2 : 1
      ctx.fillRect(x + 1, y + 1, n, n)
    }
  }
  // active catastrophes
  for (const e of s.events) {
    if (s.epoch < e.start - 1 || s.epoch >= e.end) continue
    const cx = e.x * TILE_PX + 2, cy = e.y * TILE_PX + 2
    if (e.kind === 'asteroid') { ctx.strokeStyle = '#D6336C'; ctx.lineWidth = 1; ctx.strokeRect(cx - 17, cy - 17, 35, 35); ctx.fillStyle = 'rgba(30,27,22,0.25)'; ctx.fillRect(0, 0, MW * TILE_PX, MH * TILE_PX) }
    if (e.kind === 'volcanism') { ctx.fillStyle = Math.floor(v.time * 4) % 2 ? '#FF5A1F' : '#F2B705'; ctx.fillRect(cx - 2, cy - 2, 5, 5) }
  }
  if (v.hover !== null) { const x = (v.hover % MW) * TILE_PX, y = Math.floor(v.hover / MW) * TILE_PX; ctx.strokeStyle = v.target ? '#D6336C' : '#1E1B16'; ctx.lineWidth = 1; ctx.strokeRect(x - 0.5, y - 0.5, TILE_PX + 1, TILE_PX + 1) }
}

/** an orthographic pixel globe, turning slowly */
export function drawGlobe(ctx: CanvasRenderingContext2D, s: S2, time: number, still: boolean) {
  const S = ctx.canvas.width, R = S / 2 - 1
  const cover = plantCover(s)
  const cols: RGB[] = Array.from({ length: NT }, (_, i) => tileColour(s, i, cover))
  const img = ctx.createImageData(S, S)
  const lon0 = still ? 0 : time * 0.15
  const tilt = 0.35
  for (let py = 0; py < S; py++) for (let px = 0; px < S; px++) {
    const x = (px - S / 2 + 0.5) / R, y = (py - S / 2 + 0.5) / R
    const r2 = x * x + y * y
    if (r2 > 1) continue
    const z = Math.sqrt(1 - r2)
    // tilt the globe toward the viewer
    const y2 = y * Math.cos(tilt) - z * Math.sin(tilt), z2 = y * Math.sin(tilt) + z * Math.cos(tilt)
    const lat = Math.asin(Math.max(-1, Math.min(1, -y2))), lon = Math.atan2(x, z2) + lon0
    const tx = Math.floor(((lon / (Math.PI * 2)) % 1 + 1) % 1 * MW), ty = Math.min(MH - 1, Math.floor((0.5 - lat / Math.PI) * MH))
    const c = cols[ty * MW + tx]
    const light = 0.55 + 0.45 * Math.max(0, x * -0.5 + -y * 0.4 + z * 0.75)
    const k = (py * S + px) * 4
    img.data[k] = c[0] * light; img.data[k + 1] = c[1] * light; img.data[k + 2] = c[2] * light; img.data[k + 3] = 255
  }
  ctx.putImageData(img, 0, 0)
  // a thin atmosphere ring
  ctx.strokeStyle = 'rgba(159,224,230,0.8)'
  ctx.lineWidth = 1
  ctx.beginPath(); ctx.arc(S / 2, S / 2, R, 0, Math.PI * 2); ctx.stroke()
}

/** the tile where a species is most common */
export function homeTile(sp: PSpecies): number {
  const d = decode(sp.pop)
  let best = 0, bv = -1
  for (let i = 0; i < NT; i++) if (d[i] > bv) { bv = d[i]; best = i }
  return best
}

/**
 * A side-on scene of the species' home, seen through its senses:
 * blind species sense only what is near, simple eyes see in grey, colour
 * vision sees colour. Returns a short description of what it perceives.
 */
export function drawSenses(ctx: CanvasRenderingContext2D, s: S2, sp: PSpecies, time: number, still: boolean): string[] {
  const W = ctx.canvas.width, H = ctx.canvas.height
  const t = tiles(s)
  const i = homeTile(sp)
  const land = t.land[i] === 1
  const b = t.biome[i]
  ctx.imageSmoothingEnabled = false
  // backdrop
  if (!land) {
    for (let y = 0; y < H; y++) { ctx.fillStyle = css(mix(hex('#7FC3E0'), hex('#1F3A66'), y / H)); ctx.fillRect(0, y, W, 1) }
    ctx.fillStyle = 'rgba(255,250,240,0.12)'
    for (let k = 0; k < 6; k++) ctx.fillRect(((k * 37 + (still ? 0 : time * 6)) % (W + 20)) - 10, 0, 3, H * 0.7)
    ctx.fillStyle = css(hex('#D9B26A')); ctx.fillRect(0, H - 8, W, 8)
  } else {
    const sky = t.temp[i] < 0 ? hex('#DCEAF2') : hex('#BFE3F2')
    for (let y = 0; y < H * 0.7; y++) { ctx.fillStyle = css(mix(sky, hex('#F3ECDD'), y / H)); ctx.fillRect(0, y, W, 1) }
    ctx.fillStyle = css(hex('#9DB4CF')); for (let x = 0; x < W; x++) { const h = 14 + 8 * Math.sin(x * 0.05 + i) + 5 * Math.sin(x * 0.13); ctx.fillRect(x, H * 0.7 - h, 1, h) }
    const ground = b === B.DESERT ? hex('#E3C98A') : b === B.ICE || b === B.TUNDRA ? hex('#E8EEF0') : hex('#7DAF5A')
    ctx.fillStyle = css(plantCover(s)[i] > 0.1 ? ground : hex('#A39684')); ctx.fillRect(0, H * 0.7, W, H * 0.3)
  }
  // who lives here: plants behind, animals in front, scaled by body size
  const here = alive(s).map((x) => ({ x, d: decode(x.pop)[i] })).filter((o) => o.d > 0.05).sort((a, c) => (a.x.t.diet === 0 ? -1 : 0) - (c.x.t.diet === 0 ? -1 : 0) || a.x.t.size - c.x.t.size)
  const lines: string[] = []
  let n = 0
  for (const { x, d } of here.slice(0, 10)) {
    const spr = creatureSprite(x.t, x.hue, x.id, still ? 0 : Math.floor(time * 3 + x.id) % 2)
    const count = x.t.diet === 0 ? 4 : Math.max(1, Math.round(d * 3))
    for (let k = 0; k < count; k++) {
      const px = Math.floor(hash01(x.id, k, i) * (W - spr.w)) + (x.t.diet === 0 ? 0 : Math.round(Math.sin(time * 0.6 + k + x.id) * (still ? 0 : 6)))
      const groundY = land ? H * 0.7 + 6 + (k % 3) * 4 : H - 6
      const py = !land && x.t.realm === 0 && x.t.diet !== 0 ? Math.floor(H * 0.25 + hash01(x.id, k) * H * 0.45) : Math.floor(groundY - spr.h)
      ctx.drawImage(spr.canvas, px, py)
      if (x.id === sp.id && k === 0) { ctx.fillStyle = '#FF5A1F'; ctx.fillRect(px + spr.w / 2 - 1, py - 4, 3, 2) }
    }
    n++
  }
  // senses filter the scene
  const eyes = sp.t.eyes
  if (eyes === 0) {
    // without eyes only touch and smell: everything beyond a short reach fades to dark
    const g = ctx.createRadialGradient(W / 2, H * 0.6, 8, W / 2, H * 0.6, W * 0.45)
    g.addColorStop(0, 'rgba(16,26,38,0)'); g.addColorStop(1, 'rgba(16,26,38,0.92)')
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H)
    lines.push('No eyes: the world is touch, taste and the press of water.')
  } else if (eyes === 1) lines.push('Simple eyes: light, dark and movement, without colour.')
  else if (eyes === 2) lines.push('Colour vision: food stands out from the background.')
  else lines.push('Keen eyes: sharp detail, far into the distance.')
  const hunters = here.filter((o) => o.x.t.diet === 3 && o.x.id !== sp.id && o.x.t.size + 1 >= sp.t.size)
  const preys = here.filter((o) => sp.t.diet >= 2 && o.x.t.diet > 0 && o.x.t.diet < 3 && o.x.id !== sp.id && o.x.t.size <= sp.t.size)
  if (hunters.length) lines.push(sp.t.hearing ? `You hear a hunter close by: the ${hunters[0].x.name}.` : 'Something large moves nearby. You cannot tell what.')
  if (preys.length) lines.push(`Food moves within reach: the ${preys[0].x.name}.`)
  const kin = here.filter((o) => o.x.clade === sp.clade && o.x.id !== sp.id)
  if (kin.length) lines.push(`Relatives share this place: the ${kin[0].x.name}.`)
  lines.push(`${land ? 'Air' : 'Water'} at ${Math.round(t.temp[i])}°. ${n} kinds of life share this place.`)
  return lines
}

export const greyscale = (s: S2) => !s.unlocked.includes('colour')
export { latOf }
