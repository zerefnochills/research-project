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
otherwise **Barlow Condensed Light** (OFL). Body and labels — **Geist** (OFL), sentence case.
Numbers — **Geist Mono** (tabular), and only for numbers.
Fonts are bundled via Fontsource; no external font requests.

Logo: the official EMBER mark, supplied by EMBER (`brand/ember-logo-source.png`, unmodified).
`frontend/public/brand/ember-mark.png` is the same artwork cropped and converted to off-white
(#F1F0EB) on transparent — alpha taken from the source luminance, shape untouched — so it sits on
the dark surfaces; `favicon.png`/`apple-touch-icon.png` place it on a #090909 tile. Configured in
`config/brand.json → logoPath` (+ `logoAspect`); if `logoPath` is null the text wordmark returns.
Never redraw, recolour with the accent, or animate the mark. A vector (SVG) master from EMBER
would be preferable to the raster source.

Rules: no cards-for-everything, no gradients beyond the landing vignette, no glassmorphism,
hairline rules, generous space. Interactive controls are pill-shaped; floating panels and grouped
content use a 12–16 px radius; charts and the world view stay square. Labels are sentence case in
the body face (12.5 px+), never tracked-out capitals.

## Writing for everyone

The audience is the general public, not only researchers.

- Name things by what a visitor understands: “creatures”, “Watch live”, “History”, “Family lines
  left”, “Genetic variety”. Technical names stay available (tooltips, “Measured:” lines, Research).
- Every technical word on screen is wrapped in `<Term k="…">` and defined in `src/lib/glossary.ts`.
  Definitions must stay true to SIMULATION.md / GENETICS.md. The Help panel lists them all.
- Archive milestones are rewritten by `src/lib/events.ts::plainEvent`; the original measured text
  is shown underneath on the History page and as a tooltip in the Observatory feed.
- Never describe behaviour as intention or feeling (“it wants”, “it is happy”). Energy states are
  described as numbers or as “running low / well fed”.
- Buttons say what happens (“Start practising”, “Replay from here”). Empty states say what will
  appear and how.

## Guidance: tours and help

- `Help` (every page, top right) opens a drawer: tour of this page, how-it-works, motion toggle,
  searchable glossary.
- Tours are defined in `src/lib/tours.ts`; steps point at `data-tour="…"` attributes. On a first
  visit to a page a small prompt offers the tour (never forced); seen tours are remembered in
  localStorage. Esc closes, arrow keys step. A step whose target is hidden (e.g. on a phone) is
  shown centred.
- The landing page tells the story in five scroll-driven steps, each illustrated with real data
  fetched from the public world (a living creature, a complete energy history, a real parent and
  child with their actual mutations, one family line, and a practice pick that records nothing).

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

Landing (live world behind the title, five-step explainer, the experiment, where to go, FAQ) ·
Watch live (Observatory) · Choose (Selection Chamber) · Creature profile (Inspector) ·
History (Archive) · Research · Lab (admin, not linked). A development-only specimen
grid lives at `/gallery`; it is excluded from production builds.

Inspector family tree: one row per organism, lifespan drawn as a horizontal line in the organism's
own primary colour (birth → death, or → now), elbow connectors at each birth, selected organism in
the accent. Time runs left to right on a shared tick axis.

## Accessibility

Keyboard: chamber choices `1–4`, `S` to skip; observatory `Esc` clears selection, `F` follows.
Visible focus rings (accent outline). Canvases have ARIA labels; charts have titles.
Reduced motion: follows `prefers-reduced-motion` unless the visitor overrides it with the
“Motion” toggle (navigation bar and landing page; remembered in localStorage). When reduced:
no CSS transitions, no specimen pulsation or animated specimens, no ambient camera drift, and no
moving ecosystem behind the landing title. Organisms in the Observatory still move, because their
movement is the content being observed.

Small screens (< 768 px): navigation collapses into a menu; Observatory panels are hidden behind
“view” and “stats” toggles; pinch to zoom on touch screens.

Not yet done: a full screen-reader alternative for the observatory.
