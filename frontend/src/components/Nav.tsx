import { useState } from 'react'
import { NavLink } from 'react-router-dom'
import { brand, projectLabel } from '../brand'
import { useUi } from '../store/ui'

const LINKS = [
  ['/observatory', 'Observatory'],
  ['/chamber', 'Selection'],
  ['/archive', 'Archive'],
  ['/research', 'Research'],
]

/** The official EMBER mark (config/brand.json → logoPath); falls back to a text wordmark. */
export function Wordmark({ height = 18 }: { height?: number }) {
  return brand.logoPath ? (
    <img
      src={brand.logoPath}
      alt={brand.organization}
      height={height}
      width={Math.round(height * (brand.logoAspect ?? 1))}
      className="block self-center"
      style={{ height }}
    />
  ) : (
    <span className="mono text-[11px] tracking-[0.32em] text-ink">{brand.organization}</span>
  )
}

export function MotionToggle() {
  const reduce = useUi((s) => s.reduceMotion)
  const set = useUi((s) => s.setReduceMotion)
  return (
    <button type="button" onClick={() => set(!reduce)} aria-pressed={reduce} className="label self-start text-left hover:text-ink" title="Reduce motion: stops pulsation, camera drift and the moving landing background">
      Motion {reduce ? 'reduced' : 'on'}
    </button>
  )
}

export function Nav({ transparent = false }: { transparent?: boolean }) {
  const [open, setOpen] = useState(false)
  const link = ({ isActive }: { isActive: boolean }) => `label transition-colors hover:text-ink ${isActive ? '!text-accent' : ''}`
  return (
    <header className={`relative z-20 border-b ${transparent ? 'border-transparent' : 'hairline bg-bg'}`}>
      <div className="flex h-12 items-center justify-between px-5">
        <NavLink to="/" className="flex items-center gap-4" aria-label="Home">
          <Wordmark />
          <span className="label">{projectLabel}</span>
        </NavLink>
        <nav className="hidden items-center gap-6 md:flex" aria-label="Primary">
          {LINKS.map(([to, label]) => <NavLink key={to} to={to} className={link}>{label}</NavLink>)}
          <span className="h-3 w-px bg-line" aria-hidden />
          <MotionToggle />
        </nav>
        <button type="button" className="label md:hidden" aria-expanded={open} aria-controls="mobile-nav" onClick={() => setOpen(!open)}>
          {open ? 'Close' : 'Menu'}
        </button>
      </div>
      {open && (
        <nav id="mobile-nav" className="flex flex-col gap-4 border-t hairline bg-bg px-5 py-4 md:hidden" aria-label="Primary">
          {LINKS.map(([to, label]) => <NavLink key={to} to={to} className={link} onClick={() => setOpen(false)}>{label}</NavLink>)}
          <MotionToggle />
        </nav>
      )}
    </header>
  )
}
