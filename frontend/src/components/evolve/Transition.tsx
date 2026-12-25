import { useEffect, useRef, useState } from 'react'

export interface Cinematic { title: string; subtitle?: string; tone?: 'light' | 'dark' }

/**
 * A pixel-art cinematic: blocks fill the screen in a scattered order, a title
 * card holds, then the blocks clear. With reduced motion it is a simple card.
 */
export function Transition({ c, reduceMotion, onDone }: { c: Cinematic; reduceMotion: boolean; onDone: () => void }) {
  const ref = useRef<HTMLCanvasElement>(null)
  const [show, setShow] = useState(reduceMotion)
  const done = useRef(onDone)
  done.current = onDone
  useEffect(() => {
    if (reduceMotion) { const t = setTimeout(() => done.current(), 1800); return () => clearTimeout(t) }
    const cv = ref.current
    if (!cv) return
    const B = 16
    const cols = Math.ceil(window.innerWidth / B), rows = Math.ceil(window.innerHeight / B)
    cv.width = cols; cv.height = rows
    const ctx = cv.getContext('2d')!
    const order = Array.from({ length: cols * rows }, (_, i) => i)
    for (let i = order.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [order[i], order[j]] = [order[j], order[i]] }
    const fill = c.tone === 'dark' ? '#1E1B16' : '#F3ECDD'
    let raf = 0
    const t0 = performance.now()
    const IN = 520, HOLD = 1500, OUT = 520
    const loop = (now: number) => {
      const t = now - t0
      ctx.clearRect(0, 0, cols, rows)
      ctx.fillStyle = fill
      const k = t < IN ? t / IN : t < IN + HOLD ? 1 : Math.max(0, 1 - (t - IN - HOLD) / OUT)
      const n = Math.floor(order.length * k)
      for (let i = 0; i < n; i++) ctx.fillRect(order[i] % cols, Math.floor(order[i] / cols), 1, 1)
      setShow(t > IN * 0.8 && t < IN + HOLD + OUT * 0.3)
      if (t < IN + HOLD + OUT) raf = requestAnimationFrame(loop)
      else done.current()
    }
    raf = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(raf)
  }, [c, reduceMotion])
  const dark = c.tone === 'dark'
  return (
    <div className={`fixed inset-0 z-[90] ${reduceMotion ? (dark ? 'bg-ink' : 'bg-bg') : ''}`} role="status" aria-live="polite" data-testid="cinematic">
      {!reduceMotion && <canvas ref={ref} className="absolute inset-0 h-full w-full" style={{ imageRendering: 'pixelated' }} />}
      <div className={`absolute inset-0 flex flex-col items-center justify-center px-6 text-center transition-opacity duration-300 ${show ? 'opacity-100' : 'opacity-0'}`}>
        <div className={`display text-[clamp(36px,7vw,96px)] ${dark ? 'text-bg' : 'text-ink'}`}>{c.title}</div>
        {c.subtitle && <p className={`mt-4 max-w-[52ch] text-[16px] ${dark ? 'text-line' : 'text-soft'}`}>{c.subtitle}</p>}
      </div>
    </div>
  )
}
