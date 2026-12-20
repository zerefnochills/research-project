import { NavLink } from 'react-router-dom'
import { brand, projectLabel } from '../brand'

const LINKS = [
  ['/observatory', 'Observatory'],
  ['/chamber', 'Selection'],
  ['/archive', 'Archive'],
  ['/research', 'Research'],
]

export function Wordmark() {
  return brand.logoPath ? (
    <img src={brand.logoPath} alt={brand.organization} className="h-4" />
  ) : (
    <span className="mono text-[11px] tracking-[0.32em] text-ink">{brand.organization}</span>
  )
}

export function Nav({ transparent = false }: { transparent?: boolean }) {
  return (
    <header className={`relative z-20 flex h-12 items-center justify-between border-b px-5 ${transparent ? 'border-transparent' : 'hairline bg-bg'}`}>
      <NavLink to="/" className="flex items-baseline gap-4" aria-label="Home">
        <Wordmark />
        <span className="label">{projectLabel}</span>
      </NavLink>
      <nav className="flex gap-6" aria-label="Primary">
        {LINKS.map(([to, label]) => (
          <NavLink key={to} to={to} className={({ isActive }) => `label transition-colors hover:text-ink ${isActive ? '!text-accent' : ''}`}>
            {label}
          </NavLink>
        ))}
      </nav>
    </header>
  )
}
