import { useCallback, useEffect, useRef, useState } from 'react'
import type { Legacy } from '../game/core/stage'
import type { Chapter } from '../game/stage3/world'
import { AdaptationChoice, ClimatePanel, GlimpseView, ParallelView, Recap2Screen, SpeciesPanel, TreeOfLife, myrShort } from '../components/evolve/planet/PlanetParts'
import { Transition, type Cinematic } from '../components/evolve/Transition'
import { Sound } from '../game/core/audio'
import { AUTOSAVE_KEY, downloadText, makeSave } from '../game/core/save'
import { rint } from '../game/core/rng'
import { Timelines } from '../game/core/timeline'
import { BIOMES, MH, MW } from '../game/stage2/planet'
import { buildLegacy2, buildRecap2, type Recap2 } from '../game/stage2/recap'
import { TILE_PX, drawGlobe, drawMap } from '../game/stage2/render'
import {
  TOOLS, adapt, alive, applyTool as applyPlanetTool, describeTile, fmtMyr, glimpse, mine, myr, parallelWorlds, speciesById, step, decode, type S2,
} from '../game/stage2/world'

type Tab = 'life' | 'species' | 'planet' | 'timeline'
const SPEEDS = [1, 2, 4, 8]
const SNAP_EVERY = 10
const head = (s: S2) => ({ tick: s.epoch, summary: `${myrShort(myr(s))} · ${mine(s).length} species`, alive: !(s.over?.cause === 'went extinct') })

export interface PlanetStart { s: S2; tl?: Timelines; fresh: boolean }

export default function PlanetGame({ start, reduceMotion, onExit, onStage3 }: { start: PlanetStart; reduceMotion: boolean; onExit: () => void; onStage3?: (legacy: Legacy, saga: Chapter[]) => void }) {
  const game = useRef<{ s: S2; tl: Timelines }>({ s: start.s, tl: start.tl ?? new Timelines() })
  const [, setV] = useState(0)
  const bump = useCallback(() => setV((v) => v + 1), [])
  const [paused, setPaused] = useState(false)
  const [speed, setSpeed] = useState(1)
  const [tab, setTab] = useState<Tab>('life')
  const [selected, setSelected] = useState<number | null>(start.s.clade)
  const [overlay, setOverlay] = useState<'mine' | 'species' | 'none'>('mine')
  const [hover, setHover] = useState<number | null>(null)
  const [tool, setTool] = useState<string | null>(null)
  const [msg, setMsg] = useState('')
  const [narr, setNarr] = useState('')
  const [cine, setCine] = useState<Cinematic | null>(start.fresh ? { title: 'A living planet', subtitle: `${fmtMyr(myr(start.s))}. Your lineage leaves the pond for a whole world.` } : null)
  const queue = useRef<Cinematic[]>([])
  const [toasts, setToasts] = useState<{ id: number; title: string; text: string; science?: string }[]>([])
  const [worlds, setWorlds] = useState<S2[] | null>(null)
  const [future, setFuture] = useState<S2 | null>(null)
  const [recap, setRecap] = useState<Recap2 | null>(start.s.over ? buildRecap2(start.s) : null)
  const [menu, setMenu] = useState(false)
  const lastLog = useRef(start.fresh ? 0 : start.s.log.length)
  const mapRef = useRef<HTMLCanvasElement>(null)
  const globeRef = useRef<HTMLCanvasElement>(null)
  const sound = useRef(new Sound())
  const toastId = useRef(0)
  const run = useRef({ paused, speed, blocked: false })
  run.current = { paused, speed, blocked: cine !== null || worlds !== null || future !== null }

  useEffect(() => {
    const g = game.current
    if (!g.tl.branch.snapshots.length) g.tl.record(g.s.epoch, 'Arrival on the planet', JSON.stringify(g.s), head(g.s))
  }, [])
  const s = game.current.s
  const soundOn = s.unlocked.includes('sound')
  useEffect(() => { sound.current.setEnabled(soundOn && !recap) }, [soundOn, recap])
  useEffect(() => () => sound.current.stop(), [])

  const queueCine = useCallback((c: Cinematic) => { if (run.current.blocked || queue.current.length) queue.current.push(c); else setCine(c) }, [])
  const toast = useCallback((t: { title: string; text: string; science?: string }) => {
    const id = ++toastId.current
    setToasts((x) => [...x.slice(-2), { ...t, id }])
    setTimeout(() => setToasts((x) => x.filter((y) => y.id !== id)), t.science ? 9000 : 6000)
  }, [])

  const digest = useCallback((s2: S2) => {
    const fresh = s2.log.slice(lastLog.current)
    lastLog.current = s2.log.length
    for (const e of fresh) {
      if (e.kind === 'story' || e.kind === 'species' || e.kind === 'choice' || e.kind === 'tool') setNarr(e.text)
      if (e.kind === 'event') { setNarr(e.text); toast({ title: e.title, text: e.text, science: e.science }); sound.current.play('danger'); const g = game.current; g.tl.record(s2.epoch, `Before: ${e.title}`, JSON.stringify(s2), head(s2)) }
      if (e.kind === 'milestone') { toast({ title: e.title, text: e.text, science: e.science }); sound.current.play('milestone') }
      if (e.kind === 'unlock') { toast({ title: `Unlocked: ${e.title}`, text: e.text }); sound.current.play('unlock') }
      if (e.kind === 'era') { setNarr(e.text); queueCine({ title: e.title, subtitle: e.text, tone: e.key === 'mass_extinction' || e.key === 'clade_extinct' ? 'dark' : 'light' }) }
    }
  }, [queueCine, toast])

  // ------------------------------------------------------------------ the loop: epochs at a steady pace, drawing every frame
  useEffect(() => {
    if (recap) return
    let raf = 0, last = performance.now(), acc = 0, lastSave = performance.now(), lastUi = 0
    const t0 = performance.now()
    const loop = (now: number) => {
      const g = game.current
      const dt = Math.min(0.25, (now - last) / 1000)
      last = now
      const r = run.current
      const live = worlds
      if (!r.paused && !r.blocked && !g.s.pending && !g.s.over) {
        acc += dt * r.speed
        let n = Math.min(Math.floor(acc), 8)
        acc -= Math.floor(acc)
        if (n > 0 && g.tl.pendingFork) g.tl.resume()
        while (n-- > 0) {
          step(g.s)
          if (g.s.epoch % SNAP_EVERY === 0) g.tl.record(g.s.epoch, '', JSON.stringify(g.s), head(g.s))
          if (g.s.pending || g.s.over) break
        }
        if (g.s.log.length !== lastLog.current) digest(g.s)
        if (g.s.pending) sound.current.play('choose')
        const over = g.s.over as S2['over'] // step() may have ended the game
        if (over) {
          g.tl.record(g.s.epoch, over.cause === 'went extinct' ? 'Extinction' : 'The far future', JSON.stringify(g.s), head(g.s))
          setRecap(buildRecap2(g.s))
        }
      } else if (live && !r.paused) {
        // parallel worlds run side by side
        acc += dt * r.speed * 3 // parallel worlds run faster, so the divergence shows
        let n = Math.min(Math.floor(acc), 6)
        acc -= Math.floor(acc)
        while (n-- > 0) for (const w of live) { if (w.pending) adapt(w, rint(w.rng, w.pending.offers.length)); step(w) }
      }
      const time = (now - t0) / 1000
      if (mapRef.current) drawMap(mapRef.current.getContext('2d')!, g.s, { overlay: overlay === 'species' && selected !== null ? 'species' : overlay === 'mine' ? 'mine' : 'none', species: selected, hover, time, target: !!tool && !!TOOLS.find((x) => x.key === tool)?.needsTile })
      if (globeRef.current) drawGlobe(globeRef.current.getContext('2d')!, g.s, time, reduceMotion)
      if (now - lastUi > 250) { lastUi = now; bump() }
      if (now - lastSave > 20000 && !g.s.over) { lastSave = now; try { localStorage.setItem(AUTOSAVE_KEY, saveText(8)) } catch { /* best effort */ } }
      raf = requestAnimationFrame(loop)
    }
    raf = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(raf)
  }, [recap, worlds, overlay, selected, hover, tool, reduceMotion, digest, bump]) // eslint-disable-line react-hooks/exhaustive-deps

  // keyboard
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement
      if (el.tagName === 'INPUT' || el.tagName === 'SELECT' || game.current.s.pending) return
      if (e.key === 'p' || e.key === ' ') { e.preventDefault(); setPaused((x) => !x) }
      if (['1', '2', '3', '4'].includes(e.key)) setSpeed(SPEEDS[Number(e.key) - 1])
      if (e.key === 'Escape') setTool(null)
    }
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  }, [])

  // dev/test hook
  useEffect(() => {
    if (!import.meta.env.DEV) return
    ;(window as unknown as Record<string, unknown>).__planet = { state: () => game.current.s, run: (n: number) => { for (let i = 0; i < n && !game.current.s.pending && !game.current.s.over; i++) step(game.current.s) } }
  }, [])

  const saveText = (per = 30) => {
    const g = game.current
    return JSON.stringify(makeSave('planet', g.s.seed, JSON.stringify(g.s), g.tl.toJSON(per), g.s.unlocked.includes('sapience') ? buildLegacy2(g.s) : undefined))
  }
  const download = () => downloadText(`evolve-planet-${game.current.s.seed}-${myrShort(myr(game.current.s)).replace(/\s+/g, '')}.json`, saveText())

  const pick = (i: number | null) => {
    const g = game.current
    adapt(g.s, i)
    g.tl.record(g.s.epoch, `Choice: ${g.s.choices[g.s.choices.length - 1]?.title ?? 'no adaptation'}`, JSON.stringify(g.s), head(g.s))
    digest(g.s)
    sound.current.play('divide')
    const last = g.s.choices[g.s.choices.length - 1]
    if (last) setSelected(last.species)
    bump()
  }
  const applyTool = (key: string, tile?: number) => {
    const g = game.current
    const err = applyPlanetTool(g.s, key, { species: selected ?? undefined, tile })
    setTool(null)
    setMsg(err ? `Cannot do that: ${err}.` : '')
    if (!err) { digest(g.s); g.tl.record(g.s.epoch, TOOLS.find((x) => x.key === key)!.name, JSON.stringify(g.s), head(g.s)) }
    bump()
  }
  const rewind = (branch: string, index: number) => {
    const g = game.current
    g.s = JSON.parse(g.tl.rewind(branch, index)) as S2
    lastLog.current = g.s.log.length
    setRecap(null); setPaused(true); setNarr('Time rewinds. Play on: if things go differently, a new timeline begins.')
    bump()
  }
  const switchTo = (id: string) => {
    const g = game.current
    if (!g.s.over) g.tl.record(g.s.epoch, '', JSON.stringify(g.s), head(g.s))
    const d = g.tl.switchTo(id)
    if (!d) return
    g.s = JSON.parse(d) as S2
    lastLog.current = g.s.log.length
    setRecap(g.s.over ? buildRecap2(g.s) : null); setPaused(true); bump()
  }
  const openParallel = () => {
    const g = game.current
    g.tl.record(g.s.epoch, 'Before the split into parallel worlds', JSON.stringify(g.s), head(g.s))
    setWorlds(parallelWorlds(g.s, 3))
  }
  const keepWorld = (k: number) => {
    const g = game.current
    const w = worlds![k]
    w.parallel = undefined
    g.tl.forkWith(`Parallel world ${String.fromCharCode(65 + k)}`, w.epoch, JSON.stringify(w), head(w))
    g.s = w
    lastLog.current = w.log.length
    setWorlds(null)
    if (w.over) setRecap(buildRecap2(w))
    bump()
  }

  const goStage3 = () => {
    const g0 = game.current
    try { localStorage.setItem(AUTOSAVE_KEY, saveText(8)) } catch { /* best effort */ }
    const saga: Chapter[] = []
    if (g0.s.originStory?.length) saga.push({ title: 'Stage 1 · From a single cell', story: g0.s.originStory })
    saga.push({ title: 'Stage 2 · A living planet', story: buildRecap2(g0.s).story })
    onStage3?.(buildLegacy2(g0.s), saga)
  }

  // ------------------------------------------------------------------ render
  const g = game.current
  if (recap) {
    const snaps = g.tl.branch.snapshots
    const back = snaps.filter((x) => x.tick < g.s.epoch - 30)
    return (
      <>
        {cine && <Transition c={cine} reduceMotion={reduceMotion} onDone={() => setCine(queue.current.shift() ?? null)} />}
        <Recap2Screen r={recap} tl={g.tl} onSave={download} onNew={onExit}
          onRewind={back.length || snaps.length > 1 ? () => rewind(g.tl.current, snaps.indexOf(back.length ? back[back.length - 1] : snaps[0])) : null}
          onStage3={recap.sapient && onStage3 ? goStage3 : null} />
      </>
    )
  }
  const colour = s.unlocked.includes('colour')
  const sel = selected !== null ? speciesById(s, selected) : undefined
  const hoverInfo = hover !== null ? describeTile(s, hover) : null
  const hereCount = hover !== null ? alive(s).filter((x) => decode(x.pop)[hover] > 0.05).length : 0
  const targetTool = tool ? TOOLS.find((x) => x.key === tool) : undefined
  const tileAt = (e: React.MouseEvent<HTMLCanvasElement>) => { const r = e.currentTarget.getBoundingClientRect(); const x = Math.floor(((e.clientX - r.left) / r.width) * MW), y = Math.floor(((e.clientY - r.top) / r.height) * MH); return x >= 0 && y >= 0 && x < MW && y < MH ? y * MW + x : null }
  const era = myr(s) < -485 ? 'Cambrian-like seas' : myr(s) < -360 ? 'Age of fishes' : myr(s) < -250 ? 'Age of forests' : myr(s) < -66 ? 'Age of giants' : myr(s) < 0 ? 'Recent ages' : 'Hypothetical future'

  return (
    <main className="mx-auto w-full max-w-[1500px] px-3 pb-6 pt-16 md:px-5" style={{ filter: colour ? 'none' : 'grayscale(1) contrast(1.04)' }} data-testid="planet-game" data-colour={colour ? 'on' : 'off'}>
      <div className="flex flex-wrap items-center gap-2 py-2" data-tour="planet-time">
        <span className="sticker">STAGE 2 · A GAME</span>
        <div className="mr-auto">
          <div className="mono text-[22px] leading-none" data-testid="myr">{fmtMyr(myr(s))}</div>
          <div className="text-[12px] text-dim">{era} · {alive(s).length} species alive · your lineage {mine(s).length}</div>
        </div>
        <button className="btn !px-3" onClick={() => setPaused((x) => !x)}>{paused ? 'Play' : 'Pause'}</button>
        {SPEEDS.map((v) => <button key={v} className={`btn !px-2.5 ${speed === v ? 'btn-accent' : ''}`} onClick={() => setSpeed(v)} aria-label={`${v} million years per second`}>{v}×</button>)}
        <button className="btn" onClick={openParallel} data-testid="open-parallel">Parallel worlds</button>
        {s.unlocked.includes('foresight') ? <button className="btn" onClick={() => setFuture(glimpse(s, 50))} data-testid="glimpse">Glimpse the future</button>
          : <button className="btn" disabled title="Needs a large brain in your lineage">Glimpse the future</button>}
        <div className="relative">
          <button className="btn" onClick={() => setMenu((m) => !m)}>Game</button>
          {menu && <div className="panel absolute right-0 z-30 mt-2 flex w-48 flex-col gap-1.5 p-2" onClick={() => setMenu(false)}>
            <button className="btn" onClick={download} data-testid="save2">Download save</button>
            <button className="btn" onClick={() => { try { localStorage.setItem(AUTOSAVE_KEY, saveText(8)) } catch { /* best effort */ } onExit() }}>Save and quit</button>
          </div>}
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-[1fr_400px]">
        <section>
          <div className="panel relative p-0" data-tour="planet-map">
            <canvas ref={mapRef} width={MW * TILE_PX} height={MH * TILE_PX} className={`block w-full ${targetTool?.needsTile ? 'cursor-crosshair' : 'cursor-pointer'}`} style={{ imageRendering: 'pixelated' }}
              onMouseMove={(e) => setHover(tileAt(e))} onMouseLeave={() => setHover(null)} data-testid="planet-map"
              onClick={(e) => {
                const i = tileAt(e)
                if (i === null) return
                if (targetTool?.needsTile) { applyTool(targetTool.key, i); return }
                const here = alive(s).filter((x) => decode(x.pop)[i] > 0.05).sort((a, b) => (a.clade === s.clade ? -1 : 1) - (b.clade === s.clade ? -1 : 1) || decode(b.pop)[i] - decode(a.pop)[i])
                if (here[0]) { setSelected(here[0].id); setTab('species'); setOverlay('species') }
              }} aria-label="Map of the planet" />
            <canvas ref={globeRef} width={96} height={96} className="pointer-events-none absolute right-2 top-2 hidden w-24 md:block" style={{ imageRendering: 'pixelated' }} aria-hidden />
            {hoverInfo && <div className="pointer-events-none absolute bottom-2 left-2 border-2 border-ink bg-surface px-2 py-1 text-[12px]">{BIOMES[hoverInfo.biome]} · {Math.round(hoverInfo.temp)}° · {hereCount} species{targetTool?.needsTile ? ` · click: ${targetTool.name}` : ''}</div>}
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[12.5px]">
            <span className="label">Show:</span>
            {(['mine', 'species', 'none'] as const).map((o) => <button key={o} className={`btn !px-2 !py-0.5 !text-[12px] ${overlay === o ? 'btn-accent' : ''}`} onClick={() => setOverlay(o)}>{o === 'mine' ? 'your lineage' : o === 'species' ? 'selected species' : 'just the planet'}</button>)}
            <span className="ml-auto text-dim">Temp {Math.round(s.climate.temp + 14)}° · sea {s.climate.sea >= 0 ? '+' : ''}{(s.climate.sea * 100).toFixed(0)} m · O₂ {(s.climate.o2 * 21).toFixed(0)}%</span>
          </div>

          <div className="panel mt-3 p-3" data-tour="planet-tools" data-testid="tools">
            <div className="flex items-center justify-between">
              <h2 className="text-[15px] font-bold">Shape the planet</h2>
              <div className="flex items-center gap-2 text-[12.5px]"><span>Influence</span>
                <span className="flex gap-0.5" aria-label={`${Math.floor(s.influence)} of 10 influence`} data-testid="influence">{Array.from({ length: 10 }, (_, i) => <span key={i} className="h-3 w-2 border border-ink" style={{ background: i < Math.floor(s.influence) ? '#FF5A1F' : 'transparent' }} />)}</span>
              </div>
            </div>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {TOOLS.map((t) => (
                <button key={t.key} className={`btn !px-2 !py-1 !text-[12.5px] ${tool === t.key ? 'btn-accent' : ''}`} disabled={s.influence < t.cost || !!s.over} title={t.text} data-testid={`tool-${t.key}`}
                  onClick={() => (t.needsTile ? setTool(tool === t.key ? null : t.key) : applyTool(t.key))}>{t.name} <span className="mono text-dim">{t.cost}</span></button>
              ))}
            </div>
            <p className="mt-1.5 text-[12px] text-dim">{targetTool ? `${targetTool.text} Click a place on the map (Esc to cancel).` : msg || 'Influence slowly returns. Every change has knock-on effects you cannot fully predict. Nurture and Spur act on the selected species.'}</p>
          </div>
        </section>

        <aside className="panel flex max-h-[calc(100vh-7rem)] flex-col p-0" data-tour="planet-panels">
          <div className="flex border-b-2 border-line" role="tablist">
            {(['life', 'species', 'planet', 'timeline'] as Tab[]).map((k) => (
              <button key={k} role="tab" aria-selected={tab === k} className={`flex-1 px-2 py-2 text-[13.5px] ${tab === k ? 'bg-accent text-ink' : 'text-soft hover:text-teal'}`} onClick={() => setTab(k)} data-testid={`ptab-${k}`}>
                {{ life: 'Tree of life', species: 'Species', planet: 'Climate', timeline: 'Timeline' }[k]}
              </button>
            ))}
          </div>
          <div className="flex-1 overflow-auto p-3">
            {tab === 'life' && <TreeOfLife s={s} selected={selected} onSelect={(id) => { setSelected(id); setTab('species'); setOverlay('species') }} />}
            {tab === 'species' && (selected !== null ? <SpeciesPanel s={s} id={selected} still={reduceMotion} onSelect={setSelected} /> : <p className="label">Choose a species in the tree of life or on the map.</p>)}
            {tab === 'planet' && <ClimatePanel s={s} />}
            {tab === 'timeline' && <PlanetTimeline s={s} tl={g.tl} onRewind={rewind} onSwitch={switchTo} />}
          </div>
          {sel && tab !== 'species' && <div className="border-t-2 border-line px-3 py-2 text-[12.5px]">Selected: <b className={sel.clade === s.clade ? 'text-accent-deep' : ''}>{sel.name}</b></div>}
        </aside>
      </div>

      {s.unlocked.includes('sapience') && onStage3 && <div className="panel panel-sun mt-3 flex flex-wrap items-center justify-between gap-2 p-3" data-testid="to-stage3"><span className="text-[14px]">A species of your lineage thinks, plans and speaks. You can live one life among them.</span><button className="btn btn-solid" onClick={goStage3} data-testid="go-stage3">Stage 3: one life</button></div>}
      <div className="panel mt-3 p-3" data-testid="narrator2">
        <div className="label">{s.unlocked.includes('language') ? 'Narrator' : 'Observations'}</div>
        <p className="text-[14.5px]">{narr || s.log[s.log.length - 1]?.text}</p>
      </div>

      <div className="pointer-events-none fixed right-3 top-20 z-40 flex w-[min(380px,calc(100vw-24px))] flex-col gap-2" aria-live="polite">
        {toasts.map((t) => <div key={t.id} className="panel panel-sun p-3"><div className="text-[14px] font-bold">{t.title}</div><div className="text-[13px] text-soft">{t.text}</div>{t.science && <div className="mt-1 text-[12px] italic text-dim">Real history: {t.science}</div>}</div>)}
      </div>
      {s.pending && <AdaptationChoice s={s} onPick={pick} />}
      {worlds && <ParallelView worlds={worlds} origin={s} onPick={keepWorld} onCancel={() => setWorlds(null)} />}
      {future && <GlimpseView future={future} now={s} onClose={() => setFuture(null)} />}
      {cine && <Transition c={cine} reduceMotion={reduceMotion} onDone={() => setCine(queue.current.shift() ?? null)} />}
      {paused && !s.pending && <div className="pointer-events-none fixed left-1/2 top-1/2 z-10 -translate-x-1/2 border-2 border-ink bg-surface px-4 py-2 text-[18px]">Paused</div>}
    </main>
  )
}

function PlanetTimeline({ s, tl, onRewind, onSwitch }: { s: S2; tl: Timelines; onRewind: (b: string, i: number) => void; onSwitch: (id: string) => void }) {
  const snaps = tl.branch.snapshots
  const events = s.log.filter((l) => l.kind !== 'story')
  return (
    <div data-testid="planet-timeline">
      <h3 className="text-[14px] font-medium">Rewind</h3>
      <p className="label">Return to a saved moment. If history then goes differently, the old future stays as its own timeline.</p>
      <ol className="mt-1 max-h-52 space-y-1 overflow-auto" data-testid="planet-snapshots">
        {snaps.map((sn, i) => ({ sn, i })).reverse().map(({ sn, i }) => (
          <li key={i} className="flex items-center justify-between gap-2 text-[12.5px]">
            <span><span className="mono text-dim">{myrShort(-540 + sn.tick)}</span> {sn.label || 'Saved moment'}</span>
            <button className="btn !px-2 !py-0.5 !text-[12px]" onClick={() => onRewind(tl.current, i)} disabled={sn.tick === s.epoch}>Go back</button>
          </li>
        ))}
      </ol>
      <h3 className="mt-3 text-[14px] font-medium">Timelines</h3>
      <ul className="mt-1 space-y-1" data-testid="planet-branches">
        {tl.branches.map((b) => (
          <li key={b.id} className={`flex items-center justify-between gap-2 border-2 px-2 py-1 text-[12.5px] ${b.id === tl.current ? 'border-accent bg-[#FFE6D8]' : 'border-line'}`}>
            <span><b>{b.name}</b>{b.parent && <span className="text-dim"> · from {b.parent}</span>}<span className="block text-[11.5px] text-dim">{b.head.summary}</span></span>
            {b.id !== tl.current && <button className="btn !px-2 !py-0.5 !text-[12px]" onClick={() => onSwitch(b.id)}>Switch</button>}
          </li>
        ))}
      </ul>
      <h3 className="mt-3 text-[14px] font-medium">Deep time</h3>
      <ol className="mt-1 max-h-64 space-y-1 overflow-auto text-[12.5px]">
        {[...events].reverse().slice(0, 80).map((e, i) => <li key={i}><span className="mono text-dim">{myrShort(-540 + e.epoch)}</span> <b>{e.title}</b> <span className="text-soft">{e.text}</span></li>)}
      </ol>
    </div>
  )
}
