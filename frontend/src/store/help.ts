import { create } from 'zustand'

const SEEN_KEY = 'emb.toursSeen'
const seen = (): string[] => { try { return JSON.parse(localStorage.getItem(SEEN_KEY) ?? '[]') } catch { return [] } }

interface HelpState {
  /** Tour currently running (a key of TOURS), or null. */
  tour: string | null
  helpOpen: boolean
  /** Extra page state that selects a sub-tour (e.g. '#trial' once a chamber trial is showing). */
  pageState: string
  startTour: (key: string) => void
  endTour: () => void
  setHelpOpen: (open: boolean) => void
  setPageState: (s: string) => void
  hasSeen: (key: string) => boolean
  markSeen: (key: string) => void
}

export const useHelp = create<HelpState>((set) => ({
  tour: null,
  helpOpen: false,
  pageState: '',
  startTour: (tour) => set({ tour, helpOpen: false }),
  endTour: () => set({ tour: null }),
  setHelpOpen: (helpOpen) => set({ helpOpen }),
  setPageState: (pageState) => set({ pageState }),
  hasSeen: (key) => seen().includes(key),
  markSeen: (key) => { if (!seen().includes(key)) localStorage.setItem(SEEN_KEY, JSON.stringify([...seen(), key])) },
}))
