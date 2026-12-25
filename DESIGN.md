# Design

## Identity

EMBER's work should read as a scientific instrument and a well-made pixel-art book at once:
warm paper, dark ink, square pixels, and one bright EMBER orange. Calm surfaces, so the colourful
creatures and worlds carry the colour.

| token | value | use |
|---|---|---|
| bg | `#F3ECDD` | paper: page background |
| surface | `#FFFAF0` | panels, inputs |
| ink | `#1E1B16` | text, outlines, pixel drop shadows |
| soft | `#3D372E` | body copy |
| dim | `#756B5E` | secondary text, labels |
| line | `#D6CAB3` | rules, tracks |
| accent | `#FF5A1F` | EMBER orange: primary actions, live state, selection |
| accent-deep | `#B83C10` | orange text on paper (kickers), pressed states |
| teal | `#138A83` | links, hover, focus rings |
| sun | `#F2B705` | stickers and highlights (fills only, never text on paper) |
| leaf | `#4C9A2A` | food, energy bars, births |
| indigo | `#4B5BD6` | secondary series, movement |
| water | `#E2EEE9` | world views (observatory, snapshots) |

Typography: **Pixelify Sans** (OFL) for display and body; **VT323** (OFL) for numbers. Both
bundled via Fontsource, no external font requests. Ligatures are off (Pixelify's “fi” ligature
reads as “A”). No text effects on headings.

Pixel rules: no rounded corners anywhere (enforced globally), 2 px ink borders, canvases and
images use `image-rendering: pixelated`, SVG uses crisp edges. Buttons drop a hard 3 px ink shadow
and press into it; `.btn-solid` is orange, `.btn-accent` marks an active toggle. Panels (`.panel`)
are pixel windows: ink outline and a 4 px ink drop shadow (`.panel-accent`, `.panel-teal`,
`.panel-sun` colour the shadow). Plain paper background: no patterns, gradients or glow.
`.sticker` is a sun-yellow label for loud notices (used for “STORY MODE · A GAME”).

Logo: the official EMBER mark, supplied by EMBER (`brand/ember-logo-source.png`, unmodified).
On the light theme the site uses `ember-mark-ink.png`: the same cropped artwork with its colour
set to ink (#1E1B16), shape untouched. The project code is not shown on the site
(`config/brand.json → projectId: null`); the site is identified by the EMBER mark and the study
title.
`frontend/public/brand/ember-mark.png` is the same artwork cropped and converted to off-white
(#F1F0EB) on transparent — alpha taken from the source luminance, shape untouched — so it sits on
the dark surfaces; `favicon.png`/`apple-touch-icon.png` place it on a #090909 tile. Configured in
`config/brand.json → logoPath` (+ `logoAspect`); if `logoPath` is null the text wordmark returns.
Never redraw, recolour with the accent, or animate the mark. A vector (SVG) master from EMBER
would be preferable to the raster source.

Rules: the simulation stays the hero; panels float over it. Labels are sentence case, never
tracked-out capitals (stickers excepted). Chart series: A dim, B orange, C teal, D gold, E leaf;
withdrawal forks use pale tints of their parent's colour.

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

Pixel creatures, drawn by `lib/pixelSprite.ts` straight from the phenotype. Every pixel is a pure
function of genes, so relatives look alike and species read as families of shapes.

- **Body plan** is a coarse class of the genome: *drifter* (cell-like), *crawler* (segmented,
  elongation > 0.7 with few appendages), *glider* (fish-like, elongation > 0.5), *walker*
  (6+ appendages: legs), *radial* (radial symmetry ≥ 5: a star), *bell* (radial ≥ 6 with 5+
  appendages: a jelly). These are drawing categories, not simulated anatomy.
- Primary hue fills the body, secondary hue draws the pattern (stripes, spots, rings, a back
  band), bioluminescence places glowing pixels, ornaments become crests, transparency becomes a
  dither, and every sprite gets a dark outline in its own hue.
- **Life stage**: *young* (age below the engine's maturity age, so it cannot reproduce yet) is
  drawn at 62% size with big eyes; *elder* (the last 20% of its genetic lifespan,
  `observation.elder_fraction`) is desaturated. Stage is computed from real age.
- Two-frame walk cycle while moving; sprites flip left/right instead of rotating.

Principles:

- **Genome only.** Everything visible derives from genes (GENETICS.md). Nothing is hand-assigned.
- **No status signalling.** Rare or successful organisms are not drawn differently.
- **Consistency.** One sprite module feeds the WebGL world, the specimen canvases and snapshots.
- **Comparability.** In comparisons (chamber, ancestry strips) organisms share one magnification.

## Level of detail (observatory)

| zoom | representation |
|---|---|
| on-screen radius < 3.2 px | one square pixel tinted with the primary colour |
| otherwise | its pixel sprite (body plan, stage, walk frame), nearest-neighbour scaled, plus a stepped glow |

## Life Story (game)

`/story` is a **separate, clearly labelled game** (`src/story/`), not part of the experiment. It
draws a large side-on world: stepped sky with a day-night cycle, sun, moon, stars, clouds,
distant mountains, a sea at each end with waves and a seabed, land of beach, grass, forest and
hills, then soil, stone (with ore glints and the odd fossil) and bedrock. Life advances through a
scripted sequence of eras (cells → animals → tribes → nomads → villages); individuals are named,
pair up, have children, take jobs and die, all by seeded rules so a seed replays the same story.
It always shows the “STORY MODE · A GAME” sticker and the sentence “Nothing here is research
data”, and it never talks to the server.

## Pages

Landing (live world behind the title, five-step explainer, the experiment, where to go, FAQ) ·
Watch live (Observatory, with a living-species panel) · Choose (Selection Chamber) · Creature
profile (Inspector) · History (Archive) · Research · Evolve (game, see GAME.md) · Life Story (game) · Lab (admin, not linked). A development-only specimen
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
