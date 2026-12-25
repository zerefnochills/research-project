import { useCallback, useEffect, useRef, useState } from 'react'
import { Transition, type Cinematic } from '../components/evolve/Transition'
import { Sound } from '../game/core/audio'
import { AUTOSAVE_KEY, downloadText, makeSave } from '../game/core/save'
import { Timelines } from '../game/core/timeline'
import { viewEvent } from '../game/stage3/events'
import { buildRecap3, type Recap3 } from '../game/stage3/recap'
import { drawPerson, drawScene, lookOf, lookOfPerson, senseFilter } from '../game/stage3/render'
import { NAMES_F, NAMES_M, WOMB, stageAt } from '../game/stage3/text'
import {
  ACTIONS_PER_YEAR, actionsFor, ageOf, ageUp, alivePeople, doAction, gradeWord, nextWomb, resolve, spendTime, type Emotion, type S3, type Stat, type Trait5,
} from '../game/stage3/world'

type Tab = 'year' | 'people' | 'self' | 'journal' | 'timeline'
export interface LifeStart { s: S3; tl?: Timelines; fresh: boolean }
const head = (s: S3) => ({ tick: s.phase === 'womb' ? -1 - (40 - s.week) / 40 : s.age, summary: s.phase === 'womb' ? `week ${s.week}` : `age ${s.age}${s.over ? ` · died ${s.over.cause}` : ''}`, alive: !s.over })
const STATS: [Stat, string][] = [['health', 'Health'], ['happiness', 'Happiness'], ['smarts', 'Smarts'], ['fitness', 'Fitness'], ['social', 'Social life'], ['stress', 'Stress']]
const TRAITS: [Trait5, string, string][] = [['open', 'Curious', 'Practical'], ['consc', 'Organised', 'Easy-going'], ['extra', 'Outgoing', 'Reserved'], ['agree', 'Warm', 'Blunt'], ['neuro', 'Anxious', 'Calm']]
const EMO: Record<Emotion, string> = { calm: 'calm', joy: 'happy', love: 'loved', pride: 'proud', fear: 'afraid', sadness: 'sad', anger: 'angry', wonder: 'amazed' }

function Portrait3({ s, age, size = 56, personId }: { s: S3; age?: number; size?: number; personId?: number }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const c = ref.current
    if (!c) return
    const ctx = c.getContext('2d')!
    c.width = 20; c.height = 28
    ctx.clearRect(0, 0, 20, 28)
    const p = personId !== undefined ? s.people.find((x) => x.id === personId) : undefined
    const look = p ? lookOfPerson(s, p) : { ...lookOf(s), age: age ?? Math.max(0, s.age) }
    drawPerson(ctx, look, 10, 27)
  }, [s, s.age, age, personId])
  return <canvas ref={ref} style={{ width: size * (20 / 28), height: size, imageRendering: 'pixelated' }} aria-hidden />
}

export default function LifeGame({ start, reduceMotion, onExit }: { start: LifeStart; reduceMotion: boolean; onExit: () => void }) {
  const game = useRef<{ s: S3; tl: Timelines }>({ s: start.s, tl: start.tl ?? new Timelines() })
  const [, setV] = useState(0)
  const bump = useCallback(() => setV((v) => v + 1), [])
  const [tab, setTab] = useState<Tab>('year')
  const [cine, setCine] = useState<Cinematic | null>(start.fresh ? { title: 'One life', subtitle: `Among the ${start.s.species}, a single cell is about to become a person.`, tone: 'dark' } : null)
  const queue = useRef<Cinematic[]>([])
  const [line, setLine] = useState('')
  const [recap, setRecap] = useState<Recap3 | null>(start.s.over ? buildRecap3(start.s) : null)
  const [naming, setNaming] = useState('')
  const lastLog = useRef(start.fresh ? 0 : start.s.log.length)
  const canvas = useRef<HTMLCanvasElement>(null)
  const sound = useRef(new Sound())
  const [soundOn, setSoundOn] = useState(false)
  const s = game.current.s

  useEffect(() => { const g = game.current; if (!g.tl.branch.snapshots.length) g.tl.record(head(g.s).tick, 'Conception', JSON.stringify(g.s), head(g.s)) }, [])
  useEffect(() => { sound.current.setEnabled(soundOn) }, [soundOn])
  useEffect(() => () => sound.current.stop(), [])

  const cineOn = useRef(start.fresh)
  const queueCine = useCallback((c: Cinematic) => { if (cineOn.current) queue.current.push(c); else { cineOn.current = true; setCine(c) } }, [])
  const nextCine = useCallback(() => { const n = queue.current.shift(); if (n) setCine(n); else { cineOn.current = false; setCine(null) } }, [])
  const digest = useCallback(() => {
    const g = game.current
    const fresh = g.s.log.slice(lastLog.current)
    lastLog.current = g.s.log.length
    for (const e of fresh) {
      if (e.text) setLine(e.text)
      if (e.kind === 'stage' && ['Born', 'First day of school', 'Young adult', 'Elder'].includes(e.title)) queueCine({ title: e.title, subtitle: e.science ?? e.text, tone: 'light' })
      if (e.kind === 'milestone' && ['Wedding', 'Parent', 'Graduation', 'Grandparent', 'Retired', 'It worked'].includes(e.title)) queueCine({ title: e.title, subtitle: e.text })
      if (e.kind === 'milestone' || e.kind === 'unlock') sound.current.play(e.kind === 'unlock' ? 'unlock' : 'milestone')
      if (e.kind === 'death') { sound.current.play('death'); queueCine({ title: 'The end', subtitle: e.text, tone: 'dark' }) }
    }
  }, [queueCine])

  // the scene animates
  useEffect(() => {
    let raf = 0, lastBeat = 0
    const t0 = performance.now()
    const loop = (now: number) => {
      const c = canvas.current, g = game.current
      if (c) drawScene(c.getContext('2d')!, g.s, reduceMotion ? 0 : (now - t0) / 1000)
      if (g.s.phase === 'womb' && g.s.week >= 20 && now - lastBeat > 850) { lastBeat = now; sound.current.play('heartbeat') }
      raf = requestAnimationFrame(loop)
    }
    raf = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(raf)
  }, [reduceMotion])

  useEffect(() => {
    if (!import.meta.env.DEV) return
    ;(window as unknown as Record<string, unknown>).__life = { state: () => game.current.s, skip: (years: number) => { const g = game.current; for (let i = 0; i < years && !g.s.over; i++) { while (g.s.pending.length) { const v = viewEvent(g.s, g.s.pending[0]); resolve(g.s, v.passive ? null : v.options[0].i) } ageUp(g.s) } lastLog.current = g.s.log.length; if (g.s.over) setRecap(buildRecap3(g.s)); bump() } }
  }, [bump])

  const snapshot = (label = '') => { const g = game.current; g.tl.record(head(g.s).tick, label, JSON.stringify(g.s), head(g.s)) }
  const saveText = (per = 40) => JSON.stringify(makeSave('life', game.current.s.seed, JSON.stringify(game.current.s), game.current.tl.toJSON(per)))
  const download = () => downloadText(`evolve-life-${game.current.s.me.name}-${game.current.s.age}.json`, saveText())
  useEffect(() => { try { localStorage.setItem(AUTOSAVE_KEY, saveText(8)) } catch { /* best effort */ } }, [s.age]) // eslint-disable-line react-hooks/exhaustive-deps

  const womb = () => {
    const g = game.current
    if (g.tl.pendingFork) g.tl.resume()
    if (g.s.week === 36 && !naming) { setNaming(g.s.me.name); return }
    nextWomb(g.s)
    digest(); snapshot(g.s.phase === 'life' ? 'Birth' : `Week ${g.s.week}`)
    bump()
  }
  const confirmName = () => {
    const g = game.current
    g.s.me.name = naming.trim().slice(0, 20) || g.s.me.name
    nextWomb(g.s)
    setNaming('')
    digest(); snapshot('Birth'); bump()
  }
  const act = (key: string) => { const g = game.current; if (g.tl.pendingFork) g.tl.resume(); const t = doAction(g.s, key); if (t) { setLine(t); digest(); bump() } }
  const time = (id: number) => { const g = game.current; if (g.tl.pendingFork) g.tl.resume(); const t = spendTime(g.s, id); if (t) { setLine(t); bump() } }
  const year = () => {
    const g = game.current
    if (g.tl.pendingFork) g.tl.resume()
    ageUp(g.s)
    digest(); snapshot(g.s.over ? 'The end' : '')
    if (g.s.over) setRecap(buildRecap3(g.s))
    bump()
  }
  const choose = (i: number | null) => {
    const g = game.current
    const v = viewEvent(g.s, g.s.pending[0])
    const t = resolve(g.s, i)
    setLine(t)
    digest()
    if (!v.passive) snapshot(`Age ${g.s.age}: ${v.title}`)
    sound.current.play('choose')
    bump()
  }
  const rewind = (branch: string, i: number) => {
    const g = game.current
    g.s = JSON.parse(g.tl.rewind(branch, i)) as S3
    lastLog.current = g.s.log.length
    setRecap(null); setLine('You remember this moment differently. Live on from here, and a different life begins.')
    bump()
  }
  const switchTo = (id: string) => {
    const g = game.current
    const d = g.tl.switchTo(id)
    if (!d) return
    g.s = JSON.parse(d) as S3
    lastLog.current = g.s.log.length
    setRecap(g.s.over ? buildRecap3(g.s) : null); bump()
  }

  const g = game.current
  const transition = cine && <Transition c={cine} reduceMotion={reduceMotion} onDone={nextCine} />
  if (recap) return <>{transition}<Recap3Screen s={s} r={recap} tl={g.tl} onRewind={rewind} onSwitch={switchTo} onSave={download} onExit={onExit} /></>

  const sense = senseFilter(s)
  const pending = s.pending[0] ? viewEvent(s, s.pending[0]) : null
  const words = s.unlocked.includes('words') || s.phase === 'womb'
  const acts = s.phase === 'life' ? actionsFor(s) : []
  const st = stageAt(Math.max(0, s.age))

  return (
    <main className="mx-auto w-full max-w-[1400px] px-3 pb-6 pt-16 md:px-5" data-testid="life-game">
      <div className="flex flex-wrap items-center gap-3 py-2">
        <span className="sticker">STAGE 3 · A GAME</span>
        <Portrait3 s={s} size={44} />
        <div className="mr-auto">
          <div className="text-[20px] font-bold leading-tight" data-testid="life-name">{s.phase === 'womb' ? 'Not yet born' : `${s.me.name} ${s.me.surname}`}</div>
          <div className="text-[12.5px] text-dim" data-testid="life-age">{s.phase === 'womb' ? `Week ${s.week} of 40` : `${s.age} ${s.age === 1 ? 'year' : 'years'} old · ${st.name}`}{s.phase === 'life' && ` · feeling ${EMO[s.me.emotion.kind]}`}</div>
        </div>
        <button className={`btn !px-2.5 ${soundOn ? 'btn-accent' : ''}`} onClick={() => setSoundOn((x) => !x)} aria-label="Sound">{soundOn ? '♪ on' : '♪ off'}</button>
        <button className="btn" onClick={download} data-testid="save3">Download save</button>
        <button className="btn" onClick={() => { try { localStorage.setItem(AUTOSAVE_KEY, saveText(8)) } catch { /* best effort */ } onExit() }}>Save and quit</button>
      </div>

      <div className="grid gap-4 lg:grid-cols-[1fr_380px]">
        <section>
          <div className="panel overflow-hidden p-0">
            <canvas ref={canvas} width={200} height={110} className="block w-full" style={{ imageRendering: 'pixelated', filter: sense.css }} aria-label="Your surroundings, as you perceive them" data-testid="life-scene" data-tour="life-scene" />
          </div>
          {sense.note && <p className="mt-1 text-[12px] italic text-dim">{sense.note}</p>}
          <div className="panel mt-3 p-3" data-testid="life-narrator" data-tour="life-narrator">
            <div className="label">{words ? 'Your life' : '…'}</div>
            <p className="min-h-[2.6em] text-[15px]">{line || s.log[s.log.length - 1]?.text}</p>
          </div>

          {s.phase === 'womb' ? (
            <div className="panel mt-3 p-4" data-testid="womb">
              {(() => { const w = [...WOMB].reverse().find((x) => x.week <= s.week)!; return (<><div className="kicker">Week {s.week}</div><h2 className="text-[20px] font-bold">{w.title}</h2><p className="mt-1 text-[14px] text-soft">{w.body}</p><p className="mt-1 text-[13px] italic text-dim">{w.senses}</p></>) })()}
              {naming ? (
                <div className="mt-3">
                  <label className="block text-[14px]">Your parents are choosing a name:</label>
                  <div className="mt-1 flex flex-wrap gap-2">
                    {[s.me.name, ...(s.me.sex === 'f' ? NAMES_F : NAMES_M).filter((n) => n !== s.me.name).slice(s.seed % 10, (s.seed % 10) + 3)].map((n) => <button key={n} className={`btn ${naming === n ? 'btn-accent' : ''}`} onClick={() => setNaming(n)}>{n}</button>)}
                    <input value={naming} onChange={(e) => setNaming(e.target.value)} aria-label="Your name" className="w-40" />
                  </div>
                  <button className="btn btn-solid mt-3" onClick={confirmName} data-testid="be-born">Be born</button>
                </div>
              ) : <button className="btn btn-solid mt-3" onClick={womb} data-testid="womb-next">{s.week >= 36 ? 'Get ready to be born' : 'Four weeks later'}</button>}
            </div>
          ) : !s.over && (
            <div className="panel mt-3 p-3" data-testid="actions" data-tour="actions">
              <div className="flex items-center justify-between">
                <h2 className="text-[15px] font-bold">{words ? `This year: ${s.actions} of ${ACTIONS_PER_YEAR(s.age)} things left to do` : `${'●'.repeat(s.actions)}${'○'.repeat(ACTIONS_PER_YEAR(s.age) - s.actions)}`}</h2>
                <button className="btn btn-solid !px-4" onClick={year} disabled={!!pending} data-testid="age-up">{words ? `Age ${s.age + 1} →` : '→'}</button>
              </div>
              <div className="mt-2 grid grid-cols-2 gap-1.5 sm:grid-cols-3">
                {acts.map((a) => (
                  <button key={a.key} className="btn !py-1.5 text-left !text-[13px]" disabled={s.actions <= 0 || !!pending} onClick={() => act(a.key)} title={a.text} data-testid={`act-${a.key}`}>
                    {words ? a.name : ['☺', '♥', '✦', '☼', '◆', '✿'][acts.indexOf(a) % 6]}
                    {words && <span className="block text-[11px] font-normal text-dim">{a.text}</span>}
                  </button>
                ))}
              </div>
            </div>
          )}
        </section>

        <aside className="panel flex max-h-[calc(100vh-7rem)] flex-col p-0">
          <div className="flex border-b-2 border-line" role="tablist">
            {([['year', 'Now'], ['people', 'People'], ...(s.unlocked.includes('self') ? [['self', 'You']] : []), ...(s.unlocked.includes('journal') ? [['journal', 'Journal']] : []), ['timeline', 'Rewind']] as [Tab, string][]).map(([k, label]) => (
              <button key={k} role="tab" aria-selected={tab === k} className={`flex-1 px-2 py-2 text-[13.5px] ${tab === k ? 'bg-accent text-ink' : 'text-soft hover:text-teal'}`} onClick={() => setTab(k)} data-testid={`ltab-${k}`}>{label}</button>
            ))}
          </div>
          <div className="flex-1 overflow-auto p-3">
            {tab === 'year' && (
              <div>
                <ul className="space-y-1.5" data-testid="stats3">
                  {STATS.map(([k, label]) => (
                    <li key={k}><div className="flex justify-between text-[12.5px]"><span>{label}</span><span className="mono">{Math.round(s.me.stats[k])}</span></div>
                      <div className="h-2.5 border-2 border-ink bg-line"><div className={`h-full ${k === 'stress' ? 'bg-accent' : k === 'health' ? 'bg-leaf' : 'bg-teal'}`} style={{ width: `${s.me.stats[k]}%` }} /></div></li>
                  ))}
                </ul>
                {s.unlocked.includes('money') && <p className="mt-2 text-[13px]">Money: <span className="mono">{Math.round(s.me.money)}k</span> · {s.me.home}</p>}
                {s.age >= 6 && <p className="mt-1 text-[13px] text-soft">{s.me.school.stage === 'primary' || s.me.school.stage === 'secondary' ? `At school: ${gradeWord(s.me.school.grades)} grades.` : s.me.school.stage === 'university' || s.me.school.stage === 'graduate' ? `Studying ${s.me.school.field}.` : s.me.job ? `Working as ${s.me.job.title}.` : s.me.retired ? 'Retired.' : ''}</p>}
                <h3 className="mt-3 text-[14px] font-medium">This year</h3>
                <ol className="mt-1 space-y-1 text-[13px]">{s.log.filter((l) => l.age === s.age).slice(-12).reverse().map((l, i) => <li key={i}><b>{l.title}</b> <span className="text-soft">{l.text}</span>{l.science && <span className="block text-[12px] italic text-dim">{l.science}</span>}</li>)}</ol>
              </div>
            )}
            {tab === 'people' && (
              <ul className="space-y-1.5" data-testid="people">
                {[...alivePeople(s)].sort((a, b) => b.closeness - a.closeness).map((p) => (
                  <li key={p.id} className="flex items-center gap-2 border-2 border-line bg-bg p-1.5">
                    <Portrait3 s={s} personId={p.id} size={36} />
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-[13px]">{p.name} <span className="text-dim">· your {p.relation}, {ageOf(s, p)}</span></div>
                      <div className="mt-0.5 h-1.5 bg-line"><div className="h-full bg-accent" style={{ width: `${p.closeness}%` }} /></div>
                    </div>
                    {s.phase === 'life' && !s.over && <button className="btn !px-2 !py-0.5 !text-[12px]" disabled={s.actions <= 0 || !!pending} onClick={() => time(p.id)}>Spend time</button>}
                  </li>
                ))}
                {s.people.filter((p) => !p.alive).length > 0 && <li className="pt-2 text-[12px] text-dim">Remembered: {s.people.filter((p) => !p.alive).map((p) => `${p.name} (${p.relation})`).join(', ')}</li>}
              </ul>
            )}
            {tab === 'self' && (
              <div data-testid="self">
                <h3 className="text-[14px] font-medium">Personality</h3>
                <ul className="mt-1 space-y-1">{TRAITS.map(([k, hi, lo]) => <li key={k} className="text-[12px]"><div className="flex justify-between"><span className="text-dim">{lo}</span><span className="text-dim">{hi}</span></div><div className="relative h-2 bg-line"><span className="absolute top-[-2px] h-3 w-1.5 bg-ink" style={{ left: `calc(${s.me.personality[k]}% - 3px)` }} /></div></li>)}</ul>
                <h3 className="mt-3 text-[14px] font-medium">From your parents</h3>
                <ul className="mt-1 text-[12.5px] text-soft">{s.me.genes.inherited.map((x) => <li key={x}>{x}</li>)}</ul>
                <h3 className="mt-3 text-[14px] font-medium">Talents</h3>
                <ul className="mt-1 grid grid-cols-2 gap-1 text-[12.5px]">{Object.entries(s.me.genes.talent).map(([k, v]) => <li key={k} className="flex justify-between"><span>{k}</span><span className="mono">{Math.round(v)}</span></li>)}</ul>
                {s.me.achievements.length > 0 && <><h3 className="mt-3 text-[14px] font-medium">Achievements</h3><ul className="mt-1 text-[12.5px]">{s.me.achievements.map((a) => <li key={a}>{a}</li>)}</ul></>}
              </div>
            )}
            {tab === 'journal' && <ol className="space-y-1 text-[12.5px]" data-testid="journal">{[...s.log].reverse().slice(0, 150).map((l, i) => <li key={i}><span className="mono text-dim">{l.age < 0 ? 'before birth' : `age ${l.age}`}</span> <b>{l.title}</b> <span className="text-soft">{l.text}</span></li>)}</ol>}
            {tab === 'timeline' && <LifeTimeline tl={g.tl} onRewind={rewind} onSwitch={switchTo} />}
          </div>
        </aside>
      </div>

      {pending && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-[rgba(30,27,22,.45)] p-3" role="dialog" aria-modal="true">
          <div className="panel panel-accent w-full max-w-[560px] p-5" data-testid="life-event">
            <div className="kicker">{words ? `Age ${s.age}` : '…'}</div>
            <h2 className="text-[22px] font-bold">{pending.title}</h2>
            {pending.text && <p className="mt-1 text-[14.5px] text-soft">{pending.text}</p>}
            <div className="mt-4 flex flex-col gap-2">
              {pending.passive ? <button className="btn btn-solid" onClick={() => choose(null)} data-testid="event-ok">Continue</button>
                : pending.options.map((o) => <button key={o.i} className="btn text-left" onClick={() => choose(o.i)} data-testid={`opt-${o.i}`}>{o.label}</button>)}
            </div>
          </div>
        </div>
      )}
      {transition}
    </main>
  )
}

function LifeTimeline({ tl, onRewind, onSwitch }: { tl: Timelines; onRewind: (b: string, i: number) => void; onSwitch: (id: string) => void }) {
  const snaps = tl.branch.snapshots
  return (
    <div data-testid="life-timeline">
      <p className="label">Go back to any moment of this life. If you then choose differently, a different life begins, and this one is kept.</p>
      <ol className="mt-2 max-h-72 space-y-1 overflow-auto">
        {snaps.map((sn, i) => ({ sn, i })).reverse().map(({ sn, i }) => (
          <li key={i} className="flex items-center justify-between gap-2 text-[12.5px]"><span>{sn.label || (sn.tick < 0 ? 'Before birth' : `Age ${sn.tick}`)}</span><button className="btn !px-2 !py-0.5 !text-[12px]" onClick={() => onRewind(tl.current, i)} disabled={i === snaps.length - 1}>Go back</button></li>
        ))}
      </ol>
      <h3 className="mt-3 text-[14px] font-medium">Lives</h3>
      <ul className="mt-1 space-y-1" data-testid="lives">
        {tl.branches.map((b) => <li key={b.id} className={`flex items-center justify-between gap-2 border-2 px-2 py-1 text-[12.5px] ${b.id === tl.current ? 'border-accent bg-[#FFE6D8]' : 'border-line'}`}><span><b>{b.name.replace('Timeline', 'Life')}</b> <span className="text-dim">{b.head.summary}</span></span>{b.id !== tl.current && <button className="btn !px-2 !py-0.5 !text-[12px]" onClick={() => onSwitch(b.id)}>Switch</button>}</li>)}
      </ul>
    </div>
  )
}

function Recap3Screen({ s, r, tl, onRewind, onSwitch, onSave, onExit }: { s: S3; r: Recap3; tl: Timelines; onRewind: (b: string, i: number) => void; onSwitch: (id: string) => void; onSave: () => void; onExit: () => void }) {
  const snaps = tl.branch.snapshots
  return (
    <div className="mx-auto max-w-[1000px] px-4 pb-16 pt-24 md:px-6" data-testid="recap3">
      <div className="kicker">{r.span}</div>
      <h1 className="display mt-2 text-[clamp(32px,5vw,64px)]">{r.title}</h1>
      <div className="mt-5 flex items-end gap-4 overflow-x-auto pb-2" aria-label="Portraits through life">
        {r.portraits.map((a) => <div key={a} className="flex shrink-0 flex-col items-center"><Portrait3 s={s} age={a} size={72} /><span className="mono text-[13px]">{a}</span></div>)}
      </div>
      <div className="mt-6 grid gap-6 md:grid-cols-[1.4fr_1fr]">
        <div className="space-y-3 text-[16px] leading-relaxed text-soft">{r.story.map((p, i) => <p key={i}>{p}</p>)}</div>
        <div className="space-y-4">
          <div className="panel p-4"><h2 className="text-[15px] font-bold">Legacy</h2><ul className="mt-2 space-y-1 text-[13.5px]">{r.legacy.map((l) => <li key={l}>{l}</li>)}</ul></div>
          <div className="panel p-4"><h2 className="text-[15px] font-bold">The people in it</h2><ul className="mt-2 space-y-1 text-[13px]">{r.people.map((p) => <li key={p.id}>{p.name} <span className="text-dim">· {p.relation}{p.alive ? '' : ' (died)'}</span></li>)}</ul></div>
        </div>
      </div>
      {r.turning.length > 0 && (
        <>
          <h2 className="mt-8 text-[18px] font-bold">How the big decisions shaped it</h2>
          <ol className="mt-2 space-y-2">{r.turning.map((c, i) => (
            <li key={i} className="border-2 border-line bg-surface p-3 text-[13.5px]"><span className="mono text-dim">Age {c.age}</span> <b>{c.title}:</b> you chose “{c.option}”.{c.effects.length > 0 && <span className="block text-soft">→ {c.effects.join(' → ')}</span>}</li>
          ))}</ol>
        </>
      )}
      {r.saga.length > 1 && (
        <>
          <h2 className="mt-8 text-[18px] font-bold">The whole story</h2>
          <div className="mt-2 grid gap-3 md:grid-cols-3">{r.saga.map((ch) => <div key={ch.title} className="panel p-3"><div className="text-[14px] font-bold">{ch.title}</div><div className="mt-1 space-y-1 text-[12.5px] text-soft">{ch.story.slice(0, 6).map((x, i) => <p key={i}>{x}</p>)}</div></div>)}</div>
        </>
      )}
      <div className="mt-8 flex flex-wrap gap-3">
        {snaps.length > 2 && <button className="btn btn-solid" onClick={() => onRewind(tl.current, Math.max(0, snaps.length - 12))} data-testid="relive">Relive from an earlier age</button>}
        {tl.branches.length > 1 && tl.branches.filter((b) => b.id !== tl.current).slice(0, 2).map((b) => <button key={b.id} className="btn" onClick={() => onSwitch(b.id)}>Visit {b.name.replace('Timeline', 'Life')}</button>)}
        <button className="btn" onClick={onSave}>Download save file</button>
        <button className="btn" onClick={onExit}>Back to the start</button>
      </div>
    </div>
  )
}
