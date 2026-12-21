import brandJson from '@brand'

export interface Brand {
  organization: string
  projectId: string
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
export const projectLabel = brand.projectName ?? brand.projectId
