# Experiments

## Universes

| | name | external energy | ornament costs |
|---|---|---|---|
| A | Natural selection | none | on |
| B | Aesthetic selection | chooser's pick receives `allocation_energy` (40 E) | on |
| C | Random control | matched to B: same ticks, same amount, to a uniformly random member of an independently sampled candidate set | on |
| D | Cost-free aesthetic selection | as B | **off** |
| E | Cost-free random control | matched to D | **off** |
| F-x | Withdrawal | fork of x ∈ {B, C, D, E} with allocation removed | as parent |

**Matching.** Every universe in a replicate starts from the *same* initial population and food
(shared initial-conditions seed) and then runs on independent random streams. When a trial in B
ends with a choice, C receives an allocation in the same tick; a skipped trial in B produces no
allocation in C. Totals and timing are therefore identical (`test_matched_control_receives_equal_allocations`).

**Withdrawal.** At `withdrawal_tick` each assisted/control universe is forked. The fork receives
no further external energy; the parent continues unchanged. Fork and parent share their RNG state
at the fork point (common random numbers), so differences after the fork are attributable to
withdrawal. Withdrawal is recorded as an archive event.

## Trial protocol (human)

1. Participant opts in (research) or chooses the sandbox. Research consent is versioned.
2. Server picks the treatment universe with the fewest trials (B or D, ties random).
3. Four candidates are sampled uniformly without replacement from the living population using
   the universe's dedicated candidate stream; screen order is shuffled with a system RNG.
4. Client shows them at one magnification per trial (largest that fits all four, so relative
   size is preserved), identical background and lighting, heading up, for 4 s before choice is
   enabled. No ids, energy, age, rarity, popularity or history are sent to the client.
5. Choice or skip; server rejects decisions faster than `EMB_TRIAL_MIN_VIEW_MS` or after
   `EMB_TRIAL_TTL_S`, and accepts one decision per trial.
6. If the chosen organism died while being viewed the trial is `void` (no allocation anywhere).
7. Recorded: trial id, ticks, pseudonymous session hash, candidates in display order, genome and
   phenotype snapshots, selection, decision time, energy, status. Allocations are recorded
   separately with the tick they were applied.

Sandbox trials affect only the public sandbox universe and are stored with `context = sandbox`.

## Synthetic preference models (training/evaluation only)

`symmetry`, `colour` (param `target_hue`), `contrast`, `complexity`, `smoothness`, `minimalism`,
`glow`, `novelty` (distance from the population's aesthetic mean), `random`. A synthetic chooser
picks with softmax(score / temperature) (default temperature 0.15) and optional skip probability.
Every output of a synthetic experiment is labelled `synthetic:<model>`. These models exist to verify
that the machinery can move a population; **they are not models of human beauty and their results
are never human findings.**

## Running experiments

```bash
emb-sim init-config experiments/configs/my_study.yaml --model glow   # writes A–E + withdrawal config
emb-sim run experiments/configs/my_study.yaml --out results/my_study
emb-sim analyze results/my_study                                     # recompute comparisons
```

Or from the Lab: *Create experiment* → edit JSON → *Run headless* (subprocess, results in
`results/jobs/<id>`) or *Run live* (a real-time host visible in the Observatory).

Configs are YAML or JSON (`ExperimentConfig`): `base` (full `SimConfig`), `universes`,
`preference`, `trial_interval`, `replicates`, `ticks`, `withdrawal_tick`, `synthetic`.

### Outputs

```
results/<name>/
  config.yaml          exact configuration used
  manifest.json        software/python/numpy versions, platform, label, timestamps
  rep_00/
    <U>_metrics.csv    metric rows every 25 ticks
    <U>_events.json    archive events
    <U>_selection_differentials.csv   (treatment universes)
    trials.csv         every trial, including matched control allocations
  summary.json         per-run summaries (mean of final 20% of samples)
  comparisons.csv      B–C, D–E, B–A, D–B, F-B–F-C, F-D–F-E, F-B–B for key metrics and every gene
```

## Statistics

- **Experimental unit = independent run.** Each run is reduced to one value per metric
  (mean over the final 20% of samples). Organisms are never treated as replicates.
- Per comparison: difference of means, 95% percentile bootstrap CI (4000 resamples, seeded),
  Hedges' g, Welch's t-test p-value. p-values are not corrected for multiple comparisons; treat
  them as screening, and pre-register primary metrics for confirmatory studies.
- Circular genes (hues): circular means per run; differences as signed arcs with bootstrap CIs.
- Human trials: selection differential per aesthetic gene (selected minus mean of unselected
  candidates; signed arc for hues), bootstrap CI over trials; split-half consistency (correlation
  of standardised differential vectors between odd and even trials); per anonymous group.
- Extinctions are counted and reported; extinct runs are included (population 0), never dropped.

## Recommended protocol for a confirmatory study

1. Freeze software version and config; publish both.
2. Run ≥ 10 replicates per condition with synthetic `random` preference as a negative control:
   any B–C difference there indicates a pipeline artefact.
3. Pre-specify primary metrics (e.g. ornament size mean, genetic diversity, post-withdrawal population).
4. Collect human trials; report participant counts, skip rates and void rates.
