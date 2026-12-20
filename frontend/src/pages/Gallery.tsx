import { useEffect, useState } from 'react'
import { SpecimenCanvas } from '../components/SpecimenCanvas'
import { api } from '../lib/api'
import type { Phenotype } from '../lib/types'

/** Development aid: grid of living specimens at a standardised scale. */
export default function Gallery() {
  const [orgs, setOrgs] = useState<{ id: number; phenotype: Phenotype }[]>([])
  useEffect(() => {
    api.get<{ organisms: { id: number; phenotype: Phenotype }[] }>('/api/universes/sandbox.S/living?limit=48&sort=age').then((d) => setOrgs(d.organisms))
  }, [])
  return (
    <div className="grid grid-cols-8 gap-px bg-line p-px">
      {orgs.map((o) => <div key={o.id} className="bg-bg"><SpecimenCanvas p={{ ...o.phenotype, id: o.id }} size={170} scale={4.2} animate={false} /></div>)}
    </div>
  )
}
