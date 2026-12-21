import { useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { GLOSSARY } from '../lib/glossary'

/** A word with a plain-language explanation on hover, focus or tap. */
export function Term({ k, children }: { k: string; children?: ReactNode }) {
  const entry = GLOSSARY[k]
  const [open, setOpen] = useState(false)
  const [pos, setPos] = useState<{ left: number; top: number; above: boolean } | null>(null)
  const ref = useRef<HTMLButtonElement>(null)
  const id = useId()

  useLayoutEffect(() => {
    if (!open || !ref.current) return
    const r = ref.current.getBoundingClientRect()
    const w = Math.min(300, window.innerWidth - 24)
    const left = Math.max(12, Math.min(window.innerWidth - w - 12, r.left + r.width / 2 - w / 2))
    const above = r.bottom + 170 > window.innerHeight
    setPos({ left, top: above ? r.top - 10 : r.bottom + 10, above })
  }, [open])

  if (!entry) return <>{children}</>
  return (
    <>
      <button ref={ref} type="button" className="term inline p-0 text-left text-inherit" aria-describedby={open ? id : undefined}
        onMouseEnter={() => setOpen(true)} onMouseLeave={() => setOpen(false)} onFocus={() => setOpen(true)} onBlur={() => setOpen(false)}
        onClick={(e) => { e.stopPropagation(); setOpen((o) => !o) }}>
        {children ?? entry.term}
      </button>
      {open && pos && createPortal(
        <div id={id} role="tooltip" className="pointer-events-none fixed z-[100] w-[min(300px,calc(100vw-24px))] rounded-lg border hairline bg-surface p-3.5 text-left shadow-[0_12px_40px_rgba(0,0,0,.6)]"
          style={{ left: pos.left, top: pos.top, transform: pos.above ? 'translateY(-100%)' : undefined }}>
          <div className="text-[13px] font-medium text-ink">{entry.term}</div>
          <p className="mt-1 text-[13px] leading-relaxed text-[#c9c8c2]">{entry.short}</p>
          {entry.more && <p className="mt-1.5 text-[12px] leading-relaxed text-dim">{entry.more}</p>}
        </div>,
        document.body,
      )}
    </>
  )
}
