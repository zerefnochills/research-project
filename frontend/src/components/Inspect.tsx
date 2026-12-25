import { Link } from 'react-router-dom'
import { fmt } from '../lib/api'
import type { GeneSpec, Phenotype } from '../lib/types'
import { SpecimenCanvas } from './SpecimenCanvas'

export function GenomeBars({ genome, genes, category, highlight = [] }: { genome: Record<string, number>; genes: GeneSpec[]; category: string; highlight?: string[] }) {
  return (
    <div className="space-y-[5px]">
      {genes.filter((g) => g.category === category).map((g) => {
        const v = genome[g.name]
        const f = (v - g.low) / (g.high - g.low)
        return (
          <div key={g.name} className="grid grid-cols-[170px_1fr_64px] items-center gap-3" title={g.description}>
            <span className={`label normal-case tracking-normal ${highlight.includes(g.name) ? '!text-accent' : ''}`}>{g.name.replace(/_/g, ' ')}</span>
            <div className="relative h-[9px] border hairline">
              {g.kind === 'circular'
                ? <div className="absolute top-0 h-full w-[3px]" style={{ left: `calc(${f * 100}% - 1px)`, background: `hsl(${v * 360},60%,60%)` }} />
                : <div className="h-full bg-[#D6CAB3]" style={{ width: `${Math.max(1, f * 100)}%` }} />}
            </div>
            <span className="mono text-right text-[11px]">{fmt(v)}</span>
          </div>
        )
      })}
    </div>
  )
}

interface Brain { inputs: string[]; outputs: string[]; hidden: number; W1: number[][]; W2: number[][] }

/** Network diagram. Edge thickness = |weight| (orange positive, grey negative); node fill = live activation. */
export function BrainView({ w, live }: { w: Brain; live?: { inputs: number[]; hidden: number[]; outputs: number[] } | null }) {
  const W = 620, H = 300
  const col = [130, 360, W - 90]
  const ys = (n: number) => Array.from({ length: n }, (_, i) => 18 + (i + 0.5) * ((H - 36) / n))
  const yi = ys(w.inputs.length), yh = ys(w.hidden), yo = ys(w.outputs.length)
  const node = (x: number, y: number, a: number | undefined, key: string) => (
    <circle key={key} cx={x} cy={y} r={6} stroke="#756B5E" strokeWidth={0.6}
      fill={a === undefined ? '#EFE7D6' : a >= 0 ? `rgba(255,90,31,${Math.min(1, Math.abs(a))})` : `rgba(19,138,131,${Math.min(1, Math.abs(a)) * 0.8})`} />
  )
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full max-w-[640px]" role="img" aria-label="Neural controller">
      {w.W1.map((row, h) => row.map((wt, i) => (
        <line key={`a${h}-${i}`} x1={col[0]} y1={yi[i]} x2={col[1]} y2={yh[h]} stroke={wt > 0 ? '#FF5A1F' : '#756B5E'} strokeOpacity={Math.min(0.7, Math.abs(wt) / 3)} strokeWidth={Math.min(2.2, Math.abs(wt))} />
      )))}
      {w.W2.map((row, o) => row.map((wt, h) => (
        <line key={`b${o}-${h}`} x1={col[1]} y1={yh[h]} x2={col[2]} y2={yo[o]} stroke={wt > 0 ? '#FF5A1F' : '#756B5E'} strokeOpacity={Math.min(0.7, Math.abs(wt) / 3)} strokeWidth={Math.min(2.2, Math.abs(wt))} />
      )))}
      {yi.map((y, i) => <g key={`i${i}`}>{node(col[0], y, live?.inputs[i], `ni${i}`)}<text x={col[0] - 12} y={y + 3} fontSize={9} textAnchor="end" fill="#756B5E" fontFamily="var(--font-mono)">{w.inputs[i].replace(/_/g, ' ')}</text></g>)}
      {yh.map((y, i) => node(col[1], y, live?.hidden[i], `nh${i}`))}
      {yo.map((y, i) => <g key={`o${i}`}>{node(col[2], y, live?.outputs[i], `no${i}`)}<text x={col[2] + 12} y={y + 3} fontSize={10} fill="#1E1B16" fontFamily="var(--font-mono)">{w.outputs[i]} {live ? fmt(live.outputs[i], 2) : ''}</text></g>)}
    </svg>
  )
}

export interface AncestorItem { id: number; generation: number; birth_tick: number; death_tick: number | null; mutations: number; phenotype: Phenotype }

/** Ancestors oldest → newest at an identical scale, for visual comparison across generations. */
export function AncestryStrip({ items, universe, scale = 3.0, size = 120 }: { items: AncestorItem[]; universe: string; scale?: number; size?: number }) {
  const ordered = [...items].reverse()
  return (
    <div className="flex gap-px overflow-x-auto bg-line pb-px" data-testid="ancestry">
      {ordered.map((a, i) => (
        <Link key={a.id} to={`/organism/${universe}/${a.id}`} className="shrink-0 bg-bg p-2 hover:bg-surface">
          <SpecimenCanvas p={{ ...a.phenotype, id: a.id }} size={size} scale={scale} animate={false} />
          <div className="mono mt-1 text-[10px] text-dim">G{a.generation} · #{a.id}</div>
          <div className="mono text-[10px] text-dim">{i === 0 ? (a.generation === 0 ? 'founder' : 'earliest') : `${a.mutations} changes`}</div>
        </Link>
      ))}
    </div>
  )
}
