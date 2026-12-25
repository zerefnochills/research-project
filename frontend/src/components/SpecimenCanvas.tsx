import { useEffect, useRef } from 'react'
import { drawSprite, pixelSprite, PX_PER_SIZE, type Stage } from '../lib/pixelSprite'
import type { Phenotype } from '../lib/types'
import { useUi } from '../store/ui'

interface Props {
  p: Phenotype
  size?: number
  /** screen pixels per world unit (keeps true relative sizes when comparing organisms); fitted if omitted */
  scale?: number
  /** life stage to draw (defaults to adult) */
  stage?: Stage
  animate?: boolean
  className?: string
  label?: string
}

/** A single organism as a pixel sprite, scaled by whole pixels to fit the canvas. */
export function SpecimenCanvas({ p, size = 160, scale, stage = 'adult', animate: animateProp = true, className, label }: Props) {
  const animate = animateProp && !useUi((s) => s.reduceMotion)
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const c = ref.current
    if (!c) return
    const dpr = Math.min(window.devicePixelRatio || 1, 2)
    c.width = size * dpr
    c.height = size * dpr
    const ctx = c.getContext('2d')!
    const base = pixelSprite(p, stage, 0)
    const px = scale
      ? Math.max(1, Math.round((scale * p.size * dpr) / PX_PER_SIZE))
      : Math.max(1, Math.floor((size * dpr * 0.82) / Math.max(base.w, base.h)))
    let frame = -1, raf = 0
    const t0 = performance.now() + ((p.id ?? 0) % 7) * 90
    const draw = () => {
      const f = animate ? Math.floor((performance.now() - t0) / 320) % 2 : 0
      if (f !== frame) {
        frame = f
        ctx.clearRect(0, 0, c.width, c.height)
        // a little hop on the second frame, like a pixel idle animation
        drawSprite(ctx, pixelSprite(p, stage, f), c.width / 2, c.height / 2 - (f ? px : 0), px)
      }
      if (animate) raf = requestAnimationFrame(draw)
    }
    draw()
    return () => cancelAnimationFrame(raf)
  }, [p, size, scale, stage, animate])
  return <canvas ref={ref} style={{ width: size, height: size }} className={className} role="img" aria-label={label ?? `Organism ${p.id ?? ''}`} />
}
