import { useCallback, useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { brand, projectLabel } from '../brand'
import { Nav } from '../components/Nav'
import { SpecimenCanvas } from '../components/SpecimenCanvas'
import { api, ApiError } from '../lib/api'
import { buildSpecimen } from '../lib/specimen'
import type { Phenotype } from '../lib/types'

const FRAME = 300

/** One magnification shared by all candidates of a trial (pixels per world
 * unit): the largest that fits every candidate, so relative size is preserved. */
function trialScale(cands: { phenotype: Phenotype }[]): number {
  const maxR = Math.max(...cands.map((c) => buildSpecimen(c.phenotype, 0).extent * c.phenotype.size))
  return Math.min(9, (FRAME * 0.45) / maxR)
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
  return (
    <div className="mx-auto grid max-w-6xl gap-16 px-8 py-16 md:grid-cols-[1.1fr_1fr]">
      <div>
        <div className="label mb-5 text-accent">{projectLabel} · Selection chamber</div>
        <h1 className="display text-7xl">Participation</h1>
        <div className="prose-emb mt-10">
          <p>You will be shown four living organisms from the experimental ecosystem, all at the same magnification, against the same background, for the same observation time, in a random order. You will be asked one question: <em>{brand.selectionQuestion}</em></p>
          <p>The organism you choose receives a fixed amount of energy inside the simulation. That energy may help it survive and reproduce; it does not change its genome and does not guarantee reproduction. You may skip any trial.</p>
          <p>You will never see an organism's health, rarity, popularity or previous votes, so that your choice reflects only its appearance.</p>
        </div>
      </div>
      <div className="border-l hairline pl-10">
        <h3 className="label">What is recorded</h3>
        <ul className="prose-emb mt-3 list-none space-y-1 text-[14px]">
          <li>— a random anonymous session identifier (no name, account, email, camera or location)</li>
          <li>— which candidates were shown, their order, and their genomes at that moment</li>
          <li>— your choice (or skip) and how long it took</li>
          <li>— a random group number (1–4) used to compare groups of anonymous participants</li>
        </ul>
        <p className="mt-4 text-[13px] text-dim">Your network address is used only transiently for rate limiting and is not stored. Research choices may be published in aggregate, anonymised form. You can withdraw from research mode at any time on the next screen; choices already made remain in the record because they have already affected the population.</p>
        <label className="mt-8 flex items-start gap-3 text-[14px]">
          <input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} className="mt-1" />
          <span>I have read this information and choose to take part in the research study. I understand my choices will influence a real experimental population.</span>
        </label>
        <div className="mt-6 flex flex-wrap gap-3">
          <button className="btn btn-accent" disabled={!agree} onClick={() => start(true)}>Participate in research</button>
          <button className="btn" onClick={() => start(false)}>Sandbox only (not research)</button>
        </div>
        {error && <p className="mt-4 text-[13px] text-accent">{error}</p>}
      </div>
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
    } catch (e) { setMessage((e as Error).message) }
    setTimeout(() => next(session), 900)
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
        <main className="flex flex-1 flex-col items-center justify-center px-6 py-10">
          <div className="label mb-2">{session.context === 'research' ? 'Research trial' : 'Sandbox trial — not recorded as research'}</div>
          <h1 className="display mb-10 text-center text-5xl">{brand.selectionQuestion}</h1>
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-4" data-testid="candidates">
            {[0, 1, 2, 3].map((i) => {
              const c = trial?.candidates[i]
              const isChosen = chosen === i
              return (
                <button key={`${trial?.trial_id}-${i}`} disabled={!c || !ready || chosen !== null} onClick={() => decide(i)}
                  className={`relative border transition-[border-color,opacity] duration-500 ${isChosen ? 'border-accent' : 'hairline'} ${chosen !== null && !isChosen ? 'opacity-30' : ''} ${ready && chosen === null ? 'hover:border-[#5a5a56] cursor-pointer' : ''}`}
                  style={{ width: FRAME, height: FRAME, background: '#0c0c0c' }} aria-label={`Organism ${i + 1}`}>
                  {c && <SpecimenCanvas p={c.phenotype} size={FRAME - 2} scale={scale} label={`Candidate ${i + 1}`} />}
                  <span className="label absolute left-2 top-2">{i + 1}</span>
                </button>
              )
            })}
          </div>
          <div className="mt-8 h-px w-[min(1240px,90vw)] bg-line">
            <div className="h-px bg-accent transition-none" style={{ width: `${progress * 100}%` }} />
          </div>
          <div className="mt-6 flex items-center gap-6">
            <span className="label">{ready ? 'Choose one, or skip' : 'Observe'}</span>
            <button className="btn" disabled={!ready || chosen !== null} onClick={() => decide(null)}>Skip</button>
            <span className="label">Completed this session: {count}</span>
          </div>
          {message && <p className="mt-6 text-[13px] text-accent">{message} <button className="underline" onClick={() => session && next(session)}>Retry</button></p>}
          <div className="mt-12 flex gap-6">
            {session.context === 'research' && <button className="label hover:text-ink" onClick={withdraw}>Withdraw from research</button>}
            <Link to="/research" className="label hover:text-ink">How this experiment works</Link>
          </div>
        </main>
      )}
    </div>
  )
}
