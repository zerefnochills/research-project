import { useEffect, useRef } from 'react'
import { drawSpecimen } from '../lib/canvasDraw'
import { buildSpecimen } from '../lib/specimen'
import type { Phenotype } from '../lib/types'
import { useUi } from '../store/ui'

interface Props {
  p: Phenotype
  /** pixels per world unit; if omitted the specimen is fitted to the canvas */
  scale?: number
  size?: number
  heading?: number
  animate?: boolean
  className?: string
  label?: string
}

/** A single organism rendered with Canvas2D from its phenotype. */
export function SpecimenCanvas({ p, scale, size = 160, heading = -Math.PI / 2, animate: animateProp = true, className, label }: Props) {
  const animate = animateProp && !useUi((s) => s.reduceMotion)
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const c = ref.current
    if (!c) return
    const dpr = Math.min(window.devicePixelRatio || 1, 2)
    c.width = size * dpr
    c.height = size * dpr
    const ctx = c.getContext('2d')!
    const extent = buildSpecimen(p, 0).extent
    const k = scale ?? (size * 0.44) / (extent * p.size)
    const phase = ((p.id ?? 0) * 0.618) % 1 * 6.283
    let raf = 0
    const t0 = performance.now()
    const draw = () => {
      const t = animate ? (performance.now() - t0) / 1000 + phase : phase
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      ctx.clearRect(0, 0, size, size)
      drawSpecimen(ctx, p, size / 2, size / 2, k, heading, t)
      if (animate) raf = requestAnimationFrame(draw)
    }
    draw()
    return () => cancelAnimationFrame(raf)
  }, [p, scale, size, heading, animate])
  return <canvas ref={ref} style={{ width: size, height: size }} className={className} role="img" aria-label={label ?? `Organism ${p.id ?? ''}`} />
}
