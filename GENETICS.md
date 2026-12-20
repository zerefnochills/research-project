# Genetics

Source of truth: `simulation/emb_sim/genome.py` (`GENES`). The table below is generated from it.

## Genome layout

One float64 row per organism: `[31 trait genes | 123 neural-network weights]`.
Integer genes hold integral float values. Circular genes (hues) live in [0, 1) and wrap.

## Gene table

| Gene | Category | Kind | Bounds | Initial range | Notes |
|---|---|---|---|---|---|
| `size` | physical | continuous | [3, 10] | [4, 7] | Body radius (world units). Larger bodies eat over a wider radius but pay more metabolism and movement cost. |
| `max_speed` | physical | continuous | [0.4, 3] | [0.8, 1.8] | Speed ceiling (units/tick). |
| `acceleration` | physical | continuous | [0.02, 0.4] | [0.05, 0.2] | Thrust gain (units/tick^2 at full thrust). |
| `vision_range` | physical | continuous | [15, 90] | [30, 60] | Perception radius. Sensory cost grows with its square. |
| `metabolic_efficiency` | physical | continuous | [0.6, 1.4] | [0.8, 1.2] | Divides all metabolic costs; multiplies reproduction overhead (efficient bodies are costly to build). |
| `max_energy` | physical | continuous | [60, 240] | [90, 160] | Energy storage capacity; storage costs upkeep. |
| `reproduction_threshold` | physical | continuous | [0.35, 0.95] | [0.5, 0.85] | Energy fraction of capacity required to reproduce. |
| `lifespan` | physical | continuous | [800, 6000] | [1500, 3500] | Maximum age in ticks. |
| `turn_rate` | physical | continuous | [0.03, 0.5] | [0.08, 0.25] | Maximum heading change (radians/tick). |
| `primary_hue` | aesthetic | circular | [0, 1] | [0, 1] | Hue of membrane pigment (circular). |
| `secondary_hue` | aesthetic | circular | [0, 1] | [0, 1] | Hue of pattern / nucleus pigment (circular). |
| `saturation` | aesthetic | continuous | [0, 1] | [0.15, 0.75] |  |
| `brightness` | aesthetic | continuous | [0.15, 1] | [0.35, 0.8] |  |
| `contrast` | aesthetic | continuous | [0, 1] | [0.1, 0.7] | Lightness separation between primary and secondary pigment. |
| `body_symmetry` | aesthetic | continuous | [0, 1] | [0.3, 1] | 1 = perfectly symmetric outline; lower adds asymmetric lobes. |
| `elongation` | aesthetic | continuous | [0, 1] | [0, 0.6] | Aspect ratio of the membrane along the heading axis. |
| `radial_symmetry` | aesthetic | integer | [1, 9] | [1, 6] | Number of radial lobes of the membrane (order of rotational symmetry). |
| `appendage_count` | aesthetic | integer | [0, 12] | [0, 6] |  |
| `appendage_length` | aesthetic | continuous | [0, 2.5] | [0.2, 1.2] | Appendage length in body radii. Adds drag when ornament costs are on. |
| `appendage_curvature` | aesthetic | continuous | [-1, 1] | [-0.6, 0.6] |  |
| `pattern_type` | aesthetic | integer | [0, 4] | [0, 4] | 0 none, 1 bands, 2 spots, 3 rings, 4 reticulate. |
| `pattern_frequency` | aesthetic | continuous | [0, 1] | [0.1, 0.8] |  |
| `pattern_complexity` | aesthetic | continuous | [0, 1] | [0, 0.6] | Pigment detail; costs upkeep with saturation. |
| `transparency` | aesthetic | continuous | [0, 0.85] | [0.1, 0.6] |  |
| `bioluminescence` | aesthetic | continuous | [0, 1] | [0, 0.4] | Luminous internal filaments / photophores. |
| `glow_intensity` | aesthetic | continuous | [0, 1] | [0, 0.4] | Halo emission. |
| `pulsation_frequency` | aesthetic | continuous | [0, 1] | [0, 0.6] |  |
| `movement_smoothness` | aesthetic | continuous | [0, 0.95] | [0, 0.7] | Low-pass filter on steering output (affects real motion). |
| `body_deformation` | aesthetic | continuous | [0, 1] | [0, 0.5] | Amplitude of membrane undulation. |
| `ornament_size` | aesthetic | continuous | [0, 1] | [0, 0.3] | Size of crest / filament ornaments; costs upkeep. |
| `sensory_sensitivity` | behavioural | continuous | [0.3, 3] | [0.7, 1.5] | Input gain on all sensors; scales sensory cost. |

Neural weights: 123 genes (11 inputs × 8 hidden + 8 biases + 8 × 3 outputs + 3 biases).

## Initialisation

Founders draw each trait uniformly from its *initial range* (a sub-range of its bounds, so the
starting population is varied but not extreme). Neural weights are `N(0, 1/√fan_in)`, biases
`N(0, 0.1)`. No founder is designed to be attractive or efficient.

## Mutation (`mutate`)

Applied once per birth, gene by gene, independently:

| gene kind | rule |
|---|---|
| continuous | with p = `rate` (0.08): add `N(0, (scale·span·σ_gene)²)`, scale = 0.05; with p = `large_rate` (0.01): σ × `large_factor` (6). Out-of-bounds values are **reflected** back inside (avoids probability mass piling up at bounds). |
| circular | same Gaussian step, then wrapped modulo 1 |
| integer | with p = `discrete_rate` (0.05): ±1 step (clipped); with p = `large_rate`: uniform redraw over the bounds |
| neural weights | with p = `weight_rate` (0.08): add `N(0, 0.25²)`, clipped to ±4 |

The random arrays are always drawn at full size, so the RNG stream advances identically
whatever mutates (important for determinism). Untouched genes keep their exact bit pattern.
Bounds, integrality and wrapping are property-tested (`test_mutation_bounds_and_kinds`).

## Inheritance

Asexual: the child is the parent's genome plus mutation. Expected per-gene change is small
relative to between-organism variation (tested: mean parent-child distance < 20% of the distance
to an unrelated organism), so offspring resemble parents while variation accumulates.
Selection never edits genomes; selection only changes energy.

## Genotype → phenotype

`emb_sim/phenotype.py` derives render values (colours from hue/saturation/brightness/contrast via
HSL; integer structure counts). The frontend's `lib/specimen.ts` builds geometry from those values
only:

| gene(s) | visible structure |
|---|---|
| size | body radius (all views use identical magnification within a comparison) |
| elongation | ellipse aspect along the heading axis |
| radial_symmetry *n* | `n` membrane lobes (`1 + 0.09 cos nθ`) |
| body_symmetry | amplitude of an odd (asymmetric) outline term: 1 ⇒ bilaterally symmetric |
| body_deformation, pulsation_frequency | travelling membrane wave and pulsing scale |
| appendage_count/length/curvature | trailing (or radial, if radially symmetric) curved filaments with sway |
| movement_smoothness | damps appendage sway; also low-pass filters steering (a real behavioural effect) |
| pattern_type/frequency/complexity | bands, spots, rings or reticulate network inside the membrane |
| transparency | membrane opacity |
| bioluminescence | number and brightness of flickering photophores |
| glow_intensity | additive halo |
| ornament_size | frontal filaments with terminal bulbs |
| primary/secondary hue, saturation, brightness, contrast | membrane and pattern/nucleus pigments |

There are no sprites or hand-made designs. Rare organisms are not drawn differently.
