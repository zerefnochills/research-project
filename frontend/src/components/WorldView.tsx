import { useEffect, useRef } from 'react'
import { WorldRenderer } from '../lib/pixiWorld'
import { SimStream } from '../lib/stream'
import { useUi } from '../store/ui'

interface Props {
  universe: string
  ambient?: boolean
  onRenderer?: (r: WorldRenderer | null, s: SimStream | null) => void
  /** Alternative WebSocket path (e.g. a replay); metrics/status then stay out of the shared UI store. */
  path?: string
  /** Called synchronously with the new stream, before any message arrives. */
  configure?: (s: SimStream) => void
}

/** Live WebGL view of a universe. */
export function WorldView({ universe, ambient = false, onRenderer, path, configure }: Props) {
  const el = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!el.current) return
    const stream = new SimStream(universe, path)
    configure?.(stream)
    const ui = useUi.getState()
    if (!ambient && !path) {
      stream.onMetrics = (row, running, speed) => useUi.getState().pushRow(row, running, speed)
      stream.onStatus = (s) => useUi.getState().setStatus(s)
    }
    const r = new WorldRenderer(el.current, stream, ambient)
    r.overlays = { ...ui.overlays }
    r.reduceMotion = ui.reduceMotion
    if (!path) r.onSelect = (id) => useUi.getState().setSelected(id)
    r.init().then(() => onRenderer?.(r, stream))
    const unsub = useUi.subscribe((s) => {
      r.overlays = { ...s.overlays }
      r.reduceMotion = s.reduceMotion
      if (path) return
      if (s.selected !== r.selected) r.select(s.selected)
      if (s.follow && s.selected !== null) r.focus(s.selected)
      if (!s.follow) r.follow = null
    })
    return () => {
      unsub()
      onRenderer?.(null, null)
      r.destroy()
      stream.close()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [universe, ambient, path])
  return <div ref={el} className="absolute inset-0 overflow-hidden" data-testid="world-view" />
}
