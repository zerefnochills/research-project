import { speciesName } from './pixelSprite'
import type { ArchiveEvent } from './types'

/** Everyday names for genes that appear in milestone events. */
const GENE_WORDS: Record<string, string> = {
  size: 'Body size', max_speed: 'Top speed', acceleration: 'Acceleration', turn_rate: 'Turning sharpness',
  vision_range: 'How far they can see', max_energy: 'Energy storage', metabolic_efficiency: 'Fuel efficiency',
  reproduction_threshold: 'Energy needed to have a child', lifespan: 'Life expectancy', sensory_sensitivity: 'Sensitivity to surroundings',
  saturation: 'Colour intensity', brightness: 'Brightness', contrast: 'Colour contrast', body_symmetry: 'Symmetry',
  radial_symmetry: 'Number of symmetrical parts', pattern_complexity: 'Pattern detail', ornament_size: 'Ornament size',
  glow_intensity: 'Glow', bioluminescence: 'Light spots', appendage_count: 'Number of feelers', appendage_length: 'Feeler length',
  appendage_curvature: 'Feeler curl', elongation: 'Body length', body_deformation: 'Body irregularity', transparency: 'See-through-ness',
  pattern_type: 'Pattern style', pattern_frequency: 'Pattern density', movement_smoothness: 'Smooth movement',
  pulsation_frequency: 'Pulsing speed', primary_hue: 'Main colour', secondary_hue: 'Second colour',
}
export const geneWords = (g: string) => GENE_WORDS[g] ?? g.replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase())

/** A plain-language title and sentence for a measured milestone. The technical text stays available as `technical`. */
export function plainEvent(e: ArchiveEvent): { title: string; detail: string; technical: string } {
  const d = (e.data ?? {}) as Record<string, number>
  const technical = e.detail
  const gene = (e.data as Record<string, string> | undefined)?.gene
  switch (e.kind) {
    case 'trait_shift':
      if (gene && d.R !== undefined) return {
        title: `${geneWords(gene)} is converging`,
        detail: `More and more creatures share a similar ${geneWords(gene).toLowerCase()}. Agreement is now ${Math.round(d.R * 100)}%.`, technical }
      if (gene && d.z !== undefined) return {
        title: `${geneWords(gene)} is ${d.z > 0 ? 'rising' : 'falling'}`,
        detail: `The average is now ${Math.abs(d.z).toFixed(0)} steps ${d.z > 0 ? 'above' : 'below'} where the first creatures started.`, technical }
      break
    case 'population_collapse': return { title: 'Population crash', detail: `Numbers fell to ${d.population} from a peak of ${d.peak}.`, technical }
    case 'population_recovery': return { title: 'Population bounced back', detail: `Numbers recovered after ${d.recovery_ticks} ticks.`, technical }
    case 'generation_depth': {
      const n = /\d+/.exec(e.title)?.[0]
      return { title: e.title, detail: n ? `A living creature now has ${n} generations of ancestors behind it.` : e.detail, technical }
    }
    case 'lineage_loss': {
      const m = /(\d+) of (\d+)/.exec(e.detail)
      return { title: 'Family lines are dying out', detail: m ? `Only ${m[1]} of the ${m[2]} original founders still have living descendants.` : e.detail, technical }
    }
    case 'lineage_fixation': return { title: 'Everyone is now one family', detail: 'Every living creature descends from the same original founder.', technical }
    case 'lineage_dominance': return { title: 'One family is taking over', detail: `${Math.round((d.share ?? 0) * 100)}% of all creatures descend from a single founder.`, technical }
    case 'extinction': return { title: 'Extinction', detail: 'Every creature in this world has died. Nobody will restart it.', technical }
    case 'speciation': return { title: 'A new species appeared', detail: `${d.size} creatures of the ${speciesName(Number(d.parent))} drifted so far apart in their genes that they now count as a new species: the ${speciesName(Number(d.species))}.`, technical }
    case 'first_death': return { title: 'The first death', detail: 'The first creature ran out of energy or reached old age.', technical }
  }
  return { title: e.title, detail: e.detail, technical }
}
