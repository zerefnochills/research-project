# Research — Study 1: The Evolution of Beauty

## Core question

Can artificial organisms evolve visual characteristics that humans find aesthetically desirable
when human preference directly influences their access to resources and reproductive success?

## Secondary questions

1. Can aesthetic characteristics emerge through evolutionary selection?
2. Will human preferences produce convergent visual characteristics across independent populations?
3. Will organisms develop characteristics that are energetically expensive but aesthetically advantageous?
4. Does aesthetic selection reduce biological efficiency?
5. Does human intervention reduce genetic diversity?
6. Do different groups of humans produce different evolutionary outcomes?
7. What happens when human assistance is withdrawn? Can aesthetically selected populations survive independently?
8. Can artificial organisms develop exaggerated visual characteristics analogous to ornamental traits in nature?

## Hypotheses (untested)

| | hypothesis | primary comparison |
|---|---|---|
| H1 | Aesthetic-gene distributions in B diverge from C more than C diverges from A — selection, not merely extra energy, drives change. | B vs C, C vs A |
| H2 | Costly traits (ornament, glow, bioluminescence, pigment complexity) shift further under cost-free selection. | D vs B (and D–E vs B–C) |
| H3 | Concentrating resources on chosen organisms reduces genetic and lineage diversity. | B vs C on diversity metrics |
| H4 | After withdrawal, aesthetically selected populations decline or re-adapt more than matched controls. | F-B vs F-C, F-B vs B |

No outcome is assumed. Every hypothesis can be refuted by the data the platform records.

## How claims are labelled

- **Hypothesis** — stated before data; untested.
- **Observation** — a measured description of a run (e.g. the live study, n = 1 run per condition).
- **Statistically supported finding** — a between-condition difference whose bootstrap CI over
  independent runs excludes zero, reported with effect size and number of runs.
- **Synthetic** — any result produced with a synthetic preference model. Never a human finding.

## First replicated run (synthetic, pipeline validation)

`results/synthetic-symmetry/` — synthetic `symmetry` chooser, universes A–E, withdrawal at tick
4000, 6000 ticks, 3 replicates. **This is synthetic data used to validate the pipeline. It says
nothing about human aesthetic preference.** Results are summarised in [CHANGELOG.md](CHANGELOG.md)
and published on the Research page from `comparisons.csv`.

Outcome (final 20 % of ticks, runs as units, n = 3 per arm): no detectable effect. Body-symmetry
mean B − C = +0.021 (95 % bootstrap CI −0.090 to +0.124, g = 0.19, p = 0.79); cost-free D − E =
−0.003 (CI −0.117 to +0.113). With 40 energy units per allocation every 10 ticks and three runs,
the study is underpowered; it shows the pipeline works end to end, not that selection is weak.

## Ethics and participant data

- Opt-in research consent (versioned), sandbox alternative without research recording.
- No names, accounts, emails, camera, precise location or IP addresses are stored. Sessions are a
  random token (only its hash is stored) and a random group number.
- Participants never see fitness, rarity, popularity or voting history.
- Participants can withdraw from research mode; past choices remain because they have already
  altered the population (explained before consent).
- Data exports include a pseudonymous 12-character session prefix only.

## Known limitations and confounds

- **Cost model.** Ornament costs and appendage drag are assumptions. Universes D/E separate
  preference from cost, but other coefficients (metabolism, movement cost, efficiency trade-off)
  also shape what can evolve.
- **Expressible variation.** Humans can only select what the phenotype mapping and renderer make
  visible; the visual language is itself a design choice (see DESIGN.md).
- **Allocation cap.** Allocated energy above storage capacity is wasted (recorded), so the
  effective reward depends on the chosen organism's state.
- **Sampling.** Candidates are uniform over living organisms: common phenotypes are shown more
  often; candidates' ages and states vary.
- **Single live run.** The public study has one run per condition; it supports observations, not
  inferential claims. Replicated headless runs are needed for findings.
- **Self-selected participants.** Visitors are not a representative sample; time of day, device
  and screen calibration vary. Groups are random buckets, not demographic groups.
- **Synthetic chooser realism.** Synthetic models are simple scoring functions with softmax noise.
- **No speciation analysis.** Lineages are founder-based; no species are claimed.
- **Fitness proxies.** Foraging efficiency and survival are measured in one environment; they are
  not general measures of "biological efficiency".
- **Multiple comparisons.** Comparison tables test many metrics; p-values are uncorrected.

## Future research opportunities

Sexual reproduction and mate choice; evolvable network topology; environmental change regimes
(patch drift, seasonal regeneration); predator–prey interactions; group-specific selection
(separate populations per participant group to test convergence); stimulus-controlled trials
using archived genomes; preference learning on recorded trials (as an analysis, never inside
the fitness function); Rust/WASM engine for larger populations.
