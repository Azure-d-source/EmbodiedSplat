import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  applicationsApi,
  authApi,
  benchmarksApi,
  healthApi,
  jobsApi,
  scenesApi,
  showcaseApi,
  simApi,
} from './client'

export const queryKeys = {
  health: ['health', 'ready'] as const,
  me: ['auth', 'me'] as const,
  showcaseScenes: (category?: string) => ['showcase', 'scenes', category ?? 'all'] as const,
  showcaseBenchmarks: ['showcase', 'benchmarks'] as const,
  scenes: (status: string) => ['scenes', status] as const,
  assets: (sceneId: string) => ['scenes', sceneId, 'assets'] as const,
  videos: (sceneId: string) => ['scenes', sceneId, 'videos'] as const,
  revisions: (sceneId: string) => ['scenes', sceneId, 'revisions'] as const,
  jobs: (sceneId: string) => ['scenes', sceneId, 'jobs'] as const,
  revisionResults: (sceneId: string, revisionId: string) =>
    ['scenes', sceneId, 'revisions', revisionId, 'results'] as const,
  recipes: ['recipes'] as const,
  workers: ['workers'] as const,
  carriers: ['sim', 'carriers'] as const,
  reports: (sceneId?: string) => ['benchmarks', 'reports', sceneId ?? 'all'] as const,
  applicationScenarios: (carrierMode?: string, domain?: string) =>
    ['applications', 'scenarios', carrierMode || 'all', domain || 'all'] as const,
  applicationPapers: (category?: string, carrierTag?: string, keyword?: string) =>
    ['applications', 'papers', category || 'all', carrierTag || 'all', keyword?.trim() || ''] as const,
  applicationRoadmap: ['applications', 'roadmap'] as const,
  applicationPlans: (status?: string) => ['applications', 'plans', status ?? 'all'] as const,
}

export function useHealthReady() {
  return useQuery({
    queryKey: queryKeys.health,
    queryFn: healthApi.ready,
    retry: 1,
    refetchInterval: 30000,
  })
}

export function useCurrentUser() {
  return useQuery({
    queryKey: queryKeys.me,
    queryFn: authApi.session,
    retry: false,
  })
}

export function useShowcaseScenes(category?: string) {
  return useQuery({
    queryKey: queryKeys.showcaseScenes(category),
    queryFn: () => showcaseApi.listScenes({ page: 1, page_size: 24, category }),
  })
}

export function useShowcaseBenchmarks() {
  return useQuery({
    queryKey: queryKeys.showcaseBenchmarks,
    queryFn: showcaseApi.listBenchmarks,
  })
}

export function useScenes(status: 'all' | 'active' | 'archived' = 'all', enabled = true) {
  return useQuery({
    queryKey: queryKeys.scenes(status),
    queryFn: () => scenesApi.list(status),
    enabled,
  })
}

export function useSceneAssets(sceneId: string | null) {
  return useQuery({
    queryKey: queryKeys.assets(sceneId ?? ''),
    queryFn: () => scenesApi.listAssets(sceneId!),
    enabled: Boolean(sceneId),
  })
}

export function useSceneVideos(sceneId: string | null) {
  return useQuery({
    queryKey: queryKeys.videos(sceneId ?? ''),
    queryFn: () => scenesApi.listVideos(sceneId!),
    enabled: Boolean(sceneId),
  })
}

export function useSceneRevisions(sceneId: string | null) {
  return useQuery({
    queryKey: queryKeys.revisions(sceneId ?? ''),
    queryFn: () => scenesApi.listRevisions(sceneId!),
    enabled: Boolean(sceneId),
  })
}

export function useSceneJobs(sceneId: string | null) {
  return useQuery({
    queryKey: queryKeys.jobs(sceneId ?? ''),
    queryFn: () => jobsApi.listSceneJobs(sceneId!),
    enabled: Boolean(sceneId),
    refetchInterval: (query) => {
      const jobs = query.state.data ?? []
      const hasActive = jobs.some((j) => j.status === 'queued' || j.status === 'running')
      return hasActive ? 2500 : false
    },
  })
}

export function useRevisionResults(sceneId: string | null, revisionId: string | null) {
  return useQuery({
    queryKey: queryKeys.revisionResults(sceneId ?? '', revisionId ?? ''),
    queryFn: () => jobsApi.revisionResults(sceneId!, revisionId!),
    enabled: Boolean(sceneId && revisionId),
  })
}

export function useCarriers(enabled = true) {
  return useQuery({
    queryKey: queryKeys.carriers,
    queryFn: simApi.carriers,
    enabled,
  })
}

export function useRecipes(enabled = true) {
  return useQuery({
    queryKey: queryKeys.recipes,
    queryFn: jobsApi.listRecipes,
    enabled,
  })
}

export function useWorkers(enabled = true) {
  return useQuery({
    queryKey: queryKeys.workers,
    queryFn: jobsApi.listWorkers,
    enabled,
    refetchInterval: enabled ? 10000 : false,
  })
}

export function useEvaluationReports(sceneId?: string, enabled = true) {
  return useQuery({
    queryKey: queryKeys.reports(sceneId),
    queryFn: () => benchmarksApi.listReports(sceneId),
    enabled,
  })
}

export function useApplicationScenarios(carrierMode?: string, domain?: string) {
  return useQuery({
    queryKey: queryKeys.applicationScenarios(carrierMode, domain),
    queryFn: () =>
      applicationsApi.listScenarios({
        carrier_mode: carrierMode || undefined,
        domain: domain || undefined,
      }),
  })
}

export function useApplicationPapers(category?: string, carrierTag?: string, keyword?: string) {
  return useQuery({
    queryKey: queryKeys.applicationPapers(category, carrierTag, keyword),
    queryFn: () =>
      applicationsApi.listPapers({
        category: category || undefined,
        carrier_tag: carrierTag || undefined,
        keyword: keyword?.trim() || undefined,
      }),
  })
}

export function useApplicationRoadmap() {
  return useQuery({
    queryKey: queryKeys.applicationRoadmap,
    queryFn: applicationsApi.roadmap,
  })
}

export function useApplicationPlans(status?: string, enabled = true) {
  return useQuery({
    queryKey: queryKeys.applicationPlans(status),
    queryFn: () => applicationsApi.listPlans({ status: status || undefined }),
    enabled,
  })
}

export function useInvalidateScene(sceneId: string | null) {
  const qc = useQueryClient()
  return () => {
    void qc.invalidateQueries({ queryKey: ['scenes'] })
    void qc.invalidateQueries({ queryKey: ['showcase'] })
    if (sceneId) {
      void qc.invalidateQueries({ queryKey: queryKeys.assets(sceneId) })
      void qc.invalidateQueries({ queryKey: queryKeys.revisions(sceneId) })
      void qc.invalidateQueries({ queryKey: queryKeys.jobs(sceneId) })
      void qc.invalidateQueries({ queryKey: queryKeys.videos(sceneId) })
    }
  }
}

export function useAuthMutations() {
  const qc = useQueryClient()
  const invalidateAuth = () => {
    void qc.invalidateQueries({ queryKey: queryKeys.me })
    void qc.invalidateQueries({ queryKey: ['scenes'] })
    void qc.invalidateQueries({ queryKey: ['showcase'] })
    void qc.invalidateQueries({ queryKey: ['applications', 'plans'] })
  }

  return {
    login: useMutation({ mutationFn: authApi.login, onSuccess: invalidateAuth }),
    register: useMutation({ mutationFn: authApi.register, onSuccess: invalidateAuth }),
    demoLogin: useMutation({ mutationFn: authApi.demoLogin, onSuccess: invalidateAuth }),
    logout: useMutation({
      mutationFn: authApi.logout,
      onSuccess: () => {
        qc.setQueryData(queryKeys.me, null)
        void qc.invalidateQueries({ queryKey: queryKeys.me })
        void qc.invalidateQueries({ queryKey: ['showcase'] })
      },
    }),
  }
}
