import { useEffect, useMemo, useRef, useState } from 'react'
import { fmt } from '../lib/api'

export interface Series { name: string; color: string; points: [number, number][] }

interface Props {
  series: Series[]
  height?: number
  label?: string
  markers?: { x: number; label: string }[]
  onScrub?: (x: number) => void
  cursor?: number | null
}

/** Minimal line chart (SVG). x = tick. */
export function LineChart({ series, height = 140, label, markers = [], onScrub, cursor }: Props) {
  const [hover, setHover] = useState<number | null>(null)
  const box = useRef<HTMLDivElement>(null)
  const [W, setW] = useState(600)
  useEffect(() => {
    if (!box.current) return
    const ro = new ResizeObserver(([e]) => setW(Math.max(200, Math.round(e.contentRect.width))))
    ro.observe(box.current)
    return () => ro.disconnect()
  }, [])
  const H = height
  const pad = { l: 44, r: 8, t: 10, b: 18 }
  const { xmin, xmax, ymin, ymax } = useMemo(() => {
    let xmin = Infinity, xmax = -Infinity, ymin = Infinity, ymax = -Infinity
    for (const s of series) for (const [x, y] of s.points) {
      if (!Number.isFinite(y)) continue
      xmin = Math.min(xmin, x); xmax = Math.max(xmax, x); ymin = Math.min(ymin, y); ymax = Math.max(ymax, y)
    }
    if (!Number.isFinite(xmin)) return { xmin: 0, xmax: 1, ymin: 0, ymax: 1 }
    if (ymax === ymin) { ymax += 1; ymin -= 1 }
    const span = ymax - ymin
    return { xmin, xmax: xmax === xmin ? xmin + 1 : xmax, ymin: ymin - span * 0.05, ymax: ymax + span * 0.05 }
  }, [series])
  const X = (x: number) => pad.l + ((x - xmin) / (xmax - xmin)) * (W - pad.l - pad.r)
  const Y = (y: number) => pad.t + (1 - (y - ymin) / (ymax - ymin)) * (H - pad.t - pad.b)
  const invX = (px: number) => xmin + ((px - pad.l) / (W - pad.l - pad.r)) * (xmax - xmin)
  const hx = hover ?? cursor ?? null
  return (
    <div className="relative" ref={box}>
      {label && <div className="label mb-1">{label}</div>}
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" style={{ height: H }}
        onMouseMove={(e) => {
          const r = (e.currentTarget as SVGSVGElement).getBoundingClientRect()
          setHover(invX(((e.clientX - r.left) / r.width) * W))
        }}
        onMouseLeave={() => setHover(null)}
        onClick={() => hover !== null && onScrub?.(hover)}
        role="img" aria-label={label}>
        {[0, 0.5, 1].map((f) => {
          const y = ymin + f * (ymax - ymin)
          return (
            <g key={f}>
              <line x1={pad.l} x2={W - pad.r} y1={Y(y)} y2={Y(y)} stroke="#3A2A5E" strokeWidth={0.5} />
              <text x={pad.l - 6} y={Y(y) + 3} textAnchor="end" fontSize={9} fill="#A99BC9" fontFamily="var(--font-mono)">{fmt(y, 3)}</text>
            </g>
          )
        })}
        <text x={pad.l} y={H - 4} fontSize={9} fill="#A99BC9" fontFamily="var(--font-mono)">t {fmt(Math.round(xmin))}</text>
        <text x={W - pad.r} y={H - 4} fontSize={9} fill="#A99BC9" textAnchor="end" fontFamily="var(--font-mono)">t {fmt(Math.round(xmax))}</text>
        {markers.map((m, i) => (
          <line key={i} x1={X(m.x)} x2={X(m.x)} y1={pad.t} y2={H - pad.b} stroke="#FF2E88" strokeOpacity={0.35} strokeWidth={0.7}>
            <title>{m.label}</title>
          </line>
        ))}
        {series.map((s) => {
          let d = ''
          let pen = false
          for (const [x, y] of s.points) {
            if (!Number.isFinite(y)) { pen = false; continue }
            d += `${pen ? 'L' : 'M'}${X(x).toFixed(1)},${Y(y).toFixed(1)}`
            pen = true
          }
          return <path key={s.name} d={d} fill="none" stroke={s.color} strokeWidth={1.1} vectorEffect="non-scaling-stroke" />
        })}
        {hx !== null && hx >= xmin && hx <= xmax && <line x1={X(hx)} x2={X(hx)} y1={pad.t} y2={H - pad.b} stroke="#FFF6E5" strokeOpacity={0.3} strokeWidth={0.6} />}
      </svg>
      {hx !== null && hover !== null && (
        <div className="mono absolute right-0 top-0 text-[10px] text-dim">
          t {fmt(Math.round(hx))}{' '}
          {series.map((s) => {
            const pt = s.points.reduce<[number, number] | null>((b, p) => (b === null || Math.abs(p[0] - hx) < Math.abs(b[0] - hx) ? p : b), null)
            return <span key={s.name} style={{ color: s.color }} className="ml-2">{s.name} {fmt(pt?.[1])}</span>
          })}
        </div>
      )}
    </div>
  )
}

export function Sparkline({ values, width = 120, height = 26, color = '#FFF6E5' }: { values: number[]; width?: number; height?: number; color?: string }) {
  const v = values.filter(Number.isFinite)
  if (v.length < 2) return <svg width={width} height={height} />
  const min = Math.min(...v), max = Math.max(...v)
  const d = v.map((y, i) => `${i ? 'L' : 'M'}${((i / (v.length - 1)) * width).toFixed(1)},${(height - 2 - ((y - min) / (max - min || 1)) * (height - 4)).toFixed(1)}`).join('')
  return <svg width={width} height={height} aria-hidden><path d={d} fill="none" stroke={color} strokeWidth={1} /></svg>
}

export const SERIES_COLOURS: Record<string, string> = {
  A: '#A99BC9', B: '#FF2E88', C: '#19E3FF', D: '#FFE14D', E: '#A6FF3A', S: '#FFF6E5',
  'F-B': '#FF8CC0', 'F-C': '#8CF1FF', 'F-D': '#FFF09A', 'F-E': '#D2FF9C',
}
