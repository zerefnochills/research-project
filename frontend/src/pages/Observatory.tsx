import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Sparkline } from '../components/Chart'
import { Nav } from '../components/Nav'
import { SpecimenCanvas } from '../components/SpecimenCanvas'
import { WorldView } from '../components/WorldView'
import { api, fmt } from '../lib/api'
import type { WorldRenderer } from '../lib/pixiWorld'
import type { SimStream } from '../lib/stream'
import type { HostInfo, Phenotype } from '../lib/types'
import { useUi } from '../store/ui'

interface OrgDetail {
  state: { alive: boolean; age: number; energy: number; max_energy: number; generation: number; offspring: number; parent: number; times_selected: number; speed?: number }
  phenotype: Phenotype
}

function Stat({ k, v }: { k: string; v: unknown }) {
  return (
    <div className="flex justify-between gap-6 py-[3px]">
      <span className="label">{k}</span>
      <span className="mono text-[12px] text-ink">{fmt(v)}</span>
    </div>
  )
}

export default function Observatory() {
  const ui = useUi()
  const [hosts, setHosts] = useState<HostInfo[]>([])
  const [panel, setPanel] = useState<'view' | 'stats' | null>(null)
  const [publicControl, setPublicControl] = useState(false)
  const [detail, setDetail] = useState<OrgDetail | null>(null)
  const [renderer, setRenderer] = useState<{ r: WorldRenderer; s: SimStream } | null>(null)
  const last = ui.rows[ui.rows.length - 1]
  const isSandbox = ui.universe.startsWith('sandbox.')

  useEffect(() => {
    api.get<{ hosts: HostInfo[]; public_sandbox_control: boolean }>('/api/universes').then((d) => {
      setHosts(d.hosts)
      setPublicControl(d.public_sandbox_control)
    }).catch(() => {})
  }, [])

  useEffect(() => {
    if (ui.selected === null) { setDetail(null); return }
    let alive = true
    const load = () => api.get<OrgDetail>(`/api/universes/${ui.universe}/organisms/${ui.selected}`).then((d) => alive && setDetail(d)).catch(() => {})
    load()
    const iv = setInterval(load, 1500)
    return () => { alive = false; clearInterval(iv) }
  }, [ui.selected, ui.universe])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') ui.setSelected(null)
      if (e.key === 'f' && ui.selected !== null) ui.setFollow(!ui.follow)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [ui])

  const control = (action: string, speed?: number) =>
    api.post<HostInfo>(`/api/universes/${ui.universe}/control`, { action, speed }).then((h) => {
      useUi.setState({ running: h.running, speed: h.speed })
    }).catch(() => {})

  const pheno = detail?.phenotype ?? (ui.selected !== null ? renderer?.s.appearance.get(ui.selected) : undefined)
  const series = (k: string) => ui.rows.map((r) => Number(r[k]))

  return (
    <div className="relative h-full overflow-hidden">
      <WorldView universe={ui.universe} onRenderer={(r, s) => setRenderer(r && s ? { r, s } : null)} />
      <div className="pointer-events-none absolute inset-x-0 top-0 z-20 [&>*]:pointer-events-auto">
        <Nav transparent />
      </div>

      {/* small screens: panels are collapsed behind toggles */}
      <div className="absolute left-3 top-14 z-10 flex gap-1 md:hidden">
        {(['view', 'stats'] as const).map((k) => (
          <button key={k} className={`btn !px-2 !py-1 bg-bg/80 ${panel === k ? 'btn-accent' : ''}`} aria-expanded={panel === k} onClick={() => setPanel(panel === k ? null : k)}>{k}</button>
        ))}
      </div>

      {/* universe + overlays */}
      <div className={`${panel === 'view' ? 'block' : 'hidden'} absolute inset-x-3 top-24 z-10 space-y-3 md:inset-x-auto md:right-5 md:top-16 md:block md:w-56 border hairline bg-bg/80 p-3 backdrop-blur-[2px]`}>
        <label className="block">
          <span className="label">Universe</span>
          <select className="mt-1 w-full" value={ui.universe} onChange={(e) => ui.setUniverse(e.target.value)}>
            {hosts.flatMap((h) => h.universes.map((u) => (
              <option key={u.key} value={u.key}>{h.context === 'sandbox' ? 'Sandbox' : `${h.name} · ${u.name}`} — {u.label}</option>
            )))}
          </select>
        </label>
        <div>
          <span className="label">Overlays</span>
          <div className="mt-1 flex flex-wrap gap-1">
            {(['food', 'vision', 'trail', 'lineage'] as const).map((k) => (
              <button key={k} className={`btn !px-2 !py-1 ${ui.overlays[k] ? 'btn-accent' : ''}`} onClick={() => ui.toggle(k)} aria-pressed={ui.overlays[k]}>{k}</button>
            ))}
          </div>
        </div>
        <p className="label normal-case tracking-normal leading-relaxed">Drag to pan · wheel or pinch to zoom · click an organism · F follows · Esc clears</p>
      </div>

      {/* population statistics */}
      <div className={`${panel === 'stats' ? 'block' : 'hidden'} absolute left-3 top-24 z-10 w-64 border md:bottom-5 md:left-5 md:top-auto md:block hairline bg-bg/80 p-3 backdrop-blur-[2px]`} data-testid="stats">
        <div className="mb-2 flex items-center justify-between">
          <span className="label">Population</span>
          <span className={`label ${ui.status === 'open' ? 'text-accent' : ''}`}>{ui.status === 'open' ? '● live' : ui.status}</span>
        </div>
        <Stat k="Tick" v={last?.tick} />
        <Stat k="Organisms" v={last?.population} />
        <Sparkline values={series('population')} width={232} color="#FF5A1F" />
        <Stat k="Food items" v={last?.food_count} />
        <Stat k="Births / deaths" v={last ? `${last.births} / ${last.deaths}` : null} />
        <Stat k="Max generation" v={last?.max_generation} />
        <Stat k="Founder lineages" v={last?.founder_lineages} />
        <Stat k="Genetic diversity" v={last?.genetic_diversity} />
        <Sparkline values={series('genetic_diversity')} width={232} />
        <Stat k="Foraging efficiency" v={last?.foraging_efficiency} />
      </div>

      {/* time controls (local sandbox only) */}
      {isSandbox && publicControl && (
        <div className="absolute bottom-3 left-1/2 z-10 flex -translate-x-1/2 items-center gap-1 border hairline bg-bg/80 p-1.5 md:bottom-5">
          <button className="btn !py-1" onClick={() => control(ui.running ? 'pause' : 'resume')}>{ui.running ? 'Pause' : 'Resume'}</button>
          {[0.5, 1, 2, 4, 8].map((s) => (
            <button key={s} className={`btn !py-1 ${ui.speed === s ? 'btn-accent' : ''}`} onClick={() => control('speed', s)}>{s}×</button>
          ))}
        </div>
      )}

      {/* selected organism */}
      {ui.selected !== null && (
        <aside className="absolute inset-x-3 bottom-16 z-10 max-h-[70%] overflow-auto border hairline bg-bg/90 p-4 md:inset-x-auto md:bottom-5 md:right-5 md:max-h-none md:w-72" data-testid="selected-panel">
          <div className="flex items-start justify-between">
            <div>
              <div className="label">Organism</div>
              <div className="mono text-lg">#{ui.selected}</div>
            </div>
            <button className="label hover:text-ink" onClick={() => ui.setSelected(null)} aria-label="Close">close ✕</button>
          </div>
          {pheno && <div className="my-2 flex justify-center"><SpecimenCanvas p={pheno} size={180} /></div>}
          {detail && (
            <>
              <Stat k="Generation" v={detail.state.generation} />
              <Stat k="Age (ticks)" v={detail.state.age} />
              <Stat k="Energy" v={detail.state.alive ? `${detail.state.energy.toFixed(1)} / ${detail.state.max_energy.toFixed(0)}` : 'deceased'} />
              <Stat k="Offspring" v={detail.state.offspring} />
              <Stat k="Parent" v={detail.state.parent || 'founder'} />
            </>
          )}
          <div className="mt-3 flex gap-2">
            <button className={`btn flex-1 ${ui.follow ? 'btn-accent' : ''}`} onClick={() => ui.setFollow(!ui.follow)}>{ui.follow ? 'Following' : 'Follow'}</button>
            <Link className="btn flex-1 text-center" to={`/organism/${ui.universe}/${ui.selected}`}>Inspect →</Link>
          </div>
        </aside>
      )}
    </div>
  )
}
