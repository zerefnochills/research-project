export interface Phenotype {
  id?: number
  founder?: number
  generation?: number
  vision?: number
  species?: number
  birth_tick?: number
  lifespan?: number
  maturity_age?: number
  elder_fraction?: number
  size: number
  primary_hue: number
  secondary_hue: number
  saturation: number
  brightness: number
  contrast: number
  body_symmetry: number
  elongation: number
  radial_symmetry: number
  appendage_count: number
  appendage_length: number
  appendage_curvature: number
  pattern_type: number
  pattern_frequency: number
  pattern_complexity: number
  transparency: number
  bioluminescence: number
  glow_intensity: number
  pulsation_frequency: number
  movement_smoothness: number
  body_deformation: number
  ornament_size: number
  primary_rgb: string
  secondary_rgb: string
}

export type MetricRow = Record<string, number | null> & { tick: number }

export interface UniverseInfo {
  key: string
  name: string
  label: string
  allocation: string
  aesthetic_costs: boolean
  matched_to: string | null
  parent: string | null
  fork_tick: number | null
  population: number
  tick: number
}

export interface HostInfo {
  name: string
  context: string
  tick: number
  running: boolean
  speed: number
  tps_target: number
  tps_measured: number
  step_ms: number
  synthetic: boolean
  preference_model: string | null
  universes: UniverseInfo[]
}

export interface GeneSpec {
  name: string
  category: string
  low: number
  high: number
  kind: string
  description: string
}

export interface ArchiveEvent {
  tick: number
  kind: string
  title: string
  detail: string
  data: Record<string, unknown>
}
