import { useCallback, useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { brand } from '../brand'
import { Nav } from '../components/Nav'
import { SpecimenCanvas } from '../components/SpecimenCanvas'
import { Term } from '../components/Term'
import { api, ApiError } from '../lib/api'
import { pixelSprite, PX_PER_SIZE } from '../lib/pixelSprite'
import type { Phenotype } from '../lib/types'
import { useHelp } from '../store/help'

const FRAME = 300

/** One magnification shared by all candidates of a trial (pixels per world
 * unit): the largest that fits every candidate, so relative size is preserved. */
function trialScale(cands: { phenotype: Phenotype }[]): number {
  const maxW = Math.max(...cands.map((c) => { const s = pixelSprite(c.phenotype); return (Math.max(s.w, s.h) * c.phenotype.size) / PX_PER_SIZE }))
  return Math.min(9, (FRAME * 0.85) / maxW)
}
const TOKEN_KEY = 'emb001.participation'

interface Trial { trial_id: number; observe_ms: number; question: string; candidates: { slot: number; phenotype: Phenotype }[] }
interface Session { token: string; research_consent: boolean; context: 'research' | 'sandbox' }

function loadSession(): Session | null {
  try { return JSON.parse(sessionStorage.getItem(TOKEN_KEY) ?? 'null') } catch { return null }
}

function Consent({ onStart }: { onStart: (s: Session) => void }) {
  const [agree, setAgree] = useState(false)
  const [error, setError] = useState('')
  const start = async (research: boolean) => {
    try {
      const r = await api.post<{ token: string; research_consent: boolean }>('/api/participation/session', { research_consent: research })
      const s: Session = { token: r.token, research_consent: r.research_consent, context: research ? 'research' : 'sandbox' }
      sessionStorage.setItem(TOKEN_KEY, JSON.stringify(s))
      onStart(s)
    } catch (e) { setError((e as Error).message) }
  }
  const STEPS = [
    ['Look', 'Four living creatures appear, side by side, at the same scale and in random order.'],
    ['Choose', <>Pick the one you find most beautiful, or skip. That is the only question: <em>{brand.selectionQuestion}</em></>],
    ['It gets energy', <>Your pick receives a fixed gift of <Term k="energy">energy</Term> in its world. It may live longer and have more offspring. Its genes are not changed.</>],
  ] as const
  return (
    <div className="mx-auto max-w-6xl px-6 py-12 md:px-8 md:py-16">
      <p className="kicker">Choose</p>
      <h1 className="display mt-3 text-[clamp(52px,7vw,96px)]">Which one is most beautiful?</h1>
      <p className="mt-5 max-w-[40rem] text-[17px] leading-relaxed text-[#3D372E]">
        Help decide which creatures thrive. Each choice takes a few seconds, and you can stop whenever you like. You will never see a creature’s health, age or popularity, so your choice is about looks alone.
      </p>
      <ol className="mt-10 grid gap-px overflow-hidden rounded-2xl border hairline bg-line md:grid-cols-3">
        {STEPS.map(([t, body], i) => (
          <li key={t} className="bg-bg p-6">
            <span className="display text-[40px] text-accent">{i + 1}</span>
            <h2 className="mt-1 text-[18px] font-medium">{t}</h2>
            <p className="mt-1.5 text-[14.5px] leading-relaxed text-[#3D372E]">{body}</p>
          </li>
        ))}
      </ol>

      <div className="mt-10 grid gap-5 md:grid-cols-2" data-tour="consent">
        <div className="flex flex-col rounded-2xl border hairline p-6">
          <h2 className="text-[20px] font-medium">Practice</h2>
          <p className="mt-2 flex-1 text-[14.5px] leading-relaxed text-[#3D372E]">Choose in the public practice world. Your picks give energy to creatures there, but they are never counted as research. A good way to get a feel for it.</p>
          <button className="btn mt-5 self-start !px-5 !py-2.5" onClick={() => start(false)}>Start practising</button>
        </div>
        <div className="flex flex-col rounded-2xl border border-accent/60 p-6">
          <h2 className="text-[20px] font-medium">Take part in the research</h2>
          <p className="mt-2 text-[14.5px] leading-relaxed text-[#3D372E]">Your picks give energy to creatures in the experiment’s research world and are recorded anonymously, so they shape a real population.</p>
          <label className="mt-4 flex flex-1 items-start gap-3 text-[14px] leading-relaxed">
            <input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} className="mt-1 h-4 w-4 accent-[#FF5A1F]" />
            <span>I have read what is recorded (below) and choose to take part. I understand my choices will influence a real experimental population.</span>
          </label>
          <button className="btn btn-solid mt-5 self-start !px-5 !py-2.5" disabled={!agree} onClick={() => start(true)}>Start choosing</button>
        </div>
      </div>
      {error && <p className="mt-4 text-[14px] text-accent">Could not start: {error}. Check your connection and try again.</p>}

      <section className="mt-10 rounded-2xl bg-surface p-6" data-tour="recorded">
        <h2 className="text-[16px] font-medium">What is recorded</h2>
        <ul className="mt-3 grid gap-x-10 gap-y-2 text-[14px] leading-relaxed text-[#3D372E] md:grid-cols-2">
          <li>A random anonymous session ID. No name, account, email, camera or location.</li>
          <li>Which creatures you were shown, in what order, and their genomes at that moment.</li>
          <li>Your choice or skip, and how long it took.</li>
          <li>A random group number (1 to 4) used to compare groups of anonymous participants.</li>
        </ul>
        <p className="mt-4 text-[13px] leading-relaxed text-dim">Your network address is used only briefly to prevent abuse and is not stored. Research choices may be published in anonymised, combined form. You can withdraw from research at any time on the next screen; choices already made stay in the record because they have already affected the population.</p>
      </section>
    </div>
  )
}

export default function Chamber() {
  const [session, setSession] = useState<Session | null>(loadSession)
  const [trial, setTrial] = useState<Trial | null>(null)
  const [ready, setReady] = useState(false)
  const [progress, setProgress] = useState(0)
  const [chosen, setChosen] = useState<number | null>(null)
  const [message, setMessage] = useState('')
  const [count, setCount] = useState(0)
  const [skips, setSkips] = useState(0)
  const [picks, setPicks] = useState<Phenotype[]>([])
  const setPageState = useHelp((st) => st.setPageState)
  const shownAt = useRef(0)
  const scale = trial ? trialScale(trial.candidates) : 4

  const next = useCallback(async (s: Session) => {
    setTrial(null); setReady(false); setChosen(null); setMessage(''); setProgress(0)
    try {
      const t = await api.post<Trial>('/api/participation/trials', { context: s.context }, { Authorization: `Bearer ${s.token}` })
      setTrial(t)
      shownAt.current = performance.now()
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) { sessionStorage.removeItem(TOKEN_KEY); setSession(null) }
      setMessage((e as Error).message)
    }
  }, [])

  useEffect(() => { if (session) next(session) }, [session, next])
  useEffect(() => { setPageState(session ? '#trial' : ''); return () => setPageState('') }, [session, setPageState])

  useEffect(() => {
    if (!trial) return
    let raf = 0
    const tick = () => {
      const p = Math.min(1, (performance.now() - shownAt.current) / trial.observe_ms)
      setProgress(p)
      if (p < 1) raf = requestAnimationFrame(tick)
      else setReady(true)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [trial])

  const decide = useCallback(async (slot: number | null) => {
    if (!trial || !session || !ready || chosen !== null) return
    setChosen(slot ?? -1)
    try {
      await api.post(`/api/participation/trials/${trial.trial_id}/decision`, { slot, decision_ms: Math.round(performance.now() - shownAt.current) },
        { Authorization: `Bearer ${session.token}` })
      setCount((c) => c + 1)
      if (slot === null) setSkips((k) => k + 1)
      else setPicks((ps) => [trial.candidates[slot].phenotype, ...ps].slice(0, 24))
    } catch (e) { setMessage((e as Error).message) }
    setTimeout(() => next(session), slot === null ? 700 : 1600)
  }, [trial, session, ready, chosen, next])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (['1', '2', '3', '4'].includes(e.key)) decide(Number(e.key) - 1)
      if (e.key === 's') decide(null)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [decide])

  const withdraw = async () => {
    if (!session) return
    await api.post('/api/participation/withdraw', {}, { Authorization: `Bearer ${session.token}` }).catch(() => {})
    sessionStorage.removeItem(TOKEN_KEY)
    setSession(null)
    setTrial(null)
  }

  return (
    <div className="flex min-h-full flex-col">
      <Nav />
      {!session ? <Consent onStart={setSession} /> : (
        <main className="flex flex-1 flex-col items-center px-4 py-8 md:px-6 md:py-10">
          <div className={`mb-3 rounded-full border px-3 py-1 text-[12.5px] ${session.context === 'research' ? 'border-accent/60 text-accent' : 'hairline text-dim'}`}>
            {session.context === 'research' ? 'Research mode: your picks count' : 'Practice mode: not counted as research'}
          </div>
          <h1 className="display mb-8 text-center text-[clamp(36px,4.5vw,60px)]">{brand.selectionQuestion}</h1>
          <div className="grid grid-cols-2 gap-3 md:gap-4 lg:grid-cols-4" data-testid="candidates" data-tour="candidates">
            {[0, 1, 2, 3].map((i) => {
              const c = trial?.candidates[i]
              const isChosen = chosen === i
              return (
                <button key={`${trial?.trial_id}-${i}`} disabled={!c || !ready || chosen !== null} onClick={() => decide(i)}
                  className={`relative overflow-hidden rounded-2xl border transition-[border-color,opacity,transform] duration-500 ${isChosen ? 'scale-[1.03] border-accent' : 'hairline'} ${chosen !== null && !isChosen ? 'opacity-25' : ''} ${ready && chosen === null ? 'cursor-pointer hover:border-[#138A83]' : ''}`}
                  style={{ width: `min(${FRAME}px, 44vw)`, aspectRatio: '1', background: '#FFFAF0' }} aria-label={`Organism ${i + 1}`}>
                  {c && <SpecimenCanvas p={c.phenotype} size={FRAME - 2} scale={scale} label={`Candidate ${i + 1}`} className="!h-full !w-full" />}
                  <span className="absolute left-3 top-2.5 text-[13px] text-dim">{i + 1}</span>
                  {isChosen && <span className="absolute inset-x-0 bottom-0 bg-accent py-1.5 text-center text-[13px] font-medium text-bg">Energy given</span>}
                </button>
              )
            })}
          </div>
          <div className="mt-7 h-1 w-[min(1240px,92vw)] overflow-hidden rounded-full bg-line" role="progressbar" aria-valuenow={Math.round(progress * 100)} aria-label="Viewing time">
            <div className="h-full rounded-full bg-accent transition-none" style={{ width: `${progress * 100}%` }} />
          </div>
          <div className="mt-5 flex flex-wrap items-center justify-center gap-x-6 gap-y-3">
            <span className="text-[15px]" aria-live="polite">
              {chosen !== null ? (chosen >= 0 ? 'Thank you. Loading four more…' : 'Skipped. Loading four more…') : ready ? 'Now pick one, or skip' : 'Take a good look first…'}
            </span>
            <button className="btn" disabled={!ready || chosen !== null} onClick={() => decide(null)} data-tour="skip">Skip these four</button>
            <span className="label">Keys 1 to 4 choose, S skips</span>
          </div>
          {message && <p className="mt-6 text-[14px] text-accent">That did not go through: {message}. <button className="underline" onClick={() => session && next(session)}>Try again</button></p>}

          <section className="mt-12 w-[min(1240px,92vw)] border-t hairline pt-6" data-tour="picks">
            <div className="flex flex-wrap items-baseline justify-between gap-3">
              <h2 className="text-[16px] font-medium">Your picks this session</h2>
              <span className="label" data-testid="session-count">Completed this session: {count}{skips ? ` (${skips} skipped)` : ''}</span>
            </div>
            {picks.length === 0 ? <p className="label mt-3">The creatures you choose will gather here.</p> : (
              <div className="mt-3 flex gap-2 overflow-x-auto pb-2">
                {picks.map((p, k) => <div key={k} className="shrink-0 rounded-xl border hairline bg-[#FFFAF0]"><SpecimenCanvas p={p} size={84} animate={false} /></div>)}
              </div>
            )}
          </section>

          <div className="mt-10 flex flex-wrap justify-center gap-6">
            {session.context === 'research' && <button className="label hover:text-ink" onClick={withdraw}>Withdraw from research</button>}
            {session.context === 'sandbox' && <button className="label hover:text-ink" onClick={withdraw}>Switch to research mode</button>}
            <Link to="/research" className="label hover:text-ink">How this experiment works</Link>
          </div>
        </main>
      )}
    </div>
  )
}
