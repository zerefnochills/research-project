import { useState } from 'react'
import { NavLink } from 'react-router-dom'
import { brand, projectLabel } from '../brand'
import { useHelp } from '../store/help'
import { useUi } from '../store/ui'

const LINKS = [
  ['/observatory', 'Watch live', 'The live world, right now'],
  ['/chamber', 'Choose', 'Pick the creature you find most beautiful'],
  ['/archive', 'History', 'Go back in time and replay what happened'],
  ['/research', 'Research', 'What the experiment asks and has found'],
  ['/evolve', 'Evolve', 'A game: evolve from a single cell (not research data)'],
  ['/story', 'Life Story', 'A pixel life-simulation game (not research data)'],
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

export function HelpButton() {
  const setHelp = useHelp((s) => s.setHelpOpen)
  return (
    <button type="button" data-tour="help-button" onClick={() => setHelp(true)} className="btn !px-3 !py-1" aria-label="Help: tour and glossary">
      <span aria-hidden className="mr-1.5 inline-grid h-4 w-4 place-items-center rounded-full bg-ink text-[11px] font-semibold text-bg">?</span>Help
    </button>
  )
}

export function MotionToggle() {
  const reduce = useUi((s) => s.reduceMotion)
  const set = useUi((s) => s.setReduceMotion)
  return (
    <button type="button" onClick={() => set(!reduce)} aria-pressed={reduce} className="label self-start text-left hover:text-ink" title="Reduce motion: stops pulsation, camera drift and the moving landing background">
      {reduce ? 'Motion reduced' : 'Motion on'}
    </button>
  )
}

export function Nav({ transparent = false }: { transparent?: boolean }) {
  const [open, setOpen] = useState(false)
  const link = ({ isActive }: { isActive: boolean }) => `text-[13.5px] transition-colors hover:text-ink ${isActive ? 'text-accent' : 'text-[#3D372E]'}`
  return (
    <header className={`relative z-20 border-b ${transparent ? 'border-transparent' : 'hairline bg-bg'}`}>
      <div className="flex h-12 items-center justify-between px-5">
        <NavLink to="/" className="flex items-center gap-4" aria-label="Home">
          <Wordmark />
          {projectLabel && <span className="label">{projectLabel}</span>}
        </NavLink>
        <nav className="hidden items-center gap-7 md:flex" aria-label="Primary">
          {LINKS.map(([to, label, hint]) => <NavLink key={to} to={to} className={link} title={hint}>{label}</NavLink>)}
          <HelpButton />
        </nav>
        <div className="flex items-center gap-3 md:hidden">
          <HelpButton />
          <button type="button" className="btn !px-3 !py-1" aria-expanded={open} aria-controls="mobile-nav" onClick={() => setOpen(!open)}>
            {open ? 'Close' : 'Menu'}
          </button>
        </div>
      </div>
      {open && (
        <nav id="mobile-nav" className="flex flex-col gap-4 border-t hairline bg-bg px-5 py-4 md:hidden" aria-label="Primary">
          {LINKS.map(([to, label, hint]) => (
            <NavLink key={to} to={to} className={({ isActive }) => `block ${isActive ? 'text-accent' : 'text-ink'}`} onClick={() => setOpen(false)}>
              <span className="text-[16px]">{label}</span><span className="label block">{hint}</span>
            </NavLink>
          ))}
        </nav>
      )}
    </header>
  )
}
