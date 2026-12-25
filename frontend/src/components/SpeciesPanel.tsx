import { useEffect, useState } from 'react'
import { api } from '../lib/api'
import { PLAN_NAMES, bodyPlan, speciesName } from '../lib/pixelSprite'
import type { Phenotype } from '../lib/types'
import { SpecimenCanvas } from './SpecimenCanvas'
import { Term } from './Term'

export interface SpeciesRow { id: number; size: number; share: number; parent: number | null; founded: number; representative: number; mean_generation: number; phenotype: Phenotype }
export interface SpeciesResp { tick: number; living_species: number; species_ever: number; threshold: number; species: SpeciesRow[] }

/** Living species in a universe: emergent genetic clusters, not designed kinds. */
export function SpeciesPanel({ universe, limit = 5, onPick }: { universe: string; limit?: number; onPick?: (id: number) => void }) {
  const [d, setD] = useState<SpeciesResp | null>(null)
  useEffect(() => {
    let alive = true
    const load = () => api.get<SpeciesResp>(`/api/universes/${universe}/species?limit=${limit}`).then((r) => alive && setD(r)).catch(() => {})
    load()
    const iv = setInterval(load, 10000)
    return () => { alive = false; clearInterval(iv) }
  }, [universe, limit])
  if (!d) return null
  return (
    <div data-testid="species-panel">
      <div className="flex items-baseline justify-between">
        <span className="text-[13px] font-medium"><Term k="species">Species</Term> alive</span>
        <span className="mono text-accent-deep">{d.living_species}</span>
      </div>
      <ul className="mt-2 space-y-1.5">
        {d.species.map((s) => (
          <li key={s.id}>
            <button className="flex w-full items-center gap-2 text-left hover:text-teal" onClick={() => onPick?.(s.representative)} title={`Show a typical ${speciesName(s.id)}`}>
              <SpecimenCanvas p={{ ...s.phenotype, id: s.representative }} size={34} animate={false} className="shrink-0 bg-bg" />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[13px]">{speciesName(s.id)} <span className="text-dim">#{s.id}</span></span>
                <span className="block text-[11.5px] text-dim">{PLAN_NAMES[bodyPlan(s.phenotype)]}{s.parent ? ` · split from #${s.parent}` : ''}</span>
              </span>
              <span className="mono text-[13px]">{s.size}</span>
            </button>
            <div className="mt-0.5 h-1 bg-line"><div className="h-full bg-teal" style={{ width: `${Math.max(2, s.share * 100)}%` }} /></div>
          </li>
        ))}
      </ul>
      <p className="label mt-2">{d.species_ever} species have existed so far. Species are found by measuring how far apart creatures' genes are; nobody designs them.</p>
    </div>
  )
}
