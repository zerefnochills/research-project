import { useEffect, useMemo, useRef, useState } from 'react'
import type { Timelines } from '../../../game/core/timeline'
import { MH, MW } from '../../../game/stage2/planet'
import type { Recap2 } from '../../../game/stage2/recap'
import { TILE_PX, drawMap, drawSenses } from '../../../game/stage2/render'
import { creatureSprite } from '../../../game/stage2/sprite'
import { PDEF, PTRAITS, describeAdaptation, formName, type Adaptation, type PTraits } from '../../../game/stage2/traits'
import { START_MYR, alive, fmtMyr, mine, myr, speciesById, type PSpecies, type S2 } from '../../../game/stage2/world'

export const myrShort = (m: number) => (m < 0 ? `${-m} Myr ago` : m === 0 ? 'today' : `+${m} Myr`)

export function Creature({ t, hue, id = 0, size = 64, animate = false, label }: { t: PTraits; hue: number; id?: number; size?: number; animate?: boolean; label?: string }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const c = ref.current
    if (!c) return
    const dpr = Math.min(2, window.devicePixelRatio || 1)
    c.width = size * dpr; c.height = size * dpr
    const ctx = c.getContext('2d')!
    ctx.imageSmoothingEnabled = false
    let raf = 0, last = -1
    const draw = () => {
      const f = animate ? Math.floor(performance.now() / 350) % 2 : 0
      if (f !== last) {
        last = f
        const s = creatureSprite(t, hue, id, f)
        const k = Math.max(1, Math.floor((size * dpr * 0.92) / Math.max(s.w, s.h)))
        ctx.clearRect(0, 0, c.width, c.height)
        ctx.drawImage(s.canvas, Math.round((c.width - s.w * k) / 2), Math.round((c.height - s.h * k) / 2), s.w * k, s.h * k)
      }
      if (animate) raf = requestAnimationFrame(draw)
    }
    draw()
    return () => cancelAnimationFrame(raf)
  }, [t, hue, id, size, animate])
  return <canvas ref={ref} style={{ width: size, height: size }} role="img" aria-label={label ?? formName(t)} />
}

// ------------------------------------------------------------------ tree of life
export function TreeOfLife({ s, selected, onSelect }: { s: S2; selected: number | null; onSelect: (id: number) => void }) {
  const [showAll, setShowAll] = useState(false)
  const rows = useMemo(() => {
    const kids = new Map<number | null, PSpecies[]>()
    for (const sp of s.species) { if (!kids.has(sp.parent)) kids.set(sp.parent, []); kids.get(sp.parent)!.push(sp) }
    const out: { sp: PSpecies; depth: number }[] = []
    const keep = (sp: PSpecies): boolean => sp.extinct === null || showAll || (kids.get(sp.id) ?? []).some(keep)
    const walk = (p: number | null, depth: number) => { for (const sp of kids.get(p) ?? []) if (keep(sp)) { out.push({ sp, depth }); walk(sp.id, depth + 1) } }
    walk(null, 0)
    return out.sort((a, b) => (a.sp.clade === s.clade ? 0 : 1) - (b.sp.clade === s.clade ? 0 : 1))
  }, [s, s.epoch, showAll])
  return (
    <div data-testid="tree-of-life">
      <div className="flex items-center justify-between">
        <p className="label">{alive(s).length} species alive · <span className="text-accent-deep">{mine(s).length} in your lineage</span></p>
        <label className="flex items-center gap-1 text-[12px] text-dim"><input type="checkbox" checked={showAll} onChange={(e) => setShowAll(e.target.checked)} /> extinct too</label>
      </div>
      <ul className="mt-2 space-y-0.5">
        {rows.map(({ sp, depth }) => {
          const mineSp = sp.clade === s.clade
          return (
            <li key={sp.id}>
              <button className={`flex w-full items-center gap-1.5 px-1 py-0.5 text-left text-[12.5px] ${selected === sp.id ? 'bg-[#FFE6D8]' : 'hover:bg-[#F6EFE2]'}`} style={{ paddingLeft: 4 + depth * 12 }} onClick={() => onSelect(sp.id)}>
                <span className="text-dim">{depth ? '└' : '•'}</span>
                {sp.extinct === null ? <Creature t={sp.t} hue={sp.hue} id={sp.id} size={22} /> : <span className="w-[22px] text-center text-dim">†</span>}
                <span className={`min-w-0 flex-1 truncate ${sp.extinct !== null ? 'text-dim line-through' : mineSp ? 'text-accent-deep' : ''}`}>{sp.name}</span>
                <span className="text-[11px] text-dim">{formName(sp.t)}</span>
              </button>
            </li>
          )
        })}
      </ul>
    </div>
  )
}

// ------------------------------------------------------------------ one species: anatomy, ancestry and senses
export function SpeciesPanel({ s, id, still, onSelect }: { s: S2; id: number; still: boolean; onSelect: (id: number) => void }) {
  const sp = speciesById(s, id)
  const ref = useRef<HTMLCanvasElement>(null)
  const [senses, setSenses] = useState<string[]>([])
  useEffect(() => {
    const c = ref.current
    if (!c || !sp || sp.extinct !== null) return
    let raf = 0
    const t0 = performance.now()
    const draw = (now: number) => {
      setSenses((prev) => { const l = drawSenses(c.getContext('2d')!, s, sp, (now - t0) / 1000, still); return prev.join('|') === l.join('|') ? prev : l })
      if (!still) raf = requestAnimationFrame(draw)
    }
    raf = requestAnimationFrame(draw)
    return () => cancelAnimationFrame(raf)
  }, [sp, s, s.epoch, still])
  if (!sp) return <p className="label">Choose a species in the tree of life.</p>
  const chain: PSpecies[] = []
  for (let p: PSpecies | undefined = sp; p; p = p.parent !== null ? speciesById(s, p.parent) : undefined) chain.unshift(p)
  const parts = creatureSprite(sp.t, sp.hue, sp.id).parts
  return (
    <div data-testid="species-panel2">
      <div className="flex items-start gap-3">
        <div className="border-2 border-ink bg-bg"><Creature t={sp.t} hue={sp.hue} id={sp.id} size={112} animate={!still} /></div>
        <div className="min-w-0">
          <div className={`text-[17px] font-bold ${sp.clade === s.clade ? 'text-accent-deep' : ''}`}>{sp.name}</div>
          <div className="text-[13px] text-soft">{formName(sp.t)} · {PDEF.diet.levels![sp.t.diet]}</div>
          <div className="text-[12px] text-dim">{sp.extinct === null ? `Appeared ${myrShort(START_MYR + sp.born)}` : `Extinct ${myrShort(START_MYR + sp.extinct)}`} · {sp.clade === s.clade ? 'your lineage' : 'another lineage'}</div>
          <div className="text-[12px] text-dim">Arose by: {sp.via}</div>
        </div>
      </div>
      {sp.extinct === null && (
        <>
          <h3 className="mt-3 text-[14px] font-medium">Through their senses</h3>
          <canvas ref={ref} width={200} height={110} className="mt-1 w-full border-2 border-ink" style={{ imageRendering: 'pixelated', filter: sp.t.eyes === 1 ? 'grayscale(1)' : 'none' }} aria-label={`What the ${sp.name} perceive`} data-testid="senses" />
          <ul className="mt-1 space-y-0.5 text-[12.5px] text-soft">{senses.map((l, i) => <li key={i}>{l}</li>)}</ul>
        </>
      )}
      <h3 className="mt-3 text-[14px] font-medium">Anatomy</h3>
      <ul className="mt-1 flex flex-wrap gap-1">{parts.map((p) => <li key={p} className="border-2 border-line bg-bg px-1.5 py-0.5 text-[12px]">{p}</li>)}</ul>
      <ul className="mt-2 grid grid-cols-2 gap-x-3 gap-y-0.5 text-[12px]">
        {PTRAITS.map((k) => (
          <li key={k} className="flex items-center justify-between gap-1">
            <span className="truncate text-soft">{PDEF[k].name}</span>
            <span className="flex gap-0.5">{Array.from({ length: PDEF[k].max }, (_, i) => <span key={i} className="h-2 w-1.5 border border-ink" style={{ background: i < sp.t[k] ? PDEF[k].colour : 'transparent' }} />)}</span>
          </li>
        ))}
      </ul>
      <h3 className="mt-3 text-[14px] font-medium">How it evolved</h3>
      <ol className="mt-1 space-y-1">
        {chain.map((c) => (
          <li key={c.id}>
            <button className="flex w-full items-center gap-2 text-left text-[12.5px] hover:text-teal" onClick={() => onSelect(c.id)}>
              <Creature t={c.t} hue={c.hue} id={c.id} size={30} />
              <span className="min-w-0 flex-1"><span className={c.id === sp.id ? 'font-bold' : ''}>{c.name}</span> <span className="text-dim">· {myrShort(START_MYR + c.born)} · {c.via}</span></span>
            </button>
          </li>
        ))}
      </ol>
    </div>
  )
}

// ------------------------------------------------------------------ climate
function Spark({ data, label, unit, colour }: { data: number[]; label: string; unit: string; colour: string }) {
  if (data.length < 2) return null
  const lo = Math.min(...data), hi = Math.max(...data), w = 160, h = 34
  const pts = data.map((v, i) => `${((i / (data.length - 1)) * w).toFixed(1)},${(h - ((v - lo) / Math.max(1e-6, hi - lo)) * (h - 4) - 2).toFixed(1)}`).join(' ')
  return (
    <div>
      <div className="flex justify-between text-[12px]"><span>{label}</span><span className="mono">{data[data.length - 1].toFixed(unit === '°' ? 1 : 2)}{unit}</span></div>
      <svg viewBox={`0 0 ${w} ${h}`} className="h-9 w-full border-2 border-ink bg-bg" preserveAspectRatio="none"><polyline points={pts} fill="none" stroke={colour} strokeWidth="1.5" vectorEffect="non-scaling-stroke" /></svg>
    </div>
  )
}
export function ClimatePanel({ s }: { s: S2 }) {
  const h = s.history
  if (!s.unlocked.includes('climate')) {
    return <p className="text-[13px] text-soft">Your lineage has no way to keep track of the seasons yet. Evolve a <b>complex brain</b> to open the climate records. For now: the world is {s.climate.temp > 6 ? 'warm' : s.climate.temp < -2 ? 'cold' : 'mild'}.</p>
  }
  return (
    <div className="space-y-2" data-testid="climate">
      <Spark data={h.map((x) => x.temp + 14)} label="Average temperature" unit="°" colour="#D6336C" />
      <Spark data={h.map((x) => x.sea)} label="Sea level" unit="" colour="#4C9BD6" />
      <Spark data={h.map((x) => x.o2 * 21)} label="Oxygen in the air" unit="%" colour="#4C9A2A" />
      <Spark data={h.map((x) => x.species)} label="Species alive" unit="" colour="#1E1B16" />
      <Spark data={h.map((x) => x.mine)} label="Your lineage" unit="" colour="#FF5A1F" />
      <p className="text-[12px] text-dim">Carbon dioxide {s.climate.co2.toFixed(2)}× today's baseline.</p>
    </div>
  )
}

// ------------------------------------------------------------------ the choice when your lineage splits
export function AdaptationChoice({ s, onPick }: { s: S2; onPick: (i: number | null) => void }) {
  const p = s.pending!
  const child = speciesById(s, p.child)!
  const parent = speciesById(s, p.parent)!
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === '0') onPick(null); const n = Number(e.key); if (n >= 1 && n <= p.offers.length) onPick(n - 1) }
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  }, [p, onPick])
  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-[rgba(30,27,22,.45)] p-3" role="dialog" aria-modal="true" aria-labelledby="adapt-title">
      <div className="panel panel-accent max-h-[92vh] w-full max-w-[900px] overflow-auto p-5" data-testid="adaptation-choice">
        <div className="kicker">{fmtMyr(myr(s))} · {p.region}</div>
        <h2 id="adapt-title" className="text-[24px] font-bold">Your lineage splits. How will the new species adapt?</h2>
        <p className="text-[13.5px] text-soft">A population of the {parent.name} has drifted apart. The parent species carries on unchanged; the new one takes your choice into its future.</p>
        <div className="mt-4 grid gap-3 md:grid-cols-3">
          {p.offers.map((a: Adaptation, i) => {
            const d = describeAdaptation(child.t, a)
            const after = { ...child.t, [a.trait]: a.to }
            return (
              <button key={i} className="btn flex flex-col items-stretch gap-1 !p-3 text-left" onClick={() => onPick(i)} data-testid={`adapt-${i}`}>
                <span className="flex items-center justify-between"><span className="mono text-dim">{i + 1}</span><span className="h-3 w-3 border-2 border-ink" style={{ background: PDEF[a.trait].colour }} /></span>
                <span className="flex justify-center"><Creature t={after} hue={child.hue} id={child.id} size={104} animate label={d.title} /></span>
                <span className="text-[16px] font-bold">{d.title}</span>
                <span className="text-[12.5px] text-soft"><span className="text-leaf">+</span> {d.pro}</span>
                <span className="text-[12.5px] text-soft"><span className="text-accent-deep">−</span> {d.con}</span>
                {formName(after) !== formName(child.t) && <span className="sticker mt-1 self-start !text-[11px]">Becomes: {formName(after)}</span>}
              </button>
            )
          })}
        </div>
        <button className="btn mt-3 w-full" onClick={() => onPick(null)} data-testid="adapt-none"><span className="mono mr-2 text-dim">0</span>No new adaptation: just a new place</button>
      </div>
    </div>
  )
}

// ------------------------------------------------------------------ parallel worlds
export function MiniMap({ s, width = 240 }: { s: S2; width?: number }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => { const c = ref.current; if (c) drawMap(c.getContext('2d')!, s, { overlay: 'mine', species: null, hover: null, time: 0, target: false }) }, [s, s.epoch])
  return <canvas ref={ref} width={MW * TILE_PX} height={MH * TILE_PX} style={{ width, imageRendering: 'pixelated' }} className="border-2 border-ink" />
}

export function ParallelView({ worlds, origin, onPick, onCancel }: { worlds: S2[]; origin: S2; onPick: (k: number) => void; onCancel: () => void }) {
  return (
    <div className="fixed inset-0 z-[60] overflow-auto bg-bg p-4 pt-20" data-testid="parallel">
      <div className="mx-auto max-w-[1200px]">
        <div className="kicker">Parallel worlds · split {fmtMyr(myr(origin))}</div>
        <h2 className="text-[26px] font-bold">The same planet, three times over</h2>
        <p className="max-w-[70ch] text-[14px] text-soft">Each world started identical. Only chance differs, and choices in them are made blindly. Watch the butterfly effect, then keep the history you prefer. The others are saved as alternate timelines.</p>
        <div className="mt-4 grid gap-4 md:grid-cols-3">
          {worlds.map((w, k) => {
            const m = mine(w)
            const best = m.reduce<PSpecies | null>((a, x) => (!a || x.t.brain * 2 + x.t.realm + x.t.limbs > a.t.brain * 2 + a.t.realm + a.t.limbs ? x : a), null)
            return (
              <div key={k} className="panel p-3">
                <div className="flex items-baseline justify-between"><b>World {String.fromCharCode(65 + k)}</b><span className="mono text-dim">{myrShort(myr(w))}</span></div>
                <MiniMap s={w} width={340} />
                <ul className="mt-2 text-[12.5px] text-soft">
                  <li>Your lineage: <b className="text-ink">{m.length}</b> species{w.over?.cause === 'went extinct' ? ' · extinct' : ''}</li>
                  <li>All life: {alive(w).length} species</li>
                  {best && <li className="flex items-center gap-1">Furthest: <Creature t={best.t} hue={best.hue} id={best.id} size={26} /> {formName(best.t)}</li>}
                  <li>Mass extinctions: {w.stats.massExtinctions}</li>
                </ul>
                <button className="btn btn-solid mt-2 w-full" onClick={() => onPick(k)} data-testid={`world-${k}`}>Continue in world {String.fromCharCode(65 + k)}</button>
              </div>
            )
          })}
        </div>
        <button className="btn mt-4" onClick={onCancel}>Back to the original planet</button>
      </div>
    </div>
  )
}

// ------------------------------------------------------------------ the future (hypothetical)
export function GlimpseView({ future, now, onClose }: { future: S2; now: S2; onClose: () => void }) {
  const m = mine(future)
  const news = future.log.filter((l) => l.epoch > now.epoch && (l.kind === 'era' || l.kind === 'event' || l.kind === 'milestone'))
  return (
    <div className="fixed inset-0 z-[60] overflow-auto bg-bg p-4 pt-20" data-testid="glimpse">
      <div className="mx-auto max-w-[900px]">
        <span className="sticker">HYPOTHETICAL</span>
        <h2 className="mt-2 text-[26px] font-bold">A possible future: {fmtMyr(myr(future))}</h2>
        <p className="text-[14px] text-soft">One way things could go if chance ran differently and nobody intervened. It does not change your planet; the real future will be different.</p>
        <div className="mt-3 grid gap-4 md:grid-cols-[auto_1fr]">
          <MiniMap s={future} width={360} />
          <div>
            <h3 className="text-[15px] font-bold">Your lineage then</h3>
            {m.length ? (
              <ul className="mt-1 grid grid-cols-2 gap-1">{m.slice(0, 10).map((x) => <li key={x.id} className="flex items-center gap-1 text-[12.5px]"><Creature t={x.t} hue={x.hue} id={x.id} size={34} /><span className="truncate">{x.name}</span></li>)}</ul>
            ) : <p className="text-[13px] text-accent-deep">In this future, your lineage is gone.</p>}
            {news.length > 0 && <><h3 className="mt-3 text-[15px] font-bold">What happened</h3><ul className="mt-1 space-y-0.5 text-[12.5px] text-soft">{news.slice(0, 8).map((l, i) => <li key={i}><b className="text-ink">{l.title}</b> {myrShort(START_MYR + l.epoch)}</li>)}</ul></>}
          </div>
        </div>
        <button className="btn btn-solid mt-4" onClick={onClose}>Back to the present</button>
      </div>
    </div>
  )
}

// ------------------------------------------------------------------ recap
export function Recap2Screen({ r, tl, onRewind, onNew, onSave, onStage3 }: { r: Recap2; tl: Timelines; onRewind: (() => void) | null; onNew: () => void; onSave: () => void; onStage3: (() => void) | null }) {
  return (
    <div className="mx-auto max-w-[1000px] px-4 pb-16 pt-24 md:px-6" data-testid="recap2">
      <div className="kicker">{r.span}</div>
      <h1 className="display mt-2 text-[clamp(32px,5vw,64px)]">{r.title}</h1>
      <div className="mt-5 flex gap-3 overflow-x-auto pb-2">
        {r.forms.map((f) => <div key={f.id} className="flex shrink-0 flex-col items-center text-center"><Creature t={f.t} hue={f.hue} id={f.id} size={80} /><span className="w-24 text-[11px] text-dim">{f.form}<br />{myrShort(f.born)}</span></div>)}
      </div>
      <div className="mt-6 grid gap-6 md:grid-cols-[1.4fr_1fr]">
        <div className="space-y-3 text-[16px] leading-relaxed text-soft">{r.story.map((p, i) => <p key={i}>{p}</p>)}</div>
        <div className="space-y-4">
          <dl className="panel grid grid-cols-2 gap-3 p-4">
            {[['Million years', r.myrs], ['Species in your lineage', r.ever], ['Most alive at once', r.peak], ['Still alive', r.living]].map(([k, v]) => <div key={k as string}><dt className="label">{k}</dt><dd className="mono text-[22px]">{v}</dd></div>)}
          </dl>
          {r.decisions.length > 0 && <div className="panel p-4"><h2 className="text-[15px] font-bold">Choices that shaped the tree</h2><ol className="mt-2 space-y-1 text-[13px]">{r.decisions.map((d, i) => <li key={i}>{d.title} <span className="text-dim">· {d.species}, {myrShort(d.myr)} · {d.descendants} descendant species</span></li>)}</ol></div>}
          {tl.branches.length > 1 && <div className="panel p-4"><h2 className="text-[15px] font-bold">Other timelines</h2><ul className="mt-2 space-y-1 text-[13px]">{tl.branches.map((b) => <li key={b.id}>{b.name}: {b.head.summary}</li>)}</ul></div>}
        </div>
      </div>
      <div className="mt-8 flex flex-wrap gap-3">
        {onStage3 && <button className="btn btn-solid" onClick={onStage3}>Download legacy for Stage 3</button>}
        {onRewind && <button className="btn btn-solid" onClick={onRewind} data-testid="recap2-rewind">Rewind</button>}
        <button className="btn" onClick={onNew}>Back to the start</button>
        <button className="btn" onClick={onSave}>Download save file</button>
      </div>
    </div>
  )
}
