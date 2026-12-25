/**
 * Stage 1 renderer: a low-resolution canvas (one canvas pixel = one art pixel,
 * scaled up with nearest-neighbour by CSS). Water is shaded by light and
 * temperature, vents bubble, toxic seeps fizz, and everything beyond the
 * player's senses is hidden in fog. Colour is withheld by the page (a CSS
 * filter) until colour vision evolves.
 */
import { hash01 } from '../core/rng'
import { organismSprite } from './sprite'
import { H, W, envAt, isKin, player, st, type S1 } from './world'
import { canEat } from './traits'

export interface View { cx: number; cy: number; zoom: number; time: number; reduceMotion: boolean; selected: number | null; showThreats: boolean }

type RGB = [number, number, number]
const mix = (a: RGB, b: RGB, t: number): RGB => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]
const css = (c: RGB, a = 1) => `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a})`
const WATER: RGB = [150, 205, 200], DEEP: RGB = [28, 58, 82], SUNLIT: RGB = [205, 236, 214], HOT: RGB = [222, 150, 96], ICE: RGB = [214, 234, 246], TOXIC: RGB = [150, 168, 92]
const ROCK: RGB = [58, 50, 44]

export function visionRadius(s: S1): number {
  const p = player(s)
  if (!p) return 160
  const sx = st(p.g)
  const env = envAt(s, p.x, p.y)
  const dark = env.light < 0.25 && p.g.t.eyes < 3 && p.g.t.glow === 0
  return Math.max(40, sx.sense * (dark ? 0.6 : 1) + 20)
}

export function draw(ctx: CanvasRenderingContext2D, s: S1, v: View) {
  const VW = ctx.canvas.width, VH = ctx.canvas.height
  ctx.imageSmoothingEnabled = false
  const x0 = v.cx - VW / 2, y0 = v.cy - VH / 2
  const sxp = (x: number) => Math.round(x - x0), syp = (y: number) => Math.round(y - y0)

  // ---- water, shaded in 6 px blocks with a two-tone dither
  const B = 6
  for (let by = Math.floor(y0 / B) * B; by < y0 + VH; by += B) for (let bx = Math.floor(x0 / B) * B; bx < x0 + VW; bx += B) {
    if (bx < -B || by < -B || bx > W || by > H) { ctx.fillStyle = css(ROCK); ctx.fillRect(sxp(bx), syp(by), B, B); continue }
    const e = envAt(s, bx + B / 2, by + B / 2)
    let c = mix(DEEP, WATER, Math.min(1, e.light / 0.9))
    if (e.light > 0.9) c = mix(c, SUNLIT, Math.min(1, (e.light - 0.9) / 0.5))
    const dt = e.temp - 20
    if (dt > 4) c = mix(c, HOT, Math.min(0.75, (dt - 4) / 40))
    else if (dt < -4) c = mix(c, ICE, Math.min(0.8, (-dt - 4) / 26))
    if (e.toxic > 0) c = mix(c, TOXIC, Math.min(0.7, e.toxic))
    const d = hash01(bx, by) < 0.5 ? 0.96 : 1.02
    ctx.fillStyle = css([c[0] * d, c[1] * d, c[2] * d])
    ctx.fillRect(sxp(bx), syp(by), B, B)
  }
  // world edge: rock wall
  ctx.fillStyle = css(ROCK)
  if (x0 < 0) ctx.fillRect(0, 0, sxp(0), VH)
  if (y0 < 0) ctx.fillRect(0, 0, VW, syp(0))
  if (x0 + VW > W) ctx.fillRect(sxp(W), 0, VW, VH)
  if (y0 + VH > H) ctx.fillRect(0, syp(H), VW, VH)

  // ---- zone details
  const tt = v.reduceMotion ? 0 : v.time
  for (const z of s.zones) {
    if (z.x + z.r < x0 || z.x - z.r > x0 + VW || z.y + z.r < y0 || z.y - z.r > y0 + VH) continue
    if (z.kind === 'vent') {
      ctx.fillStyle = css(ROCK)
      for (let k = 0; k < 7; k++) { const a = (k / 7) * 6.283; ctx.fillRect(sxp(z.x + Math.cos(a) * 5) - 2, syp(z.y + Math.sin(a) * 5) - 2, 4, 4) }
      ctx.fillStyle = 'rgb(255,160,70)'; ctx.fillRect(sxp(z.x) - 1, syp(z.y) - 1, 3, 3)
      for (let k = 0; k < 10; k++) { // rising bubbles
        const ph = (tt * 0.6 + hash01(k, z.x | 0)) % 1
        ctx.fillStyle = 'rgba(255,250,240,0.7)'
        ctx.fillRect(sxp(z.x + (hash01(k, 3) - 0.5) * 20 + Math.sin(ph * 6 + k) * 2), syp(z.y - ph * 40), 1, 1)
      }
    } else if (z.kind === 'toxic') {
      for (let k = 0; k < 14; k++) {
        const ph = (tt * 0.25 + hash01(k, z.y | 0)) % 1
        const a = hash01(k, 9) * 6.283, d = hash01(k, 11) * z.r * s.climate.toxic
        ctx.fillStyle = `rgba(142,68,173,${0.6 * (1 - ph)})`
        ctx.fillRect(sxp(z.x + Math.cos(a) * d), syp(z.y + Math.sin(a) * d - ph * 8), 2, 2)
      }
    } else if (z.kind === 'sun') {
      ctx.fillStyle = 'rgba(255,250,220,0.12)'
      for (let k = -4; k <= 4; k++) { const ox = k * 22 + ((tt * 4) % 22); ctx.fillRect(sxp(z.x + ox), syp(z.y - z.r * 0.8), 3, Math.round(z.r * 1.6)) }
    }
  }
  // drifting specks (marine snow) for a sense of depth
  ctx.fillStyle = 'rgba(255,250,240,0.35)'
  for (let k = 0; k < 60; k++) {
    const px = ((hash01(k, 1) * VW * 1.3 - (v.cx * 0.3) % VW + tt * 3 * hash01(k, 2)) % VW + VW) % VW
    const py = ((hash01(k, 3) * VH * 1.3 - (v.cy * 0.3) % VH + tt * 5) % VH + VH) % VH
    ctx.fillRect(px | 0, py | 0, 1, 1)
  }

  // ---- food
  for (const f of s.food) {
    if (f.x < x0 - 2 || f.x > x0 + VW + 2 || f.y < y0 - 2 || f.y > y0 + VH + 2) continue
    const X = sxp(f.x), Y = syp(f.y)
    if (f.k === 0) { ctx.fillStyle = 'rgb(76,154,42)'; ctx.fillRect(X, Y, 2, 2); ctx.fillStyle = 'rgb(181,224,106)'; ctx.fillRect(X, Y, 1, 1) }
    else if (f.k === 1) { ctx.fillStyle = 'rgb(242,183,5)'; ctx.fillRect(X, Y, 1, 1); ctx.fillStyle = 'rgb(230,126,34)'; ctx.fillRect(X + 1, Y + 1, 1, 1) }
    else { ctx.fillStyle = 'rgb(138,106,79)'; ctx.fillRect(X, Y, 2, 2) }
  }

  // ---- organisms
  const me = player(s)
  const frameOf = (id: number) => (v.reduceMotion ? 0 : Math.floor(tt * 6 + id) % 2)
  for (const o of s.orgs) {
    const sx = st(o.g)
    if (o.x < x0 - 40 || o.x > x0 + VW + 40 || o.y < y0 - 40 || o.y > y0 + VH + 40) continue
    const spr = organismSprite(o.g, frameOf(o.id))
    ctx.save()
    ctx.translate(sxp(o.x), syp(o.y))
    ctx.rotate(Math.round(o.dir / (Math.PI / 8)) * (Math.PI / 8)) // 16 directions keep pixels tidy
    ctx.drawImage(spr.canvas, -Math.round(spr.ox), -Math.round(spr.oy))
    ctx.restore()
    if (o !== me && isKin(s, o)) { ctx.fillStyle = 'rgba(255,90,31,0.85)'; ctx.fillRect(sxp(o.x), syp(o.y - sx.radius - 4), 1, 1) }
    if (o.id === v.selected && o !== me) bracket(ctx, sxp(o.x), syp(o.y), sx.radius + 4, '#138A83')
  }

  // ---- fog beyond the senses
  if (me) {
    const vr = visionRadius(s)
    const px = sxp(me.x), py = syp(me.y)
    const fc = fogCanvas(VW, VH), f = fc.getContext('2d')!
    f.globalCompositeOperation = 'source-over'
    f.globalAlpha = 1
    f.clearRect(0, 0, VW, VH)
    f.fillStyle = 'rgba(16,26,38,0.82)'
    f.fillRect(0, 0, VW, VH)
    f.globalCompositeOperation = 'destination-out'
    for (const [rad, a] of [[vr, 0.4], [vr * 0.92, 0.6], [vr * 0.84, 1]] as const) { f.globalAlpha = a; pixelDisc(f, px, py, rad) }
    ctx.drawImage(fc, 0, 0)
    // the player
    const sx = st(me.g)
    const bob = v.reduceMotion ? 0 : Math.floor(tt * 3) % 2
    ctx.fillStyle = '#FF5A1F'
    const yy = syp(me.y - sx.radius - 7 - bob), xx = sxp(me.x)
    ctx.fillRect(xx - 2, yy, 5, 1); ctx.fillRect(xx - 1, yy + 1, 3, 1); ctx.fillRect(xx, yy + 2, 1, 1)
    if (s.player.rally) {
      const rr = 20 + ((tt * 30) % 40)
      ctx.strokeStyle = 'rgba(224,96,126,0.6)'; ctx.lineWidth = 1
      ctx.strokeRect(xx - rr, syp(me.y) - rr, rr * 2, rr * 2)
    }
    // danger sense: arrows to predators just beyond the view
    if (v.showThreats) {
      for (const o of s.orgs) {
        if (o === me || o.sp === me.sp) continue
        const d = Math.hypot(o.x - me.x, o.y - me.y)
        if (d < vr * 0.8 || d > vr * 2.2 || !canEat(o.g, st(o.g), me.g, sx)) continue
        const a = Math.atan2(o.y - me.y, o.x - me.x)
        const ax = px + Math.cos(a) * (vr - 8), ay = py + Math.sin(a) * (vr - 8)
        ctx.fillStyle = '#D6336C'
        for (let k = 0; k < 4; k++) ctx.fillRect(Math.round(ax - Math.cos(a) * k * 1.5), Math.round(ay - Math.sin(a) * k * 1.5), 3 - Math.floor(k / 2), 3 - Math.floor(k / 2))
      }
    }
  }

  // ---- disaster atmosphere
  const d = s.disaster
  if (d && s.tick >= d.start && s.tick < d.end) {
    const k = Math.min(1, (s.tick - d.start) / 150, (d.end - s.tick) / 150)
    const tint: Record<string, [RGB, number]> = { heat: [[255, 120, 60], 0.18], ice: [[220, 240, 255], 0.28], toxic: [[120, 160, 60], 0.18], drought: [[200, 170, 110], 0.15], dark: [[20, 20, 30], 0.45], meteor: [[30, 20, 20], 0.4] }
    const [c, a] = tint[d.kind] ?? [[0, 0, 0], 0]
    ctx.fillStyle = css(c, a * k)
    ctx.fillRect(0, 0, VW, VH)
    if (d.kind === 'ice') { ctx.fillStyle = css([255, 255, 255], 0.6 * k); for (let i = 0; i < 80; i++) ctx.fillRect(Math.floor(hash01(i, 5) * VW), Math.floor(hash01(i, 6) * VH), 1, 1) }
    if (d.kind === 'meteor' && s.tick - d.start < 60) { ctx.fillStyle = css([255, 240, 200], 0.9 * (1 - (s.tick - d.start) / 60)); ctx.fillRect(0, 0, VW, VH) }
    if (d.kind === 'meteor') { ctx.fillStyle = css(ROCK, 0.5); const cr = 18; ctx.fillRect(sxp(d.x) - cr, syp(d.y) - 2, cr * 2, 4); ctx.fillRect(sxp(d.x) - 2, syp(d.y) - cr, 4, cr * 2) }
  }
}

let fogC: HTMLCanvasElement | null = null
function fogCanvas(w: number, h: number) {
  if (!fogC) fogC = document.createElement('canvas')
  if (fogC.width !== w || fogC.height !== h) { fogC.width = w; fogC.height = h }
  return fogC
}
function pixelDisc(ctx: CanvasRenderingContext2D, x: number, y: number, r: number) {
  for (let dy = -Math.ceil(r); dy <= r; dy++) { const w = Math.floor(Math.sqrt(Math.max(0, r * r - dy * dy))); ctx.fillRect(Math.round(x - w), Math.round(y + dy), w * 2 + 1, 1) }
}

function bracket(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, col: string) {
  ctx.fillStyle = col
  for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
    ctx.fillRect(x + sx * r - (sx > 0 ? 1 : 0), y + sy * r - (sy > 0 ? 1 : 0), -sx * 3, 1)
    ctx.fillRect(x + sx * r - (sx > 0 ? 1 : 0), y + sy * r - (sy > 0 ? 1 : 0), 1, -sy * 3)
  }
}

/** the whole world in a small box: zones, kin and the player */
export function drawMinimap(ctx: CanvasRenderingContext2D, s: S1, view: { cx: number; cy: number; w: number; h: number }) {
  const MW = ctx.canvas.width, MH = ctx.canvas.height, k = MW / W
  ctx.fillStyle = '#5E8C8A'; ctx.fillRect(0, 0, MW, MH)
  const col: Record<string, string> = { sun: '#CFE8C8', dark: '#2A4A5E', vent: '#E08A4E', cold: '#D8ECF6', toxic: '#9AA85C' }
  for (const z of s.zones) { ctx.fillStyle = col[z.kind]; ctx.beginPath(); ctx.arc(z.x * k, z.y * k, Math.max(2, z.r * k * (z.kind === 'toxic' ? s.climate.toxic : 1)), 0, 6.283); ctx.fill() }
  for (const o of s.orgs) if (isKin(s, o)) { ctx.fillStyle = '#FF5A1F'; ctx.fillRect(o.x * k, o.y * k, 1, 1) }
  const p = player(s)
  if (p) { ctx.fillStyle = '#1E1B16'; ctx.fillRect(p.x * k - 1, p.y * k - 1, 3, 3) }
  ctx.strokeStyle = '#1E1B16'; ctx.lineWidth = 1
  ctx.strokeRect((view.cx - view.w / 2) * k, (view.cy - view.h / 2) * k, view.w * k, view.h * k)
}
