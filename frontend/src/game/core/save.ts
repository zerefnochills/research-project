/** Save files: one JSON document holding the stage state, its timelines and any legacy. */
import type { Legacy, StageId } from './stage'
import type { TimelineData } from './timeline'

export const SAVE_FORMAT = 'ember-evolve'
export const SAVE_VERSION = 1
export const AUTOSAVE_KEY = 'emb.evolve.autosave'

export interface SaveFile {
  format: typeof SAVE_FORMAT
  version: number
  stage: StageId
  savedAt: string
  seed: number
  state: string
  timelines: TimelineData
  legacy?: Legacy
}

export function makeSave(stage: StageId, seed: number, state: string, timelines: TimelineData, legacy?: Legacy): SaveFile {
  return { format: SAVE_FORMAT, version: SAVE_VERSION, stage, savedAt: new Date().toISOString(), seed, state, timelines, legacy }
}

export function parseSave(text: string): SaveFile {
  let d: unknown
  try { d = JSON.parse(text) } catch { throw new Error('This file is not a save file (it is not valid JSON).') }
  const f = d as Partial<SaveFile>
  if (!f || f.format !== SAVE_FORMAT) throw new Error('This file is not an Evolve save file.')
  if (typeof f.version !== 'number' || f.version > SAVE_VERSION) throw new Error('This save comes from a newer version of the game.')
  if (typeof f.state !== 'string' || !f.timelines || !Array.isArray(f.timelines.branches)) throw new Error('This save file is incomplete.')
  if (f.stage !== 'cell' && f.stage !== 'planet' && f.stage !== 'life') throw new Error('This save belongs to a stage that is not available yet.')
  return f as SaveFile
}

export function downloadText(filename: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }))
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
