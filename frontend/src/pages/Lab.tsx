import { useCallback, useEffect, useState } from 'react'
import { Nav } from '../components/Nav'
import { admin, adminToken, fmt } from '../lib/api'
import type { HostInfo } from '../lib/types'

interface Job { id: string; name: string; status: string; started: string | null; synthetic: boolean | null }

function Gate({ onOk }: { onOk: () => void }) {
  const [t, setT] = useState('')
  const [err, setErr] = useState('')
  const go = async () => {
    adminToken.set(t)
    try { await admin.get('/check'); onOk() } catch { setErr('Invalid token'); adminToken.clear() }
  }
  return (
    <div className="mx-auto max-w-md px-6 py-24">
      <div className="label">Restricted</div>
      <h1 className="display mt-2 text-6xl">Lab controls</h1>
      <p className="mt-4 text-[13px] text-dim">Researcher access only. Set <span className="mono">EMB_ADMIN_TOKEN</span> on the server.</p>
      <div className="mt-6 flex gap-2"><input type="password" value={t} onChange={(e) => setT(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && go()} className="flex-1" placeholder="admin token" aria-label="Admin token" /><button className="btn" onClick={go}>Enter</button></div>
      {err && <p className="mt-3 text-[13px] text-accent">{err}</p>}
    </div>
  )
}

function Panel({ title, children }: { title: string; children: React.ReactNode }) {
  return <section className="border-t hairline pt-4"><h2 className="label mb-3">{title}</h2>{children}</section>
}

export default function Lab() {
  const [ok, setOk] = useState(false)
  const [hosts, setHosts] = useState<HostInfo[]>([])
  const [jobs, setJobs] = useState<Job[]>([])
  const [msg, setMsg] = useState('')
  const [models, setModels] = useState<string[]>([])
  const [model, setModel] = useState('symmetry')
  const [cfgText, setCfgText] = useState('')
  const [hostName, setHostName] = useState('lab1')
  const [checkpoints, setCheckpoints] = useState<Record<string, number[]>>({})
  const [jobView, setJobView] = useState<{ id: string; log: string; comparisons?: Record<string, string>[] } | null>(null)
  const [replay, setReplay] = useState({ universe: 'research.B', from: '', to: '' })
  const [env, setEnv] = useState({ universe: 'sandbox.S', regen_per_tick: '', food_energy: '' })

  useEffect(() => { if (adminToken.get()) admin.get('/check').then(() => setOk(true)).catch(() => {}) }, [])

  const refresh = useCallback(async () => {
    const d = await admin.get<{ hosts: HostInfo[]; jobs: Job[] }>('/hosts')
    setHosts(d.hosts)
    setJobs(d.jobs)
  }, [])

  const loadConfig = useCallback(async (m: string) => {
    const d = await admin.get<{ config: unknown; models: string[] }>(`/default-config?model=${m}`)
    setModels(d.models)
    setCfgText(JSON.stringify(d.config, null, 2))
  }, [])

  useEffect(() => {
    if (!ok) return
    refresh().catch(() => {})
    loadConfig(model).catch(() => {})
    const iv = setInterval(() => refresh().catch(() => {}), 3000)
    return () => clearInterval(iv)
  }, [ok, refresh, loadConfig, model])

  const act = async (fn: () => Promise<unknown>, done: string) => {
    setMsg('…')
    try { const r = await fn(); setMsg(`${done}${r && typeof r === 'object' && 'tick' in (r as object) ? ` (tick ${(r as { tick: number }).tick})` : ''}`); refresh() } catch (e) { setMsg(`Error: ${(e as Error).message}`) }
  }

  const loadCheckpoints = async (h: string) => {
    const d = await admin.get<{ checkpoints: { tick: number }[] }>(`/hosts/${h}/checkpoints`)
    setCheckpoints((c) => ({ ...c, [h]: d.checkpoints.map((x) => x.tick) }))
  }

  if (!ok) return <div className="min-h-full"><Nav /><Gate onOk={() => setOk(true)} /></div>

  return (
    <div className="min-h-full">
      <Nav />
      <main className="mx-auto max-w-[1300px] space-y-10 px-6 py-8">
        <div className="flex items-end justify-between">
          <div><div className="label">Researcher interface</div><h1 className="display text-7xl">Lab controls</h1></div>
          <div className="flex items-center gap-4"><span className="mono text-[12px] text-accent">{msg}</span><button className="btn" onClick={() => { adminToken.clear(); setOk(false) }}>Sign out</button></div>
        </div>

        <Panel title="Running simulations">
          <table className="mono w-full text-[11px]">
            <thead><tr className="text-dim"><th className="py-1 text-left font-normal">host</th><th className="text-left font-normal">context</th><th className="text-right font-normal">tick</th><th className="text-right font-normal">tps (target / measured)</th><th className="text-right font-normal">step ms</th><th className="text-left font-normal pl-4">universes (population)</th><th /></tr></thead>
            <tbody>{hosts.map((h) => (
              <tr key={h.name} className="border-t hairline align-top">
                <td className="py-2">{h.name}{h.synthetic && <span className="ml-2 text-accent">synthetic:{h.preference_model}</span>}</td>
                <td>{h.context}</td>
                <td className="text-right">{fmt(h.tick)}</td>
                <td className="text-right">{fmt(h.tps_target * h.speed)} / {fmt(h.tps_measured)}</td>
                <td className="text-right">{fmt(h.step_ms)}</td>
                <td className="pl-4">{h.universes.map((u) => `${u.name}(${u.population})`).join(' ')}</td>
                <td className="space-x-1 whitespace-nowrap text-right">
                  <button className="btn !py-0.5" onClick={() => act(() => admin.post(`/hosts/${h.name}/control`, { action: h.running ? 'pause' : 'resume' }), h.running ? 'paused' : 'resumed')}>{h.running ? 'stop' : 'start'}</button>
                  <select aria-label="speed" value={h.speed} onChange={(e) => act(() => admin.post(`/hosts/${h.name}/control`, { action: 'speed', speed: Number(e.target.value) }), 'speed set')}>
                    {[0.25, 0.5, 1, 2, 4, 8, 16, 32].map((s) => <option key={s} value={s}>{s}×</option>)}
                  </select>
                  <button className="btn !py-0.5" onClick={() => act(() => admin.post(`/hosts/${h.name}/checkpoint`), 'checkpoint saved')}>checkpoint</button>
                  <button className="btn !py-0.5" onClick={() => loadCheckpoints(h.name)}>restore…</button>
                  {h.context !== 'sandbox' && h.universes.some((u) => u.allocation !== 'none' && !u.parent) && <button className="btn !py-0.5" onClick={() => act(() => admin.post(`/hosts/${h.name}/withdrawal`), 'withdrawal branches forked')}>fork withdrawal</button>}
                  {h.context === 'lab' && <button className="btn !py-0.5" onClick={() => act(() => admin.del(`/hosts/${h.name}`), 'removed')}>remove</button>}
                  {checkpoints[h.name] && (
                    <div className="mt-1"><select aria-label="checkpoint tick" onChange={(e) => e.target.value && act(() => admin.post(`/hosts/${h.name}/restore`, { tick: Number(e.target.value) }), 'restored')}>
                      <option value="">restore to tick…</option>{checkpoints[h.name].map((t) => <option key={t} value={t}>{t}</option>)}
                    </select></div>
                  )}
                </td>
              </tr>
            ))}</tbody>
          </table>
        </Panel>

        <div className="grid gap-10 lg:grid-cols-2">
          <Panel title="Create experiment">
            <div className="mb-2 flex flex-wrap items-center gap-2">
              <span className="label">synthetic preference</span>
              <select value={model} onChange={(e) => setModel(e.target.value)}>{models.map((m) => <option key={m}>{m}</option>)}</select>
              <input value={hostName} onChange={(e) => setHostName(e.target.value)} className="w-28" aria-label="host name" />
            </div>
            <textarea value={cfgText} onChange={(e) => setCfgText(e.target.value)} rows={16} className="w-full" spellCheck={false} aria-label="experiment configuration" />
            <div className="mt-2 flex flex-wrap gap-2">
              <button className="btn" onClick={() => act(() => admin.post('/hosts', { name: hostName, config: JSON.parse(cfgText) }), `host ${hostName} started`)}>Run live (real-time host)</button>
              <button className="btn btn-accent" onClick={() => act(() => admin.post('/jobs', { config: JSON.parse(cfgText) }), 'headless job started')}>Run headless (replicates)</button>
              <a className="btn" download="experiment.json" href={`data:application/json,${encodeURIComponent(cfgText)}`}>Export JSON</a>
            </div>
            <p className="label mt-2 normal-case tracking-normal">Headless jobs run in a separate process at full speed and write metrics, events, trials and statistical comparisons to results/jobs/. Synthetic results are always labelled as such.</p>
          </Panel>

          <div className="space-y-10">
            <Panel title="Headless jobs">
              <table className="mono w-full text-[11px]"><tbody>
                {jobs.map((j) => (
                  <tr key={j.id} className="border-t hairline"><td className="py-1">{j.id}</td><td>{j.name}</td><td>{j.status}</td>
                    <td className="text-right"><button className="btn !py-0.5" onClick={() => admin.get<{ id: string; log: string; comparisons?: Record<string, string>[] }>(`/jobs/${j.id}`).then(setJobView)}>view</button></td></tr>
                ))}
                {!jobs.length && <tr><td className="label py-2">No jobs.</td></tr>}
              </tbody></table>
              {jobView && (
                <div className="mt-3">
                  <pre className="mono max-h-40 overflow-auto border hairline p-2 text-[10px] text-dim">{jobView.log || '(no output yet)'}</pre>
                  {jobView.comparisons && <p className="label mt-2">{jobView.comparisons.length} comparisons written — published on the Research page.</p>}
                </div>
              )}
            </Panel>

            <Panel title="Deterministic replay verification">
              <div className="flex flex-wrap gap-2">
                <input value={replay.universe} onChange={(e) => setReplay({ ...replay, universe: e.target.value })} className="w-32" aria-label="universe" />
                <input value={replay.from} onChange={(e) => setReplay({ ...replay, from: e.target.value })} placeholder="from tick" className="w-24" aria-label="from tick" />
                <input value={replay.to} onChange={(e) => setReplay({ ...replay, to: e.target.value })} placeholder="to tick" className="w-24" aria-label="to tick" />
                <button className="btn" onClick={() => act(async () => {
                  const r = await admin.post<{ match: boolean; replayed_allocations: number; seconds: number }>('/replay-verify', { universe: replay.universe, from_tick: Number(replay.from), to_tick: Number(replay.to) })
                  setMsg(`replay ${r.match ? 'MATCHES' : 'DOES NOT MATCH'} (${r.replayed_allocations} allocations, ${r.seconds}s)`)
                }, '')}>Verify</button>
              </div>
              <p className="label mt-2 normal-case tracking-normal">Restores the checkpoint at <em>from</em>, re-applies recorded external allocations and compares the state hash with the checkpoint at <em>to</em>.</p>
            </Panel>

            <Panel title="Resource availability">
              <div className="flex flex-wrap gap-2">
                <input value={env.universe} onChange={(e) => setEnv({ ...env, universe: e.target.value })} className="w-32" aria-label="universe" />
                <input value={env.regen_per_tick} onChange={(e) => setEnv({ ...env, regen_per_tick: e.target.value })} placeholder="regen / tick" className="w-28" aria-label="regeneration per tick" />
                <input value={env.food_energy} onChange={(e) => setEnv({ ...env, food_energy: e.target.value })} placeholder="food energy" className="w-28" aria-label="food energy" />
                <button className="btn" onClick={() => act(() => admin.post(`/universes/${env.universe}/environment`, {
                  ...(env.regen_per_tick ? { regen_per_tick: Number(env.regen_per_tick) } : {}), ...(env.food_energy ? { food_energy: Number(env.food_energy) } : {}),
                }), 'environment changed (logged as archive event)')}>Apply</button>
              </div>
            </Panel>

            <Panel title="Datasets">
              <div className="flex flex-wrap gap-2">{['metrics', 'events', 'trials', 'allocations', 'organisms'].map((k) => <a key={k} className="btn" href={`/api/research/export/${k}.csv`} download>{k}.csv</a>)}</div>
            </Panel>
          </div>
        </div>
      </main>
    </div>
  )
}
