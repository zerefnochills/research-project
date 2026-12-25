import { useCallback, useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { Nav } from '../components/Nav'
import { ERAS, YEAR, ageYears, advance, census, createWorld, familyOf, prune, stageOf, type Being, type LogEntry, type World } from '../story/engine'
import { TILE, bakeGround, draw, groundOffset } from '../story/render'
import { useHelp } from '../store/help'
import { useUi } from '../store/ui'

const SPEEDS = [1, 3, 10, 30] // multiples of TICKS_PER_SEC
const TICKS_PER_SEC = 12 // at 1x: half a year per second
const DAY_SECONDS = 50 // one day-and-night cycle, in real seconds (cosmetic)
const STAGE: Record<string, string> = { baby: 'Baby', child: 'Child', adult: 'Adult', elder: 'Elder' }
const KIND_ICON: Record<LogEntry['kind'], string> = { birth: '+', death: '†', couple: '♥', era: '★', band: '⌂', move: '→' }
const KIND_COL: Record<LogEntry['kind'], string> = { birth: 'text-leaf', death: 'text-dim', couple: 'text-accent', era: 'text-accent-deep', band: 'text-teal', move: 'text-indigo' }

const newSeed = () => Math.floor(Math.random() * 1e9)

export default function Story() {
  const reduceMotion = useUi((s) => s.reduceMotion)
  const setPageState = useHelp((s) => s.setPageState)
  const [seed, setSeed] = useState(() => Number(new URLSearchParams(location.search).get('seed')) || newSeed())
  const world = useRef<World | null>(null)
  const ground = useRef<HTMLCanvasElement | null>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const mini = useRef<HTMLCanvasElement>(null)
  const view = useRef({ cam: 0, oy: 0, zoom: 3, selected: null as number | null, follow: true })
  const [playing, setPlaying] = useState(true)
  const [speed, setSpeed] = useState(1)
  const [zoom, setZoom] = useState(3)
  const [selected, setSelected] = useState<number | null>(null)
  const [follow, setFollow] = useState(true)
  const [, setVersion] = useState(0)
  const [tab, setTab] = useState<'chronicle' | 'person'>('chronicle')
  const playRef = useRef({ playing, speed })
  playRef.current = { playing, speed }

  useEffect(() => { setPageState('') }, [setPageState])

  // (re)create the world
  useEffect(() => {
    const w = createWorld(seed)
    const skip = Math.min(600, Number(new URLSearchParams(location.search).get('year')) || 0)
    if (skip) { for (let y = 0; y < skip; y++) { advance(w, YEAR); if (y % 5 === 0) prune(w) } }
    world.current = w
    ground.current = bakeGround(w)
    const people = w.bands.find((b) => b.alive)
    const firstSea = w.beings.find((b) => b.alive && b.kind === 'cell')
    view.current.cam = Math.max(0, (people ? people.cx : firstSea ? firstSea.x : 0) - 40)
    view.current.selected = null
    setSelected(null)
    setVersion((v) => v + 1)
  }, [seed])

  useEffect(() => { view.current.zoom = zoom }, [zoom])
  useEffect(() => { view.current.selected = selected; if (selected !== null) setTab('person') }, [selected])
  useEffect(() => { view.current.follow = follow }, [follow])

  // simulation + render loop
  useEffect(() => {
    let raf = 0, last = performance.now(), acc = 0, lastUi = 0
    const t0 = performance.now()
    const loop = (now: number) => {
      const w = world.current, c = canvas.current
      if (w && c) {
        const dt = Math.min(0.25, (now - last) / 1000)
        last = now
        if (playRef.current.playing) {
          acc += dt * TICKS_PER_SEC * playRef.current.speed
          const n = Math.floor(acc)
          if (n > 0) { advance(w, Math.min(n, 400)); acc -= n; if (w.tick % (YEAR * 5) < n) prune(w) }
        }
        // size the backing store to whole art pixels
        const z = view.current.zoom
        const cw = Math.ceil(c.clientWidth / z), ch = Math.ceil(c.clientHeight / z)
        if (c.width !== cw || c.height !== ch) { c.width = cw; c.height = ch }
        const v = view.current
        const sel = v.selected !== null ? w.byId.get(v.selected) : undefined
        if (sel && v.follow) v.cam += (sel.x - cw / TILE / 2 - v.cam) * 0.08
        v.cam = Math.max(0, Math.min(w.W - cw / TILE, v.cam))
        const oyT = groundOffset(w, ch, v.cam, cw / TILE)
        v.oy = Math.abs(oyT - v.oy) > 60 ? oyT : Math.round(v.oy + (oyT - v.oy) * 0.06)
        const time = (now - t0) / 1000
        const dayPhase = reduceMotion ? 0.22 : ((time / DAY_SECONDS) + 0.1) % 1
        draw(c.getContext('2d')!, w, ground.current!, { cam: v.cam, oy: v.oy, zoom: z, selected: v.selected, dayPhase, reduceMotion, time })
        drawMini(mini.current, w, v.cam, cw / TILE)
        if (now - lastUi > 300) { lastUi = now; setVersion((x) => x + 1) }
      }
      raf = requestAnimationFrame(loop)
    }
    raf = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(raf)
  }, [reduceMotion])

  // drag to pan, click to pick
  useEffect(() => {
    const c = canvas.current
    if (!c) return
    let drag: { x: number; cam: number; moved: boolean } | null = null
    const down = (e: PointerEvent) => { drag = { x: e.clientX, cam: view.current.cam, moved: false }; c.setPointerCapture(e.pointerId) }
    const move = (e: PointerEvent) => {
      if (!drag) return
      const dx = e.clientX - drag.x
      if (Math.abs(dx) > 4) { drag.moved = true; setFollow(false) }
      view.current.cam = drag.cam - dx / view.current.zoom / TILE
    }
    const up = (e: PointerEvent) => {
      if (drag && !drag.moved) pick(e.clientX, e.clientY)
      drag = null
    }
    const wheel = (e: WheelEvent) => {
      e.preventDefault()
      setFollow(false)
      view.current.cam += (e.deltaX || e.deltaY) / view.current.zoom / TILE
    }
    c.addEventListener('pointerdown', down)
    c.addEventListener('pointermove', move)
    c.addEventListener('pointerup', up)
    c.addEventListener('wheel', wheel, { passive: false })
    return () => { c.removeEventListener('pointerdown', down); c.removeEventListener('pointermove', move); c.removeEventListener('pointerup', up); c.removeEventListener('wheel', wheel) }
  }, [])

  const pick = (clientX: number, clientY: number) => {
    const w = world.current, c = canvas.current
    if (!w || !c) return
    const r = c.getBoundingClientRect(), z = view.current.zoom
    const ax = (clientX - r.left) / z, ay = (clientY - r.top) / z
    const oy = view.current.oy
    let best: Being | null = null, bd = 9
    for (const b of w.beings) {
      if (!b.alive) continue
      const bx = (b.x - view.current.cam) * TILE
      const by = b.kind === 'cell' ? b.y * TILE + oy : w.surface[Math.floor(b.x)] * TILE + oy - (b.kind === 'human' ? 5 : 3)
      const d = Math.hypot(bx - ax, by - ay) - (b.kind === 'human' ? 1 : 0)
      if (d < bd) { bd = d; best = b }
    }
    setSelected(best ? best.id : null)
    if (best) setFollow(true)
  }

  const jump = useCallback((id: number | undefined) => {
    if (id === undefined) return
    const b = world.current?.byId.get(id)
    if (!b) return
    setSelected(id)
    setFollow(b.alive)
    if (!b.alive && canvas.current) view.current.cam = b.x - canvas.current.width / TILE / 2
  }, [])

  const w = world.current
  if (!w) return null
  const cs = census(w)
  const year = Math.floor(w.tick / YEAR)
  const sel = selected !== null ? w.byId.get(selected) : undefined

  return (
    <div className="flex min-h-full flex-col">
      <Nav />
      <main className="mx-auto w-full max-w-[1500px] flex-1 px-3 pb-10 pt-20 md:px-6">
        {/* clear labelling: this is a game */}
        <div className="mb-4 flex flex-wrap items-center gap-3" data-tour="story-label">
          <span className="sticker">STORY MODE · A GAME</span>
          <p className="text-[13.5px] text-soft">
            Scripted eras and invented people, for fun. <strong className="text-ink">Nothing here is research data</strong>, and it never touches the experiment. The real, unscripted evolution lives in <Link to="/observatory" className="text-teal underline">Watch live</Link>.
          </p>
        </div>

        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <div className="kicker">Year {year} · {ERAS[w.era].name}</div>
            <h1 className="display mt-1 text-[clamp(34px,5vw,60px)]">Life Story</h1>
            <p className="mt-1 max-w-[60ch] text-[14px] text-soft">{ERAS[w.era].blurb}</p>
          </div>
          {/* era timeline */}
          <ol className="flex flex-wrap gap-1.5" aria-label="Eras" data-tour="story-eras">
            {ERAS.map((e, i) => (
              <li key={e.key} className={`border-2 px-2.5 py-1.5 text-[12.5px] ${i === w.era ? 'border-ink bg-accent text-ink shadow-[3px_3px_0_#138A83]' : i < w.era ? 'border-line bg-surface text-soft' : 'border-line text-dim'}`}>
                <span className="mono mr-1 text-[15px]">{i + 1}</span>{e.name}
              </li>
            ))}
          </ol>
        </div>

        <div className="mt-4 grid gap-5 lg:grid-cols-[1fr_340px]">
          <section>
            <div className="panel panel-teal relative overflow-hidden p-0" data-tour="story-world">
              <canvas ref={canvas} className="block h-[min(62vh,620px)] w-full cursor-grab touch-none active:cursor-grabbing" role="img" aria-label="The Life Story world, seen from the side: sky, land, sea and underground" />
              <div className="pointer-events-none absolute left-3 top-3 flex flex-wrap gap-1.5 text-[12.5px]">
                {[['People', cs.human, 'text-accent-deep'], ['Animals', cs.animal, 'text-[#C76B00]'], ['Sea life', cs.cell, 'text-accent'], ['Couples', cs.households, 'text-leaf'], ['Villages', cs.villages, 'text-teal']].map(([k, n, c]) => (
                  <span key={k as string} className="border-2 border-ink bg-bg/80 px-2 py-0.5"><span className="text-soft">{k}</span> <span className={`mono ${c}`}>{n}</span></span>
                ))}
              </div>
            </div>
            <canvas ref={mini} className="mt-2 block h-6 w-full cursor-pointer border-2 border-line" aria-label="Map of the whole world; click to jump"
              onClick={(e) => { const r = e.currentTarget.getBoundingClientRect(); setFollow(false); const c = canvas.current; view.current.cam = ((e.clientX - r.left) / r.width) * w.W - (c ? c.width / TILE / 2 : 40) }} />
            <div className="mt-3 flex flex-wrap items-center gap-2" data-tour="story-controls">
              <button className="btn btn-solid w-24" onClick={() => setPlaying((p) => !p)}>{playing ? 'Pause' : 'Play'}</button>
              {SPEEDS.map((s) => <button key={s} className={`btn !px-3 ${speed === s ? 'btn-accent' : ''}`} onClick={() => setSpeed(s)} aria-label={`Speed ${s} times`}>{s}×</button>)}
              <span className="mx-1 h-6 w-0.5 bg-line" />
              <button className="btn !px-3" onClick={() => setZoom((z) => Math.min(5, z + 1))} aria-label="Zoom in">+</button>
              <button className="btn !px-3" onClick={() => setZoom((z) => Math.max(2, z - 1))} aria-label="Zoom out">−</button>
              <button className={`btn ${follow ? 'btn-accent' : ''}`} disabled={selected === null} onClick={() => setFollow((f) => !f)}>{follow ? 'Following' : 'Follow'}</button>
              <span className="flex-1" />
              <span className="label">World #{seed}</span>
              <button className="btn" onClick={() => setSeed(newSeed())}>New world</button>
            </div>
            <p className="label mt-2">Drag or scroll to look around. Click any person, animal or cell to follow their life.</p>
          </section>

          <aside className="panel panel-sun flex max-h-[min(78vh,760px)] flex-col p-0">
            <div className="flex border-b-2 border-line" role="tablist">
              {(['chronicle', 'person'] as const).map((t) => (
                <button key={t} role="tab" aria-selected={tab === t} className={`flex-1 px-3 py-2.5 text-[14px] ${tab === t ? 'bg-accent text-ink' : 'text-soft hover:text-teal'}`} onClick={() => setTab(t)}>
                  {t === 'chronicle' ? 'Chronicle' : sel ? (sel.kind === 'human' ? sel.name : sel.kind === 'animal' ? 'Animal' : 'Cell') : 'Person'}
                </button>
              ))}
            </div>
            <div className="flex-1 overflow-auto p-4">
              {tab === 'chronicle' ? <Chronicle w={w} onPick={jump} /> : sel ? <PersonCard w={w} b={sel} onPick={jump} /> : <p className="text-[13.5px] text-soft">Click someone in the world to see their life story: their family, their partner, their children and everything that happened to them.</p>}
            </div>
          </aside>
        </div>
      </main>
    </div>
  )
}

function Chronicle({ w, onPick }: { w: World; onPick: (id?: number) => void }) {
  const items = w.log.slice(-120).reverse()
  return (
    <ol className="space-y-2" data-testid="chronicle">
      {items.map((l, i) => (
        <li key={`${l.tick}-${i}`} className="flex gap-2 text-[13px] leading-snug">
          <span className={`mono w-4 shrink-0 text-center text-[16px] ${KIND_COL[l.kind]}`}>{KIND_ICON[l.kind]}</span>
          <span className="min-w-0">
            <span className="mono mr-1.5 text-[14px] text-dim">Y{Math.floor(l.tick / YEAR)}</span>
            {l.who !== undefined ? <button className={`text-left hover:text-teal ${l.kind === 'era' ? 'text-accent-deep' : 'text-soft'}`} onClick={() => onPick(l.who)}>{l.text}</button> : <span className={l.kind === 'era' ? 'text-accent-deep' : 'text-soft'}>{l.text}</span>}
          </span>
        </li>
      ))}
    </ol>
  )
}

function PersonCard({ w, b, onPick }: { w: World; b: Being; onPick: (id?: number) => void }) {
  const age = Math.floor(ageYears(w, b))
  if (b.kind !== 'human') {
    return (
      <div className="text-[13.5px] text-soft">
        <h2 className="text-[20px] text-ink">{b.kind === 'animal' ? `A grazing animal (herd ${b.species + 1})` : `A sea cell (kind ${b.species + 1})`}</h2>
        <p className="mt-1">{b.alive ? `${STAGE[stageOf(w, b)]}, ${age} ${age === 1 ? 'year' : 'years'} old.` : `Died ${b.cause} at ${age}.`}</p>
        <p className="mt-2">{b.kind === 'animal' ? `It has had ${b.children.length} young. Animals graze the grass, stay near their herd and can be hunted.` : `It has split into ${b.children.length} new cells. Cells feed in the sunlit shallows.`}</p>
        <Bar label="Food in belly" v={b.energy} />
      </div>
    )
  }
  const f = familyOf(w, b)
  const band = b.band !== null ? w.bands[b.band - 1] : null
  const Person = ({ p }: { p: Being }) => (
    <button className={`mr-1.5 mt-1 inline-block border-2 px-1.5 py-0.5 text-[12.5px] ${p.alive ? 'border-line text-ink hover:border-teal' : 'border-line/60 text-dim line-through decoration-1 hover:border-dim'}`} onClick={() => onPick(p.id)}>
      {p.name}
    </button>
  )
  return (
    <div data-testid="person-card">
      <div className="kicker">{b.alive ? STAGE[stageOf(w, b)] : 'Remembered'}{b.job ? ` · ${b.job}` : ''}</div>
      <h2 className="text-[24px] leading-tight">{b.name} <span className="text-soft">{b.family}</span></h2>
      <p className="text-[13.5px] text-soft">
        {b.alive ? `${age} years old` : `Lived ${age} years, died ${b.cause}`}{band ? ` · ${band.settled ? 'village' : 'band'} of ${band.name}` : ''}
      </p>
      {b.alive && <Bar label="Food in belly" v={b.energy} />}
      <dl className="mt-3 space-y-1.5 text-[13px]">
        {f.parents.length > 0 && <div><dt className="label">Parents</dt><dd>{f.parents.map((p) => <Person key={p.id} p={p} />)}</dd></div>}
        {f.partner && <div><dt className="label">Partner</dt><dd><Person p={f.partner} /></dd></div>}
        {f.siblings.length > 0 && <div><dt className="label">Brothers and sisters</dt><dd>{f.siblings.slice(0, 12).map((p) => <Person key={p.id} p={p} />)}</dd></div>}
        {f.children.length > 0 && <div><dt className="label">Children{f.grandchildren ? ` (and ${f.grandchildren} grandchildren)` : ''}</dt><dd>{f.children.map((p) => <Person key={p.id} p={p} />)}</dd></div>}
      </dl>
      <h3 className="mt-4 text-[15px] text-accent-deep">Life story</h3>
      <ol className="mt-1.5 space-y-1 border-l-2 border-line pl-3 text-[13px] text-soft">
        {b.life.slice(-30).map((l, i) => <li key={i}>{l}</li>)}
      </ol>
    </div>
  )
}

function Bar({ label, v }: { label: string; v: number }) {
  return (
    <div className="mt-3">
      <div className="flex justify-between text-[12.5px]"><span className="text-soft">{label}</span><span className="mono">{Math.round(v * 100)}%</span></div>
      <div className="mt-1 h-2.5 border-2 border-ink bg-line"><div className="h-full bg-leaf" style={{ width: `${Math.max(2, Math.min(100, v * 100))}%` }} /></div>
    </div>
  )
}

function drawMini(c: HTMLCanvasElement | null, w: World, cam: number, span: number) {
  if (!c) return
  const W = c.clientWidth, H = c.clientHeight
  if (!W) return
  if (c.width !== W || c.height !== H) { c.width = W; c.height = H }
  const ctx = c.getContext('2d')!
  const cols = ['#4C9BD6', '#F2D492', '#6DBE5A', '#3E8E4E', '#A39684']
  for (let x = 0; x < W; x++) {
    const i = Math.floor((x / W) * w.W)
    ctx.fillStyle = cols[w.terrain[i]]
    ctx.fillRect(x, 0, 1, H)
  }
  ctx.fillStyle = '#F2B705'
  for (const b of w.beings) if (b.alive && b.kind === 'human') ctx.fillRect(Math.floor((b.x / w.W) * W), H / 2 - 1, 1, 3)
  for (const band of w.bands) if (band.alive && band.settled) { ctx.fillStyle = '#FF5A1F'; ctx.fillRect(Math.floor((band.cx / w.W) * W) - 1, 2, 3, 3) }
  ctx.strokeStyle = '#1E1B16'
  ctx.lineWidth = 2
  ctx.strokeRect(Math.floor((cam / w.W) * W) + 1, 1, Math.max(4, Math.floor((span / w.W) * W)) - 2, H - 2)
}
