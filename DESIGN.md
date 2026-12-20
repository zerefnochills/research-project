# Design

## Identity

EMBER's work should read as a scientific instrument, a quiet art installation and a research
publication at once. The simulation dominates; interface chrome stays thin.

| token | value | use |
|---|---|---|
| background | `#090909` | page, canvases |
| surface | `#111111` | inputs, elevated panels |
| ink | `#F1F0EB` | primary text |
| dim | `#8B8B86` | secondary text, labels |
| accent | `#FF5A1F` | single accent: live state, selection, active controls, hypotheses IDs |
| line | `#292929` | hairlines |

Typography: display — *DAMN Regular* when a licensed file is supplied (place
`frontend/public/fonts/DAMN-Regular.woff2`, uncomment the `@font-face` in `src/styles.css`),
otherwise **Barlow Condensed Light** (OFL). Body — **Geist** (OFL). Data — **Geist Mono**.
Fonts are bundled via Fontsource; no external font requests.

Logo: none is invented. A spaced text wordmark (`EMBER`) is used until an official asset is set in
`config/brand.json → logoPath`.

Rules: no cards-for-everything, no gradients beyond the landing vignette, no glassmorphism, square
corners, hairline rules instead of boxes, uppercase mono labels for metadata, generous space.

## Organism visual language

Microscopic aquatic forms: translucent membranes with an inner membrane, nucleus and nucleolus,
pigment patterns clipped inside the body, trailing filaments, frontal ornaments with bulbs,
photophores and an optional halo. Colour is HSL-derived from genes, with lightness bounded so
nothing becomes neon-saturated white. Movement is slow and fluid (drag-dominated physics).

Principles:

- **Genome only.** Everything visible derives from genes (GENETICS.md). Nothing is hand-assigned.
- **No status signalling.** Rare or successful organisms are not drawn differently.
- **Consistency.** One geometry module (`lib/specimen.ts`) feeds WebGL and Canvas2D views.
- **Comparability.** In comparisons (chamber, ancestry strips) organisms share one magnification and heading.

## Level of detail (observatory)

| zoom | representation |
|---|---|
| on-screen radius < 3.2 px | soft tinted dot |
| mid | cached per-organism texture (rendered once) + additive glow sprite |
| ≥ 2.6× | live geometry for the 48 nearest organisms (appendage sway, membrane waves, photophores) |

## Pages

01 Landing (live ambient sandbox behind the title) · 02 Observatory · 03 Selection Chamber ·
04 Organism Inspector · 05 Archive · 06 Research · 07 Lab (admin). A development-only specimen
grid lives at `/gallery`.

## Accessibility

Keyboard: chamber choices `1–4`, `S` to skip; observatory `Esc` clears selection, `F` follows.
Visible focus rings (accent outline). Canvases have ARIA labels; charts have titles.
`prefers-reduced-motion` disables CSS transitions. Not yet done: reduced-motion mode for the
simulation canvas itself, a full screen-reader alternative for the observatory, mobile layout tuning.
