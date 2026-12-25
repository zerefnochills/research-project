import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Sparkline } from '../components/Chart'
import { Nav } from '../components/Nav'
import { SpeciesPanel } from '../components/SpeciesPanel'
import { SpecimenCanvas } from '../components/SpecimenCanvas'
import { Term } from '../components/Term'
import { WorldView } from '../components/WorldView'
import { api, fmt } from '../lib/api'
import { plainEvent } from '../lib/events'
import { speciesName, stageOf, type Stage } from '../lib/pixelSprite'
import type { WorldRenderer } from '../lib/pixiWorld'
import type { SimStream } from '../lib/stream'
import type { ArchiveEvent, HostInfo, Phenotype } from '../lib/types'
import { useUi } from '../store/ui'

const STAGE_WORD: Record<Stage, string> = { baby: 'young', adult: 'adult', elder: 'elder' }

interface OrgDetail {
  state: { alive: boolean; age: number; energy: number; max_energy: number; generation: number; offspring: number; parent: number; times_selected: number; birth_tick: number; species?: number; speed?: number }
  phenotype: Phenotype
}

function Stat({ k, v, term }: { k: string; v: unknown; term?: string }) {
  return (
    <div className="flex justify-between gap-6 py-[3px]">
      <span className="label">{term ? <Term k={term}>{k}</Term> : k}</span>
      <span className="mono text-[12.5px] text-ink">{fmt(v)}</span>
    </div>
  )
}

const ago = (now: number | undefined, t: number) => {
  if (now === undefined) return `at tick ${fmt(t)}`
  const d = Math.max(0, now - t), s = d / 30
  return s < 90 ? 'just now' : s < 3600 ? `${Math.round(s / 60)} min ago` : `${Math.round(s / 3600)} h ago`
}

/** Plain-language feed of recent milestones (archive events, measured thresholds). */
function Feed({ universe, now }: { universe: string; now?: number }) {
  const [events, setEvents] = useState<ArchiveEvent[]>([])
  useEffect(() => {
    let live = true
    const load = () => api.get<{ events: ArchiveEvent[] }>(`/api/universes/${universe}/events?limit=5`).then((d) => live && setEvents(d.events)).catch(() => {})
    load()
    const iv = setInterval(load, 8000)
    return () => { live = false; clearInterval(iv) }
  }, [universe])
  return (
    <div>
      <div className="mb-2 flex items-center justify-between"><span className="text-[13px] font-medium">What has happened</span><Link to="/archive" className="label hover:text-ink">All history</Link></div>
      {events.length === 0 && <p className="label">No milestones yet. They appear as the world changes.</p>}
      <ol className="space-y-2.5">
        {events.map((e, i) => {
          const pe = plainEvent(e)
          return (
            <li key={`${e.tick}-${i}`} className="border-l-2 border-accent/70 pl-3" title={pe.technical}>
              <div className="text-[13px] leading-snug text-ink">{pe.title}</div>
              <div className="text-[12px] leading-snug text-dim">{pe.detail} <span className="whitespace-nowrap">({ago(now, e.tick)})</span></div>
            </li>
          )
        })}
      </ol>
    </div>
  )
}

const PANEL = 'panel bg-bg/90 p-4'

export default function Observatory() {
  const ui = useUi()
  const [hosts, setHosts] = useState<HostInfo[]>([])
  const [panel, setPanel] = useState<'view' | 'stats' | 'feed' | null>(null)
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

  const live = ui.selected !== null ? renderer?.s.appearance.get(ui.selected) : undefined
  const pheno = detail?.phenotype ?? live
  const stage = live && detail?.state.alive ? stageOf(live, detail.state.birth_tick + detail.state.age) : null
  const series = (k: string) => ui.rows.map((r) => Number(r[k]))
  const universes = hosts.flatMap((h) => h.universes.map((u) => ({ ...u, host: h })))
  const current = universes.find((u) => u.key === ui.universe)
  const energyFrac = detail?.state.alive ? detail.state.energy / detail.state.max_energy : 0
  const show = (k: 'view' | 'stats' | 'feed') => (panel === k ? 'block' : 'hidden')

  return (
    <div className="relative h-full overflow-hidden">
      <div className="absolute inset-0" data-tour="world">
        <WorldView universe={ui.universe} onRenderer={(r, s) => setRenderer(r && s ? { r, s } : null)} />
      </div>
      <div className="pointer-events-none absolute inset-x-0 top-0 z-20 [&>*]:pointer-events-auto">
        <Nav transparent />
      </div>
      {ui.status !== 'open' && (
        <div className="pointer-events-none absolute left-1/2 top-1/2 z-10 -translate-x-1/2 -translate-y-1/2 rounded-full border hairline bg-bg/90 px-5 py-2.5 text-[14px]">
          {ui.status === 'connecting' ? 'Connecting to the live world…' : 'Connection lost. Reconnecting…'}
        </div>
      )}

      {/* small screens: panels are collapsed behind toggles */}
      <div className="absolute left-3 top-14 z-10 flex gap-1.5 md:hidden">
        {([['view', 'World'], ['stats', 'Numbers'], ['feed', 'News']] as const).map(([k, label]) => (
          <button key={k} className={`btn !px-3 !py-1 bg-bg/80 ${panel === k ? 'btn-accent' : ''}`} aria-expanded={panel === k} onClick={() => setPanel(panel === k ? null : k)}>{label}</button>
        ))}
      </div>

      {/* what is happening */}
      <div className={`${show('feed')} absolute inset-x-3 top-24 z-10 md:inset-x-auto md:left-5 md:top-16 md:block md:w-72 ${PANEL}`} data-tour="feed">
        <Feed universe={ui.universe} now={last?.tick} />
      </div>

      {/* world choice, overlays, legend */}
      <div className={`${show('view')} absolute inset-x-3 top-24 z-10 space-y-4 md:inset-x-auto md:right-5 md:top-16 md:block md:w-64 ${PANEL}`} data-tour="view-panel">
        <label className="block">
          <span className="text-[13px] font-medium">Which world</span>
          <select className="mt-1.5 w-full rounded-lg" value={ui.universe} onChange={(e) => ui.setUniverse(e.target.value)}>
            {universes.map((u) => (
              <option key={u.key} value={u.key}>{u.host.context === 'sandbox' ? 'Public practice world' : `Research world ${u.name}: ${u.label}`}</option>
            ))}
          </select>
          {current && current.host.context !== 'sandbox' && <span className="label mt-1 block">Part of the experiment. Time controls are off here.</span>}
        </label>
        <div>
          <span className="text-[13px] font-medium">Show on the map</span>
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            {([['food', 'Food'], ['vision', 'What they see'], ['trail', 'Paths'], ['lineage', 'Families']] as const).map(([k, label]) => (
              <button key={k} className={`btn !px-3 !py-1 ${ui.overlays[k] ? 'btn-accent' : ''}`} onClick={() => ui.toggle(k)} aria-pressed={ui.overlays[k]}>{label}</button>
            ))}
          </div>
        </div>
        <details className="group">
          <summary className="cursor-pointer list-none text-[13px] font-medium [&::-webkit-details-marker]:hidden">What am I looking at? <span className="text-dim group-open:hidden">Show</span></summary>
          <ul className="mt-2 space-y-1.5 text-[12.5px] leading-snug text-[#3D372E]">
            <li><span className="mr-1.5 inline-block h-2 w-2 bg-accent align-middle" />Coloured pixels are creatures. Zoom in to see their body: drifters, crawlers, gliders, walkers, stars and bells.</li>
            <li>Small ones are babies (too young to have offspring); faded ones are elders near the end of their lifespan.</li>
            <li><span className="mr-1.5 inline-block h-1.5 w-1.5 bg-leaf align-middle" />Green specks are food. It regrows in rich patches.</li>
            <li>A glow means the creature carries luminous <Term k="ornament">ornaments</Term>.</li>
            <li>“Families” colours creatures by the founder they descend from.</li>
          </ul>
          <p className="label mt-2">Drag to move, scroll or pinch to zoom, click a creature to follow it.</p>
        </details>
        <div className="border-t-2 border-line pt-3" data-tour="species">
          <SpeciesPanel universe={ui.universe} onPick={(id) => { ui.setSelected(id); ui.setFollow(true) }} />
        </div>
      </div>

      {/* population statistics */}
      <div className={`${show('stats')} absolute inset-x-3 top-24 z-10 md:inset-x-auto md:bottom-5 md:left-5 md:top-auto md:block md:w-72 ${PANEL}`} data-testid="stats" data-tour="stats">
        <div className="mb-2 flex items-center justify-between">
          <span className="text-[13px] font-medium">This world right now</span>
          <span className={`label ${ui.status === 'open' ? '!text-accent' : ''}`}>{ui.status === 'open' ? '● live' : ui.status}</span>
        </div>
        <Stat k="Creatures alive" v={last?.population} term="organism" />
        <Sparkline values={series('population')} width={252} color="#FF5A1F" />
        <Stat k="Born / died just now" v={last ? `${last.births} / ${last.deaths}` : null} term="reproduction" />
        <Stat k="Food on the map" v={last?.food_count} term="food" />
        <Stat k="Longest family line" v={last?.max_generation !== undefined ? `${last.max_generation} generations` : null} term="generation" />
        <Stat k="Family lines left" v={last?.founder_lineages} term="founder lineages" />
        <Stat k="Genetic variety" v={last?.genetic_diversity} term="genetic diversity" />
        <Sparkline values={series('genetic_diversity')} width={252} />
        <Stat k="Feeding success" v={last?.foraging_efficiency} term="foraging efficiency" />
        <div className="label mt-1">Time: tick <span className="mono">{fmt(last?.tick)}</span> (<Term k="tick">what is a tick?</Term>)</div>
      </div>

      {/* time controls (local sandbox only) */}
      {isSandbox && publicControl && (
        <div className="absolute bottom-3 left-1/2 z-10 flex -translate-x-1/2 items-center gap-1 border-2 border-ink bg-bg/90 p-1.5 md:bottom-5" data-tour="time" role="group" aria-label="Time controls">
          <button className="btn !py-1" onClick={() => control(ui.running ? 'pause' : 'resume')}>{ui.running ? 'Pause' : 'Play'}</button>
          {[0.5, 1, 2, 4, 8].map((s) => (
            <button key={s} className={`btn !px-3 !py-1 ${ui.speed === s ? 'btn-accent' : ''}`} onClick={() => control('speed', s)} aria-label={`Speed ${s} times`}>{s}×</button>
          ))}
        </div>
      )}

      {/* selected organism */}
      {ui.selected !== null && (
        <aside className="absolute inset-x-3 bottom-16 z-10 max-h-[70%] overflow-auto panel panel-accent bg-bg/95 p-5 md:inset-x-auto md:bottom-5 md:right-5 md:max-h-none md:w-80" data-testid="selected-panel">
          <div className="flex items-start justify-between">
            <div>
              <div className="label">You are watching</div>
              <div className="text-[20px] font-medium">Creature <span className="mono">#{ui.selected}</span></div>
              {live?.species !== undefined && <div className="text-[13px] text-teal">{speciesName(live.species)} <span className="text-dim">(species #{live.species})</span>{stage ? ` · ${STAGE_WORD[stage]}` : ''}</div>}
            </div>
            <button className="btn !px-3 !py-1" onClick={() => ui.setSelected(null)} aria-label="Stop watching this creature">Close</button>
          </div>
          {pheno && <div className="my-2 flex justify-center"><SpecimenCanvas p={pheno} size={180} stage={stage ?? 'adult'} /></div>}
          {detail && (
            <>
              {detail.state.alive ? (
                <div className="mb-3">
                  <div className="flex justify-between text-[12.5px]"><Term k="energy">Energy</Term><span className="mono">{Math.round(energyFrac * 100)}%</span></div>
                  <div className="mt-1 h-2.5 overflow-hidden border-2 border-ink bg-line"><div className="h-full bg-leaf transition-[width] duration-700" style={{ width: `${Math.max(2, energyFrac * 100)}%` }} /></div>
                  <div className="label mt-1">{energyFrac < 0.2 ? 'Running low: it needs to find food soon.' : energyFrac > 0.75 ? 'Well fed.' : 'Doing fine.'}</div>
                </div>
              ) : <p className="mb-3 text-[13px] text-accent">This creature has died.</p>}
              <Stat k="Generation" v={detail.state.generation} term="generation" />
              <Stat k="Age" v={`${fmt(detail.state.age)} ticks`} term="tick" />
              <Stat k="Offspring so far" v={detail.state.offspring} />
              <Stat k="Parent" v={detail.state.parent ? `#${detail.state.parent}` : 'an original founder'} />
            </>
          )}
          <div className="mt-4 flex gap-2">
            <button className={`btn flex-1 ${ui.follow ? 'btn-accent' : ''}`} onClick={() => ui.setFollow(!ui.follow)}>{ui.follow ? 'Following' : 'Follow with camera'}</button>
            <Link className="btn flex-1 text-center" to={`/organism/${ui.universe}/${ui.selected}`}>Full profile</Link>
          </div>
        </aside>
      )}
    </div>
  )
}
