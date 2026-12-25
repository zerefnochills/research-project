import { useEffect, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { glossaryList } from '../lib/glossary'
import { tourKeyFor } from '../lib/tours'
import { useHelp } from '../store/help'
import { MotionToggle } from './Nav'

/** Right-hand help drawer: tour of this page, how-it-works link and a searchable glossary. */
export function HelpPanel() {
  const open = useHelp((s) => s.helpOpen)
  const setOpen = useHelp((s) => s.setHelpOpen)
  const startTour = useHelp((s) => s.startTour)
  const pageState = useHelp((s) => s.pageState)
  const { pathname } = useLocation()
  const [q, setQ] = useState('')
  const key = tourKeyFor(pathname, pageState)

  useEffect(() => { setOpen(false) }, [pathname, setOpen])
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false) }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, setOpen])
  if (!open) return null

  const words = glossaryList().filter((g) => !q || (g.term + g.short).toLowerCase().includes(q.toLowerCase()))
  return (
    <div className="fixed inset-0 z-[85]" role="dialog" aria-modal="true" aria-label="Help">
      <div className="absolute inset-0 bg-[rgba(30,27,22,.35)]" onClick={() => setOpen(false)} />
      <aside className="absolute inset-y-0 right-0 flex w-[min(420px,100vw)] flex-col border-l hairline bg-surface">
        <div className="flex items-center justify-between border-b hairline px-6 py-4">
          <h2 className="text-[18px] font-medium">Help</h2>
          <button className="btn" onClick={() => setOpen(false)} autoFocus>Close</button>
        </div>
        <div className="flex-1 overflow-auto px-6 py-5">
          <div className="space-y-2">
            {key && <button className="btn btn-solid w-full" onClick={() => startTour(key)}>Take the tour of this page</button>}
            <Link to="/#how" className="btn block w-full text-center">How the experiment works</Link>
          </div>
          <div className="mt-4 flex items-center justify-between rounded-lg border hairline px-4 py-3">
            <span className="text-[13px] text-[#3D372E]">Less movement on screen</span>
            <MotionToggle />
          </div>

          <h3 className="mt-8 text-[15px] font-medium">Words used on this site</h3>
          <input className="mt-3 w-full rounded-lg px-3 py-2" placeholder="Search, e.g. generation" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search the glossary" />
          <dl className="mt-4 space-y-4">
            {words.map((g) => (
              <div key={g.term}>
                <dt className="text-[14px] font-medium">{g.term}</dt>
                <dd className="mt-0.5 text-[13px] leading-relaxed text-[#3D372E]">{g.short}{g.more && <span className="text-dim"> {g.more}</span>}</dd>
              </div>
            ))}
            {!words.length && <p className="label">No word matches “{q}”.</p>}
          </dl>
        </div>
      </aside>
    </div>
  )
}
