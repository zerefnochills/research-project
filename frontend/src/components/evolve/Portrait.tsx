import { useEffect, useRef } from 'react'
import { organismSprite } from '../../game/stage1/sprite'
import type { Genome } from '../../game/stage1/traits'

/** an organism's pixel sprite, scaled by whole pixels to fit a square */
export function Portrait({ g, size = 64, animate = false, className = '', label }: { g: Genome; size?: number; animate?: boolean; className?: string; label?: string }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const c = ref.current
    if (!c) return
    const dpr = Math.min(2, window.devicePixelRatio || 1)
    c.width = size * dpr; c.height = size * dpr
    const ctx = c.getContext('2d')!
    ctx.imageSmoothingEnabled = false
    let raf = 0, frame = -1
    const draw = () => {
      const f = animate ? Math.floor(performance.now() / 300) % 2 : 0
      if (f !== frame) {
        frame = f
        const s = organismSprite(g, f)
        const k = Math.max(1, Math.floor((size * dpr * 0.9) / Math.max(s.w, s.h)))
        ctx.clearRect(0, 0, c.width, c.height)
        ctx.drawImage(s.canvas, Math.round(c.width / 2 - s.ox * k), Math.round(c.height / 2 - s.oy * k), s.w * k, s.h * k)
      }
      if (animate) raf = requestAnimationFrame(draw)
    }
    draw()
    return () => cancelAnimationFrame(raf)
  }, [g, size, animate])
  return <canvas ref={ref} style={{ width: size, height: size }} className={className} role="img" aria-label={label ?? 'An organism'} />
}
