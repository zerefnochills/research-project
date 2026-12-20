import { describe, expect, it } from 'vitest'
import { buildSpecimen, radius } from './specimen'
import type { Phenotype } from './types'

const base: Phenotype = {
  size: 5, primary_hue: 0.1, secondary_hue: 0.6, saturation: 0.5, brightness: 0.5, contrast: 0.4, body_symmetry: 1,
  elongation: 0, radial_symmetry: 1, appendage_count: 3, appendage_length: 1, appendage_curvature: 0.2, pattern_type: 2,
  pattern_frequency: 0.5, pattern_complexity: 0.5, transparency: 0.3, bioluminescence: 0.5, glow_intensity: 0.4,
  pulsation_frequency: 0, movement_smoothness: 0.5, body_deformation: 0, ornament_size: 0.3,
  primary_rgb: '#a05030', secondary_rgb: '#3060a0',
}

describe('specimen geometry', () => {
  it('is deterministic for a phenotype and time', () => {
    expect(buildSpecimen(base, 1.25)).toEqual(buildSpecimen(base, 1.25))
  })
  it('perfect symmetry gives a bilaterally symmetric outline', () => {
    for (const th of [0.3, 1.1, 2.0]) expect(radius(base, th, 0)).toBeCloseTo(radius(base, -th, 0), 10)
  })
  it('reduced symmetry breaks bilateral symmetry', () => {
    const p = { ...base, body_symmetry: 0.2 }
    expect(Math.abs(radius(p, 1.1, 0) - radius(p, -1.1, 0))).toBeGreaterThan(0.01)
  })
  it('maps integer genes to structure counts', () => {
    const s = buildSpecimen({ ...base, appendage_count: 5 })
    expect(s.appendages).toHaveLength(5)
    expect(buildSpecimen({ ...base, appendage_count: 0 }).appendages).toHaveLength(0)
    expect(buildSpecimen({ ...base, bioluminescence: 0 }).photophores).toHaveLength(0)
    expect(buildSpecimen({ ...base, glow_intensity: 0 }).halo).toBeNull()
  })
  it('elongation stretches the body along the heading axis', () => {
    const p = { ...base, elongation: 1 }
    expect(radius(p, 0, 0)).toBeGreaterThan(radius(p, Math.PI / 2, 0) * 2)
  })
})
