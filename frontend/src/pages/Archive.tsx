import { useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { LineChart, SERIES_COLOURS } from '../components/Chart'
import { AncestryStrip, type AncestorItem } from '../components/Inspect'
import { Nav } from '../components/Nav'
import { ReplayPanel } from '../components/Replay'
import { SpecimenCanvas } from '../components/SpecimenCanvas'
import { api, fmt } from '../lib/api'
import { drawSpecimen } from '../lib/canvasDraw'
import type { ArchiveEvent, HostInfo, MetricRow, Phenotype } from '../lib/types'

const METRICS = ['population', 'genetic_diversity', 'morphological_diversity', 'effective_lineages', 'foraging_efficiency',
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
    ctx.fillStyle = '#0b0b0b'
    ctx.fillRect(0, 0, W, H)
    const k = W / snap.width
    for (const o of snap.organisms) drawSpecimen(ctx, o.phenotype, o.x * k, o.y * k, k * 1.6, o.heading, 0)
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
            <div className="label">Living archive</div>
            <h1 className="display text-5xl md:text-7xl">Evolutionary record</h1>
            <p className="mt-3 max-w-2xl text-[14px] text-dim">Every entry below is produced by a measured quantity crossing a documented threshold. Nothing is scripted or curated.</p>
          </div>
          <label><span className="label">Universe</span><br />
            <select value={key} onChange={(e) => setKey(e.target.value)} className="mt-1">
              {hosts.flatMap((h) => h.universes.map((u) => <option key={u.key} value={u.key}>{u.key} — {u.label}</option>))}
            </select>
          </label>
        </header>

        <section className="grid gap-10 lg:grid-cols-[1fr_380px]">
          <div className="space-y-6">
            <div className="flex flex-wrap items-center gap-3">
              <span className="label">Timeline</span>
              <select value={metric} onChange={(e) => setMetric(e.target.value)}>{METRICS.map((m) => <option key={m}>{m}</option>)}</select>
              <span className="label normal-case tracking-normal">orange rules mark archive events · click to jump to nearest checkpoint</span>
            </div>
            <LineChart height={200} series={[{ name: metric, color: '#F1F0EB', points: rows.map((r) => [r.tick, Number(r[metric])]) }]} markers={markers}
              cursor={checkpoints[cpIndex] ?? null}
              onScrub={(x) => { if (checkpoints.length) setCpIndex(checkpoints.reduce((b, t, i) => (Math.abs(t - x) < Math.abs(checkpoints[b] - x) ? i : b), 0)) }} />
            <div>
              <div className="flex flex-wrap items-center gap-4">
                <span className="label">Historical population</span>
                <input type="range" min={0} max={Math.max(0, checkpoints.length - 1)} value={cpIndex} onChange={(e) => setCpIndex(Number(e.target.value))} className="min-w-40 flex-1 accent-[#FF5A1F]" aria-label="Checkpoint" />
                <span className="mono text-[12px]">t {fmt(checkpoints[cpIndex])} · {snap ? `${snap.population} organisms` : '—'}</span>
                <button className="btn" disabled={!snap} onClick={() => setReplayAt(replayAt === null ? checkpoints[cpIndex] : null)}>
                  {replayAt === null ? 'Replay from here' : 'Back to snapshot'}
                </button>
              </div>
              <p className="label mt-1 normal-case tracking-normal">Reconstructed from saved checkpoints (deterministic restoration of the full ecosystem state). Replay re-runs the interval to the next checkpoint tick by tick.</p>
              <div className="mt-3">
                {replayAt !== null && snap
                  ? <ReplayPanel key={`${key}@${replayAt}`} universe={key} tick={replayAt} width={snap.width} height={snap.height} onClose={() => setReplayAt(null)} />
                  : snap ? <HistoricFrame snap={snap} /> : <p className="label">No checkpoint yet.</p>}
              </div>
            </div>
          </div>
          <div>
            <div className="label mb-3">Events</div>
            <ol className="max-h-[720px] space-y-0 overflow-auto border-l hairline">
              {events.map((e, i) => (
                <li key={i} className="relative py-2.5 pl-5">
                  <span className="absolute -left-[3px] top-4 h-[5px] w-[5px] bg-accent" />
                  <div className="mono text-[10px] text-dim">t {fmt(e.tick)} · {e.kind.replace(/_/g, ' ')}</div>
                  <div className="text-[14px]">{e.title}</div>
                  <div className="text-[12px] text-dim">{e.detail}</div>
                </li>
              ))}
              {!events.length && <li className="label pl-5">No events recorded yet.</li>}
            </ol>
          </div>
        </section>

        <section className="space-y-4">
          <div className="flex items-baseline justify-between"><h2 className="label">Lineage explorer — appearance across generations</h2><span className="label normal-case tracking-normal">deepest living descendants</span></div>
          <div className="flex gap-px overflow-x-auto bg-line pb-px">
            {living.map((o) => (
              <button key={o.id} onClick={() => setLineageOf(o.id)} className={`shrink-0 bg-bg p-2 ${lineageOf === o.id ? 'outline outline-1 outline-accent' : ''}`}>
                <SpecimenCanvas p={{ ...o.phenotype, id: o.id }} size={86} scale={2.2} animate={false} />
                <div className="mono text-[10px] text-dim">G{o.generation}</div>
              </button>
            ))}
          </div>
          {lineageOf !== null && (
            <div>
              <div className="mb-2 flex justify-between"><span className="label">Ancestors of #{lineageOf}</span><Link className="label hover:text-ink" to={`/organism/${key}/${lineageOf}`}>Inspect →</Link></div>
              <AncestryStrip items={anc} universe={key} size={110} scale={2.8} />
            </div>
          )}
        </section>

        {research && (
          <section className="space-y-3">
            <div className="flex flex-wrap items-center gap-3">
              <h2 className="label">Side-by-side — research universes</h2>
              <select value={compareMetric} onChange={(e) => setCompareMetric(e.target.value)}>{METRICS.map((m) => <option key={m}>{m}</option>)}</select>
              <span className="flex gap-3">{Object.keys(compare).map((n) => <span key={n} className="mono text-[11px]" style={{ color: SERIES_COLOURS[n] ?? '#ccc' }}>{n}</span>)}</span>
            </div>
            <LineChart height={220} series={Object.entries(compare).map(([n, r]) => ({ name: n, color: SERIES_COLOURS[n] ?? '#ccc', points: r.map((x) => [x.tick, Number(x[compareMetric])]) }))} />
            <p className="label normal-case tracking-normal">Single live run per condition: descriptive only. Replicated comparisons are produced by headless experiments (see Research).</p>
          </section>
        )}
      </main>
    </div>
  )
}
