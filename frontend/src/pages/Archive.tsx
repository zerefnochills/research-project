import { useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { LineChart, SERIES_COLOURS } from '../components/Chart'
import { AncestryStrip, type AncestorItem } from '../components/Inspect'
import { Nav } from '../components/Nav'
import { ReplayPanel } from '../components/Replay'
import { SpecimenCanvas } from '../components/SpecimenCanvas'
import { api, fmt } from '../lib/api'
import { plainEvent } from '../lib/events'
import { Term } from '../components/Term'
import { drawSprite, pixelSprite, PX_PER_SIZE } from '../lib/pixelSprite'
import type { ArchiveEvent, HostInfo, MetricRow, Phenotype } from '../lib/types'

const METRIC_LABELS: Record<string, string> = {
  population: 'Creatures alive', genetic_diversity: 'Genetic variety', morphological_diversity: 'Variety of looks',
  effective_lineages: 'Families (effective number)', foraging_efficiency: 'Feeding success', mean_generation: 'Average generation',
  g_ornament_size_mean: 'Ornament size (average)', g_body_symmetry_mean: 'Symmetry (average)', g_glow_intensity_mean: 'Glow (average)',
  g_saturation_mean: 'Colour intensity (average)', g_pattern_complexity_mean: 'Pattern detail (average)', g_primary_hue_R: 'Agreement on main colour',
  g_size_mean: 'Body size (average)', g_max_speed_mean: 'Top speed (average)', g_vision_range_mean: 'Sight range (average)', allocated: 'Energy given by choices',
  species_count: 'Species alive', dominant_species_share: 'Share of the biggest species', clumping: 'Clumping (1 = scattered at random)',
}
const mlabel = (m: string) => METRIC_LABELS[m] ?? m

const METRICS = ['population', 'species_count', 'dominant_species_share', 'clumping', 'genetic_diversity', 'morphological_diversity', 'effective_lineages', 'foraging_efficiency',
  'mean_generation', 'g_ornament_size_mean', 'g_body_symmetry_mean', 'g_glow_intensity_mean', 'g_saturation_mean',
  'g_pattern_complexity_mean', 'g_primary_hue_R', 'g_size_mean', 'g_max_speed_mean', 'g_vision_range_mean', 'allocated']

interface HistoryPop { tick: number; population: number; width: number; height: number; organisms: { id: number; x: number; y: number; heading: number; phenotype: Phenotype }[] }

function HistoricFrame({ snap }: { snap: HistoryPop }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const c = ref.current
    if (!c) return
    const W = c.clientWidth, H = Math.round((W * snap.height) / snap.width)
    const dpr = Math.min(2, window.devicePixelRatio)
    c.width = W * dpr; c.height = H * dpr; c.style.height = `${H}px`
    const ctx = c.getContext('2d')!
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.fillStyle = '#E2EEE9'
    ctx.fillRect(0, 0, W, H)
    const k = W / snap.width
    for (const o of snap.organisms) {
      const spr = pixelSprite(o.phenotype)
      drawSprite(ctx, spr, o.x * k, o.y * k, Math.max(1, Math.round((k * 1.6 * o.phenotype.size) / PX_PER_SIZE)), Math.cos(o.heading) < 0)
    }
  }, [snap])
  return <canvas ref={ref} className="w-full border hairline" />
}

export default function Archive() {
  const [hosts, setHosts] = useState<HostInfo[]>([])
  const [key, setKey] = useState('sandbox.S')
  const [metric, setMetric] = useState('population')
  const [rows, setRows] = useState<MetricRow[]>([])
  const [events, setEvents] = useState<ArchiveEvent[]>([])
  const [checkpoints, setCheckpoints] = useState<number[]>([])
  const [cpIndex, setCpIndex] = useState(0)
  const [snap, setSnap] = useState<HistoryPop | null>(null)
  const [replayAt, setReplayAt] = useState<number | null>(null)
  const [living, setLiving] = useState<{ id: number; generation: number; phenotype: Phenotype }[]>([])
  const [lineageOf, setLineageOf] = useState<number | null>(null)
  const [anc, setAnc] = useState<AncestorItem[]>([])
  const [compare, setCompare] = useState<Record<string, MetricRow[]>>({})
  const [compareMetric, setCompareMetric] = useState('genetic_diversity')

  useEffect(() => { api.get<{ hosts: HostInfo[] }>('/api/universes').then((d) => setHosts(d.hosts)).catch(() => {}) }, [])

  useEffect(() => {
    setReplayAt(null)
    api.get<{ rows: MetricRow[] }>(`/api/universes/${key}/metrics?every=2`).then((d) => setRows(d.rows)).catch(() => setRows([]))
    api.get<{ events: ArchiveEvent[] }>(`/api/universes/${key}/events?limit=500`).then((d) => setEvents(d.events)).catch(() => setEvents([]))
    api.get<{ checkpoints: { tick: number }[] }>(`/api/universes/${key}/history`).then((d) => {
      const t = [...new Set(d.checkpoints.map((c) => c.tick))]
      setCheckpoints(t)
      setCpIndex(Math.max(0, t.length - 1))
    }).catch(() => setCheckpoints([]))
    api.get<{ organisms: { id: number; generation: number; phenotype: Phenotype }[] }>(`/api/universes/${key}/living?limit=16&sort=generation`).then((d) => {
      setLiving(d.organisms)
      setLineageOf(d.organisms[0]?.id ?? null)
    }).catch(() => setLiving([]))
  }, [key])

  useEffect(() => { setReplayAt(null) }, [cpIndex])

  useEffect(() => {
    if (!checkpoints.length) { setSnap(null); return }
    api.get<HistoryPop>(`/api/universes/${key}/history/${checkpoints[cpIndex]}`).then(setSnap).catch(() => setSnap(null))
  }, [key, checkpoints, cpIndex])

  useEffect(() => {
    if (lineageOf === null) { setAnc([]); return }
    api.get<{ ancestors: AncestorItem[] }>(`/api/universes/${key}/organisms/${lineageOf}/ancestors?depth=80`).then((d) => setAnc(d.ancestors)).catch(() => setAnc([]))
  }, [key, lineageOf])

  const research = hosts.find((h) => h.name === 'research')
  useEffect(() => {
    if (!research) return
    Promise.all(research.universes.map((u) => api.get<{ rows: MetricRow[] }>(`/api/universes/${u.key}/metrics?every=4&fields=${compareMetric}`).then((d) => [u.name, d.rows] as const)))
      .then((pairs) => setCompare(Object.fromEntries(pairs))).catch(() => {})
  }, [research?.name, research?.universes.length, compareMetric])

  const markers = useMemo(() => events.filter((e) => e.kind !== 'trait_shift').map((e) => ({ x: e.tick, label: `${e.title} — ${e.detail}` })), [events])

  return (
    <div className="min-h-full">
      <Nav />
      <main className="mx-auto max-w-[1400px] space-y-12 px-6 py-8">
        <header className="flex flex-wrap items-end justify-between gap-6">
          <div>
            <p className="kicker">History</p>
            <h1 className="display mt-2 text-5xl md:text-7xl">Go back in time</h1>
            <p className="mt-3 max-w-2xl text-[16px] leading-relaxed text-[#3D372E]">Every moment of each world is recorded. Scrub the timeline, look at the whole world as it was, replay it, and follow families across generations. Milestones are triggered by measured numbers, never written by hand.</p>
          </div>
          <label><span className="text-[13px] font-medium">Which world</span><br />
            <select value={key} onChange={(e) => setKey(e.target.value)} className="mt-1.5 rounded-lg">
              {hosts.flatMap((h) => h.universes.map((u) => <option key={u.key} value={u.key}>{h.context === 'sandbox' ? 'Public practice world' : `Research world ${u.name}: ${u.label}`}</option>))}
            </select>
          </label>
        </header>

        <section className="grid gap-10 lg:grid-cols-[1fr_380px]">
          <div className="space-y-6">
            <div data-tour="timeline" className="space-y-3">
            <div className="flex flex-wrap items-center gap-3">
              <span className="text-[13px] font-medium">Timeline of</span>
              <select className="rounded-lg" value={metric} onChange={(e) => setMetric(e.target.value)}>{METRICS.map((m) => <option key={m} value={m}>{mlabel(m)}</option>)}</select>
              <span className="label">Orange lines are milestones. Click the chart to jump to the nearest <Term k="checkpoint">save point</Term>.</span>
            </div>
            <LineChart height={200} series={[{ name: metric, color: '#1E1B16', points: rows.map((r) => [r.tick, Number(r[metric])]) }]} markers={markers}
              cursor={checkpoints[cpIndex] ?? null}
              onScrub={(x) => { if (checkpoints.length) setCpIndex(checkpoints.reduce((b, t, i) => (Math.abs(t - x) < Math.abs(checkpoints[b] - x) ? i : b), 0)) }} />
            </div>
            <div data-tour="snapshot">
              <div className="flex flex-wrap items-center gap-4">
                <span className="text-[13px] font-medium">The world at</span>
                <input type="range" min={0} max={Math.max(0, checkpoints.length - 1)} value={cpIndex} onChange={(e) => setCpIndex(Number(e.target.value))} className="min-w-40 flex-1 accent-[#FF5A1F]" aria-label="Checkpoint" />
                <span className="text-[13px]">tick <span className="mono">{fmt(checkpoints[cpIndex])}</span>{snap ? `, ${snap.population} creatures` : ''}</span>
                <button className="btn btn-accent" disabled={!snap} onClick={() => setReplayAt(replayAt === null ? checkpoints[cpIndex] : null)}>
                  {replayAt === null ? 'Replay from here' : 'Back to snapshot'}
                </button>
              </div>
              <p className="label mt-1">Rebuilt exactly from a <Term k="checkpoint">save point</Term>. Replay re-runs the world forward from here, tick by tick, and checks it matches what really happened (<Term k="deterministic">why that works</Term>).</p>
              <div className="mt-3">
                {replayAt !== null && snap
                  ? <ReplayPanel key={`${key}@${replayAt}`} universe={key} tick={replayAt} width={snap.width} height={snap.height} onClose={() => setReplayAt(null)} />
                  : snap ? <HistoricFrame snap={snap} /> : <p className="label">No checkpoint yet.</p>}
              </div>
            </div>
          </div>
          <div data-tour="events">
            <div className="mb-3 text-[13px] font-medium">Milestones</div>
            <ol className="max-h-[720px] space-y-0 overflow-auto border-l hairline">
              {events.map((e, i) => {
                const pe = plainEvent(e)
                return (
                  <li key={i} className="relative py-2.5 pl-5">
                    <span className="absolute -left-[3px] top-4 h-[5px] w-[5px] rounded-full bg-accent" />
                    <div className="label">tick <span className="mono">{fmt(e.tick)}</span></div>
                    <div className="text-[14px]">{pe.title}</div>
                    <div className="text-[13px] leading-snug text-[#3D372E]">{pe.detail}</div>
                    {pe.technical !== pe.detail && <div className="mt-0.5 text-[11.5px] text-dim">Measured: {pe.technical}</div>}
                  </li>
                )
              })}
              {!events.length && <li className="label pl-5">No milestones yet. They appear as the world changes.</li>}
            </ol>
          </div>
        </section>

        <section className="space-y-4" data-tour="lineage">
          <div className="flex flex-wrap items-baseline justify-between gap-2"><h2 className="text-[20px] font-medium">Families: how looks change over generations</h2><span className="label">Pick a creature from the longest-running families to see its ancestors</span></div>
          <div className="flex gap-px overflow-x-auto bg-line pb-px">
            {living.map((o) => (
              <button key={o.id} onClick={() => setLineageOf(o.id)} className={`shrink-0 bg-bg p-2 ${lineageOf === o.id ? 'outline outline-1 outline-accent' : ''}`}>
                <SpecimenCanvas p={{ ...o.phenotype, id: o.id }} size={86} scale={2.2} animate={false} />
                <div className="label">Gen {o.generation}</div>
              </button>
            ))}
          </div>
          {lineageOf !== null && (
            <div>
              <div className="mb-2 flex justify-between"><span className="text-[13px]">Ancestors of creature <span className="mono">#{lineageOf}</span>, oldest first</span><Link className="btn" to={`/organism/${key}/${lineageOf}`}>Full profile</Link></div>
              <AncestryStrip items={anc} universe={key} size={110} scale={2.8} />
            </div>
          )}
        </section>

        {research && (
          <section className="space-y-3">
            <div className="flex flex-wrap items-center gap-3">
              <h2 className="text-[20px] font-medium">Compare the research worlds</h2>
              <select className="rounded-lg" value={compareMetric} onChange={(e) => setCompareMetric(e.target.value)}>{METRICS.map((m) => <option key={m} value={m}>{mlabel(m)}</option>)}</select>
              <span className="flex gap-3">{Object.keys(compare).map((n) => <span key={n} className="mono text-[11px]" style={{ color: SERIES_COLOURS[n] ?? '#ccc' }}>{n}</span>)}</span>
            </div>
            <LineChart height={220} series={Object.entries(compare).map(([n, r]) => ({ name: n, color: SERIES_COLOURS[n] ?? '#ccc', points: r.map((x) => [x.tick, Number(x[compareMetric])]) }))} />
            <p className="label">One live run per world, so this shows what happened, not proof of a difference. Proper comparisons repeat each world many times (see Research).</p>
          </section>
        )}
      </main>
    </div>
  )
}
