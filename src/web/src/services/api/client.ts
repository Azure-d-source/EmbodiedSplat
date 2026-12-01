export interface PaginationMeta {
  page: number
  page_size: number
  total: number
  has_more: boolean
}

export interface ResponseMeta {
  timestamp: string
  pagination?: PaginationMeta | null
  details?: Record<string, unknown> | null
  fields?: string[] | null
}

export interface ApiEnvelope<T> {
  code: string
  message: string
  data: T | null
  meta: ResponseMeta
  request_id: string
}

export class ApiClientError extends Error {
  readonly code: string
  readonly status: number
  readonly requestId: string
  readonly details?: Record<string, unknown> | null
  readonly fields?: string[] | null

  constructor(
    message: string,
    opts: {
      code: string
      status: number
      requestId: string
      details?: Record<string, unknown> | null
      fields?: string[] | null
    },
  ) {
    super(message)
    this.name = 'ApiClientError'
    this.code = codeFrom(opts.code)
    this.status = opts.status
    this.requestId = opts.requestId
    this.details = opts.details
    this.fields = opts.fields
  }
}

function codeFrom(raw: string | undefined): string {
  return raw && raw.trim() ? raw : 'SYS_INTERNAL_ERROR'
}

export interface RequestResult<T> {
  data: T
  meta: ResponseMeta
  requestId: string
  message: string
}

export async function apiRequest<T>(
  path: string,
  init: RequestInit = {},
): Promise<RequestResult<T>> {
  const headers = new Headers(init.headers)
  if (!headers.has('Accept')) headers.set('Accept', 'application/json')
  if (init.body && typeof init.body === 'string' && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json')
  }

  const response = await fetch(path, {
    ...init,
    headers,
    credentials: 'include',
  })

  const text = await response.text()
  let parsed: ApiEnvelope<T> | null = null
  try {
    parsed = text ? (JSON.parse(text) as ApiEnvelope<T>) : null
  } catch {
    parsed = null
  }

  const fallbackReqId = response.headers.get('X-Request-ID') ?? 'req_unknown'

  if (response.ok && !parsed) {
    throw new ApiClientError('接口返回了无效的数据，请检查前后端服务版本。', {
      code: 'API_INVALID_RESPONSE',
      status: response.status,
      requestId: fallbackReqId,
    })
  }

  if (!response.ok || !parsed || parsed.code !== 'OK') {
    const isProxyOffline = !parsed && response.status >= 500
    throw new ApiClientError(
      parsed?.message ||
        (isProxyOffline
          ? '后端 API 服务未启动或不可达（请运行 scripts/start-local.ps1 启动 8000 端口后端）'
          : `请求失败 (${response.status})`),
      {
        code: parsed?.code || (isProxyOffline ? 'API_OFFLINE' : `HTTP_${response.status}`),
        status: response.status,
        requestId: parsed?.request_id || fallbackReqId,
        details: parsed?.meta?.details ?? null,
        fields: parsed?.meta?.fields ?? null,
      },
    )
  }

  return {
    data: parsed.data as T,
    meta: parsed.meta,
    requestId: parsed.request_id || fallbackReqId,
    message: parsed.message,
  }
}

export function formatApiError(error: unknown): string {
  if (error instanceof ApiClientError) {
    return `${error.message} [${error.code}]`
  }
  if (error instanceof Error) return error.message
  return '发生未知网络或服务错误'
}

/* --- Domain DTO Types aligned with /api/v1 OpenAPI contracts --- */

export interface AuthUser {
  user_id: string
  email: string
  display_name: string
  team_id: string
  team_slug: string
  team_name: string
  role: 'member' | 'admin' | string
}

export interface AuthSession {
  user: AuthUser
  expires_at: string
}

export interface ReadinessData {
  status: string
  version: string
  profile: string
  checks: {
    database: string
    database_dialect: string
    storage: string
    engines_registered: number
  }
  registered_engines: string[]
}

export interface ShowcaseItem {
  showcase_id: string
  scene_id: string
  creator_id: string
  creator_name: string
  can_delete: boolean
  title: string
  description: string
  source_kind: string
  category: string
  summary: string
  preview_glb_url: string | null
  preview_sog_url: string | null
  metrics_summary: Record<string, unknown>
  sort_order: number
  updated_at: string
}

export interface PublicBenchmarkItem {
  benchmark_id: string
  scene_name: string
  method_name: string
  recipe_version: string
  carrier_type: string
  psnr_mean: number
  ssim_mean: number
  edge_mae_mean: number
  notes: string
  created_at: string
}

export interface SceneItem {
  scene_id: string
  team_id: string
  creator_id: string
  title: string
  description: string
  source_kind: string
  visibility: string
  status: 'active' | 'archived' | string
  cover_asset_id: string | null
  archived_at: string | null
  created_at: string
}

export interface AssetItem {
  asset_id: string
  scene_id: string
  uploader_id: string
  capture_id: string
  filename: string
  origin_kind: 'public_dataset' | 'user_photo' | 'video_frame' | 'sim_arm' | 'sim_rover' | string
  layout_key: string | null
  view_label: string
  sha256: string
  media_type: string
  size_bytes: number
  width: number
  height: number
  sim_pose: Record<string, unknown> | null
  file_url: string
  in_revision: boolean
  created_at: string
}

export interface AssetUploadRecord {
  upload_id: string
  asset_id: string
  uploader_id: string
  uploader_email: string
  capture_id: string
  view_label: string
  source_video_id: string | null
  created_at: string
}

export interface VideoCandidate {
  candidate_id: string
  frame_index: number
  filename: string
  sha256: string
  width: number
  height: number
  size_bytes: number
  imported_asset_id: string | null
}

export interface VideoImport {
  video_id: string
  scene_id: string
  filename: string
  sha256: string
  size_bytes: number
  start_seconds: number
  duration_seconds: number | null
  fps: number
  max_frames: number
  ffmpeg_version: string
  created_at: string
  candidates: VideoCandidate[]
}

export interface RevisionItem {
  revision_id: string
  scene_id: string
  creator_id: string
  version: number
  layout_key: string | null
  manifest_sha256: string
  asset_ids: string[]
  created_at: string
}

export interface CarrierInfo {
  carrier_id: 'arm' | 'rover' | string
  display_name: string
  description: string
  pure_vision_only: boolean
  supports_grasping: boolean
  supported_model_formats: string[]
  default_model_ref: string
  postures: Array<{ name: string; height_m: number; radius_m: number }>
  candidate_count: number
  sample_candidates: Array<Record<string, unknown>>
}

export interface NBVStep {
  step: number
  chosen_pose: {
    pose_id: string
    carrier: string
    azimuth_deg: number
    height_m: number
    radius_m: number
    posture: string
    joints: number[]
  }
  action: string
  step_motion_cost: number
  cumulative_motion_cost: number
  sfm_overlap_ratio: number
  surface_recall: number
  badge_recall: number
  top_recall: number
  observed_voxels: number
}

export interface NBVPlanData {
  schema_version: number
  carrier: string
  total_budget: number
  voxel_m: number
  gt_surface_voxels: number
  gt_badge_voxels: number
  gt_top_voxels: number
  final_surface_recall: number
  final_badge_recall: number
  final_top_recall: number
  total_motion_cost: number
  selected_poses: NBVStep['chosen_pose'][]
  steps: NBVStep[]
}

export interface RecipeItem {
  recipe_id: string
  job_kind: string
  name: string
  version: string
  engine_key: string
  min_vram_gb: number
  default_params: Record<string, unknown>
  description: string
  is_active: boolean
  created_at: string
}

export interface WorkerNodeItem {
  worker_id: string
  name: string
  hardware_profile: string
  vram_gb: number
  has_gpu: boolean
  is_mock: boolean
  supported_engines: string[]
  status: string
  last_heartbeat_at: string
  created_at: string
}

export interface ArtifactItem {
  artifact_id: string
  job_id: string
  scene_id: string
  kind: string
  filename: string
  media_type: string
  sha256: string
  size_bytes: number
  download_url: string
  created_at: string
}

export interface JobRunItem {
  job_id: string
  scene_id: string
  revision_id: string | null
  recipe_id: string
  worker_id: string | null
  submitter_id: string
  job_kind: string
  run_number: number
  status: 'queued' | 'running' | 'succeeded' | 'failed' | 'cancelled' | string
  progress_pct: number
  progress_stage: string
  params_snapshot: Record<string, unknown>
  metrics: Record<string, unknown>
  error_code: string | null
  error_message: string | null
  retry_count: number
  lease_expires_at: string | null
  started_at: string | null
  finished_at: string | null
  created_at: string
  artifacts: ArtifactItem[]
}

export interface RevisionResultsData {
  revision_id: string
  scene_id: string
  by_kind: Record<
    string,
    {
      latest_succeeded: JobRunItem | null
      succeeded_runs: JobRunItem[]
    }
  >
}

export interface EvaluationReportItem {
  eval_id: string
  job_id: string
  scene_id: string
  baseline_job_id: string | null
  method_name: string
  recipe_version: string
  carrier_type: string
  psnr_mean: number
  ssim_mean: number
  edge_mae_mean: number
  holdout_count: number
  per_view_metrics: Array<Record<string, unknown>>
  is_public: boolean
  created_at: string
}

export interface BenchmarkComparisonRow {
  job_id: string
  scene_id: string
  method_name: string
  recipe_version: string
  carrier_type: string
  psnr_mean: number
  ssim_mean: number
  edge_mae_mean: number
  delta_psnr: number
  delta_ssim: number
  delta_edge_mae: number
  is_baseline: boolean
  holdout_count: number
}

export interface BenchmarkComparisonData {
  baseline_job_id: string
  rows: BenchmarkComparisonRow[]
  per_view_comparison: Array<Record<string, unknown>>
}

export type CarrierMode = 'rover_physical' | 'arm_virtual' | 'hybrid_coop'
export type HardwareTier = 'edu_budget' | 'standard_rover' | 'pro_panoramic' | 'virtual_sim_only'
export type ComputeMode = 'local_4060' | 'cloud_h200'
export type PlanStatus = 'draft' | 'validated' | 'field_ready' | 'deployed' | 'archived'

export interface BomItem {
  component: string
  spec: string
  quantity: number
  unit_cost_cny: number
  category: string
  note: string
}

export interface WorkflowStepItem {
  step: number
  title: string
  detail: string
  output_artifact: string
}

export interface ScenarioMetricItem {
  label: string
  value: string
  evidence_source: string
}

export interface ApplicationScenario {
  scenario_id: string
  code: string
  title: string
  subtitle: string
  domain: string
  domain_label: string
  competition_track: string
  carrier_mode: CarrierMode
  carrier_label: string
  feasibility_badge: string
  physical_ready: boolean
  summary: string
  pain_points: string[]
  solution_highlights: string[]
  hardware_cost_cny: number
  traditional_cost_cny: number
  cost_reduction_pct: number
  recommended_views: number
  recommended_area_sqm: number
  recommended_tier: HardwareTier
  recommended_compute: ComputeMode
  bom_items: BomItem[]
  workflow_steps: WorkflowStepItem[]
  verified_metrics: ScenarioMetricItem[]
  related_paper_ids: string[]
  preview_sog_url: string | null
  preview_glb_url: string | null
  preview_source_images?: string[]
  source_dataset_name?: string
  source_dataset_paper?: string
  source_dataset_url?: string | null
  reconstruction_summary?: string
  studio_preset: string
  studio_carrier: 'rover' | 'arm'
}

export interface ApplicationScenarioList {
  items: ApplicationScenario[]
  domains: Array<{ id: string; label: string }>
  total_physical_ready: number
  total_virtual_sim: number
}

export interface AcademicPaper {
  paper_id: string
  short_name: string
  title: string
  authors: string
  venue: string
  year: number
  arxiv_id: string
  paper_url: string
  pdf_url?: string | null
  code_url?: string | null
  pipeline_stage?: string
  citation_gb?: string
  category: 'rover_slam' | 'core_3dgs' | 'arm_extension'
  category_label: string
  carrier_tags: string[]
  domain_tags: string[]
  core_method: string
  practical_value: string
  platform_alignment: string
  key_metric: string
}

export interface TeamAchievement {
  achievement_id: string
  badge: string
  title: string
  metric_highlight: string
  summary: string
  evidence_tag: string
}

export interface RoadmapMilestone {
  milestone_id: string
  phase: string
  title: string
  status: 'completed' | 'in_progress' | 'planned'
  status_label: string
  progress_pct: number
  target_window: string
  category: 'hardware' | 'round2_training' | 'cloud_deploy' | 'domain_ops'
  category_label: string
  summary: string
  deliverables: string[]
  workload_note: string
}

export interface ApplicationRoadmap {
  repo_url: string
  achievements: TeamAchievement[]
  milestones: RoadmapMilestone[]
}

export interface DeploymentEstimateRequest {
  scenario_id: string
  carrier_mode: CarrierMode
  hardware_tier: HardwareTier
  compute_mode: ComputeMode
  area_sqm: number
  target_views: number
  has_panoramic_camera: boolean
}

export interface DeploymentEstimate {
  scenario_id: string
  scenario_title: string
  carrier_mode: CarrierMode
  hardware_tier: HardwareTier
  compute_mode: ComputeMode
  hardware_cost_cny: number
  traditional_baseline_cny: number
  savings_cny: number
  savings_pct: number
  capture_minutes: number
  da3_seconds: number
  recon_minutes: number
  total_turnaround_minutes: number
  estimated_sog_mb: number
  first_frame_load_sec_10mbps: number
  recommended_nbv_budget: number
  sfm_overlap_window: string
  expected_psnr_db: number
  expected_ssim: number
  expected_coverage_pct: number
  feasibility_level: 'ready_now' | 'sim_first' | 'cloud_recommended'
  feasibility_label: string
  recommendations: string[]
  warnings: string[]
  cost_comparison: Array<{ label: string; cost_cny: number; kind: 'ours' | 'baseline' }>
}

export interface ApplicationPlan {
  plan_id: string
  team_id: string
  creator_id: string
  scenario_id: string
  scenario_title: string
  title: string
  carrier_mode: CarrierMode
  hardware_tier: HardwareTier
  compute_mode: ComputeMode
  area_sqm: number
  target_views: number
  has_panoramic_camera: boolean
  status: PlanStatus
  notes: string
  estimate: Record<string, unknown>
  launched_scene_id: string | null
  created_at: string
  updated_at: string
}

export interface LaunchPlanSceneResult {
  plan: ApplicationPlan
  scene_id: string
  scene_title: string
  recommended_carrier: 'rover' | 'arm'
  studio_url: string
}

/* --- Typed Endpoint Facades --- */

export const healthApi = {
  ready: () => apiRequest<ReadinessData>('/api/v1/health/ready').then((r) => r.data),
}

export const authApi = {
  me: () => apiRequest<AuthUser>('/api/v1/auth/me').then((r) => r.data),
  session: () =>
    apiRequest<{ authenticated: boolean; user: AuthUser | null }>('/api/v1/auth/session').then(
      (r) => r.data.user,
    ),
  login: (body: { email: string; password: string }) =>
    apiRequest<AuthSession>('/api/v1/auth/login', {
      method: 'POST',
      body: JSON.stringify(body),
    }).then((r) => r.data),
  register: (body: {
    email: string
    password: string
    display_name: string
    team_name?: string
  }) =>
    apiRequest<AuthSession>('/api/v1/auth/register', {
      method: 'POST',
      body: JSON.stringify(body),
    }).then((r) => r.data),
  demoLogin: () =>
    apiRequest<AuthSession>('/api/v1/auth/demo-login', { method: 'POST' }).then((r) => r.data),
  logout: () =>
    apiRequest<{ logged_out: boolean }>('/api/v1/auth/logout', { method: 'POST' }).then(
      (r) => r.data,
    ),
}

export const showcaseApi = {
  listScenes: (params?: { page?: number; page_size?: number; category?: string }) => {
    const qs = new URLSearchParams()
    if (params?.page) qs.set('page', String(params.page))
    if (params?.page_size) qs.set('page_size', String(params.page_size))
    if (params?.category) qs.set('category', params.category)
    const suffix = qs.toString() ? `?${qs.toString()}` : ''
    return apiRequest<{ items: ShowcaseItem[] }>(`/api/v1/showcase/scenes${suffix}`)
  },
  listBenchmarks: () =>
    apiRequest<{ items: PublicBenchmarkItem[] }>('/api/v1/showcase/benchmarks').then(
      (r) => r.data.items,
    ),
  publish: (body: {
    scene_id: string
    category: string
    summary: string
    preview_glb_url?: string | null
    preview_sog_url?: string | null
    metrics_summary?: Record<string, unknown>
    sort_order?: number
  }) =>
    apiRequest<ShowcaseItem>('/api/v1/showcase/publish', {
      method: 'POST',
      body: JSON.stringify(body),
    }).then((r) => r.data),
  unpublish: (sceneId: string) =>
    apiRequest<{ scene_id: string; visibility: string }>(
      `/api/v1/showcase/unpublish/${sceneId}`,
      { method: 'POST' },
    ).then((r) => r.data),
  deleteScene: (showcaseId: string) =>
    apiRequest<{ showcase_id: string; scene_id: string; visibility: string }>(
      `/api/v1/showcase/scenes/${showcaseId}`,
      { method: 'DELETE' },
    ).then((r) => r.data),
}

export const scenesApi = {
  list: (status: 'all' | 'active' | 'archived' = 'all') =>
    apiRequest<{ items: SceneItem[] }>(`/api/v1/scenes?status=${status}&page_size=100`).then(
      (r) => r.data.items,
    ),
  create: (body: { title: string; description?: string; source_kind: string }) =>
    apiRequest<SceneItem>('/api/v1/scenes', {
      method: 'POST',
      body: JSON.stringify(body),
    }).then((r) => r.data),
  update: (sceneId: string, body: { title: string; description?: string }) =>
    apiRequest<SceneItem>(`/api/v1/scenes/${sceneId}`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    }).then((r) => r.data),
  archive: (sceneId: string) =>
    apiRequest<SceneItem>(`/api/v1/scenes/${sceneId}/archive`, { method: 'POST' }).then(
      (r) => r.data,
    ),
  restore: (sceneId: string) =>
    apiRequest<SceneItem>(`/api/v1/scenes/${sceneId}/restore`, { method: 'POST' }).then(
      (r) => r.data,
    ),
  importPublic: (showcaseId: string) =>
    apiRequest<SceneItem>(`/api/v1/scenes/import-public/${showcaseId}`, {
      method: 'POST',
    }).then((r) => r.data),
  listAssets: (sceneId: string) =>
    apiRequest<{ items: AssetItem[] }>(`/api/v1/scenes/${sceneId}/assets`).then(
      (r) => r.data.items,
    ),
  uploadAsset: (sceneId: string, form: FormData) =>
    apiRequest<AssetItem>(`/api/v1/scenes/${sceneId}/assets`, {
      method: 'POST',
      body: form,
    }).then((r) => r.data),
  assetUploads: (sceneId: string, assetId: string) =>
    apiRequest<{ items: AssetUploadRecord[] }>(
      `/api/v1/scenes/${sceneId}/assets/${assetId}/uploads`,
    ).then((r) => r.data.items),
  withdrawAsset: (sceneId: string, assetId: string, force = false) =>
    apiRequest<{ withdrawn: boolean }>(
      `/api/v1/scenes/${sceneId}/assets/${assetId}${force ? '?force=true' : ''}`,
      {
        method: 'DELETE',
      },
    ).then((r) => r.data),
  replaceAsset: (sceneId: string, assetId: string, form: FormData) =>
    apiRequest<AssetItem>(`/api/v1/scenes/${sceneId}/assets/${assetId}/replace`, {
      method: 'PUT',
      body: form,
    }).then((r) => r.data),
  listVideos: (sceneId: string) =>
    apiRequest<{ items: VideoImport[] }>(`/api/v1/scenes/${sceneId}/videos`).then(
      (r) => r.data.items,
    ),
  uploadVideo: (
    sceneId: string,
    file: File,
    params: { start_seconds: number; duration_seconds?: number; fps: number; max_frames: number },
  ) => {
    const qs = new URLSearchParams({
      filename: file.name,
      start_seconds: String(params.start_seconds),
      fps: String(params.fps),
      max_frames: String(params.max_frames),
    })
    if (params.duration_seconds !== undefined && params.duration_seconds > 0) {
      qs.set('duration_seconds', String(params.duration_seconds))
    }
    return apiRequest<VideoImport>(`/api/v1/scenes/${sceneId}/videos?${qs.toString()}`, {
      method: 'POST',
      headers: { 'Content-Type': 'video/mp4' },
      body: file,
    }).then((r) => r.data)
  },
  importVideoCandidates: (
    sceneId: string,
    videoId: string,
    body: { candidate_ids: string[]; layout_key?: string; view_label_prefix?: string },
  ) =>
    apiRequest<{ items: AssetItem[] }>(`/api/v1/scenes/${sceneId}/videos/${videoId}/import`, {
      method: 'POST',
      body: JSON.stringify(body),
    }).then((r) => r.data.items),
  listRevisions: (sceneId: string) =>
    apiRequest<{ items: RevisionItem[] }>(`/api/v1/scenes/${sceneId}/revisions`).then(
      (r) => r.data.items,
    ),
  createRevision: (sceneId: string, assetIds: string[]) =>
    apiRequest<RevisionItem>(`/api/v1/scenes/${sceneId}/revisions`, {
      method: 'POST',
      body: JSON.stringify({ asset_ids: assetIds }),
    }).then((r) => r.data),
}

export const simApi = {
  carriers: () =>
    apiRequest<{ items: CarrierInfo[] }>('/api/v1/sim/carriers').then((r) => r.data.items),
  planNbv: (body: {
    carrier: 'arm' | 'rover'
    total_budget: number
    seed_pose_ids?: string[]
    plan_stride?: number
  }) =>
    apiRequest<NBVPlanData>('/api/v1/sim/nbv/plan', {
      method: 'POST',
      body: JSON.stringify(body),
    }).then((r) => r.data),
}

export const jobsApi = {
  listRecipes: () =>
    apiRequest<{ items: RecipeItem[] }>('/api/v1/recipes').then((r) => r.data.items),
  createRecipe: (body: {
    recipe_id: string
    job_kind: string
    name: string
    version: string
    engine_key: string
    min_vram_gb: number
    default_params: Record<string, unknown>
    description: string
  }) =>
    apiRequest<RecipeItem>('/api/v1/recipes', {
      method: 'POST',
      body: JSON.stringify(body),
    }).then((r) => r.data),
  listWorkers: () =>
    apiRequest<{ items: WorkerNodeItem[] }>('/api/v1/workers').then((r) => r.data.items),
  listSceneJobs: (sceneId: string) =>
    apiRequest<{ items: JobRunItem[] }>(`/api/v1/scenes/${sceneId}/jobs`).then(
      (r) => r.data.items,
    ),
  revisionResults: (sceneId: string, revisionId: string) =>
    apiRequest<RevisionResultsData>(
      `/api/v1/scenes/${sceneId}/revisions/${revisionId}/results`,
    ).then((r) => r.data),
  submit: (body: {
    scene_id: string
    revision_id: string
    recipe_id: string
    params_override?: Record<string, unknown>
  }) =>
    apiRequest<JobRunItem>('/api/v1/jobs', {
      method: 'POST',
      body: JSON.stringify(body),
    }).then((r) => r.data),
  rerun: (jobId: string, idempotencyKey?: string, paramsOverride?: Record<string, unknown>) =>
    apiRequest<JobRunItem>(`/api/v1/jobs/${jobId}/rerun`, {
      method: 'POST',
      headers: idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : undefined,
      body: JSON.stringify(paramsOverride ? { params_override: paramsOverride } : {}),
    }).then((r) => r.data),
  cancel: (jobId: string) =>
    apiRequest<JobRunItem>(`/api/v1/jobs/${jobId}/cancel`, { method: 'POST' }).then(
      (r) => r.data,
    ),
  remove: (jobId: string) =>
    apiRequest<{ deleted: boolean; job_id: string }>(`/api/v1/jobs/${jobId}`, {
      method: 'DELETE',
    }).then((r) => r.data),
  importPrebuilt: (sceneId: string, form: FormData) =>
    apiRequest<{ job: JobRunItem; evaluation_created: boolean; eval_id: string | null }>(
      `/api/v1/scenes/${sceneId}/imports/prebuilt`,
      { method: 'POST', body: form },
    ).then((r) => r.data),
}

export const benchmarksApi = {
  listReports: (sceneId?: string) => {
    const suffix = sceneId ? `?scene_id=${encodeURIComponent(sceneId)}` : ''
    return apiRequest<{ items: EvaluationReportItem[] }>(
      `/api/v1/benchmarks/reports${suffix}`,
    ).then((r) => r.data.items)
  },
  compare: (body: { job_ids: string[]; baseline_job_id?: string }) =>
    apiRequest<BenchmarkComparisonData>('/api/v1/benchmarks/compare', {
      method: 'POST',
      body: JSON.stringify(body),
    }).then((r) => r.data),
  exportTable: async (
    body: { job_ids: string[]; baseline_job_id?: string },
    format: 'markdown' | 'csv' | 'json',
  ): Promise<string> => {
    const resp = await fetch(`/api/v1/benchmarks/export?format=${format}`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })
    if (!resp.ok) throw new Error(`导出失败 (${resp.status})`)
    const text = await resp.text()
    if (format === 'markdown') {
      const parsed = JSON.parse(text) as { markdown: string }
      return parsed.markdown
    }
    return text
  },
}

export const applicationsApi = {
  listScenarios: (params?: { carrier_mode?: string; domain?: string }) => {
    const qs = new URLSearchParams()
    if (params?.carrier_mode) qs.set('carrier_mode', params.carrier_mode)
    if (params?.domain) qs.set('domain', params.domain)
    const suffix = qs.toString() ? `?${qs.toString()}` : ''
    return apiRequest<ApplicationScenarioList>(`/api/v1/applications/scenarios${suffix}`).then(
      (r) => r.data,
    )
  },
  getScenario: (scenarioId: string) =>
    apiRequest<ApplicationScenario>(`/api/v1/applications/scenarios/${scenarioId}`).then(
      (r) => r.data,
    ),
  listPapers: (params?: { category?: string; carrier_tag?: string; domain?: string; keyword?: string }) => {
    const qs = new URLSearchParams()
    if (params?.category) qs.set('category', params.category)
    if (params?.carrier_tag) qs.set('carrier_tag', params.carrier_tag)
    if (params?.domain) qs.set('domain', params.domain)
    if (params?.keyword) qs.set('keyword', params.keyword)
    const suffix = qs.toString() ? `?${qs.toString()}` : ''
    return apiRequest<{ items: AcademicPaper[]; total: number; categories: Array<{ id: string; label: string }> }>(
      `/api/v1/applications/papers${suffix}`,
    ).then((r) => r.data)
  },
  roadmap: () =>
    apiRequest<ApplicationRoadmap>('/api/v1/applications/roadmap').then((r) => r.data),
  estimate: (body: DeploymentEstimateRequest) =>
    apiRequest<DeploymentEstimate>('/api/v1/applications/estimate', {
      method: 'POST',
      body: JSON.stringify(body),
    }).then((r) => r.data),
  listPlans: (params?: { status?: string; scenario_id?: string }) => {
    const qs = new URLSearchParams()
    if (params?.status) qs.set('status', params.status)
    if (params?.scenario_id) qs.set('scenario_id', params.scenario_id)
    const suffix = qs.toString() ? `?${qs.toString()}` : ''
    return apiRequest<{ items: ApplicationPlan[] }>(`/api/v1/applications/plans${suffix}`).then(
      (r) => r.data.items,
    )
  },
  createPlan: (body: DeploymentEstimateRequest & { title: string; notes?: string }) =>
    apiRequest<ApplicationPlan>('/api/v1/applications/plans', {
      method: 'POST',
      body: JSON.stringify(body),
    }).then((r) => r.data),
  updatePlanStatus: (planId: string, body: { status: PlanStatus; notes?: string }) =>
    apiRequest<ApplicationPlan>(`/api/v1/applications/plans/${planId}/status`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    }).then((r) => r.data),
  deletePlan: (planId: string) =>
    apiRequest<{ deleted: boolean }>(`/api/v1/applications/plans/${planId}`, {
      method: 'DELETE',
    }).then((r) => r.data),
  launchScene: (planId: string) =>
    apiRequest<LaunchPlanSceneResult>(`/api/v1/applications/plans/${planId}/launch-scene`, {
      method: 'POST',
    }).then((r) => r.data),
}
