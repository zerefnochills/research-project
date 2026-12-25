import { useCallback, useRef, useState } from 'react'
import { fmt } from '../lib/api'
import type { SimStream } from '../lib/stream'
import { WorldView } from './WorldView'

interface Status { tick: number; playing: boolean; speed: number; verified: boolean | null }
interface Hello { start: number; end: number; verifiable: boolean }

const SPEEDS = [1, 2, 5, 10, 25, 50]

/** Tick-level replay of a recorded interval, reconstructed deterministically by the server
 *  from the checkpoint at `tick` plus the recorded external allocations. */
export function ReplayPanel({ universe, tick, width, height, onClose }: { universe: string; tick: number; width: number; height: number; onClose: () => void }) {
  const stream = useRef<SimStream | null>(null)
  const [hello, setHello] = useState<Hello | null>(null)
  const [st, setSt] = useState<Status | null>(null)
  const [error, setError] = useState('')
  const [drag, setDrag] = useState<number | null>(null)

  const configure = useCallback((s: SimStream) => {
    stream.current = s
    s.onJson = (m) => {
      if (m.type === 'hello') setHello(m as unknown as Hello)
      else if (m.type === 'replay') setSt(m as unknown as Status)
      else if (m.type === 'error') setError(String(m.detail))
    }
  }, [])
  const send = (m: object) => stream.current?.send(m)
  const shown = drag ?? st?.tick ?? hello?.start ?? tick

  return (
    <div className="space-y-3">
      <div className="relative w-full overflow-hidden border hairline" style={{ aspectRatio: `${width} / ${height}` }}>
        <WorldView universe={universe} path={`/ws/replay/${universe}?tick=${tick}`} configure={configure} />
        {error && <div className="absolute inset-0 grid place-items-center bg-bg/90"><p className="label">{error}</p></div>}
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <button className="btn btn-accent w-20" disabled={!hello} onClick={() => send({ cmd: st?.playing ? 'pause' : 'play' })}>
          {st?.playing ? 'Pause' : 'Play'}
        </button>
        <label className="flex items-center gap-2"><span className="label">Ticks / frame</span>
          <select value={st?.speed ?? 2} onChange={(e) => send({ cmd: 'speed', value: Number(e.target.value) })}>
            {SPEEDS.map((v) => <option key={v} value={v}>{v}</option>)}
          </select>
        </label>
        <input type="range" className="min-w-40 flex-1 accent-[#FF2E88]" aria-label="Replay position (tick)"
          min={hello?.start ?? tick} max={hello?.end ?? tick} value={shown} disabled={!hello}
          onChange={(e) => { const v = Number(e.target.value); setDrag(v); send({ cmd: 'seek', tick: v }) }}
          onPointerUp={() => setDrag(null)} onKeyUp={() => setDrag(null)} onBlur={() => setDrag(null)} />
        <span className="mono w-44 text-right text-[12px]">t {fmt(shown)} / {fmt(hello?.end)}</span>
        <button className="btn" onClick={onClose}>Close</button>
      </div>
      <p className="label normal-case tracking-normal">
        Re-simulated tick by tick from the checkpoint at t {fmt(hello?.start ?? tick)} with the recorded selection events re-applied.{' '}
        {st?.verified === true && <span className="text-accent">Reached t {fmt(hello?.end)}: state hash matches the recorded checkpoint.</span>}
        {st?.verified === false && <span className="text-accent">Reached t {fmt(hello?.end)}: state hash does NOT match the recorded checkpoint.</span>}
        {st?.verified == null && (hello?.verifiable ? `Play to t ${fmt(hello.end)} to verify against the next checkpoint.` : hello ? 'No later checkpoint: this interval cannot be hash-verified.' : 'Reconstructing…')}
      </p>
    </div>
  )
}
