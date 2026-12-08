import { lazy } from 'react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { AtelierLayout } from './atelier/AtelierLayout'

const HomePage = lazy(() => import('./pages/HomePage').then(({ HomePage }) => ({ default: HomePage })))
const StudioPage = lazy(() => import('./pages/StudioPage').then(({ StudioPage }) => ({ default: StudioPage })))
const ReplayPage = lazy(() => import('./pages/ReplayPage').then(({ ReplayPage }) => ({ default: ReplayPage })))
const LabPage = lazy(() => import('./pages/LabPage').then(({ LabPage }) => ({ default: LabPage })))
const ShowcasePage = lazy(() => import('./pages/ShowcasePage').then(({ ShowcasePage }) => ({ default: ShowcasePage })))
const ApplicationsPage = lazy(() =>
  import('./pages/ApplicationsPage').then(({ ApplicationsPage }) => ({ default: ApplicationsPage })),
)

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 10_000,
      refetchOnWindowFocus: false,
    },
  },
})

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <Routes>
          <Route element={<AtelierLayout />}>
            <Route path="/" element={<HomePage />} />
            <Route path="/studio" element={<StudioPage />} />
            <Route path="/replay" element={<ReplayPage />} />
            <Route path="/lab" element={<LabPage />} />
            <Route path="/showcase" element={<ShowcasePage />} />
            <Route path="/applications" element={<ApplicationsPage />} />
            <Route path="/platform" element={<Navigate to="/studio" replace />} />
            <Route path="/benchmarks" element={<Navigate to="/lab" replace />} />
            <Route path="/models" element={<Navigate to="/studio?panel=models" replace />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Route>
        </Routes>
      </BrowserRouter>
    </QueryClientProvider>
  )
}

export default App
