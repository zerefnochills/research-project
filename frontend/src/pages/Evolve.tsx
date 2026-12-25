import { useCallback, useEffect, useRef, useState } from 'react'
import { Nav } from '../components/Nav'
import { DnaViewer, Ancestry, FieldGuide, OrgCard, TimelinePanel } from '../components/evolve/Panels'
import { Intro, MutationChoice, RecapScreen } from '../components/evolve/Screens'
import { Transition, type Cinematic } from '../components/evolve/Transition'
import { Sound } from '../game/core/audio'
import { AUTOSAVE_KEY, downloadText, makeSave, parseSave } from '../game/core/save'
import { Timelines } from '../game/core/timeline'
import { buildLegacy, buildRecap, type Recap } from '../game/stage1/recap'
import { draw, drawMinimap } from '../game/stage1/render'
import { DISASTERS, FORM_NAMES } from '../game/stage1/text'
import { DEF, languageLevel } from '../game/stage1/traits'
import {
  H, W, aliveSpecies, canDivide, comfort as comfortRange, chooseMutation, createWorld, divideProgress, envAt, kinCount, player, requestDivision, speciesOf, st, step,
  takeControl, toggleRally, type Input, type S1,
} from '../game/stage1/world'
import { useHelp } from '../store/help'
import { useUi } from '../store/ui'
import PlanetGame, { type PlanetStart } from './EvolvePlanet'
import LifeGame, { type LifeStart } from './EvolveLife'
import { createLife, type Chapter, type S3 } from '../game/stage3/world'
import type { Legacy } from '../game/core/stage'
import { createPlanet } from '../game/stage2/world'
import type { S2 } from '../game/stage2/world'

type Tab = 'dna' | 'family' | 'timeline' | 'guide'
interface Toast { id: number; title: string; text: string; science?: string; tone: 'milestone' | 'unlock' | 'disaster' }
const SPEEDS = [1, 2, 4, 8]
const BASE_ZOOM = [4, 4, 3, 3, 2, 2]
const SNAPSHOT_EVERY = 150
const t2s = (t: number) => { const s = Math.floor(t / 30); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` }
const head = (s: S1) => ({ tick: s.tick, summary: `Generation ${s.player.gen} · ${kinCount(s)} kin`, alive: !s.over })

export default function Evolve() {
  const reduceMotion = useUi((u) => u.reduceMotion)
  const setPageState = useHelp((h) => h.setPageState)
  const [phase, setPhase] = useState<'intro' | 'play' | 'recap' | 'planet' | 'life'>('intro')
  const [life, setLife] = useState<LifeStart | null>(null)
  const [planet, setPlanet] = useState<PlanetStart | null>(null)
  const game = useRef<{ s: S1; tl: Timelines } | null>(null)
  const [, setV] = useState(0)
  const bump = useCallback(() => setV((v) => v + 1), [])
  const [paused, setPaused] = useState(false)
  const [speed, setSpeed] = useState(1)
  const [tab, setTab] = useState<Tab | null>(null)
  const [cine, setCine] = useState<Cinematic | null>(null)
  const cineQueue = useRef<Cinematic[]>([])
  const [toasts, setToasts] = useState<Toast[]>([])
  const [narr, setNarr] = useState('')
  const [selected, setSelected] = useState<number | null>(null)
  const [zoomAdj, setZoomAdj] = useState(0)
  const [soundOn, setSoundOn] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [recap, setRecap] = useState<Recap | null>(null)
  const [menu, setMenu] = useState(false)
  const sound = useRef(new Sound())
  const canvas = useRef<HTMLCanvasElement>(null)
  const mini = useRef<HTMLCanvasElement>(null)
  const cam = useRef({ x: W / 2, y: H / 2, zoom: 4 })
  const input = useRef({ keys: new Set<string>(), hold: null as null | { sx: number; sy: number }, target: null as null | { x: number; y: number } })
  const lastLog = useRef(0)
  const run = useRef({ paused, speed, cine: false, selected })
  run.current = { paused, speed, cine: cine !== null, selected }
  const toastId = useRef(0)
  const hasAutosave = typeof localStorage !== 'undefined' && !!localStorage.getItem(AUTOSAVE_KEY)

  useEffect(() => { setPageState(phase === 'play' ? '#play' : phase === 'planet' ? '#planet' : phase === 'life' ? '#life' : ''); return () => setPageState('') }, [phase, setPageState])

  // ------------------------------------------------------------------ cinematics and toasts
  const queueCine = useCallback((c: Cinematic) => {
    if (cineQueue.current.length || run.current.cine) cineQueue.current.push(c)
    else setCine(c)
  }, [])
  const nextCine = useCallback(() => setCine(cineQueue.current.shift() ?? null), [])
  const toast = useCallback((t: Omit<Toast, 'id'>) => {
    const id = ++toastId.current
    setToasts((x) => [...x.slice(-2), { ...t, id }])
    setTimeout(() => setToasts((x) => x.filter((y) => y.id !== id)), t.science ? 9000 : 6000)
  }, [])

  // ------------------------------------------------------------------ starting, saving, loading
  const start = useCallback((s: S1, tl?: Timelines, fresh = true) => {
    const t = tl ?? new Timelines()
    if (!tl) t.record(s.tick, 'The beginning', JSON.stringify(s), head(s))
    game.current = { s, tl: t }
    lastLog.current = fresh ? 0 : s.log.length
    if (!fresh) setNarr(s.log.filter((l) => l.kind === 'story' || l.kind === 'death').pop()?.text ?? '')
    setSelected(null); setRecap(null); setTab(null); setPaused(false); setError(null)
    cineQueue.current = []
    setPhase(s.over ? 'recap' : 'play')
    if (s.over) setRecap(buildRecap(s))
    if (fresh) setCine({ title: 'A single cell', subtitle: 'Billions of years ago, in a warm and shallow sea, something began to copy itself.' })
    const p = player(s)
    if (p) cam.current = { x: p.x, y: p.y, zoom: BASE_ZOOM[p.g.t.body] }
  }, [])
  const begin = (seed?: number) => start(createWorld(seed ?? Math.floor(Math.random() * 1e9)))
  const saveText = useCallback((perBranch = 40) => {
    const g = game.current!
    return JSON.stringify(makeSave('cell', g.s.seed, JSON.stringify(g.s), g.tl.toJSON(perBranch), g.s.unlocked.includes('sapience') || g.s.over ? buildLegacy(g.s) : undefined))
  }, [])
  const download = () => { const g = game.current; if (g) downloadText(`evolve-world${g.s.seed}-gen${g.s.player.gen}.json`, saveText()) }
  const loadText = (text: string) => {
    try {
      const f = parseSave(text)
      if (f.stage === 'life') { setLife({ s: JSON.parse(f.state) as S3, tl: new Timelines(f.timelines), fresh: false }); setError(null); setPhase('life'); return }
      if (f.stage === 'planet') { setPlanet({ s: JSON.parse(f.state) as S2, tl: new Timelines(f.timelines), fresh: false }); setError(null); setPhase('planet'); return }
      start(JSON.parse(f.state) as S1, new Timelines(f.timelines), false)
    } catch (e) { setError((e as Error).message) }
  }

  // ------------------------------------------------------------------ actions
  const divide = useCallback(() => {
    const g = game.current
    if (g && requestDivision(g.s)) bump()
  }, [bump])
  const pick = useCallback((i: number | null) => {
    const g = game.current
    if (!g) return
    chooseMutation(g.s, i)
    sound.current.play('divide')
    const p = player(g.s)
    g.tl.record(g.s.tick, `Generation ${g.s.player.gen}${p ? `: ${FORM_NAMES[p.g.t.body].toLowerCase()}` : ''}`, JSON.stringify(g.s), head(g.s))
    bump()
  }, [bump])
  const become = useCallback((id: number) => { const g = game.current; if (g && takeControl(g.s, id)) { setSelected(null); bump() } }, [bump])
  const becomeSpecies = (spId: number) => {
    const g = game.current
    if (!g) return
    const p = player(g.s)
    const cands = g.s.orgs.filter((o) => o.sp === spId && o.lin === g.s.player.lin)
    if (!cands.length) return
    const best = p ? cands.reduce((a, b) => (Math.hypot(a.x - p.x, a.y - p.y) < Math.hypot(b.x - p.x, b.y - p.y) ? a : b)) : cands[0]
    become(best.id)
  }
  const rewind = (branch: string, index: number) => {
    const g = game.current
    if (!g) return
    const data = g.tl.rewind(branch, index)
    g.s = JSON.parse(data) as S1
    lastLog.current = g.s.log.length
    setSelected(null); setPaused(true); setPhase('play'); setRecap(null)
    setNarr('Time rewinds. Press play: if things go differently, a new timeline begins.')
    bump()
  }
  const switchTimeline = (id: string) => {
    const g = game.current
    if (!g) return
    if (!g.s.over) g.tl.record(g.s.tick, '', JSON.stringify(g.s), head(g.s))
    const data = g.tl.switchTo(id)
    if (!data) return
    g.s = JSON.parse(data) as S1
    lastLog.current = g.s.log.length
    setSelected(null); setPaused(true)
    if (g.s.over) { setRecap(buildRecap(g.s)); setPhase('recap') } else setPhase('play')
    bump()
  }

  // ------------------------------------------------------------------ log → narration, toasts, cinematics, sound
  const digest = useCallback((s: S1) => {
    const fresh = s.log.slice(lastLog.current)
    lastLog.current = s.log.length
    for (const e of fresh) {
      if (e.kind === 'story' || e.kind === 'death' || e.kind === 'choice' || e.kind === 'species') setNarr(e.text)
      if (e.kind === 'death') sound.current.play('death')
      if (e.kind === 'disaster') {
        setNarr(e.text)
        if (e.key?.startsWith('disaster_')) { toast({ title: e.title, text: e.text, science: e.science, tone: 'disaster' }); sound.current.play('danger') }
        if (e.key === 'mass_extinction') queueCine({ title: 'Mass extinction', subtitle: e.text, tone: 'dark' })
        if (e.key === 'warn') { const g = game.current; if (g) g.tl.record(s.tick, `Before: ${s.disaster?.name ?? 'disaster'}`, JSON.stringify(s), head(s)) }
      }
      if (e.kind === 'milestone') { toast({ title: e.title, text: e.text, science: e.science, tone: 'milestone' }); sound.current.play('milestone') }
      if (e.kind === 'unlock') {
        toast({ title: `Unlocked: ${e.title}`, text: e.text, tone: 'unlock' }); sound.current.play('unlock')
        if (e.key === 'unlock_colour') queueCine({ title: 'Colour', subtitle: 'For the first time, your lineage sees the world in colour.' })
        if (e.key === 'unlock_sapience') queueCine({ title: 'A spark of thought', subtitle: 'Your lineage has become aware. Its legacy is saved for Stage 2.', tone: 'dark' })
      }
      if (e.kind === 'era') queueCine({ title: e.title, subtitle: e.science ?? e.text })
    }
  }, [queueCine, toast])

  // ------------------------------------------------------------------ the loop
  useEffect(() => {
    if (phase !== 'play') return
    let raf = 0, last = performance.now(), acc = 0, lastUi = 0, lastSave = performance.now(), lastMeals = -1
    const t0 = performance.now()
    const loop = (now: number) => {
      const g = game.current, c = canvas.current
      if (!g || !c) { raf = requestAnimationFrame(loop); return }
      const s = g.s
      const dt = Math.min(0.1, (now - last) / 1000)
      last = now
      const p0 = player(s)
      // backing store in art pixels
      const z = Math.max(1, Math.min(6, (p0 ? BASE_ZOOM[p0.g.t.body] : cam.current.zoom) + zoomAdj))
      cam.current.zoom = z
      const cw = Math.ceil(c.clientWidth / z), ch = Math.ceil(c.clientHeight / z)
      if (c.width !== cw || c.height !== ch) { c.width = cw; c.height = ch }
      const toWorld = (sx: number, sy: number) => { const r = c.getBoundingClientRect(); return { x: cam.current.x + (sx - r.left - r.width / 2) / z, y: cam.current.y + (sy - r.top - r.height / 2) / z } }
      // simulate
      const r = run.current
      if (!r.paused && !r.cine && !s.offers && !s.over) {
        acc += dt * 30 * r.speed
        let n = Math.min(Math.floor(acc), 40 * r.speed)
        acc -= Math.floor(acc)
        const k = input.current.keys
        const dx = (k.has('d') || k.has('arrowright') ? 1 : 0) - (k.has('a') || k.has('arrowleft') ? 1 : 0)
        const dy = (k.has('s') || k.has('arrowdown') ? 1 : 0) - (k.has('w') || k.has('arrowup') ? 1 : 0)
        let target = input.current.hold ? toWorld(input.current.hold.sx, input.current.hold.sy) : input.current.target
        if (target && p0 && !input.current.hold && Math.hypot(target.x - p0.x, target.y - p0.y) < 5) { input.current.target = null; target = null }
        const inp: Input = { dx, dy, target: dx || dy ? null : target }
        if (n > 0 && g.tl.pendingFork) g.tl.resume()
        while (n-- > 0) {
          step(s, inp)
          if (s.tick % SNAPSHOT_EVERY === 0) g.tl.record(s.tick, '', JSON.stringify(s), head(s))
          if (s.offers || s.over) break
        }
        if (s.log.length !== lastLog.current) digest(s)
        if (s.player.meals !== lastMeals) { if (lastMeals >= 0) sound.current.play('eat'); lastMeals = s.player.meals }
        if (s.over) {
          g.tl.record(s.tick, 'Extinction', JSON.stringify(s), head(s))
          setRecap(buildRecap(s))
          queueCine({ title: 'Extinct', subtitle: s.log[s.log.length - 1]?.text, tone: 'dark' })
          setPhase('recap')
        }
      }
      // camera
      const p = player(s)
      if (p) {
        cam.current.x += (p.x - cam.current.x) * 0.12
        cam.current.y += (p.y - cam.current.y) * 0.12
      }
      const time = (now - t0) / 1000
      draw(c.getContext('2d')!, s, { cx: cam.current.x, cy: cam.current.y, zoom: z, time, reduceMotion, selected: r.selected, showThreats: s.unlocked.includes('threat') })
      if (mini.current && s.unlocked.includes('minimap')) drawMinimap(mini.current.getContext('2d')!, s, { cx: cam.current.x, cy: cam.current.y, w: cw, h: ch })
      if (now - lastUi > 250) { lastUi = now; bump() }
      if (now - lastSave > 20000 && !s.over) { lastSave = now; try { localStorage.setItem(AUTOSAVE_KEY, saveText(10)) } catch { /* storage full: autosave is best-effort */ } }
      raf = requestAnimationFrame(loop)
    }
    raf = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(raf)
  }, [phase, zoomAdj, reduceMotion, digest, bump, queueCine, saveText])

  // ------------------------------------------------------------------ keyboard
  useEffect(() => {
    if (phase !== 'play') return
    const down = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement
      if (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT') return
      const g = game.current
      if (!g || g.s.offers) return
      const k = e.key.toLowerCase()
      if (['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(k)) { input.current.keys.add(k); input.current.target = null; e.preventDefault() }
      if (k === ' ') { e.preventDefault(); divide() }
      if (k === 'r') { toggleRally(g.s); bump() }
      if (k === 'p') setPaused((x) => !x)
      if (['1', '2', '3', '4'].includes(k)) setSpeed(SPEEDS[Number(k) - 1])
      if (k === 'escape') { setSelected(null); setTab(null) }
    }
    const up = (e: KeyboardEvent) => input.current.keys.delete(e.key.toLowerCase())
    window.addEventListener('keydown', down)
    window.addEventListener('keyup', up)
    return () => { window.removeEventListener('keydown', down); window.removeEventListener('keyup', up) }
  }, [phase, divide, bump])

  // sound follows the unlock and the toggle; it needs a click to start
  const g = game.current
  const s = g?.s
  const soundUnlocked = !!s?.unlocked.includes('sound')
  useEffect(() => { sound.current.setEnabled(soundUnlocked && soundOn && phase === 'play') }, [soundUnlocked, soundOn, phase])
  useEffect(() => () => sound.current.stop(), [])

  // dev/test hook (never in production builds)
  useEffect(() => {
    if (!import.meta.env.DEV) return
    const w = window as unknown as Record<string, unknown>
    w.__evolve = {
      state: () => game.current?.s,
      feed: () => { const g2 = game.current; const p = g2 && player(g2.s); if (p) { const sx = st(p.g); p.e = sx.maxEnergy; p.age = Math.max(p.age, sx.maturity) } },
      endLineage: () => { const g2 = game.current; if (g2) { for (const o of g2.s.orgs) if (o.lin === g2.s.player.lin) o.e = -1 } },
    }
  }, [])

  // ------------------------------------------------------------------ pointer
  const onPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId)
    input.current.hold = { sx: e.clientX, sy: e.clientY }
    ;(e.currentTarget as HTMLCanvasElement & { _down?: { x: number; y: number; t: number } })._down = { x: e.clientX, y: e.clientY, t: performance.now() }
  }
  const onPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => { if (input.current.hold) input.current.hold = { sx: e.clientX, sy: e.clientY } }
  const onPointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const c = e.currentTarget as HTMLCanvasElement & { _down?: { x: number; y: number; t: number } }
    const d = c._down
    input.current.hold = null
    if (!d || !game.current) return
    const tap = performance.now() - d.t < 250 && Math.hypot(e.clientX - d.x, e.clientY - d.y) < 8
    if (!tap) return
    const r = c.getBoundingClientRect(), z = cam.current.zoom
    const wx = cam.current.x + (e.clientX - r.left - r.width / 2) / z, wy = cam.current.y + (e.clientY - r.top - r.height / 2) / z
    const s2 = game.current.s
    let best: number | null = null, bd = Infinity
    for (const o of s2.orgs) { const dd = Math.hypot(o.x - wx, o.y - wy) - st(o.g).radius; if (dd < bd) { bd = dd; best = o.id } }
    if (best !== null && bd < 4 && best !== s2.player.id) { setSelected(best); input.current.target = null }
    else { setSelected(null); input.current.target = { x: wx, y: wy } }
  }

  // ------------------------------------------------------------------ render
  const toPlanet = (from: S1 | null) => {
    if (from) { try { localStorage.setItem(AUTOSAVE_KEY, saveText(10)) } catch { /* best effort */ } }
    setPlanet({ s: createPlanet(from ? from.seed : Math.floor(Math.random() * 1e9), from ? buildLegacy(from) : null), fresh: true })
    setPhase('planet')
  }
  const toLife = (legacy: Legacy | null, saga: Chapter[]) => {
    setLife({ s: createLife(Math.floor(Math.random() * 1e9), legacy, saga), fresh: true })
    setPhase('life')
  }
  if (phase === 'life' && life) {
    return (
      <div className="min-h-full">
        <Nav />
        <LifeGame key={life.s.seed + (life.fresh ? 'n' : 'l')} start={life} reduceMotion={reduceMotion} onExit={() => { setLife(null); setPhase('intro') }} />
      </div>
    )
  }
  if (phase === 'planet' && planet) {
    return (
      <div className="min-h-full">
        <Nav />
        <PlanetGame key={planet.s.seed + (planet.fresh ? 'n' : 'l')} start={planet} reduceMotion={reduceMotion} onExit={() => { setPlanet(null); setPhase('intro') }} onStage3={toLife} />
      </div>
    )
  }
  if (phase === 'intro' || phase === 'planet' || phase === 'life' || !g || !s) {
    return (
      <div className="min-h-full">
        <Nav />
        <Intro onBegin={begin} onBeginPlanet={() => toPlanet(null)} onBeginLife={() => toLife(null, [])} hasAutosave={hasAutosave} error={error}
          onContinue={() => { const t = localStorage.getItem(AUTOSAVE_KEY); if (t) loadText(t) }}
          onLoad={(f) => f.text().then(loadText)} />
      </div>
    )
  }
  if (phase === 'recap' && recap) {
    // the latest saved moment at least 10 s before the end, or the very beginning of a short game
    const snaps = g.tl.branch.snapshots
    const before = snaps.filter((x) => s.over && x.tick < s.over.tick - 300)
    if (!before.length && snaps.length && s.over && snaps[0].tick < s.over.tick) before.push(snaps[0])
    return (
      <div className="min-h-full">
        <Nav />
        {cine && <Transition c={cine} reduceMotion={reduceMotion} onDone={nextCine} />}
        <RecapScreen r={recap} tl={g.tl} onSave={download} onNew={() => setPhase('intro')}
          onRewind={before.length ? () => rewind(g.tl.current, g.tl.branch.snapshots.indexOf(before[before.length - 1])) : null} />
      </div>
    )
  }

  const p = player(s)
  const sx = p ? st(p.g) : null
  const prog = divideProgress(s)
  const ready = canDivide(s)
  const env = p ? envAt(s, p.x, p.y) : null
  const lang = p ? languageLevel(p.g) : 0
  const colour = s.unlocked.includes('colour')
  const d = s.disaster && s.tick >= s.disaster.start && s.tick < s.disaster.end ? s.disaster : null
  const ddef = d ? DISASTERS.find((x) => x.kind === d.kind) : null
  const range = p ? comfortRange(p.g) : null
  const comfort = p && env && range ? (env.temp > range.hi ? 'too hot' : env.temp < range.lo ? 'too cold' : env.toxic > 0.1 ? 'toxic' : 'comfortable') : ''
  const sp = p ? speciesOf(s, p.sp) : null

  return (
    <div className="flex h-full flex-col">
      <Nav />
      <main className="relative flex-1 overflow-hidden" style={{ filter: colour ? 'none' : 'grayscale(1) contrast(1.04)' }} data-testid="evolve-game" data-colour={colour ? 'on' : 'off'}>
        <canvas ref={canvas} className="absolute inset-0 h-full w-full touch-none" style={{ imageRendering: 'pixelated' }}
          onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={() => { input.current.hold = null }}
          role="img" aria-label="The sea, seen through your organism's senses" />

        {/* status */}
        <div className="panel absolute left-3 top-[4.25rem] z-10 w-[calc(100vw-130px)] p-2.5 md:w-[280px] md:p-3" data-testid="status" data-tour="evolve-status">
          <div className="flex items-baseline justify-between gap-2">
            <div className="min-w-0">
              <div className="text-[15px] font-bold">{p ? FORM_NAMES[p.g.t.body] : 'Extinct'}</div>
              <div className="truncate text-[12px] text-dim">{sp?.name}</div>
            </div>
            <div className="text-right"><div className="label">Generation</div><div className="mono text-[26px] leading-none" data-testid="generation">{s.player.gen}</div></div>
          </div>
          {p && sx && (
            <>
              <div className="mt-2 flex justify-between text-[12px]"><span>Energy</span><span className="mono">{Math.round((p.e / sx.maxEnergy) * 100)}%</span></div>
              <div className="h-3 border-2 border-ink bg-line"><div className={`h-full ${p.e / sx.maxEnergy < 0.25 ? 'bg-accent' : 'bg-leaf'}`} style={{ width: `${Math.max(2, Math.min(100, (p.e / sx.maxEnergy) * 100))}%` }} /></div>
              <div className="mt-1.5 flex justify-between text-[12px]"><span>Life</span><span className="mono">{Math.round((p.age / sx.lifespan) * 100)}%</span></div>
              <div className="h-2 border-2 border-ink bg-line"><div className="h-full bg-dim" style={{ width: `${Math.min(100, (p.age / sx.lifespan) * 100)}%` }} /></div>
              <div className="mt-2 flex flex-wrap gap-x-3 gap-y-0.5 text-[12px] text-soft">
                <span>Kin <span className="mono text-ink">{kinCount(s)}</span></span>
                {s.unlocked.includes('guide') && <span>Species <span className="mono text-ink">{aliveSpecies(s).length}</span></span>}
                {env && <span>Water <span className="mono text-ink">{Math.round(env.temp)}°</span> · <span className={comfort === 'comfortable' ? 'text-leaf' : 'text-accent-deep'}>{comfort}</span></span>}
              </div>
            </>
          )}
        </div>

        {/* time and menu */}
        <div className="absolute inset-x-3 bottom-[9.5rem] z-10 flex flex-wrap items-center justify-center gap-1.5 md:inset-x-auto md:bottom-auto md:right-3 md:top-[4.25rem] md:justify-end" data-testid="time-controls" data-tour="evolve-time">
          <span className="mono hidden border-2 border-ink bg-surface px-2 py-1 text-[15px] sm:inline">{t2s(s.tick)}</span>
          <button className="btn !px-3" onClick={() => setPaused((x) => !x)} aria-label={paused ? 'Play' : 'Pause'}>{paused ? 'Play' : 'Pause'}</button>
          {SPEEDS.map((v) => <button key={v} className={`btn !px-2.5 ${speed === v ? 'btn-accent' : ''}`} onClick={() => setSpeed(v)} aria-label={`Speed ${v} times`}>{v}×</button>)}
          <button className="btn !px-2.5" onClick={() => setZoomAdj((x) => Math.min(3, x + 1))} aria-label="Zoom in">+</button>
          <button className="btn !px-2.5" onClick={() => setZoomAdj((x) => Math.max(-3, x - 1))} aria-label="Zoom out">−</button>
          {soundUnlocked && <button className={`btn !px-2.5 ${soundOn ? 'btn-accent' : ''}`} onClick={() => setSoundOn((x) => !x)} aria-label={soundOn ? 'Mute' : 'Sound on'}>{soundOn ? '♪' : '×'}</button>}
          <div className="relative">
            <button className="btn !px-3" onClick={() => setMenu((m) => !m)} aria-expanded={menu}>Game</button>
            {menu && (
              <div className="panel absolute right-0 mt-2 flex w-48 flex-col gap-1.5 p-2" onClick={() => setMenu(false)}>
                <button className="btn" onClick={download} data-testid="save">Download save</button>
                <button className="btn" onClick={() => { try { localStorage.setItem(AUTOSAVE_KEY, saveText(10)) } catch { /* best effort */ } setPhase('intro') }}>Save and quit</button>
                <button className="btn" onClick={() => { if (confirm('Start a new world? This one is kept in your autosave only until you play again.')) setPhase('intro') }}>New world</button>
              </div>
            )}
          </div>
        </div>

        {/* panel tabs */}
        <div className="absolute right-3 top-[4.25rem] z-10 flex flex-col gap-1.5 md:top-[7.6rem]" role="tablist" aria-label="Panels" data-tour="evolve-panels">
          {([['dna', 'DNA'], ['family', 'Family'], ['timeline', 'Timeline'], ...(s.unlocked.includes('guide') ? [['guide', 'Species']] : [])] as [Tab, string][]).map(([k, label]) => (
            <button key={k} role="tab" aria-selected={tab === k} className={`btn !px-3 !py-1.5 text-left ${tab === k ? 'btn-accent' : ''}`} onClick={() => setTab(tab === k ? null : k)} data-testid={`tab-${k}`}>{label}</button>
          ))}
        </div>
        {tab && (
          <aside className="panel absolute bottom-3 right-3 top-[4.25rem] z-20 w-[min(400px,calc(100vw-24px))] overflow-auto p-4 md:bottom-28 md:right-[7.5rem] md:top-[7.6rem]" data-testid="drawer">
            <div className="mb-2 flex items-center justify-between">
              <h2 className="text-[18px] font-bold">{{ dna: 'Your DNA', family: 'Ancestry', timeline: 'Timeline', guide: 'Field guide' }[tab]}</h2>
              <button className="btn !px-2 !py-0.5" onClick={() => setTab(null)}>Close</button>
            </div>
            {tab === 'dna' && <DnaViewer s={s} reduceMotion={reduceMotion} />}
            {tab === 'family' && <Ancestry s={s} onBecome={becomeSpecies} />}
            {tab === 'timeline' && <TimelinePanel s={s} tl={g.tl} onRewind={rewind} onSwitch={switchTimeline} />}
            {tab === 'guide' && <FieldGuide s={s} />}
          </aside>
        )}

        {/* toasts */}
        <div className={`pointer-events-none absolute top-[4.25rem] z-30 flex w-[min(420px,calc(100vw-24px))] flex-col gap-2 ${tab ? 'left-3 top-[15rem] md:left-[300px] md:top-[4.25rem]' : 'left-3 top-[15rem] md:left-1/2 md:top-[4.25rem] md:-translate-x-1/2'}`} aria-live="polite">
          {d && ddef && (
            <div className="border-2 border-ink bg-accent px-3 py-1 text-[13px] text-ink" data-testid="disaster">
              <b>{d.name}</b> · {t2s(d.end - s.tick)} left{ddef.resist ? ` · ${DEF[ddef.resist].name} helps` : ''}{d.kind === 'heat' ? ' · cold currents are a refuge' : d.kind === 'ice' ? ' · warm vents are a refuge' : d.kind === 'drought' ? ' · vent minerals still grow' : ''}
            </div>
          )}
          {toasts.map((t) => (
            <div key={t.id} className={`panel p-3 ${t.tone === 'disaster' ? 'panel-accent' : t.tone === 'unlock' ? 'panel-teal' : 'panel-sun'}`} data-testid="toast">
              <div className="text-[14px] font-bold">{t.title}</div>
              <div className="text-[13px] text-soft">{t.text}</div>
              {t.science && <div className="mt-1 text-[12px] italic text-dim">Real biology: {t.science}</div>}
            </div>
          ))}
        </div>

        {/* selected organism */}
        {selected !== null && <div className="absolute bottom-40 left-3 z-20 md:bottom-28"><OrgCard s={s} id={selected} guide={s.unlocked.includes('guide')} onBecome={become} onClose={() => setSelected(null)} /></div>}

        {/* narration and actions */}
        <div className="absolute inset-x-3 bottom-3 z-10 flex flex-col items-stretch gap-2 md:left-1/2 md:right-auto md:w-[min(720px,calc(100vw-420px))] md:-translate-x-1/2 md:flex-row md:items-end">
          <div className="panel min-h-[64px] flex-1 p-3" data-testid="narrator">
            <div className="label">{['Instinct', 'Thoughts', 'Narrator'][lang]}</div>
            <Typewriter text={narr} instant={reduceMotion} />
          </div>
          <div className="flex gap-2 md:flex-col" data-tour="evolve-divide">
            <button className={`btn flex-1 !py-3 !text-[16px] ${ready ? 'btn-solid' : ''}`} disabled={!ready} onClick={divide} data-testid="divide" title="Space">
              Divide<span className="block text-[11px] font-normal">{ready ? 'press Space' : prog.age < 1 ? 'still growing' : `${Math.round(prog.energy * 100)}% energy`}</span>
            </button>
            {s.unlocked.includes('rally') && <button className={`btn flex-1 ${s.player.rally ? 'btn-accent' : ''}`} onClick={() => { toggleRally(s); bump() }} title="R">{s.player.rally ? 'Calling kin' : 'Call kin'}</button>}
          </div>
        </div>

        {s.unlocked.includes('minimap') && <canvas ref={mini} width={140} height={90} className="absolute bottom-3 right-3 z-10 hidden border-2 border-ink md:block" style={{ imageRendering: 'pixelated' }} aria-label="Map of the whole sea" data-testid="minimap" />}
        {!p && <div className="absolute inset-0 z-10 flex items-center justify-center"><span className="panel p-4">Your lineage is gone…</span></div>}
        {s.unlocked.includes('planet') && <div className="panel panel-sun absolute bottom-[6.5rem] right-3 z-10 w-56 p-3 text-[13px] md:bottom-28" data-testid="to-stage2">Your lineage is multicellular. Take it onto a whole planet. <button className="btn btn-solid mt-2 w-full" onClick={() => toPlanet(s)} data-testid="go-stage2">Stage 2: a living planet</button></div>}
        {paused && <div className="pointer-events-none absolute left-1/2 top-1/2 z-10 -translate-x-1/2 -translate-y-1/2 border-2 border-ink bg-surface px-4 py-2 text-[18px]">Paused</div>}
      </main>
      {s.offers && p && <MutationChoice g={p.g} offers={s.offers} gen={p.gen} onPick={pick} />}
      {cine && <Transition c={cine} reduceMotion={reduceMotion} onDone={nextCine} />}
    </div>
  )
}

function Typewriter({ text, instant }: { text: string; instant: boolean }) {
  const [n, setN] = useState(instant ? text.length : 0)
  useEffect(() => {
    if (instant) { setN(text.length); return }
    setN(0)
    const iv = setInterval(() => setN((x) => { if (x >= text.length) { clearInterval(iv); return x } return x + 2 }), 22)
    return () => clearInterval(iv)
  }, [text, instant])
  return <p className="text-[14.5px] leading-snug">{text.slice(0, n)}<span className="text-dim">{n < text.length ? '▌' : ''}</span></p>
}
