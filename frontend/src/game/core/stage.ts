/**
 * The stages of the game. Stage 1 is playable; Stages 2 and 3 will start from
 * a Legacy handed over at the end of Stage 1 (saved in save files today).
 */
export type StageId = 'cell' | 'planet' | 'life'

export const STAGES: { id: StageId; title: string; blurb: string; ready: boolean }[] = [
  { id: 'cell', title: 'Stage 1 · From a single cell', blurb: 'Survive, mutate and branch, from one cell to whatever your lineage becomes.', ready: true },
  { id: 'planet', title: 'Stage 2 · A living planet', blurb: 'Guide your lineage across a whole planet through deep time; shape continents, climate and parallel histories.', ready: true },
  { id: 'life', title: 'Stage 3 · One life', blurb: 'One individual of a thinking species, from conception to old age: school, love, work, family, ageing, legacy.', ready: true },
]

/** what one stage passes to the next */
export interface Legacy {
  from: StageId
  lineage: string
  generations: number
  intelligence: number
  form: string
  traits: Record<string, number>
  milestones: string[]
  story: string[]
}
