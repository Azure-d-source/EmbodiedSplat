import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { AppShell } from './app/AppShell'
import { BenchmarkLabPage } from './pages/BenchmarkLabPage'
import { ModelHubPage } from './pages/ModelHubPage'
import { ShowcasePage } from './pages/ShowcasePage'
import { StudioPage } from './pages/StudioPage'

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
          <Route element={<AppShell />}>
            <Route path="/" element={<Navigate to="/showcase" replace />} />
            <Route path="/showcase" element={<ShowcasePage />} />
            <Route path="/studio" element={<StudioPage />} />
            <Route path="/benchmarks" element={<BenchmarkLabPage />} />
            <Route path="/models" element={<ModelHubPage />} />
            <Route path="*" element={<Navigate to="/showcase" replace />} />
          </Route>
        </Routes>
      </BrowserRouter>
    </QueryClientProvider>
  )
}

export default App
