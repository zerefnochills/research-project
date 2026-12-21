import { useNavigate } from 'react-router-dom'
import type { Phenotype } from '../lib/types'

export interface TreeNode { id: number; parent: number | null; birth_tick: number; death_tick: number | null; generation: number; phenotype: Phenotype }
export interface TreeRow { node: TreeNode; row: number; parentRow: number | null; depth: number }

/** Depth-first rows: every organism gets its own row, children directly under their parent,
 *  siblings in birth order. Nodes whose parent is not in the set become roots. */
export function layoutTree(nodes: TreeNode[]): TreeRow[] {
  const ids = new Set(nodes.map((n) => n.id))
  const kids = new Map<number | null, TreeNode[]>()
  for (const n of nodes) {
    const p = n.parent !== null && ids.has(n.parent) ? n.parent : null
    kids.set(p, [...(kids.get(p) ?? []), n])
  }
  for (const list of kids.values()) list.sort((a, b) => a.birth_tick - b.birth_tick || a.id - b.id)
  const out: TreeRow[] = []
  const visit = (n: TreeNode, parentRow: number | null, depth: number) => {
    const row = out.length
    out.push({ node: n, row, parentRow, depth })
    for (const c of kids.get(n.id) ?? []) visit(c, row, depth + 1)
  }
  for (const r of kids.get(null) ?? []) visit(r, null, 0)
  return out
}

const ROW = 15, GUTTER = 64, PAD_R = 16, TOP = 22

/** Genealogy chart: one row per organism, lifespan drawn as a line in its own primary colour
 *  (birth → death, or → now if alive), elbow connectors at each birth. */
export function FamilyTree({ nodes, focus, universe, now, width = 900 }: { nodes: TreeNode[]; focus: number; universe: string; now: number; width?: number }) {
  const nav = useNavigate()
  const rows = layoutTree(nodes)
  if (!rows.length) return null
  const t0 = Math.min(...nodes.map((n) => n.birth_tick))
  const t1 = Math.max(...nodes.map((n) => n.death_tick ?? now)) // extends to now only if someone is alive
  const span = Math.max(1, t1 - t0)
  const x = (t: number) => GUTTER + ((t - t0) / span) * (width - GUTTER - PAD_R)
  const y = (r: number) => TOP + r * ROW + ROW / 2
  const H = TOP + rows.length * ROW + 6
  const ticks = Array.from({ length: 5 }, (_, i) => Math.round(t0 + (span * i) / 4))
  return (
    <svg width={width} height={H} viewBox={`0 0 ${width} ${H}`} className="block" role="img" aria-label={`Family tree of ${rows.length} organisms`} data-testid="family-tree">
      {ticks.map((t, i) => (
        <g key={t}>
          <line x1={x(t)} x2={x(t)} y1={TOP - 6} y2={H} stroke="#1c1c1c" />
          <text x={x(t)} y={10} fill="#8B8B86" fontSize={9} textAnchor={i === 0 ? 'start' : i === 4 ? 'end' : 'middle'} className="mono">t {t}</text>
        </g>
      ))}
      {rows.map(({ node: n, row, parentRow }) => {
        const yy = y(row), xb = x(n.birth_tick), xe = x(n.death_tick ?? now)
        const isFocus = n.id === focus
        return (
          <g key={n.id} className="cursor-pointer" onClick={() => nav(`/organism/${universe}/${n.id}`)}>
            <title>{`#${n.id} · G${n.generation} · born t ${n.birth_tick}${n.death_tick !== null ? ` · died t ${n.death_tick}` : ' · alive'}`}</title>
            <rect x={0} y={yy - ROW / 2} width={width} height={ROW} fill={isFocus ? '#1a0f0a' : 'transparent'} />
            {parentRow !== null && <path d={`M${xb},${y(parentRow)} V${yy}`} stroke="#3a3a38" fill="none" />}
            <line x1={xb} x2={Math.max(xe, xb + 1)} y1={yy} y2={yy} stroke={n.phenotype.primary_rgb} strokeWidth={isFocus ? 3 : 2} strokeOpacity={n.death_tick === null ? 1 : 0.55} />
            {n.death_tick !== null && <line x1={xe} x2={xe} y1={yy - 3} y2={yy + 3} stroke="#8B8B86" />}
            <circle cx={xb} cy={yy} r={isFocus ? 3.5 : 2.5} fill={isFocus ? '#FF5A1F' : n.phenotype.primary_rgb} />
            <text x={4} y={yy + 3} fontSize={9.5} fill={isFocus ? '#FF5A1F' : '#8B8B86'} className="mono">#{n.id}</text>
          </g>
        )
      })}
    </svg>
  )
}
