import { useEffect, useMemo, useRef, useState } from 'react'
import type { Timelines } from '../../game/core/timeline'
import { FORM_NAMES } from '../../game/stage1/text'
import { DEF, TRAITS, canEat, levelName, type Genome, type Trait } from '../../game/stage1/traits'
import { isKin, player, speciesOf, st, type S1, type Species } from '../../game/stage1/world'
import { Portrait } from './Portrait'

const ticks2time = (t: number) => { const s = Math.floor(t / 30); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` }

// ------------------------------------------------------------------ DNA
export function DnaViewer({ s, reduceMotion }: { s: S1; reduceMotion: boolean }) {
  const p = player(s)
  const g = p?.g ?? s.forms[s.forms.length - 1].g
  const founder = s.forms[0].g
  const [sel, setSel] = useState<Trait>('body')
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const c = ref.current
    if (!c) return
    const ctx = c.getContext('2d')!
    let raf = 0
    const W = 152, H = 40
    c.width = W; c.height = H
    const draw = (now: number) => {
      ctx.clearRect(0, 0, W, H)
      const ph = reduceMotion ? 0 : now / 900
      const n = TRAITS.length
      for (let x = 0; x < W; x++) {
        const a = x / 9 + ph
        const y1 = H / 2 + Math.sin(a) * 13, y2 = H / 2 - Math.sin(a) * 13
        const front = Math.cos(a) > 0
        ctx.fillStyle = front ? '#1E1B16' : '#A39684'
        ctx.fillRect(x, Math.round(y1), 1, 2)
        ctx.fillStyle = front ? '#A39684' : '#1E1B16'
        ctx.fillRect(x, Math.round(y2), 1, 2)
        if (x % 8 === 4) {
          const i = Math.floor(x / 8) % n, t = TRAITS[i]
          const lv = g.t[t]
          ctx.fillStyle = lv ? DEF[t].colour : '#D6CAB3'
          const top = Math.min(y1, y2) + 2, h = Math.abs(y1 - y2) - 2
          ctx.fillRect(x - 1, Math.round(top), t === sel ? 3 : 2, Math.max(1, Math.round(h)))
        }
      }
      if (!reduceMotion) raf = requestAnimationFrame(draw)
    }
    raf = requestAnimationFrame(draw)
    return () => cancelAnimationFrame(raf)
  }, [g, sel, reduceMotion])
  const choice = [...s.choices].reverse().find((c) => c.m.trait === sel)
  const d = DEF[sel]
  return (
    <div data-testid="dna-viewer">
      <canvas ref={ref} className="h-20 w-full cursor-pointer" style={{ imageRendering: 'pixelated' }} aria-label="Your DNA as a turning double helix; each coloured rung is one gene"
        onClick={(e) => { const r = e.currentTarget.getBoundingClientRect(); const x = ((e.clientX - r.left) / r.width) * 152; setSel(TRAITS[Math.floor(x / 8) % TRAITS.length]) }} />
      <div className="mt-2 border-2 border-ink bg-bg p-3">
        <div className="flex items-baseline justify-between"><span className="text-[15px] font-medium">{d.name}</span><span className="mono">{g.t[sel]}/{d.max}</span></div>
        <div className="text-[13px] text-accent-deep">{d.levels ? levelName(sel, g.t[sel]) : g.t[sel] ? `level ${g.t[sel]}` : 'not present'}</div>
        <p className="mt-1 text-[12.5px] text-soft"><span className="text-leaf">+</span> {d.pro}</p>
        <p className="text-[12.5px] text-soft"><span className="text-accent-deep">−</span> {d.con}</p>
        {g.t[sel] < d.max && d.can && !d.can(g) && <p className="mt-1 text-[12px] text-dim">To go further: {d.why}.</p>}
        <p className="mt-1 text-[12px] text-dim">{choice ? `You chose a change here in generation ${choice.gen}.` : g.t[sel] !== founder.t[sel] ? 'Changed by blind mutation along the way.' : 'Unchanged since your first ancestor.'}</p>
        {d.science && g.t[sel] > 0 && <p className="mt-1 text-[12px] italic text-dim">{d.science}</p>}
      </div>
      <ul className="mt-3 grid grid-cols-2 gap-x-3 gap-y-1">
        {TRAITS.map((t) => (
          <li key={t}>
            <button className={`flex w-full items-center justify-between gap-2 px-1 py-0.5 text-left text-[12.5px] ${t === sel ? 'bg-[#FFE6D8]' : 'hover:bg-[#F6EFE2]'}`} onClick={() => setSel(t)}>
              <span className="truncate">{DEF[t].name}</span>
              <span className="flex gap-0.5" aria-label={`${g.t[t]} of ${DEF[t].max}`}>
                {Array.from({ length: DEF[t].max }, (_, i) => <span key={i} className="h-2 w-1.5 border border-ink" style={{ background: i < g.t[t] ? DEF[t].colour : 'transparent', opacity: i < founder.t[t] || i >= g.t[t] ? 1 : 1 }} />)}
              </span>
            </button>
          </li>
        ))}
      </ul>
      <div className="mt-3 flex items-center gap-2 text-[12px] text-dim">Pigments <span className="h-3 w-6 border-2 border-ink" style={{ background: `hsl(${g.hue * 360} 50% 56%)` }} /><span className="h-3 w-6 border-2 border-ink" style={{ background: `hsl(${g.hue2 * 360} 55% 42%)` }} /> drift a little every generation.</div>
    </div>
  )
}

// ------------------------------------------------------------------ ancestry
export function Ancestry({ s, onBecome }: { s: S1; onBecome: (species: number) => void }) {
  const me = player(s)
  const tree = useMemo(() => buildTree(s.species), [s.species.length, s.tick - (s.tick % 60)]) // eslint-friendly: refresh every 2 s
  const living = (sp: Species) => sp.extinct === null && sp.count > 0
  return (
    <div data-testid="ancestry">
      <h3 className="text-[14px] font-medium">Your line</h3>
      <p className="label">Each change of form, from your first ancestor to {me ? 'you' : 'the last of your kind'}.</p>
      <ol className="mt-2 flex gap-2 overflow-x-auto pb-2">
        {s.forms.map((f, i) => (
          <li key={i} className="flex w-20 shrink-0 flex-col items-center border-2 border-line bg-bg p-1 text-center">
            <Portrait g={f.g} size={56} label={`Generation ${f.gen}`} />
            <span className="mono text-[13px]">G{f.gen}</span>
            <span className="text-[10.5px] leading-tight text-dim">{FORM_NAMES[f.g.t.body]}</span>
          </li>
        ))}
      </ol>
      <h3 className="mt-4 text-[14px] font-medium">Tree of life</h3>
      <p className="label">Every species in this sea and where it branched from. <span className="text-accent-deep">Orange</span> = your lineage; † = extinct.</p>
      <ul className="mt-2 space-y-0.5 text-[12.5px]">
        {tree.map(({ sp, depth }) => {
          const kin = sp.lin === s.player.lin
          return (
            <li key={sp.id} className="flex items-center gap-1.5" style={{ paddingLeft: depth * 14 }}>
              <span className="text-dim">{depth ? '└' : '•'}</span>
              <span className={`${sp.extinct !== null ? 'text-dim line-through' : kin ? 'text-accent-deep' : ''}`}>{sp.name}</span>
              {sp.extinct !== null ? <span className="text-dim">†</span> : <span className="mono text-dim">{sp.count}</span>}
              {kin && living(sp) && me?.sp !== sp.id && <button className="btn !px-1.5 !py-0 !text-[11px]" onClick={() => onBecome(sp.id)}>Become one</button>}
              {me?.sp === sp.id && <span className="sticker !px-1 !text-[10px]">you</span>}
            </li>
          )
        })}
      </ul>
    </div>
  )
}

function buildTree(species: Species[]) {
  const kids = new Map<number | null, Species[]>()
  for (const sp of species) { const k = sp.parent; if (!kids.has(k)) kids.set(k, []); kids.get(k)!.push(sp) }
  const out: { sp: Species; depth: number }[] = []
  const walk = (p: number | null, depth: number) => { for (const sp of kids.get(p) ?? []) { out.push({ sp, depth }); walk(sp.id, depth + 1) } }
  walk(null, 0)
  return out
}

// ------------------------------------------------------------------ timeline
const KIND_COL: Record<string, string> = { choice: '#FF5A1F', disaster: '#D6336C', era: '#F2B705', species: '#138A83', milestone: '#1E1B16', unlock: '#4B5BD6', death: '#756B5E', story: '#A39684' }

export function TimelinePanel({ s, tl, onRewind, onSwitch }: { s: S1; tl: Timelines; onRewind: (branch: string, index: number) => void; onSwitch: (id: string) => void }) {
  const events = s.log.filter((l) => l.kind !== 'story')
  const end = Math.max(1, s.tick)
  const snaps = tl.branch.snapshots
  return (
    <div data-testid="timeline">
      <h3 className="text-[14px] font-medium">Evolution so far</h3>
      <div className="relative mt-2 h-8 border-2 border-ink bg-bg">
        {events.map((e, i) => (
          <span key={i} className="absolute top-0 h-full w-[3px]" style={{ left: `${(e.tick / end) * 100}%`, background: KIND_COL[e.kind] ?? '#756B5E' }} title={`${ticks2time(e.tick)} · ${e.title}`} />
        ))}
      </div>
      <div className="mt-1 flex justify-between text-[11px] text-dim"><span>0:00</span><span>{ticks2time(end)}</span></div>
      <ul className="mt-2 flex flex-wrap gap-x-3 text-[11px] text-dim">
        {(['choice', 'disaster', 'era', 'species', 'milestone', 'unlock'] as const).map((k) => <li key={k} className="flex items-center gap-1"><span className="h-2 w-2" style={{ background: KIND_COL[k] }} />{k}</li>)}
      </ul>

      <h3 className="mt-4 text-[14px] font-medium">Rewind</h3>
      <p className="label">Go back to any saved moment. If you change what happens, the old future is kept as its own timeline.</p>
      <ol className="mt-2 max-h-56 space-y-1 overflow-auto pr-1" data-testid="snapshots">
        {snaps.map((sn, i) => ({ sn, i })).reverse().map(({ sn, i }) => (
          <li key={i} className="flex items-center justify-between gap-2 text-[12.5px]">
            <span><span className="mono text-dim">{ticks2time(sn.tick)}</span> {sn.label || 'Saved moment'}</span>
            <button className="btn !px-2 !py-0.5 !text-[12px]" onClick={() => onRewind(tl.current, i)} disabled={i === snaps.length - 1 && sn.tick === s.tick}>Go back</button>
          </li>
        ))}
        {!snaps.length && <li className="label">Moments are saved every few seconds while you play.</li>}
      </ol>

      <h3 className="mt-4 text-[14px] font-medium">Timelines</h3>
      <ul className="mt-1 space-y-1" data-testid="branches">
        {tl.branches.map((b) => (
          <li key={b.id} className={`flex items-center justify-between gap-2 border-2 px-2 py-1 text-[12.5px] ${b.id === tl.current ? 'border-accent bg-[#FFE6D8]' : 'border-line'}`}>
            <span>
              <span className="font-medium">{b.name}</span>{b.parent && <span className="text-dim"> · from {b.parent} at {ticks2time(b.forkTick ?? 0)}</span>}
              <span className="block text-[11.5px] text-dim">{b.head.summary || 'just begun'} · {b.head.alive ? 'alive' : 'extinct'}</span>
            </span>
            {b.id !== tl.current && <button className="btn !px-2 !py-0.5 !text-[12px]" onClick={() => onSwitch(b.id)}>Switch</button>}
          </li>
        ))}
      </ul>
      <h3 className="mt-4 text-[14px] font-medium">Log</h3>
      <ol className="mt-1 max-h-60 space-y-1 overflow-auto text-[12.5px]">
        {[...events].reverse().slice(0, 60).map((e, i) => (
          <li key={i} className="flex gap-2"><span className="mt-1 h-2 w-2 shrink-0" style={{ background: KIND_COL[e.kind] }} /><span><span className="mono text-dim">{ticks2time(e.tick)}</span> <span className="font-medium">{e.title}</span>{e.text && <span className="text-soft"> {e.text}</span>}</span></li>
        ))}
      </ol>
    </div>
  )
}

// ------------------------------------------------------------------ field guide
export function FieldGuide({ s }: { s: S1 }) {
  const me = player(s)
  const alive = s.species.filter((x) => x.extinct === null && x.count > 0).sort((a, b) => b.count - a.count)
  const rep = (sp: Species) => s.orgs.find((o) => o.sp === sp.id)?.g ?? sp.rep
  const relation = (g: Genome) => {
    if (!me) return ''
    const a = st(me.g), b = st(g)
    if (canEat(g, b, me.g, a)) return 'can eat you'
    if (canEat(me.g, a, g, b)) return 'you can eat it'
    return 'harmless to you'
  }
  return (
    <div data-testid="field-guide">
      <p className="label">{alive.length} species alive · {s.species.length - alive.length} extinct</p>
      <ul className="mt-2 space-y-1.5">
        {alive.map((sp) => {
          const g = rep(sp)
          const kin = sp.lin === s.player.lin
          const rel = relation(g)
          return (
            <li key={sp.id} className="flex items-center gap-2 border-2 border-line bg-bg p-1.5">
              <Portrait g={g} size={44} />
              <div className="min-w-0 flex-1">
                <div className={`truncate text-[13px] ${kin ? 'text-accent-deep' : ''}`}>{sp.name}{sp.smart && ' · smart'}</div>
                <div className="text-[11.5px] text-dim">{FORM_NAMES[g.t.body]} · {kin ? 'your lineage' : rel}</div>
              </div>
              <span className="mono">{sp.count}</span>
            </li>
          )
        })}
      </ul>
    </div>
  )
}

export function OrgCard({ s, id, onBecome, onClose, guide }: { s: S1; id: number; onBecome: (id: number) => void; onClose: () => void; guide: boolean }) {
  const o = s.orgs.find((x) => x.id === id)
  const me = player(s)
  if (!o) return null
  const sp = speciesOf(s, o.sp)
  const kin = isKin(s, o)
  const a = me ? st(me.g) : null, b = st(o.g)
  const rel = !me || o === me ? '' : canEat(o.g, b, me.g, a!) ? 'Danger: it can eat you.' : canEat(me.g, a!, o.g, b) ? 'You could eat it.' : 'Harmless to you.'
  return (
    <div className="panel w-60 p-3" data-testid="org-card">
      <div className="flex items-start justify-between gap-2">
        <div>
          <div className="text-[14px] font-medium">{o === me ? 'You' : kin ? 'Your kin' : guide ? sp?.name : 'Unknown organism'}</div>
          <div className="text-[12px] text-dim">{guide || kin ? sp?.name : 'Evolve ganglia to tell species apart'}</div>
        </div>
        <button className="btn !px-1.5 !py-0 !text-[12px]" onClick={onClose} aria-label="Close">×</button>
      </div>
      <div className="flex justify-center"><Portrait g={o.g} size={84} animate /></div>
      <p className={`text-[12.5px] ${rel.startsWith('Danger') ? 'text-accent-deep' : 'text-soft'}`}>{rel}</p>
      <p className="text-[12px] text-dim">{FORM_NAMES[o.g.t.body]} · generation {o.gen}</p>
      {kin && o !== me && <button className="btn btn-solid mt-2 w-full" onClick={() => onBecome(o.id)}>Become this one</button>}
    </div>
  )
}
