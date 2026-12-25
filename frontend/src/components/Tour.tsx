import { useEffect, useState } from 'react'
import { useLocation } from 'react-router-dom'
import { TOURS, tourKeyFor } from '../lib/tours'
import { useHelp } from '../store/help'
import { useUi } from '../store/ui'

type Rect = { x: number; y: number; w: number; h: number }
const PAD = 8, CARD_W = 340

function findTarget(target?: string): HTMLElement | null {
  if (!target) return null
  const els = document.querySelectorAll<HTMLElement>(`[data-tour="${target}"]`)
  for (const el of els) { const r = el.getBoundingClientRect(); if (r.width > 0 && r.height > 0) return el }
  return null
}

/** Spotlight tour: dims the page, highlights one element per step and explains it. */
function TourOverlay({ tourKey }: { tourKey: string }) {
  const steps = TOURS[tourKey] ?? []
  const end = useHelp((s) => s.endTour)
  const markSeen = useHelp((s) => s.markSeen)
  const reduce = useUi((s) => s.reduceMotion)
  const [i, setI] = useState(0)
  const [rect, setRect] = useState<Rect | null>(null)
  const step = steps[i]

  const close = () => { markSeen(tourKey); end() }

  useEffect(() => {
    const el = findTarget(step?.target)
    if (el) {
      const r = el.getBoundingClientRect()
      if (r.top < 60 || r.bottom > window.innerHeight - 40) el.scrollIntoView({ block: 'center', behavior: reduce ? 'auto' : 'smooth' })
    }
    let raf = 0
    const loop = () => {
      const t = findTarget(step?.target)
      if (t) {
        const r = t.getBoundingClientRect()
        // clamp big targets (e.g. the whole world view) to the viewport
        const x = Math.max(PAD, r.left), y = Math.max(PAD, r.top)
        const w = Math.min(window.innerWidth - PAD, r.right) - x, h = Math.min(window.innerHeight - PAD, r.bottom) - y
        setRect((p) => (p && p.x === x && p.y === y && p.w === w && p.h === h ? p : { x, y, w, h }))
      } else setRect(null)
      raf = requestAnimationFrame(loop)
    }
    loop()
    return () => cancelAnimationFrame(raf)
  }, [step?.target, reduce])

  // One stable listener, in the capture phase so no other handler can swallow the key first.
  useEffect(() => {
    const n = steps.length
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.preventDefault(); useHelp.getState().markSeen(tourKey); useHelp.getState().endTour() }
      if (e.key === 'ArrowRight') setI((v) => Math.min(n - 1, v + 1))
      if (e.key === 'ArrowLeft') setI((v) => Math.max(0, v - 1))
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [tourKey, steps.length])

  if (!step) return null
  const vw = window.innerWidth, vh = window.innerHeight
  const cw = Math.min(CARD_W, vw - 24)
  let style: React.CSSProperties = { left: (vw - cw) / 2, top: vh / 2, transform: 'translateY(-50%)' }
  if (rect) {
    const left = Math.max(12, Math.min(vw - cw - 12, rect.x + rect.w / 2 - cw / 2))
    const big = rect.h > vh * 0.6
    if (big) style = { left: Math.max(12, Math.min(vw - cw - 12, rect.x + 24)), bottom: 24 }
    else if (rect.y + rect.h + PAD + 220 < vh) style = { left, top: rect.y + rect.h + PAD + 10 }
    else style = { left, top: Math.max(12, rect.y - PAD - 10), transform: 'translateY(-100%)' }
  }
  const last = i === steps.length - 1

  return (
    <div className="fixed inset-0 z-[90]" role="dialog" aria-modal="true" aria-label={`Tour: ${step.title}`}>
      {rect ? (
        <div className="pointer-events-none absolute rounded-xl ring-2 ring-accent transition-all duration-300"
          style={{ left: rect.x - PAD, top: rect.y - PAD, width: rect.w + PAD * 2, height: rect.h + PAD * 2, boxShadow: '0 0 0 200vmax rgba(11,6,24,0.74)' }} />
      ) : <div className="absolute inset-0 bg-[rgba(11,6,24,0.74)]" />}
      <div className="absolute inset-0" onClick={close} />
      <div className="absolute rounded-xl border hairline bg-surface p-5 shadow-[0_20px_60px_rgba(0,0,0,.7)]" style={{ ...style, width: cw }}>
        <div className="flex items-center justify-between">
          <span className="kicker">Step {i + 1} of {steps.length}</span>
          <button className="label hover:text-ink" onClick={close}>Skip tour</button>
        </div>
        <h2 className="mt-2 text-[19px] font-medium leading-snug">{step.title}</h2>
        <p className="mt-2 text-[14px] leading-relaxed text-[#E3D9F5]">{step.body}</p>
        <div className="mt-5 flex items-center gap-2">
          <div className="mr-auto flex gap-1.5" aria-hidden>
            {steps.map((_, k) => <span key={k} className={`h-1.5 rounded-full transition-all ${k === i ? 'w-5 bg-accent' : 'w-1.5 bg-line'}`} />)}
          </div>
          {i > 0 && <button className="btn" onClick={() => setI(i - 1)}>Back</button>}
          <button className="btn btn-solid" autoFocus onClick={() => (last ? close() : setI(i + 1))}>{last ? 'Done' : 'Next'}</button>
        </div>
      </div>
    </div>
  )
}

/** Mounted once: offers the page's tour on a first visit, and runs tours. */
export function TourHost() {
  const { pathname } = useLocation()
  const pageState = useHelp((s) => s.pageState)
  const tour = useHelp((s) => s.tour)
  const startTour = useHelp((s) => s.startTour)
  const hasSeen = useHelp((s) => s.hasSeen)
  const markSeen = useHelp((s) => s.markSeen)
  const key = tourKeyFor(pathname, pageState)
  const [offer, setOffer] = useState<string | null>(null)

  useEffect(() => {
    setOffer(null)
    if (!key || hasSeen(key) || navigator.webdriver) return
    const t = setTimeout(() => setOffer(key), 1400)
    return () => clearTimeout(t)
  }, [key, hasSeen])

  if (tour) return <TourOverlay key={tour} tourKey={tour} />
  if (!offer || offer !== key) return null
  const first = TOURS[offer][0]
  return (
    <div className="fixed bottom-5 left-1/2 z-[80] w-[min(420px,calc(100vw-24px))] -translate-x-1/2 rounded-xl border hairline bg-surface p-4 shadow-[0_20px_60px_rgba(0,0,0,.7)]" role="status">
      <div className="text-[15px] font-medium">{offer === '/' ? 'New here?' : `New to ${first.title.toLowerCase()}?`}</div>
      <p className="mt-1 text-[13px] text-[#E3D9F5]">A short tour shows you what you are looking at. It takes under a minute.</p>
      <div className="mt-3 flex gap-2">
        <button className="btn btn-solid" onClick={() => { setOffer(null); startTour(offer) }}>Show me around</button>
        <button className="btn" onClick={() => { markSeen(offer); setOffer(null) }}>Not now</button>
      </div>
    </div>
  )
}
