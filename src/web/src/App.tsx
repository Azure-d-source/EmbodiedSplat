import { lazy } from 'react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { AppShell } from './app/AppShell'
import { AtelierLayout } from './atelier/AtelierLayout'

const ShowcasePage = lazy(() => import('./pages/ShowcasePage').then(({ ShowcasePage }) => ({ default: ShowcasePage })))

const HomePage = lazy(() => import('./pages/HomePage').then(({ HomePage }) => ({ default: HomePage })))
const PlatformPage = lazy(() => import('./pages/PlatformPage').then(({ PlatformPage }) => ({ default: PlatformPage })))
const LabPage = lazy(() => import('./pages/LabPage').then(({ LabPage }) => ({ default: LabPage })))
const StudioPage = lazy(() => import('./pages/StudioPage').then(({ StudioPage }) => ({ default: StudioPage })))
const ApplicationsPage = lazy(() =>
  import('./pages/ApplicationsPage').then(({ ApplicationsPage }) => ({ default: ApplicationsPage })),
)
const BenchmarkLabPage = lazy(() => import('./pages/BenchmarkLabPage').then(({ BenchmarkLabPage }) => ({ default: BenchmarkLabPage })))
const ModelHubPage = lazy(() => import('./pages/ModelHubPage').then(({ ModelHubPage }) => ({ default: ModelHubPage })))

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
            <Route path="/platform" element={<PlatformPage />} />
            <Route path="/lab" element={<LabPage />} />
            <Route path="/studio" element={<StudioPage />} />
            <Route path="/applications" element={<ApplicationsPage />} />
            <Route path="/showcase" element={<ShowcasePage />} />
          </Route>
          <Route element={<AppShell />}>
            <Route path="/benchmarks" element={<BenchmarkLabPage />} />
            <Route path="/models" element={<ModelHubPage />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Route>
        </Routes>
      </BrowserRouter>
    </QueryClientProvider>
  )
}

export default App
