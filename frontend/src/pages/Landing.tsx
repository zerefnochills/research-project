import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { brand } from '../brand'
import { LineChart } from '../components/Chart'
import { HelpButton, MotionToggle, Wordmark } from '../components/Nav'
import { SpecimenCanvas } from '../components/SpecimenCanvas'
import { Term } from '../components/Term'
import { WorldView } from '../components/WorldView'
import { api, fmt } from '../lib/api'
import type { Phenotype } from '../lib/types'
import { useHelp } from '../store/help'
import { useUi } from '../store/ui'

const WORLD = 'sandbox.S'

interface Living { id: number; generation: number; phenotype: Phenotype }
interface Mutation { gene: string; category: string; parent?: number; child?: number; count?: number }
interface Detail {
  state: { alive: boolean; generation: number; parent: number; age: number; offspring: number; death_tick?: number | null; cause?: string; energy_history: [number, number][] }
  phenotype: Phenotype
  inherited_mutations: Mutation[] | null
}
interface Ancestor { id: number; generation: number; death_tick: number | null; phenotype: Phenotype }
interface WorldState { tick: number; population: number; metrics?: { max_generation?: number; founder_lineages?: number; births?: number } }

const human = (g: string) => g.replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase())
function describeMutation(m: Mutation): string {
  if (m.count !== undefined) return `${m.count} brain connection${m.count === 1 ? '' : 's'} rewired`
  if (m.parent === undefined || m.child === undefined) return human(m.gene)
  if (m.gene.includes('hue')) return `${human(m.gene)} shifted`
  const d = m.child - m.parent
  const rel = Math.abs(d) / (Math.abs(m.parent) + 1e-9)
  const size = rel > 0.5 ? 'a lot' : rel > 0.1 ? 'noticeably' : 'slightly'
  return `${human(m.gene)} went ${d > 0 ? 'up' : 'down'} ${size}`
}

/** Everything the landing page shows comes from the live public world. */
function useStory() {
  const [living, setLiving] = useState<Living[]>([])
  const [hero, setHero] = useState<Detail | null>(null)
  const [parent, setParent] = useState<Detail | null>(null)
  const [life, setLife] = useState<{ id: number; d: Detail } | null>(null)
  const [ancestors, setAncestors] = useState<Ancestor[]>([])
  const [world, setWorld] = useState<WorldState | null>(null)
  useEffect(() => {
    let live = true
    api.get<{ organisms: Living[] }>(`/api/universes/${WORLD}/living?limit=80&sort=generation`).then(async (d) => {
      if (!live || !d.organisms.length) return
      setLiving(d.organisms)
      const me = d.organisms[0]
      const det = await api.get<Detail>(`/api/universes/${WORLD}/organisms/${me.id}`)
      if (!live) return
      setHero(det)
      if (det.state.parent) api.get<Detail>(`/api/universes/${WORLD}/organisms/${det.state.parent}`).then((p) => live && setParent(p)).catch(() => {})
      api.get<{ ancestors: Ancestor[] }>(`/api/universes/${WORLD}/organisms/${me.id}/ancestors?depth=500`).then((a) => {
        if (!live) return
        setAncestors(a.ancestors)
        // a complete life for the energy story: the nearest ancestor that has already died
        const dead = a.ancestors.find((x, i) => i > 0 && x.death_tick !== null)
        if (dead) api.get<Detail>(`/api/universes/${WORLD}/organisms/${dead.id}`).then((d) => live && setLife({ id: dead.id, d })).catch(() => {})
      }).catch(() => {})
    }).catch(() => {})
    const loadWorld = () => api.get<WorldState>(`/api/universes/${WORLD}/state`).then((w) => live && setWorld(w)).catch(() => {})
    loadWorld()
    const iv = setInterval(loadWorld, 5000)
    return () => { live = false; clearInterval(iv) }
  }, [])
  return { living, hero, heroId: living[0]?.id, parent, life, ancestors, world }
}

/* ------------------------------------------------------------------ hero */

function Hero({ world }: { world: WorldState | null }) {
  const reduceMotion = useUi((s) => s.reduceMotion)
  const startTour = useHelp((s) => s.startTour)
  const gen = world?.metrics?.max_generation
  return (
    <section className="relative h-[100svh] min-h-[620px] overflow-hidden">
      {!reduceMotion && (
        <div className="absolute inset-0 opacity-70" aria-hidden data-tour="hero-world">
          <WorldView universe={WORLD} ambient />
        </div>
      )}
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_30%_55%,rgba(11,6,24,0.82)_0%,rgba(11,6,24,0.35)_60%,rgba(11,6,24,0.1)_100%)]" />
      <div className="pointer-events-none absolute inset-x-0 bottom-0 h-40 bg-gradient-to-b from-transparent to-bg" />
      <div className="relative z-10 flex h-full flex-col px-6 py-6 md:px-14 md:py-9">
        <header className="flex items-center justify-between gap-4">
          <Wordmark height={26} />
          <nav className="flex items-center gap-5" aria-label="Primary">
            <Link to="/observatory" className="hidden text-[13.5px] text-[#E3D9F5] hover:text-ink sm:inline">Watch live</Link>
            <Link to="/chamber" className="hidden text-[13.5px] text-[#E3D9F5] hover:text-ink sm:inline">Choose</Link>
            <Link to="/archive" className="hidden text-[13.5px] text-[#E3D9F5] hover:text-ink md:inline">History</Link>
            <Link to="/research" className="hidden text-[13.5px] text-[#E3D9F5] hover:text-ink md:inline">Research</Link>
            <HelpButton />
          </nav>
        </header>
        <div className="mt-auto max-w-[44rem] pb-10 md:pb-16">
          <p className="kicker mb-5">{brand.projectId}, a living experiment by {brand.organization}</p>
          <h1 className="display text-[clamp(60px,10.5vw,156px)] text-ink">{brand.studyTitle}</h1>
          <p className="mt-7 max-w-[34rem] text-[clamp(17px,1.6vw,21px)] leading-[1.5] text-[#FFF6E5]">
            A world of small simulated creatures that are born, eat, have offspring and die, entirely on their own. Watch them live, and help decide which ones thrive.
          </p>
          <div className="mt-9 flex flex-wrap items-center gap-3">
            <Link to="/observatory" className="btn btn-solid !px-6 !py-3 !text-[15px]">Watch it live</Link>
            <a href="#how" className="btn !px-6 !py-3 !text-[15px]">How it works</a>
            <button className="btn !px-6 !py-3 !text-[15px]" onClick={() => startTour('/')}>Take the tour</button>
          </div>
        </div>
        <div className="flex flex-wrap items-end justify-between gap-4 border-t border-[rgba(241,240,235,.12)] pt-4">
          <p className="text-[14px] text-[#E3D9F5]" aria-live="polite">
            {world ? <>
              <span className="mr-2 inline-block h-2 w-2 rounded-full bg-accent align-middle" aria-hidden />
              Right now <span className="mono text-ink">{fmt(world.population)}</span> creatures are alive
              {gen ? <>, and the deepest family line is <span className="mono text-ink">{gen}</span> generations long.</> : '.'}
            </> : 'Connecting to the live world…'}
          </p>
          <MotionToggle />
        </div>
      </div>
    </section>
  )
}

/* ------------------------------------------------------------------ how it works (scrollytelling) */

function Practice({ pool }: { pool: Living[] }) {
  const [four, setFour] = useState<Living[]>([])
  const [picked, setPicked] = useState<number | null>(null)
  const shuffle = () => {
    setPicked(null)
    setFour([...pool].sort(() => Math.random() - 0.5).slice(0, 4))
  }
  useEffect(() => { if (pool.length && !four.length) shuffle() }, [pool.length])
  return (
    <div className="w-full">
      <div className="grid grid-cols-2 gap-2.5">
        {four.map((o) => (
          <button key={o.id} onClick={() => setPicked(o.id)} aria-pressed={picked === o.id}
            className={`relative aspect-square overflow-hidden rounded-2xl border bg-[#120A24] transition-[border-color,opacity] ${picked === o.id ? 'border-accent' : picked ? 'border-line opacity-40' : 'border-line hover:border-[#19E3FF]'}`}>
            <SpecimenCanvas p={{ ...o.phenotype, id: o.id }} size={170} className="mx-auto !h-full !w-full" />
          </button>
        ))}
      </div>
      <div className="mt-4 min-h-[88px] text-[14px] leading-relaxed text-[#E3D9F5]" aria-live="polite">
        {picked ? <>
          <p>Good choice. In the real chamber, this creature would now receive a fixed gift of energy. That might help it live longer and have more offspring.</p>
          <div className="mt-3 flex gap-2"><Link to="/chamber" className="btn btn-solid">Start choosing for real</Link><button className="btn" onClick={shuffle}>Try four others</button></div>
        </> : <p>Practice here: tap the one you find most beautiful. Nothing is recorded.</p>}
      </div>
    </div>
  )
}

function Panel({ children, caption }: { children: ReactNode; caption?: ReactNode }) {
  return (
    <figure className="flex h-full w-full flex-col items-center justify-center">
      <div className="flex w-full flex-1 items-center justify-center">{children}</div>
      {caption && <figcaption className="label mt-3 text-center">{caption}</figcaption>}
    </figure>
  )
}

function HowItWorks({ story }: { story: ReturnType<typeof useStory> }) {
  const { hero, heroId, parent, life, ancestors, living } = story
  const [active, setActive] = useState(0)
  const refs = useRef<(HTMLDivElement | null)[]>([])
  useEffect(() => {
    const io = new IntersectionObserver((es) => {
      for (const e of es) if (e.isIntersecting) setActive(Number((e.target as HTMLElement).dataset.step))
    }, { rootMargin: '-45% 0px -45% 0px' })
    refs.current.forEach((el) => el && io.observe(el))
    return () => io.disconnect()
  }, [])

  const lifeOf = life?.d ?? hero
  const lifeId = life?.id ?? heroId
  const strip = ancestors.length ? pickEven([...ancestors].reverse(), 7) : []
  const muts = hero?.inherited_mutations ?? null

  const visuals: ReactNode[] = [
    <Panel key="v1" caption={hero ? `Creature #${heroId}, generation ${hero.state.generation}, alive right now` : 'Finding a creature…'}>
      {hero && <SpecimenCanvas p={{ ...hero.phenotype, id: heroId }} size={340} className="!h-auto !w-full !max-w-[340px]" label={`Creature ${heroId}`} />}
    </Panel>,
    <Panel key="v2" caption={lifeOf ? `The real energy of creature #${lifeId} over its ${lifeOf.state.alive ? 'life so far' : 'whole life'}${lifeOf.state.cause ? `; it died of ${lifeOf.state.cause === 'starvation' ? 'running out of energy' : 'old age'}` : ''}` : ''}>
      {lifeOf && (
        <div className="w-full rounded-2xl border hairline bg-[#120A24] p-4">
          <LineChart height={220} series={[{ name: 'energy', color: '#FF2E88', points: lifeOf.state.energy_history.map(([t, e]) => [t, e]) }]} />
          <div className="mt-2 flex justify-between text-[12px] text-dim"><span>birth</span><span>time →</span><span>{lifeOf.state.alive ? 'now' : 'death'}</span></div>
        </div>
      )}
    </Panel>,
    <Panel key="v3" caption={parent && hero ? `Parent #${hero.state.parent} and its child #${heroId}` : ''}>
      {parent && hero && (
        <div className="w-full">
          <div className="flex items-center justify-center gap-2">
            <SpecimenCanvas p={{ ...parent.phenotype, id: hero.state.parent }} size={250} label="Parent" className="!h-auto !w-[44%] !max-w-[250px]" />
            <span className="text-[28px] text-dim" aria-hidden>›</span>
            <SpecimenCanvas p={{ ...hero.phenotype, id: heroId }} size={250} label="Child" className="!h-auto !w-[44%] !max-w-[250px]" />
          </div>
          <p className="mx-auto mt-4 max-w-sm text-[13px] font-medium">What changed</p>
          <ul className="mx-auto mt-1 max-w-sm space-y-1 text-[14px] text-[#E3D9F5]">
            {muts === null ? <li className="text-dim">Still being recorded; reload in a moment.</li>
              : muts.length ? muts.slice(0, 5).map((m) => <li key={m.gene}>{describeMutation(m)}</li>) : <li>No changes at all: an exact copy.</li>}
            {muts && muts.length > 5 && <li className="text-dim">and {muts.length - 5} more small changes</li>}
          </ul>
        </div>
      )}
    </Panel>,
    <Panel key="v4" caption={strip.length ? `One real family line, from generation ${strip[0].generation} to ${strip[strip.length - 1].generation}` : ''}>
      <div className="grid w-full grid-cols-4 gap-2 sm:grid-cols-7">
        {strip.map((a) => (
          <div key={a.id} className="text-center">
            <SpecimenCanvas p={{ ...a.phenotype, id: a.id }} size={120} animate={false} className="mx-auto !h-auto !w-full" />
            <div className="label">Gen {a.generation}</div>
          </div>
        ))}
      </div>
    </Panel>,
    <Panel key="v5"><Practice pool={living} /></Panel>,
  ]

  const steps: { title: string; body: ReactNode }[] = [
    { title: 'Meet a creature', body: <>Every shape in this world is an <Term k="organism">organism</Term>, drawn from its own <Term k="genome">genome</Term>: a list of inherited numbers for its colour, shape, glow, speed and the wiring of a tiny brain. Nobody designed this one. It is simply what its ancestors passed on.</> },
    { title: 'It must eat to stay alive', body: <>Living, moving and carrying ornaments all burn <Term k="energy">energy</Term>. Creatures refill by finding <Term k="food">food</Term>, which regrows in a few rich patches. When energy reaches zero, the creature dies. That is the only rule of survival here.</> },
    { title: 'It passes its genes on, with small changes', body: <>With enough energy, a grown creature has a child. The child gets a copy of the genome with a few random <Term k="mutation">mutations</Term>. Here is a real parent and child, and exactly what changed between them.</> },
    { title: 'Generation after generation, looks drift', body: <>Each copy adds small changes. Creatures that find food better leave more offspring, so their traits spread. Follow one real family line from its earliest <Term k="generation">generations</Term> to today.</> },
    { title: 'Now you can join in', body: <>In the <Term k="human selection">experiment</Term>, visitors pick the creature they find most beautiful, and it receives extra energy. If people agree on what looks good, beauty could become a survival advantage. Will it? That is what we are measuring.</> },
  ]

  return (
    <section id="how" className="relative mx-auto max-w-[1240px] px-6 pt-24 md:px-10" data-tour="how">
      <div className="max-w-[40rem]">
        <p className="kicker">How it works</p>
        <h2 className="display mt-3 text-[clamp(44px,6vw,84px)]">Five steps, real creatures</h2>
        <p className="mt-4 text-[17px] leading-relaxed text-[#E3D9F5]">Scroll on. Everything below comes from the live world, fetched as the page loaded.</p>
      </div>
      <div className="mt-10 grid gap-10 md:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)] md:gap-16">
        <div>
          {steps.map((s, i) => (
            <div key={s.title} ref={(el) => { refs.current[i] = el }} data-step={i} className="flex min-h-[auto] flex-col justify-center py-10 md:min-h-[78vh] md:py-0">
              <div className={`transition-opacity duration-500 ${active === i ? 'md:opacity-100' : 'md:opacity-35'}`}>
                <div className="flex items-baseline gap-4">
                  <span className="display text-[44px] text-accent" aria-hidden>{i + 1}</span>
                  <h3 className="text-[clamp(24px,2.6vw,32px)] font-medium leading-tight">{s.title}</h3>
                </div>
                <p className="mt-4 max-w-[32rem] text-[17px] leading-[1.65] text-[#E3D9F5]">{s.body}</p>
              </div>
              <div className="mt-8 md:hidden">{visuals[i]}</div>
            </div>
          ))}
        </div>
        <div className="hidden md:block">
          <div className="sticky top-[11vh] h-[78vh]">
            {visuals.map((v, i) => (
              <div key={i} className={`absolute inset-0 transition-opacity duration-500 ${active === i ? 'opacity-100' : 'pointer-events-none opacity-0'}`} aria-hidden={active !== i}>{v}</div>
            ))}
          </div>
        </div>
      </div>
    </section>
  )
}

function pickEven<T>(xs: T[], n: number): T[] {
  if (xs.length <= n) return xs
  return Array.from({ length: n }, (_, i) => xs[Math.round((i * (xs.length - 1)) / (n - 1))])
}

/* ------------------------------------------------------------------ the experiment */

const ARMS = [
  { key: 'research.A', name: 'Nature only', body: 'Creatures survive by finding food. Nobody interferes.' },
  { key: 'research.B', name: 'People choose', body: 'Visitors’ favourite creatures get extra energy, on top of finding food.' },
  { key: 'research.C', name: 'Random luck', body: 'The same extra energy, but given to random creatures. This is the fair comparison.' },
]

function Experiment() {
  const [arms, setArms] = useState<Record<string, Living[]>>({})
  useEffect(() => {
    Promise.all(ARMS.map((a) => api.get<{ organisms: Living[] }>(`/api/universes/${a.key}/living?limit=40&sort=age`)
      .then((d) => [a.key, pickEven(d.organisms, 3)] as const).catch(() => [a.key, []] as const)))
      .then((p) => setArms(Object.fromEntries(p)))
  }, [])
  return (
    <section className="mx-auto max-w-[1240px] px-6 py-28 md:px-10">
      <div className="max-w-[42rem]">
        <p className="kicker">The experiment</p>
        <h2 className="display mt-3 text-[clamp(44px,6vw,84px)]">Same start, different rules</h2>
        <p className="mt-4 text-[17px] leading-relaxed text-[#E3D9F5]">
          Several <Term k="universe">worlds</Term> begin from exactly the same creatures. Only one thing differs: who, if anyone, hands out extra energy. If the “people choose” world drifts towards looks people like, and the <Term k="control">random-luck world</Term> does not, human taste made the difference.
        </p>
      </div>
      <div className="mt-12 grid gap-px overflow-hidden rounded-2xl border hairline bg-line md:grid-cols-3">
        {ARMS.map((a) => (
          <div key={a.key} className="bg-bg p-6">
            <div className="flex h-[92px] items-center gap-1">
              {(arms[a.key] ?? []).map((o) => <SpecimenCanvas key={o.id} p={{ ...o.phenotype, id: o.id }} size={88} animate={false} className="!h-auto !w-1/3 !max-w-[88px]" />)}
            </div>
            <h3 className="mt-4 text-[20px] font-medium">{a.name}</h3>
            <p className="mt-1.5 text-[15px] leading-relaxed text-[#E3D9F5]">{a.body}</p>
            <p className="label mt-3">Creatures living in this world right now</p>
          </div>
        ))}
      </div>
      <p className="mt-5 max-w-[46rem] text-[14px] leading-relaxed text-dim">
        Two more worlds repeat the comparison with ornaments made free to carry, and later the people-chosen world is split to see what happens when the choosing stops. Full details are on the <Link to="/research" className="underline hover:text-ink">research page</Link>.
      </p>
    </section>
  )
}

/* ------------------------------------------------------------------ destinations + faq */

const DESTINATIONS = [
  { to: '/observatory', title: 'Watch live', body: 'Fly over the living world, follow a single creature and see what is happening right now.' },
  { to: '/chamber', title: 'Choose', body: 'Pick the creature you find most beautiful. Practise first, or take part in the research.' },
  { to: '/archive', title: 'Go back in time', body: 'Replay any moment of the world’s history and trace families across generations.' },
  { to: '/research', title: 'Read the research', body: 'What the experiment asks, how it stays fair, and what has been measured so far.' },
  { to: '/story', title: 'Play Life Story', body: 'A separate pixel game: watch life go from cells to animals, tribes, nomads and villages, and follow one family’s life. Scripted for fun, not research.' },
]

const FAQ: [string, ReactNode][] = [
  ['Do the creatures turn into animals or people?', 'Not in the experiment. Real evolution has no goal, so we never script it: creatures form new species only when their genes drift apart, and they grow from young to elder. If you want to watch life climb from cells to villages, that is what the Life Story game is for. It is clearly labelled as a game.'],
  ['Are the creatures real? Is this AI?', 'They are simulated: small programs following simple physical rules for movement, eating and energy. Each has a tiny inherited neural network that steers it, but there is no chatbot, no image generator, and nothing is scripted. They do not think or feel; we only describe what they do.'],
  ['What happens when I pick one?', 'In research mode, the creature you choose receives a fixed amount of energy inside the simulation. Its genes are not changed and it is not guaranteed to have offspring. It just gets a better chance, the way a good meal would.'],
  ['What do you record about me?', 'Only a random anonymous ID, which creatures you were shown, which one you picked and how long it took. No name, email, account, camera or location. Practice mode records nothing for research.'],
  ['Can a whole world die out?', 'Yes. Extinction is a possible outcome and nobody restarts a world behind the scenes. Every milestone you see comes from measured numbers.'],
  ['Has the experiment found anything yet?', 'Not yet. So far only a short test with a computer chooser has run, to check that the measuring works. It is clearly labelled as a test. Results from real visitors will be published once enough people have taken part.'],
  ['Why does it look different each time I visit?', 'Because the world keeps running when nobody is watching. Generations pass every few minutes.'],
]

export function Landing() {
  const story = useStory()
  const { hash } = useLocation()
  useEffect(() => {
    if (hash) document.getElementById(hash.slice(1))?.scrollIntoView()
  }, [hash])
  return (
    <main className="min-h-full overflow-x-hidden">
      <Hero world={story.world} />
      <HowItWorks story={story} />
      <Experiment />

      <section className="mx-auto max-w-[1240px] px-6 pb-24 md:px-10" data-tour="destinations">
        <p className="kicker">Where to go</p>
        <ul className="mt-5 border-t hairline">
          {DESTINATIONS.map((d) => (
            <li key={d.to} className="border-b hairline">
              <Link to={d.to} className="group grid items-baseline gap-2 py-7 md:grid-cols-[minmax(0,0.9fr)_minmax(0,1fr)_auto] md:gap-10">
                <span className="display text-[clamp(40px,5vw,68px)] transition-colors group-hover:text-accent">{d.title}</span>
                <span className="text-[16px] leading-relaxed text-[#E3D9F5]">{d.body}</span>
                <span className="text-[14px] text-dim transition-colors group-hover:text-accent">Open</span>
              </Link>
            </li>
          ))}
        </ul>
      </section>

      <section className="mx-auto grid max-w-[1240px] gap-10 px-6 pb-28 md:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)] md:px-10">
        <div>
          <p className="kicker">Questions</p>
          <h2 className="display mt-3 text-[clamp(44px,5vw,72px)]">Good to know</h2>
        </div>
        <div className="border-t hairline">
          {FAQ.map(([q, a]) => (
            <details key={q} className="group border-b hairline">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-6 py-5 text-[17px] font-medium [&::-webkit-details-marker]:hidden">
                {q}<span className="text-[22px] font-light text-dim transition-transform group-open:rotate-45" aria-hidden>+</span>
              </summary>
              <p className="max-w-[40rem] pb-6 text-[15px] leading-relaxed text-[#E3D9F5]">{a}</p>
            </details>
          ))}
        </div>
      </section>

      <footer className="border-t hairline">
        <div className="mx-auto flex max-w-[1240px] flex-wrap items-center justify-between gap-4 px-6 py-8 md:px-10">
          <div className="flex items-center gap-4"><Wordmark height={20} /><span className="label">{brand.contactNote}</span></div>
          <span className="label">{brand.projectId}, {brand.studyTitle}</span>
        </div>
      </footer>
    </main>
  )
}
