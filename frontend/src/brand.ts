import brandJson from '@brand'

export interface Brand {
  organization: string
  projectId: string | null
  projectName: string | null
  studyTitle: string
  tagline: string
  selectionQuestion: string
  logoPath: string | null
  logoAspect?: number
  displayFontFamily: string | null
  contactNote: string
}

/** Centralised branding: edit config/brand.json to rename the project. */
export const brand: Brand = brandJson as Brand
/** Optional short label shown beside the logo; null when the project has no code or name. */
export const projectLabel = brand.projectName ?? brand.projectId
