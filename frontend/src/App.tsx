import { lazy, Suspense } from 'react'
import { BrowserRouter, Route, Routes } from 'react-router-dom'
import { HelpPanel } from './components/HelpPanel'
import { TourHost } from './components/Tour'
import { Landing } from './pages/Landing'

const Observatory = lazy(() => import('./pages/Observatory'))
const Chamber = lazy(() => import('./pages/Chamber'))
const Inspector = lazy(() => import('./pages/Inspector'))
const Archive = lazy(() => import('./pages/Archive'))
const Research = lazy(() => import('./pages/Research'))
const Lab = lazy(() => import('./pages/Lab'))
const Story = lazy(() => import('./pages/Story'))
const Evolve = lazy(() => import('./pages/Evolve'))
// Development aid only: excluded from production builds.
const Gallery = import.meta.env.DEV ? lazy(() => import('./pages/Gallery')) : null

export function App() {
  return (
    <BrowserRouter>
      <Suspense fallback={<div className="label p-6">Loading…</div>}>
        <Routes>
          <Route path="/" element={<Landing />} />
          <Route path="/observatory" element={<Observatory />} />
          <Route path="/chamber" element={<Chamber />} />
          <Route path="/organism/:key/:id" element={<Inspector />} />
          <Route path="/archive" element={<Archive />} />
          <Route path="/research" element={<Research />} />
          <Route path="/lab" element={<Lab />} />
          <Route path="/story" element={<Story />} />
          <Route path="/evolve" element={<Evolve />} />
          {Gallery && <Route path="/gallery" element={<Gallery />} />}
        </Routes>
      </Suspense>
      <HelpPanel />
      <TourHost />
    </BrowserRouter>
  )
}
