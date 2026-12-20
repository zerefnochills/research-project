import { create } from 'zustand'
import type { Overlays } from '../lib/pixiWorld'
import type { MetricRow } from '../lib/types'

interface UiState {
  universe: string
  selected: number | null
  follow: boolean
  overlays: Overlays
  rows: MetricRow[]
  running: boolean
  speed: number
  status: string
  setUniverse: (k: string) => void
  setSelected: (id: number | null) => void
  setFollow: (f: boolean) => void
  toggle: (k: keyof Overlays) => void
  pushRow: (r: MetricRow, running: boolean, speed: number) => void
  setStatus: (s: string) => void
}

export const useUi = create<UiState>((set) => ({
  universe: 'sandbox.S',
  selected: null,
  follow: false,
  overlays: { food: true, vision: false, trail: true, lineage: false },
  rows: [],
  running: true,
  speed: 1,
  status: 'connecting',
  setUniverse: (universe) => set({ universe, rows: [], selected: null, follow: false }),
  setSelected: (selected) => set((s) => ({ selected, follow: selected === null ? false : s.follow })),
  setFollow: (follow) => set({ follow }),
  toggle: (k) => set((s) => ({ overlays: { ...s.overlays, [k]: !s.overlays[k] } })),
  pushRow: (r, running, speed) => set((s) => {
    const last = s.rows[s.rows.length - 1]
    if (last && last.tick === r.tick) return { running, speed }
    const rows = last && r.tick < last.tick ? [r] : [...s.rows.slice(-399), r]
    return { rows, running, speed }
  }),
  setStatus: (status) => set({ status }),
}))
