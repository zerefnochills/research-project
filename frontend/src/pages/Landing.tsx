import { Link } from 'react-router-dom'
import { brand, projectLabel } from '../brand'
import { MotionToggle, Wordmark } from '../components/Nav'
import { WorldView } from '../components/WorldView'
import { useUi } from '../store/ui'

export function Landing() {
  const reduceMotion = useUi((s) => s.reduceMotion)
  return (
    <main className="relative h-full overflow-hidden">
      {!reduceMotion && (
        <div className="absolute inset-0 opacity-60" aria-hidden>
          <WorldView universe="sandbox.S" ambient />
        </div>
      )}
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_center,rgba(9,9,9,0.15)_0%,rgba(9,9,9,0.85)_70%)]" />
      <div className="relative z-10 flex h-full flex-col justify-between px-8 py-7 md:px-14 md:py-12">
        <div className="flex items-center justify-between">
          <Wordmark height={28} />
          <span className="flex items-center gap-5"><span className="label hidden sm:inline">{projectLabel} · Live ecosystem</span><MotionToggle /></span>
        </div>
        <div className="max-w-4xl">
          <div className="label mb-6 text-accent">{projectLabel} — First study</div>
          <h1 className="display text-[clamp(56px,10vw,148px)] text-ink">{brand.studyTitle}</h1>
          <p className="mt-8 max-w-xl text-lg text-[#c9c8c2] md:text-xl">“{brand.tagline}”</p>
          <div className="mt-12 flex flex-wrap gap-3">
            <Link to="/observatory" className="btn btn-accent">Enter simulation</Link>
            <Link to="/chamber" className="btn">Participate</Link>
            <Link to="/research" className="btn">Read research</Link>
          </div>
        </div>
        <div className="flex items-end justify-between gap-6">
          <p className="label max-w-md normal-case tracking-normal">
            Every organism behind this text is simulated in real time: inherited genome, neural controller, metabolism, reproduction and death. Nothing is scripted.
          </p>
          <span className="label hidden md:block">{brand.organization} · Independent research</span>
        </div>
      </div>
    </main>
  )
}
