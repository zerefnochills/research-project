import { useEffect, useRef } from 'react'
import { Link } from 'react-router-dom'
import { STAGES } from '../../game/core/stage'
import type { Timelines } from '../../game/core/timeline'
import type { Recap } from '../../game/stage1/recap'
import { FORM_NAMES } from '../../game/stage1/text'
import { DEF, applyMutation, cloneGenome, describeMutation, type Genome, type Mutation } from '../../game/stage1/traits'
import { Portrait } from './Portrait'

// ------------------------------------------------------------------ mutation choice
export function MutationChoice({ g, offers, gen, onPick }: { g: Genome; offers: Mutation[]; gen: number; onPick: (i: number | null) => void }) {
  const first = useRef<HTMLButtonElement>(null)
  useEffect(() => { first.current?.focus() }, [])
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (e.key === '0') onPick(null)
      const n = Number(e.key)
      if (n >= 1 && n <= offers.length) onPick(n - 1)
    }
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  }, [offers.length, onPick])
  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-[rgba(30,27,22,.45)] p-3" role="dialog" aria-modal="true" aria-labelledby="mut-title">
      <div className="panel panel-accent w-full max-w-[860px] p-5" data-testid="mutation-choice">
        <div className="kicker">Generation {gen + 1} is about to be born</div>
        <h2 id="mut-title" className="text-[24px] font-bold">Which change will your offspring carry?</h2>
        <p className="text-[13.5px] text-soft">Every change has a cost. What helps today may doom you when the sea changes. A little blind mutation may happen too.</p>
        <div className="mt-4 grid gap-3 md:grid-cols-3">
          {offers.map((m, i) => {
            const d = describeMutation(g, m)
            const after = cloneGenome(g)
            applyMutation(after, m)
            return (
              <button key={i} ref={i === 0 ? first : undefined} className="btn flex flex-col items-stretch gap-1 !p-3 text-left" onClick={() => onPick(i)} data-testid={`offer-${i}`}>
                <span className="flex items-center justify-between"><span className="mono text-dim">{i + 1}</span><span className="h-3 w-3 border-2 border-ink" style={{ background: DEF[m.trait].colour }} /></span>
                <span className="flex justify-center"><Portrait g={after} size={96} animate label={`Your offspring with ${d.title}`} /></span>
                <span className="text-[16px] font-bold">{d.title}</span>
                <span className="text-[12.5px] text-soft"><span className="text-leaf">+</span> {d.pro}</span>
                <span className="text-[12.5px] text-soft"><span className="text-accent-deep">−</span> {d.con}</span>
                {after.t.body !== g.t.body && <span className="sticker mt-1 self-start !text-[11px]">New form: {FORM_NAMES[after.t.body]}</span>}
              </button>
            )
          })}
        </div>
        <button className="btn mt-3 w-full" onClick={() => onPick(null)} data-testid="offer-none"><span className="mono mr-2 text-dim">0</span>Keep my genome as it is</button>
      </div>
    </div>
  )
}

// ------------------------------------------------------------------ intro
export function Intro({ onBegin, onBeginPlanet, onBeginLife, onContinue, onLoad, hasAutosave, error }: { onBegin: (seed?: number) => void; onBeginPlanet: () => void; onBeginLife: () => void; onContinue: () => void; onLoad: (f: File) => void; hasAutosave: boolean; error: string | null }) {
  const file = useRef<HTMLInputElement>(null)
  const seed = useRef<HTMLInputElement>(null)
  return (
    <div className="mx-auto max-w-[1100px] px-4 pb-16 pt-24 md:px-6" data-testid="evolve-intro">
      <div className="mb-4 flex flex-wrap items-center gap-3"><span className="sticker">A GAME · NOT RESEARCH DATA</span><span className="text-[13px] text-soft">Separate from the experiment. Your play never touches it.</span></div>
      <div className="grid items-center gap-8 md:grid-cols-[1.2fr_1fr]">
        <div>
          <div className="kicker">Stage 1 · From a single cell</div>
          <h1 className="display mt-2 text-[clamp(48px,8vw,104px)]">Evolve</h1>
          <p className="mt-3 max-w-[52ch] text-[16px] text-soft">
            You begin as one microscopic cell in an ancient sea. Eat, survive and divide. Each time you reproduce you choose what your offspring inherit,
            and every gift has a price. Other species evolve too. Disasters come. Most lineages die out, and nothing is guaranteed: not a brain, not legs, certainly not humans.
          </p>
          <div className="mt-6 flex flex-wrap gap-3">
            <button className="btn btn-solid !px-6 !py-3 !text-[16px]" onClick={() => onBegin(Number(seed.current?.value) || undefined)} data-testid="begin">Begin as a single cell</button>
            {hasAutosave && <button className="btn !py-3" onClick={onContinue}>Continue last game</button>}
            <button className="btn !py-3" onClick={() => file.current?.click()}>Load a save file</button>
            <input ref={file} type="file" accept=".json,application/json" className="hidden" aria-label="Load a save file" data-testid="load-file"
              onChange={(e) => { const f = e.target.files?.[0]; if (f) onLoad(f); e.target.value = '' }} />
          </div>
          {error && <p className="mt-3 text-[13px] text-accent-deep" role="alert">{error}</p>}
          <label className="mt-4 flex items-center gap-2 text-[12.5px] text-dim">World seed (optional) <input ref={seed} inputMode="numeric" className="w-36" placeholder="random" /></label>
        </div>
        <div className="panel p-5">
          <h2 className="text-[16px] font-bold">How to play</h2>
          <ul className="mt-2 space-y-1.5 text-[13.5px] text-soft">
            <li><b className="text-ink">Move:</b> WASD or arrow keys, or click/hold where you want to go. Let go and you drift on instinct.</li>
            <li><b className="text-ink">Eat:</b> green algae, golden vent minerals, brown remains. With a mouth, smaller organisms too.</li>
            <li><b className="text-ink">Divide:</b> Space (or the button) when you have the energy. Pick one change for your offspring.</li>
            <li><b className="text-ink">Die?</b> You continue as one of your kin. When all your kin are gone, your lineage is extinct.</li>
            <li><b className="text-ink">Time:</b> P pauses, 1 to 4 set the speed, and the Timeline lets you rewind and branch.</li>
          </ul>
          <p className="mt-3 text-[12.5px] text-dim">You start blind to colour and deaf to the world. Evolve eyes, senses and a nervous system and this screen grows with you.</p>
        </div>
      </div>
      <ol className="mt-10 grid gap-3 md:grid-cols-3">
        {STAGES.map((st) => (
          <li key={st.id} className={`border-2 p-4 ${st.ready ? 'border-ink bg-surface' : 'border-line text-dim'}`}>
            <div className="text-[14px] font-bold">{st.title}</div>
            <p className="mt-1 text-[13px]">{st.blurb}</p>
            {!st.ready && <p className="mt-1 text-[12px]">Coming later. Earlier stages save a legacy that will carry your lineage forward.</p>}
            {st.id === 'cell' && <p className="mt-1 text-[12px] text-dim">Become multicellular to unlock Stage 2 with your own lineage.</p>}
            {st.id === 'planet' && <button className="btn mt-2" onClick={onBeginPlanet} data-testid="begin-planet">Begin Stage 2 with a simple ancestor</button>}
            {st.id === 'planet' && <p className="mt-1 text-[12px] text-dim">Evolve a sapient species to unlock Stage 3 with your own lineage.</p>}
            {st.id === 'life' && <button className="btn mt-2" onClick={onBeginLife} data-testid="begin-life">Live one human life</button>}
          </li>
        ))}
      </ol>
    </div>
  )
}

// ------------------------------------------------------------------ recap
export function RecapScreen({ r, tl, onRewind, onNew, onSave }: { r: Recap; tl: Timelines; onRewind: (() => void) | null; onNew: () => void; onSave: () => void }) {
  return (
    <div className="mx-auto max-w-[1000px] px-4 pb-16 pt-24 md:px-6" data-testid="recap">
      <div className="kicker">Extinct after {r.generations} generations · {r.minutes} min</div>
      <h1 className="display mt-2 text-[clamp(36px,6vw,72px)]">{r.title}</h1>
      <div className="mt-5 flex gap-2 overflow-x-auto pb-2" aria-label="Your lineage's forms over time">
        {r.forms.map((f, i) => (
          <div key={i} className="flex shrink-0 flex-col items-center">
            <Portrait g={f.g} size={72} label={`Generation ${f.gen}`} />
            <span className="mono text-[13px]">G{f.gen}</span>
          </div>
        ))}
      </div>
      <div className="mt-6 grid gap-6 md:grid-cols-[1.4fr_1fr]">
        <div className="space-y-3 text-[16px] leading-relaxed text-soft">{r.story.map((p, i) => <p key={i}>{p}</p>)}</div>
        <div className="space-y-4">
          <dl className="panel grid grid-cols-2 gap-3 p-4">
            {[['Generations', r.generations], ['Peak kin alive', r.peakKin], ['Kin born', r.kinBorn], ['Species in your lineage', r.branches], ['Disasters survived', r.survived.length], ['Rivals outlived', r.rivals.outlived]].map(([k, v]) => (
              <div key={k as string}><dt className="label">{k}</dt><dd className="mono text-[22px]">{v}</dd></div>
            ))}
          </dl>
          {r.decisions.length > 0 && (
            <div className="panel p-4">
              <h2 className="text-[15px] font-bold">Decisions that shaped you</h2>
              <ol className="mt-2 space-y-1 text-[13.5px]">{r.decisions.map((d, i) => <li key={i}><span className="mono text-dim">G{d.gen}</span> {d.title} <span className="text-dim">· carried by {d.carriers}</span></li>)}</ol>
            </div>
          )}
          {tl.branches.length > 1 && (
            <div className="panel p-4">
              <h2 className="text-[15px] font-bold">Other timelines</h2>
              <ul className="mt-2 space-y-1 text-[13px]">{tl.branches.map((b) => <li key={b.id}>{b.name}: {b.head.summary || 'just begun'} · {b.head.alive ? 'still alive' : 'extinct'}</li>)}</ul>
            </div>
          )}
        </div>
      </div>
      {r.moments.length > 0 && (
        <>
          <h2 className="mt-8 text-[16px] font-bold">Key moments</h2>
          <ol className="mt-2 grid gap-2 md:grid-cols-2">{r.moments.map((m, i) => <li key={i} className="border-2 border-line bg-surface p-2 text-[13px]"><b>{m.title}</b> <span className="text-soft">{m.text}</span></li>)}</ol>
        </>
      )}
      <div className="mt-8 flex flex-wrap gap-3">
        {onRewind && <button className="btn btn-solid" onClick={onRewind} data-testid="recap-rewind">Rewind to before the end</button>}
        <button className="btn" onClick={onNew}>Start a new world</button>
        <button className="btn" onClick={onSave}>Download save file</button>
        <Link to="/story" className="btn">Play Life Story</Link>
      </div>
    </div>
  )
}
