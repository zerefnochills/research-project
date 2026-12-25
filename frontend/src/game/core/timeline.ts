/**
 * Timelines: snapshots of a deterministic game state, with rewind and branching.
 * Rewinding restores a snapshot; if play resumes from a point that already has
 * a future, that future is kept and a new alternate timeline begins. Works for
 * any stage whose state serialises to JSON.
 */
export interface Snapshot { tick: number; label: string; data: string }
export interface Head { tick: number; summary: string; alive: boolean }
export interface Branch { id: string; name: string; parent: string | null; forkTick: number | null; snapshots: Snapshot[]; head: Head }
export interface TimelineData { current: string; branches: Branch[] }

const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'
const MAX_SNAPSHOTS = 180

export class Timelines {
  branches: Branch[]
  current: string
  private fork: { from: string; index: number } | null = null

  constructor(data?: TimelineData) {
    this.branches = data?.branches ?? [{ id: 'A', name: 'Timeline A', parent: null, forkTick: null, snapshots: [], head: { tick: 0, summary: '', alive: true } }]
    this.current = data?.current ?? 'A'
  }
  get branch(): Branch { return this.branches.find((b) => b.id === this.current)! }

  record(tick: number, label: string, data: string, head: Head) {
    this.resume()
    const b = this.branch
    const last = b.snapshots[b.snapshots.length - 1]
    if (last && last.tick === tick) b.snapshots[b.snapshots.length - 1] = { tick, label: label || last.label, data }
    else b.snapshots.push({ tick, label, data })
    b.head = head
    if (b.snapshots.length > MAX_SNAPSHOTS) {
      // thin the oldest unlabelled snapshots
      const i = b.snapshots.findIndex((s, k) => k > 0 && k < b.snapshots.length - 20 && !s.label)
      b.snapshots.splice(i > 0 ? i : 1, 1)
    }
  }
  updateHead(head: Head) { this.branch.head = head }

  /** restore snapshot `index` of branch `id`; returns its data */
  rewind(id: string, index: number): string {
    const b = this.branches.find((x) => x.id === id)!
    this.current = id
    this.fork = index < b.snapshots.length - 1 ? { from: id, index } : null
    return b.snapshots[index].data
  }
  /** called when play continues after a rewind: a changed future becomes a new timeline */
  resume() {
    if (!this.fork) return
    const from = this.branches.find((x) => x.id === this.fork!.from)!
    const keep = from.snapshots.slice(0, this.fork.index + 1)
    const id = LETTERS[this.branches.length % 26] + (this.branches.length >= 26 ? String(Math.floor(this.branches.length / 26)) : '')
    const at = keep[keep.length - 1].tick
    this.branches.push({ id, name: `Timeline ${id}`, parent: from.id, forkTick: at, snapshots: keep.map((s) => ({ ...s })), head: { ...from.head, tick: at } })
    this.current = id
    this.fork = null
  }
  /** start a new timeline from the current one, at `tick`, holding `data` (used for parallel worlds) */
  forkWith(name: string, tick: number, data: string, head: Head): string {
    this.resume()
    const from = this.branch
    const id = LETTERS[this.branches.length % 26] + (this.branches.length >= 26 ? String(Math.floor(this.branches.length / 26)) : '')
    const keep = from.snapshots.filter((x) => x.tick <= tick).map((x) => ({ ...x }))
    keep.push({ tick, label: name, data })
    this.branches.push({ id, name: `Timeline ${id}`, parent: from.id, forkTick: tick, snapshots: keep, head })
    this.current = id
    return id
  }
  get pendingFork() { return this.fork !== null }
  cancelFork() { this.fork = null }
  /** jump to the latest moment of another timeline */
  switchTo(id: string): string | null {
    const b = this.branches.find((x) => x.id === id)
    if (!b || !b.snapshots.length) return null
    this.current = id
    this.fork = null
    return b.snapshots[b.snapshots.length - 1].data
  }
  toJSON(maxPerBranch = 40): TimelineData {
    return {
      current: this.current,
      branches: this.branches.map((b) => {
        const n = b.snapshots.length
        if (n <= maxPerBranch) return b
        // keep labelled snapshots and an even spread of the rest, always the newest
        const keep = new Set<number>([n - 1])
        b.snapshots.forEach((s, i) => { if (s.label) keep.add(i) })
        for (let i = 0; i < n && keep.size < maxPerBranch; i += Math.ceil(n / maxPerBranch)) keep.add(i)
        return { ...b, snapshots: b.snapshots.filter((_, i) => keep.has(i)).slice(-maxPerBranch) }
      }),
    }
  }
}
