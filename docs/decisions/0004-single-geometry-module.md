# 0004 — One geometry module for all renderers

**Status:** accepted · 2026-12

**Decision.** `frontend/src/lib/specimen.ts` maps phenotype + time to geometry; PixiJS and
Canvas2D only draw it. The phenotype itself is computed server-side from the genome.

**Consequences.** An organism looks the same in the observatory, the selection chamber, the
inspector and the archive — required for valid aesthetic trials and ancestral comparison.
