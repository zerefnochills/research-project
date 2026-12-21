import { useEffect, useRef, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { LineChart } from '../components/Chart'
import { FamilyTree } from '../components/FamilyTree'
import { AncestryStrip, BrainView, GenomeBars, type AncestorItem } from '../components/Inspect'
import { Nav } from '../components/Nav'
import { SpecimenCanvas } from '../components/SpecimenCanvas'
import { api, fmt } from '../lib/api'
import type { GeneSpec, Phenotype } from '../lib/types'

interface Detail {
  universe: string
  tick: number
  state: Record<string, unknown> & { alive: boolean; energy_history: [number, number][]; brain: { inputs: number[]; hidden: number[]; outputs: number[] } | null }
  genome: Record<string, number>
  genes: GeneSpec[]
  phenotype: Phenotype
  brain_weights: { inputs: string[]; outputs: string[]; hidden: number; W1: number[][]; W2: number[][] }
  inherited_mutations: { gene: string; category: string; parent?: number; child?: number; count?: number; magnitude?: number }[] | null
  children: { id: number; birth_tick: number; death_tick: number | null }[]
  selection_history: { tick: number; amount: number; absorbed: number; source: string; applied: boolean }[]
}

interface DescNode { id: number; parent: number | null; generation: number; depth: number; birth_tick: number; death_tick: number | null; phenotype: Phenotype }

const ANCESTORS_IN_TREE = 6

function Row({ k, v }: { k: string; v: unknown }) {
  return <div className="flex justify-between border-b hairline py-1.5"><span className="label">{k}</span><span className="mono text-[12px]">{fmt(v)}</span></div>
}

function Section({ title, children, note }: { title: string; children: React.ReactNode; note?: string }) {
  return (
    <section className="border-t hairline pt-4">
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2"><h2 className="text-[16px] font-medium">{title}</h2>{note && <span className="label text-right">{note}</span>}</div>
      {children}
    </section>
  )
}

export default function Inspector() {
  const { key = '', id = '' } = useParams()
  const [d, setD] = useState<Detail | null>(null)
  const [err, setErr] = useState('')
  const [anc, setAnc] = useState<AncestorItem[]>([])
  const [desc, setDesc] = useState<DescNode[]>([])
  const [genBelow, setGenBelow] = useState(4)
  const treeBox = useRef<HTMLDivElement>(null)
  const [treeW, setTreeW] = useState(900)

  useEffect(() => {
    let live = true
    setD(null); setErr('')
    const load = () => api.get<Detail>(`/api/universes/${key}/organisms/${id}`).then((x) => live && setD(x)).catch((e) => live && setErr(e.message))
    load()
    const iv = setInterval(load, 2000)
    api.get<{ ancestors: AncestorItem[] }>(`/api/universes/${key}/organisms/${id}/ancestors?depth=60`).then((x) => live && setAnc(x.ancestors)).catch(() => {})
    return () => { live = false; clearInterval(iv) }
  }, [key, id])

  useEffect(() => {
    let live = true
    api.get<{ nodes: DescNode[] }>(`/api/universes/${key}/organisms/${id}/descendants?depth=${genBelow}&limit=300`).then((x) => live && setDesc(x.nodes)).catch(() => {})
    return () => { live = false }
  }, [key, id, genBelow])

  useEffect(() => {
    const el = treeBox.current
    if (!el) return
    const ro = new ResizeObserver(() => setTreeW(Math.max(480, el.clientWidth)))
    ro.observe(el)
    return () => ro.disconnect()
  }, [d === null])

  if (err && !d) return <div className="min-h-full"><Nav /><p className="label p-8">{err}</p></div>
  if (!d) return <div className="min-h-full"><Nav /><p className="label p-8">Loading organism…</p></div>
  const s = d.state
  const muts = d.inherited_mutations
  const changed = (muts ?? []).map((m) => m.gene)
  const treeNodes = [
    ...anc.slice(1, 1 + ANCESTORS_IN_TREE).map((a, i, arr) => ({ ...a, parent: arr[i + 1]?.id ?? null })),
    ...desc,
  ]

  return (
    <div className="min-h-full">
      <Nav />
      <main className="mx-auto grid max-w-[1400px] gap-10 px-6 py-8 lg:grid-cols-[440px_1fr]">
        <div className="min-w-0 space-y-6">
          <div>
            <div className="kicker">Creature profile</div>
            <h1 className="display text-6xl md:text-7xl">#{id}</h1>
            <div className="mt-2 text-[14px]">{s.alive ? <span className="text-accent">● Alive now</span> : <span className="text-dim">Died at tick {fmt(s.death_tick)}, {s.cause === 'starvation' ? 'after running out of energy' : 'of old age'}</span>}</div>
          </div>
          <div className="overflow-hidden rounded-2xl border hairline bg-[#0c0c0c] [&_canvas]:!h-auto [&_canvas]:!w-full" data-tour="specimen"><SpecimenCanvas p={{ ...d.phenotype, id: Number(id) }} size={438} /></div>
          <div>
            <Row k="Generation" v={s.generation} />
            <Row k="Born at tick" v={s.birth_tick} />
            <Row k="Age (ticks)" v={s.age} />
            <Row k="Energy" v={s.alive ? `${(s.energy as number).toFixed(1)} / ${(s.max_energy as number).toFixed(0)}` : '—'} />
            <Row k="Offspring so far" v={s.offspring} />
            <Row k="Parent" v={s.parent ? `#${s.parent}` : 'founder'} />
            <Row k="Original founder" v={`#${s.founder}`} />
            <Row k="Food energy acquired" v={s.food_energy} />
            <Row k="Energy from visitors' picks" v={s.allocated_energy} />
            <Row k="Distance travelled" v={s.distance} />
            <Row k="Times picked by visitors" v={s.times_selected} />
          </div>
          {s.parent ? <Link to={`/organism/${key}/${s.parent}`} className="btn inline-block">Visit its parent #{String(s.parent)}</Link> : null}
        </div>

        <div className="min-w-0 space-y-8">
          <Section title="Ancestors" note="oldest first, all at the same scale">
            {anc.length ? <AncestryStrip items={anc} universe={key} /> : <p className="label">No ancestry recorded.</p>}
          </Section>
          <Section title="Energy over its life" note="measured every 20 ticks">
            <LineChart height={120} series={[{ name: 'energy', color: '#FF5A1F', points: s.energy_history.map(([t, e]) => [t, e]) }]} />
          </Section>
          <div className="grid gap-8 2xl:grid-cols-2" data-tour="genes">
            <Section title="Body genes"><GenomeBars genome={d.genome} genes={d.genes} category="physical" highlight={changed} /></Section>
            <Section title="Appearance genes"><GenomeBars genome={d.genome} genes={d.genes} category="aesthetic" highlight={changed} /></Section>
          </div>
          <Section title="Its tiny brain" note={s.alive ? 'lit up live as it senses and moves' : 'connections only'}>
            <GenomeBars genome={d.genome} genes={d.genes} category="behavioural" highlight={changed} />
            <BrainView w={d.brain_weights} live={s.alive ? s.brain : null} />
            <p className="label mt-2">Left: what it senses (food direction, crowding, its own energy). Middle: {d.brain_weights.hidden} artificial neurons. Right: what it does (push forward, turn, rest). The connection strengths are inherited genes, so behaviour evolves too. It is a simple calculation, not thought or feeling. (Technical: {d.brain_weights.inputs.length}–{d.brain_weights.hidden}–{d.brain_weights.outputs.length} network, tanh.)</p>
          </Section>
          <Section title="What changed from its parent" note="mutations at birth">
            {muts === null ? <p className="label">Its parent’s record is still being saved. Check again in a few seconds.</p> : muts.length === 0 ? <p className="label">{s.parent ? 'An exact copy of its parent: no mutations.' : 'An original founder: it has no parent.'}</p> : (
              <table className="mono w-full text-[11px]"><tbody>
                {muts.map((m) => (
                  <tr key={m.gene} className="border-b hairline"><td className="py-1 text-dim">{m.gene}</td>
                    <td className="text-right">{m.count !== undefined ? `${m.count} weights changed (Σ|Δ| ${fmt(m.magnitude)})` : `${fmt(m.parent)} → ${fmt(m.child)}`}</td></tr>
                ))}
              </tbody></table>
            )}
          </Section>
          <div data-tour="family"><Section title="Family tree" note={`${Math.min(ANCESTORS_IN_TREE, Math.max(0, anc.length - 1))} ancestors · ${Math.max(0, desc.length - 1)} descendants · lines are lifespans in each organism's own colour`}>
            <div className="mb-2 flex items-center gap-2">
              <span className="label">Generations below</span>
              {[2, 4, 8].map((g) => <button key={g} className={`btn px-2 py-0.5 ${genBelow === g ? 'btn-accent' : ''}`} onClick={() => setGenBelow(g)}>{g}</button>)}
              {desc.length >= 300 && <span className="label normal-case tracking-normal">truncated at 300 descendants</span>}
            </div>
            <div ref={treeBox} className="max-h-[520px] overflow-auto border hairline bg-[#0c0c0c]">
              <FamilyTree nodes={treeNodes} focus={Number(id)} universe={key} now={d.tick} width={treeW} />
            </div>
          </Section></div>
          <div>
            <Section title="Energy gifts from visitors">
              {d.selection_history.length === 0 ? <p className="label">No visitor has picked this creature yet.</p> : (
                <table className="mono w-full text-[11px]"><tbody>
                  {d.selection_history.map((h, i) => <tr key={i} className="border-b hairline"><td className="py-1">t {h.tick}</td><td>{h.source}</td><td className="text-right">+{fmt(h.absorbed)}</td></tr>)}
                </tbody></table>
              )}
            </Section>
          </div>
        </div>
      </main>
    </div>
  )
}
