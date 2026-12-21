import { decodeFrame, type Frame } from './frame'
import type { MetricRow, Phenotype } from './types'

export type StreamStatus = 'connecting' | 'open' | 'closed'

/** WebSocket client for one universe: binary frames + appearance + metrics. */
export class SimStream {
  key: string
  prev: Frame | null = null
  curr: Frame | null = null
  appearance = new Map<number, Phenotype>()
  onMetrics?: (row: MetricRow, running: boolean, speed: number) => void
  onStatus?: (s: StreamStatus) => void
  /** JSON messages other than appear/metrics (e.g. replay status). */
  onJson?: (msg: { type: string } & Record<string, unknown>) => void
  /** WebSocket path; defaults to the live universe stream. */
  path: string
  private ws: WebSocket | null = null
  private closed = false
  private retry = 500

  constructor(key: string, path = `/ws/universe/${key}`) {
    this.key = key
    this.path = path
    this.connect()
  }

  private connect() {
    if (this.closed) return
    const proto = location.protocol === 'https:' ? 'wss' : 'ws'
    const ws = new WebSocket(`${proto}://${location.host}${this.path}`)
    ws.binaryType = 'arraybuffer'
    this.ws = ws
    this.onStatus?.('connecting')
    ws.onopen = () => {
      this.retry = 500
      this.onStatus?.('open')
    }
    ws.onmessage = (ev) => {
      if (typeof ev.data === 'string') {
        const msg = JSON.parse(ev.data)
        if (msg.type === 'appear') for (const o of msg.organisms as Phenotype[]) this.appearance.set(o.id!, o)
        else if (msg.type === 'metrics') this.onMetrics?.(msg.row, msg.running, msg.speed)
        else this.onJson?.(msg)
        return
      }
      const f = decodeFrame(ev.data as ArrayBuffer)
      this.prev = this.curr
      this.curr = f
      if (this.appearance.size > f.ids.length * 2) {
        for (const id of this.appearance.keys()) if (!f.index.has(id)) this.appearance.delete(id)
      }
    }
    ws.onclose = (ev) => {
      this.onStatus?.('closed')
      if (ev.code >= 4000) this.closed = true // server refused (unknown universe, capacity): do not retry
      if (!this.closed) {
        setTimeout(() => this.connect(), this.retry)
        this.retry = Math.min(this.retry * 2, 8000)
      }
    }
  }

  /** Interpolation fraction between prev and curr frames for display time `now`. */
  alpha(now: number): number {
    if (!this.prev || !this.curr) return 1
    const dt = this.curr.received - this.prev.received
    if (dt <= 0) return 1
    return Math.min(1, Math.max(0, (now - this.curr.received) / dt))
  }

  send(msg: object) {
    if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(msg))
  }

  close() {
    this.closed = true
    this.ws?.close()
  }
}
