import { useEffect, useState } from 'react'
import { brand, projectLabel } from '../brand'
import { Nav } from '../components/Nav'
import { Term } from '../components/Term'
import { api, fmt } from '../lib/api'
import type { HostInfo, MetricRow } from '../lib/types'

interface Overview {
  running: boolean
  software_version: string
  host?: HostInfo
  config?: Record<string, unknown>
  latest?: Record<string, MetricRow | null>
  human?: {
    trials: number; participants: number; status_counts: Record<string, number>; median_decision_ms: number | null
    selection_differentials: { gene: string; n_trials: number; mean_differential: number | null; ci_low: number | null; ci_high: number | null }[]
    split_half_consistency: number | null; note: string
  }
  evidence_note?: string
}

interface Run { id: string; manifest: { source_label: string; synthetic: boolean; ticks: number; replicates: number; software_version: string }; universes: Record<string, { runs: number; extinctions: number }>; comparisons: Record<string, string>[] }

const QUESTIONS = [
  'Can aesthetic characteristics emerge through evolutionary selection?',
  'Will human preferences produce convergent visual characteristics across independent populations?',
  'Will organisms develop characteristics that are energetically expensive but aesthetically advantageous?',
  'Does aesthetic selection reduce biological efficiency?',
  'Does human intervention reduce genetic diversity?',
  'Do different groups of humans produce different evolutionary outcomes?',
  'What happens when human assistance is withdrawn? Can aesthetically selected populations survive independently?',
  'Can artificial organisms develop exaggerated visual characteristics analogous to ornamental traits in nature?',
]

const UNIVERSES = [
  ['A', 'Natural selection', 'Environmental resources only. Normal ornament costs.'],
  ['B', 'Aesthetic selection', 'Chosen organisms receive a fixed energy allocation. Normal ornament costs.'],
  ['C', 'Random control', 'Same timing and total energy as B, given to a random member of an independently sampled candidate set.'],
  ['D', 'Cost-free aesthetic selection', 'As B, with ornament maintenance costs and appendage drag disabled.'],
  ['E', 'Cost-free random control', 'As C, matched to D, costs disabled.'],
  ['F', 'Withdrawal', 'Forks of B–E with external allocation removed; parent branches continue as matched comparisons.'],
]

const HYPOTHESES = [
  ['H1', 'Aesthetic-gene distributions in B diverge from C more than C diverges from A (selection, not extra energy, drives change).'],
  ['H2', 'Traits that carry maintenance costs (ornament size, glow, bioluminescence, pigment complexity) shift further under cost-free selection (D vs B).'],
  ['H3', 'Concentrating resources on chosen organisms reduces genetic and lineage diversity relative to the random control (B < C).'],
  ['H4', 'After withdrawal, populations shaped by aesthetic selection decline or re-adapt faster than matched controls (F-B vs F-C).'],
]

function Badge({ kind }: { kind: 'hypothesis' | 'observation' | 'finding' | 'synthetic' }) {
  const map = { hypothesis: 'Hypothesis — untested', observation: 'Observation — not inferential', finding: 'Statistically supported', synthetic: 'Synthetic preference — not human data' }
  return <span className={`label border px-1.5 py-0.5 ${kind === 'synthetic' ? 'border-accent text-accent' : 'hairline'}`}>{map[kind]}</span>
}

const KEY_METRICS = ['population', 'max_generation', 'genetic_diversity', 'morphological_diversity', 'effective_lineages', 'foraging_efficiency', 'g_ornament_size_mean', 'g_glow_intensity_mean', 'g_body_symmetry_mean', 'allocated']

export default function Research() {
  const [ov, setOv] = useState<Overview | null>(null)
  const [runs, setRuns] = useState<Run[]>([])
  useEffect(() => {
    api.get<Overview>('/api/research/overview').then(setOv).catch(() => {})
    api.get<{ runs: Run[] }>('/api/research/runs').then((d) => setRuns(d.runs)).catch(() => {})
  }, [])
  const latest = ov?.latest ?? {}
  const unames = Object.keys(latest)

  return (
    <div className="min-h-full">
      <Nav />
      <main className="mx-auto max-w-[1100px] px-6 py-12">
        <div className="kicker">{projectLabel ? `${projectLabel} · ` : ''}Study 1</div>
        <h1 className="display mt-3 text-[clamp(56px,8vw,112px)]">{brand.studyTitle}</h1>
        <p className="mt-6 max-w-2xl text-xl text-[#3D372E]">{brand.tagline}</p>

        <section className="mt-12 grid gap-8 rounded-2xl bg-surface p-6 md:grid-cols-3 md:p-8" data-tour="plain">
          <div>
            <h2 className="text-[18px] font-medium">The short version</h2>
            <p className="mt-2 text-[14.5px] leading-relaxed text-[#3D372E]">We want to know whether simulated creatures start to look more beautiful to people when people’s choices help them survive.</p>
          </div>
          <div>
            <h2 className="text-[18px] font-medium">How we test it</h2>
            <p className="mt-2 text-[14.5px] leading-relaxed text-[#3D372E]">Identical worlds run side by side. In one, visitors’ favourites get extra energy. In a <Term k="control">control world</Term>, the same energy goes to random creatures. Only a difference between those two can be credited to human taste.</p>
          </div>
          <div>
            <h2 className="text-[18px] font-medium">What we know so far</h2>
            <p className="mt-2 text-[14.5px] leading-relaxed text-[#3D372E]">Nothing about human taste yet. A short test with a <Term k="synthetic">computer chooser</Term> showed the measurements work. Human results will appear below once enough people have taken part.</p>
          </div>
        </section>
        <p className="mt-6 text-[14px] text-dim">The rest of this page is the full study design, written for researchers.</p>

        <div className="prose-emb mt-14">
          <h3>Core research question</h3>
          <p className="!text-ink text-lg">Can artificial organisms evolve visual characteristics that humans find aesthetically desirable when human preference directly influences their access to resources and reproductive success?</p>
          <h3>Secondary questions</h3>
          <ol className="list-decimal pl-5">{QUESTIONS.map((q) => <li key={q}>{q}</li>)}</ol>

          <h3>Method</h3>
          <p>Organisms live in a continuous toroidal ecosystem with patchy, regenerating food and a finite carrying capacity. Each has a heritable genome of physical, aesthetic and behavioural genes, including the weights of a small neural controller. Perception is local; no food-seeking rule is programmed. Organisms reproduce asexually once they have stored enough energy; offspring inherit a mutated copy of the genome. Death follows starvation or senescence. Extinction is a valid outcome and is never reversed.</p>
          <p>Beauty is not defined anywhere in the model. In a selection trial, a participant sees four uniformly sampled living organisms at identical scale and chooses the one they find most visually appealing. The chosen organism receives a fixed energy allocation inside the simulation. Selection therefore acts only through the resource economy: genomes are never edited and reproduction is never guaranteed.</p>
          <h3>Experimental universes</h3>
        </div>
        <table className="mt-2 w-full text-[13px]">
          <tbody>
            {UNIVERSES.map(([k, n, d]) => (
              <tr key={k} className="border-t hairline align-top"><td className="mono w-10 py-2 text-accent">{k}</td><td className="w-64 py-2">{n}</td><td className="py-2 text-dim">{d}</td></tr>
            ))}
          </tbody>
        </table>
        <div className="prose-emb">
          <p className="mt-4">All universes in a replicate begin from identical initial populations and food layouts but use independent random streams thereafter. The experimental unit for population-level claims is the independent run, never the individual organism.</p>
          <h3>Hypotheses</h3>
        </div>
        <div className="space-y-3">
          {HYPOTHESES.map(([k, h]) => <div key={k} className="grid grid-cols-[48px_1fr_auto] gap-4 border-t hairline pt-3"><span className="mono text-accent">{k}</span><p className="text-[14px] text-[#3D372E]">{h}</p><Badge kind="hypothesis" /></div>)}
        </div>

        <section className="mt-16">
          <div className="flex items-center gap-4"><h2 className="label">Live study</h2><Badge kind="observation" /></div>
          {!ov?.running ? <p className="label mt-4">The research ecosystem is not running.</p> : (
            <>
              <p className="mt-3 text-[13px] text-dim">{ov.evidence_note}</p>
              <div className="mt-4 overflow-x-auto">
                <table className="mono w-full text-[11px]">
                  <thead><tr className="text-dim"><th className="py-1 text-left font-normal">metric</th>{unames.map((u) => <th key={u} className="text-right font-normal">{u}</th>)}</tr></thead>
                  <tbody>{KEY_METRICS.map((m) => (
                    <tr key={m} className="border-t hairline"><td className="py-1 text-dim">{m}</td>{unames.map((u) => <td key={u} className="text-right">{fmt(latest[u]?.[m])}</td>)}</tr>
                  ))}</tbody>
                </table>
              </div>
              <h3 className="label mt-10">Human selection</h3>
              <p className="mt-2 text-[13px] text-dim">{ov.human?.trials ?? 0} trials · {ov.human?.participants ?? 0} anonymous sessions · median decision time {fmt(ov.human?.median_decision_ms)} ms · split-half consistency {fmt(ov.human?.split_half_consistency)}</p>
              {(ov.human?.trials ?? 0) < 20 ? <p className="mt-2 text-[13px] text-dim">Too few human trials for meaningful selection differentials. Participation is open in the Selection Chamber.</p> : (
                <table className="mono mt-3 w-full text-[11px]">
                  <thead><tr className="text-dim"><th className="text-left font-normal">aesthetic gene</th><th className="text-right font-normal">trials</th><th className="text-right font-normal">selection differential</th><th className="text-right font-normal">95% bootstrap CI</th></tr></thead>
                  <tbody>{ov.human!.selection_differentials.map((r) => {
                    const excl = r.ci_low !== null && r.ci_high !== null && (r.ci_low > 0 || r.ci_high < 0)
                    return <tr key={r.gene} className="border-t hairline"><td className="py-1">{r.gene}</td><td className="text-right">{r.n_trials}</td><td className={`text-right ${excl ? 'text-accent' : ''}`}>{fmt(r.mean_differential)}</td><td className="text-right text-dim">[{fmt(r.ci_low)}, {fmt(r.ci_high)}]</td></tr>
                  })}</tbody>
                </table>
              )}
              <p className="mt-2 text-[12px] text-dim">{ov.human?.note} Orange values have CIs excluding zero within this sample of trials; they describe these participants' choices, not universal beauty.</p>
            </>
          )}
        </section>

        <section className="mt-16">
          <div className="flex items-center gap-4"><h2 className="label">Replicated headless experiments</h2></div>
          {!runs.length && <p className="mt-3 text-[13px] text-dim">No replicated runs have been published yet. Researchers can run them from Lab or with <code className="mono">emb-sim run</code>.</p>}
          {runs.map((r) => (
            <div key={r.id} className="mt-6 border-t hairline pt-4">
              <div className="flex flex-wrap items-center gap-3"><span className="mono text-[12px]">{r.id}</span>{r.manifest.synthetic ? <Badge kind="synthetic" /> : <Badge kind="observation" />}
                <span className="label">{r.manifest.source_label} · {r.manifest.replicates} runs × {fmt(r.manifest.ticks)} ticks · v{r.manifest.software_version}</span></div>
              <p className="mt-2 text-[12px] text-dim">Extinctions: {Object.entries(r.universes).map(([k, v]) => `${k} ${v.extinctions}/${v.runs}`).join(' · ')}</p>
              <table className="mono mt-2 w-full text-[11px]">
                <thead><tr className="text-dim"><th className="text-left font-normal">comparison</th><th className="text-left font-normal">metric</th><th className="text-right font-normal">difference</th><th className="text-right font-normal">95% CI</th><th className="text-right font-normal">Hedges g</th><th className="text-right font-normal">p (Welch)</th></tr></thead>
                <tbody>{r.comparisons.filter((c) => KEY_METRICS.includes(c.metric) || c.metric.startsWith('g_ornament') || c.metric.startsWith('g_body_sym')).map((c, i) => {
                  const lo = Number(c.ci_low), hi = Number(c.ci_high)
                  const excl = Number.isFinite(lo) && Number.isFinite(hi) && c.ci_low !== '' && (lo > 0 || hi < 0)
                  return <tr key={i} className="border-t hairline"><td className="py-1">{c.treatment} vs {c.control}</td><td>{c.metric}</td><td className={`text-right ${excl ? 'text-accent' : ''}`}>{fmt(Number(c.difference))}</td><td className="text-right text-dim">[{fmt(lo)}, {fmt(hi)}]</td><td className="text-right">{fmt(Number(c.hedges_g))}</td><td className="text-right">{fmt(Number(c.p_value))}</td></tr>
                })}</tbody>
              </table>
            </div>
          ))}
          <p className="mt-3 text-[12px] text-dim">A comparison is only described as statistically supported when its bootstrap CI excludes zero across independent runs; with few replicates these intervals are wide and p-values are not corrected for multiple comparisons.</p>
        </section>

        <div className="prose-emb mt-16">
          <h3>Known limitations and confounds</h3>
          <ul className="list-disc pl-5">
            <li>Ornament costs, drag and every energy coefficient are modelling assumptions. Universes D/E exist to separate human preference from the cost model, but other assumptions remain.</li>
            <li>The genotype-to-phenotype mapping and the renderer define what can be seen; preferences can only act on variation the visual language makes visible.</li>
            <li>Allocated energy is capped at storage capacity; surplus is recorded as waste, so effective allocation differs between organisms.</li>
            <li>Candidates are a uniform sample of the living population, so common phenotypes are shown more often than rare ones.</li>
            <li>The live study is one run per condition. Participants are self-selected visitors, not a representative sample.</li>
            <li>Selection frequency measures these participants' choices under these conditions. It is not a measure of universal beauty.</li>
            <li>Classifying organisms into species is not attempted; lineages are founder-based only.</li>
          </ul>
          <h3>Reproducibility</h3>
          <p>Every universe is a deterministic function of its configuration, seeds, software version and the recorded sequence of external allocations. Checkpoints store full state including random-generator state; the Lab can replay any interval between checkpoints and verify the resulting state hash. Software version: <span className="mono">{ov?.software_version ?? '—'}</span>.</p>
          <h3>Data downloads</h3>
        </div>
        <div className="flex flex-wrap gap-2">
          {['metrics', 'events', 'trials', 'allocations', 'organisms', 'universes'].flatMap((k) => ['csv', 'json'].map((f) => (
            <a key={`${k}.${f}`} className="btn" href={`/api/research/export/${k}.${f}`} download>{k}.{f}</a>
          )))}
        </div>
        {ov?.config && (
          <details className="mt-10">
            <summary className="label cursor-pointer">Live experimental configuration (JSON)</summary>
            <pre className="mono mt-3 max-h-96 overflow-auto border hairline p-3 text-[11px] text-dim">{JSON.stringify(ov.config, null, 2)}</pre>
          </details>
        )}
      </main>
    </div>
  )
}
