import { buildSpecimen, numToCss, type Specimen } from './specimen'
import type { Phenotype } from './types'

function poly(ctx: CanvasRenderingContext2D, pts: number[], close: boolean) {
  ctx.beginPath()
  ctx.moveTo(pts[0], pts[1])
  for (let i = 2; i < pts.length; i += 2) ctx.lineTo(pts[i], pts[i + 1])
  if (close) ctx.closePath()
}

/** Draw a specimen centred at (cx, cy). `scale` = pixels per world unit;
 * the organism's own size gene is applied on top, so identical `scale`
 * means identical magnification (standardised viewing scale). */
export function drawSpecimen(ctx: CanvasRenderingContext2D, p: Phenotype, cx: number, cy: number, scale: number, heading: number, t: number, sp?: Specimen) {
  const s = sp ?? buildSpecimen(p, t)
  const k = scale * p.size
  ctx.save()
  ctx.translate(cx, cy)
  ctx.rotate(heading)
  ctx.scale(k, k)
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  if (s.halo) {
    const g = ctx.createRadialGradient(0, 0, 0.2, 0, 0, s.halo.r)
    g.addColorStop(0, numToCss(s.halo.color, s.halo.alpha))
    g.addColorStop(1, numToCss(s.halo.color, 0))
    ctx.globalCompositeOperation = 'lighter'
    ctx.fillStyle = g
    ctx.beginPath()
    ctx.arc(0, 0, s.halo.r, 0, Math.PI * 2)
    ctx.fill()
    ctx.globalCompositeOperation = 'source-over'
  }
  for (const a of [...s.appendages, ...s.ornaments]) {
    ctx.strokeStyle = numToCss(a.color, a.alpha)
    ctx.lineWidth = a.width
    poly(ctx, a.pts, false)
    ctx.stroke()
  }
  for (const b of s.bulbs) {
    ctx.fillStyle = numToCss(b.color, b.alpha)
    ctx.beginPath()
    ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2)
    ctx.fill()
  }
  ctx.fillStyle = numToCss(s.fill.color, s.fill.alpha)
  poly(ctx, s.membrane, true)
  ctx.fill()
  ctx.save()
  ctx.clip()
  ctx.fillStyle = numToCss(s.innerFill.color, s.innerFill.alpha)
  poly(ctx, s.inner, true)
  ctx.fill()
  for (const st of s.patternStrokes) {
    ctx.strokeStyle = numToCss(st.color, st.alpha)
    ctx.lineWidth = st.width
    poly(ctx, st.pts, false)
    ctx.stroke()
  }
  for (const d of s.patternDots) {
    ctx.beginPath()
    ctx.arc(d.x, d.y, d.r, 0, Math.PI * 2)
    if (d.stroke) {
      ctx.strokeStyle = numToCss(d.color, d.alpha)
      ctx.lineWidth = d.stroke
      ctx.stroke()
    } else {
      ctx.fillStyle = numToCss(d.color, d.alpha)
      ctx.fill()
    }
  }
  ctx.restore()
  ctx.strokeStyle = numToCss(s.edge.color, s.edge.alpha)
  ctx.lineWidth = s.edge.width
  poly(ctx, s.membrane, true)
  ctx.stroke()
  for (const c of [s.nucleus, s.nucleolus]) {
    ctx.fillStyle = numToCss(c.color, c.alpha)
    ctx.beginPath()
    ctx.arc(c.x, c.y, c.r, 0, Math.PI * 2)
    ctx.fill()
  }
  if (s.photophores.length) {
    ctx.globalCompositeOperation = 'lighter'
    for (const ph of s.photophores) {
      const g = ctx.createRadialGradient(ph.x, ph.y, 0, ph.x, ph.y, ph.r * 3)
      g.addColorStop(0, numToCss(ph.color, ph.alpha))
      g.addColorStop(1, numToCss(ph.color, 0))
      ctx.fillStyle = g
      ctx.beginPath()
      ctx.arc(ph.x, ph.y, ph.r * 3, 0, Math.PI * 2)
      ctx.fill()
    }
    ctx.globalCompositeOperation = 'source-over'
  }
  ctx.restore()
}
