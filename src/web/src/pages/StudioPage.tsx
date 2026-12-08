import { useCallback, useEffect, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import {
  Archive,
  ArchiveRestore,
  Box,
  Camera,
  Check,
  CheckSquare,
  ChevronDown,
  ChevronUp,
  Crosshair,
  Eye,
  EyeOff,
  Film,
  FolderPlus,
  Globe,
  Grid3X3,
  Keyboard,
  Lock,
  Maximize2,
  Minimize2,
  PanelLeftClose,
  PanelLeftOpen,
  PanelRightClose,
  PanelRightOpen,
  PictureInPicture2,
  RefreshCw,
  RotateCcw,
  Route,
  Ruler,
  Scan,
  Server,
  Sparkles,
  SunMedium,
  Trash2,
  Upload,
  Video,
  X,
} from 'lucide-react'
import { toast } from 'sonner'
import { ViewerStage } from '../engine3d/ViewerStage'
import { RoverCaptureStage } from '../features/studio/RoverCaptureStage'
import type {
  RulerMeasurement,
  SimLiveTelemetry,
  SpecimenLoadStatus,
  VirtualCameraHandle,
  VoxelCoverageReport,
} from '../engine3d/VirtualCameraCanvas'
import { R7_POINT_CLOUD_URL, R7_SPLAT_URL } from '../features/showcase/media'
import { GuidedWorkflowPanel, elevationForStep, postureForStep } from '../features/studio/GuidedWorkflowPanel'
import { ModelRegistryDrawer } from '../features/studio/ModelRegistryDrawer'
import { SpatialLabLeftPanel } from '../features/studio/SpatialLabLeftPanel'
import { SpatialMissionStage } from '../features/studio/SpatialMissionStage'
import { formatApiError, jobsApi, scenesApi, showcaseApi, simApi } from '../services/api/client'
import type { ArtifactItem, AssetItem, JobRunItem } from '../services/api/client'
import {
  useCurrentUser,
  useInvalidateScene,
  useSceneAssets,
  useSceneJobs,
  useSceneRevisions,
  useScenes,
} from '../services/api/hooks'
import { SourceBadge } from '../shared/ui/SourceBadge'
import {
  useStudioStore,
  type PlatformTheme,
  type SimExhibitPreset,
  type SimLightingPreset,
} from '../stores/useStudioStore'
import '../styles/studio.css'

const THEME_OPTIONS: { id: PlatformTheme; label: string; dot: string }[] = [
  { id: 'obsidian', label: '曜夜', dot: '#0c1220' },
  { id: 'ceramic', label: '瓷白', dot: '#f2efe7' },
  { id: 'mist', label: '雾蓝', dot: '#d8e7f8' },
]

const LIGHTING_OPTIONS: { id: SimLightingPreset; label: string }[] = [
  { id: 'twilight', label: '暮光棚' },
  { id: 'porcelain', label: '瓷白棚' },
  { id: 'nordic', label: '雾蓝棚' },
  { id: 'gallery', label: '暖画廊' },
]

const EXHIBIT_OPTIONS: { id: SimExhibitPreset; label: string }[] = [
  { id: 'calibration', label: '光学标定仪' },
  { id: 'cad', label: '航空涡轮 CAD' },
  { id: 'r7', label: 'R7 样件' },
  { id: 'dl3dv', label: 'DL3DV 室内' },
  { id: 'self', label: '自建实拍' },
]

function parseAssetPose(asset: AssetItem) {
  const raw = asset.sim_pose
  if (!raw || typeof raw !== 'object') return null
  const az = Number(raw.azimuthDeg)
  const el = Number(raw.elevationDeg)
  const dist = Number(raw.distanceM)
  if (!Number.isFinite(az) || !Number.isFinite(el) || !Number.isFinite(dist)) return null
  return {
    azimuthDeg: az,
    elevationDeg: el,
    distanceM: dist,
    label: asset.view_label,
  }
}

function fovToFocalMm(fovDeg: number): number {
  return Math.round(12 / Math.tan(((fovDeg * Math.PI) / 180) / 2))
}

export function StudioPage() {
  const [searchParams] = useSearchParams()
  const cameraRef = useRef<VirtualCameraHandle | null>(null)
  const pipCanvasRef = useRef<HTMLCanvasElement | null>(null)
  const replaceFileInputRef = useRef<HTMLInputElement | null>(null)
  const replaceTargetRef = useRef<AssetItem | null>(null)

  const { data: user } = useCurrentUser()
  const openAuth = useStudioStore((s) => s.openAuth)

  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'archived'>('all')
  const { data: scenes = [], isLoading: loadingScenes } = useScenes(statusFilter, Boolean(user))

  const activeSceneId = useStudioStore((s) => s.activeSceneId)
  const setActiveSceneId = useStudioStore((s) => s.setActiveSceneId)
  const setActiveRevisionId = useStudioStore((s) => s.setActiveRevisionId)
  const viewportMode = useStudioStore((s) => s.viewportMode)
  const [roverCaptureOpen, setRoverCaptureOpen] = useState(false)
  const setViewportMode = useStudioStore((s) => s.setViewportMode)
  const selectedAssetIds = useStudioStore((s) => s.selectedAssetIds)
  const toggleAssetSelection = useStudioStore((s) => s.toggleAssetSelection)
  const setSelectedAssetIds = useStudioStore((s) => s.setSelectedAssetIds)
  const carrier = useStudioStore((s) => s.carrier)
  const simPose = useStudioStore((s) => s.simPose)
  const updateSimPose = useStudioStore((s) => s.updateSimPose)
  const nbvPlan = useStudioStore((s) => s.nbvPlan)
  const setNbvPlan = useStudioStore((s) => s.setNbvPlan)
  const activeNbvStepIndex = useStudioStore((s) => s.activeNbvStepIndex)
  const setActiveNbvStepIndex = useStudioStore((s) => s.setActiveNbvStepIndex)
  const customRobotGlbUrl = useStudioStore((s) => s.customRobotGlbUrl)
  const selectedRunByKind = useStudioStore((s) => s.selectedRunByKind)
  const setSelectedRunForKind = useStudioStore((s) => s.setSelectedRunForKind)

  const studioTheme = useStudioStore((s) => s.studioTheme)
  const setStudioTheme = useStudioStore((s) => s.setStudioTheme)
  const simExhibitPreset = useStudioStore((s) => s.simExhibitPreset)
  const setSimExhibitPreset = useStudioStore((s) => s.setSimExhibitPreset)
  const simLightingPreset = useStudioStore((s) => s.simLightingPreset)
  const setSimLightingPreset = useStudioStore((s) => s.setSimLightingPreset)
  const simCameraView = useStudioStore((s) => s.simCameraView)
  const setSimCameraView = useStudioStore((s) => s.setSimCameraView)
  const pipVisible = useStudioStore((s) => s.pipVisible)
  const setPipVisible = useStudioStore((s) => s.setPipVisible)
  const showGrid = useStudioStore((s) => s.showGrid)
  const setShowGrid = useStudioStore((s) => s.setShowGrid)
  const showFrustum = useStudioStore((s) => s.showFrustum)
  const setShowFrustum = useStudioStore((s) => s.setShowFrustum)
  const showTrajectory = useStudioStore((s) => s.showTrajectory)
  const setShowTrajectory = useStudioStore((s) => s.setShowTrajectory)
  const showVoxels = useStudioStore((s) => s.showVoxels)
  const setShowVoxels = useStudioStore((s) => s.setShowVoxels)
  const occlusionMode = useStudioStore((s) => s.occlusionMode)
  const cameraFov = useStudioStore((s) => s.cameraFov)
  const rulerActive = useStudioStore((s) => s.rulerActive)
  const setRulerActive = useStudioStore((s) => s.setRulerActive)
  const flythroughPlaying = useStudioStore((s) => s.flythroughPlaying)
  const setFlythroughPlaying = useStudioStore((s) => s.setFlythroughPlaying)
  const setWorkflowStep = useStudioStore((s) => s.setWorkflowStep)
  const setLeftLabTab = useStudioStore((s) => s.setLeftLabTab)
  const hoveredAssetPose = useStudioStore((s) => s.hoveredAssetPose)
  const setHoveredAssetPose = useStudioStore((s) => s.setHoveredAssetPose)
  const setCarrier = useStudioStore((s) => s.setCarrier)
  const [modelDrawerOpen, setModelDrawerOpen] = useState(() => searchParams.get('panel') === 'models')
  const [selectedRecipeOverride, setSelectedRecipeOverride] = useState<string | null>(null)

  // Apply deep-link parameters when launched from Applications Hub (/studio?scene=...&carrier=...&preset=...)
  useEffect(() => {
    const sceneParam = searchParams.get('scene')
    const carrierParam = searchParams.get('carrier')
    const presetParam = searchParams.get('preset')
    if (sceneParam) {
      setActiveSceneId(sceneParam)
    }
    if (carrierParam === 'arm' || carrierParam === 'rover') {
      setCarrier(carrierParam)
    }
    if (
      presetParam === 'calibration' ||
      presetParam === 'cad' ||
      presetParam === 'r7' ||
      presetParam === 'dl3dv' ||
      presetParam === 'self'
    ) {
      setSimExhibitPreset(presetParam)
    }
    if (searchParams.get('panel') === 'models') {
      setModelDrawerOpen(true)
    }
  }, [searchParams, setActiveSceneId, setCarrier, setSimExhibitPreset])

  // Prefer selecting a real photo reconstruction scene first, then simulation scene
  useEffect(() => {
    if (scenes.length === 0) return
    const valid = activeSceneId && scenes.some((s) => s.scene_id === activeSceneId)
    if (!valid) {
      const preferred =
        scenes.find((s) => s.source_kind === 'user_photo') ??
        scenes.find((s) => s.source_kind === 'sim_rover' || s.source_kind === 'sim_arm') ??
        scenes[0]
      setActiveSceneId(preferred.scene_id)
    }
  }, [activeSceneId, scenes, setActiveSceneId])

  const currentScene = scenes.find((s) => s.scene_id === activeSceneId) ?? scenes[0] ?? null
  const currentId = currentScene?.scene_id ?? null
  const invalidate = useInvalidateScene(currentId)

  const { data: assets = [] } = useSceneAssets(currentId)
  const { data: revisions = [] } = useSceneRevisions(currentId)
  const { data: jobs = [] } = useSceneJobs(currentId)

  const [newTitle, setNewTitle] = useState('')
  const [newSource, setNewSource] = useState('sim_rover')
  const [showCreate, setShowCreate] = useState(false)
  const [sceneMenuOpen, setSceneMenuOpen] = useState(false)
  const [leftOpen, setLeftOpen] = useState(true)
  const [rightOpen, setRightOpen] = useState(true)
  const [filmstripOpen, setFilmstripOpen] = useState(true)
  const [zenMode, setZenMode] = useState(false)
  const [studioMode, setStudioModeState] = useState<'classic' | 'max'>(() => {
    try {
      const fromUrl = searchParams.get('mode')
      if (fromUrl === 'max' || fromUrl === 'classic') return fromUrl
      return window.localStorage.getItem('studio.mode') === 'classic' ? 'classic' : 'max'
    } catch {
      return 'max'
    }
  })
  const setStudioMode = (mode: 'classic' | 'max') => {
    setStudioModeState(mode)
    try {
      window.localStorage.setItem('studio.mode', mode)
    } catch {
      /* storage unavailable: keep in-memory mode only */
    }
  }
  const [showShortcuts, setShowShortcuts] = useState(false)
  const [inspectAsset, setInspectAsset] = useState<AssetItem | null>(null)
  const [assetActionBusyId, setAssetActionBusyId] = useState<string | null>(null)
  const [batchDeleting, setBatchDeleting] = useState(false)
  const [shutterKey, setShutterKey] = useState(0)
  const [quickCapturing, setQuickCapturing] = useState(false)
  const [telemetry, setTelemetry] = useState<SimLiveTelemetry | null>(null)
  const [voxelReport, setVoxelReport] = useState<VoxelCoverageReport | null>(null)
  const [activeMeasurement, setActiveMeasurement] = useState<RulerMeasurement | null>(null)
  const [rulerHistory, setRulerHistory] = useState<RulerMeasurement[]>([])
  const [demoPreviewPcUrl, setDemoPreviewPcUrl] = useState<string | null>(null)
  const [demoPreviewSplatUrl, setDemoPreviewSplatUrl] = useState<string | null>(null)
  const [inspectedJobId, setInspectedJobId] = useState<string | null>(null)
  const [specimenStatus, setSpecimenStatus] = useState<SpecimenLoadStatus>({
    state: 'ready',
    preset: 'calibration',
  })
  const [autoPlanningNbv, setAutoPlanningNbv] = useState(false)

  const archived = currentScene?.status === 'archived'

  const handleSpecimenStatus = useCallback((st: SpecimenLoadStatus) => {
    setSpecimenStatus(st)
    if (st.state === 'error' && st.message) {
      toast.error(st.message)
    }
  }, [])

  const runQuickNbvPlan = useCallback(
    async (targetCarrier: 'arm' | 'rover', silent = false) => {
      setAutoPlanningNbv(true)
      try {
        const plan = await simApi.planNbv({
          carrier: targetCarrier,
          total_budget: 6,
          plan_stride: 4,
        })
        setNbvPlan(plan)
        if (!silent) {
          toast.success(
            `已规划 ${plan.steps.length} 站 NBV 轨迹（预期覆盖 ${(plan.final_surface_recall * 100).toFixed(1)}%）`,
          )
        }
      } catch (err) {
        if (!silent) toast.error(formatApiError(err))
      } finally {
        setAutoPlanningNbv(false)
      }
    },
    [setNbvPlan],
  )

  // Automatically keep NBV trajectory alive whenever showTrajectory is enabled (including after carrier switch!)
  useEffect(() => {
    if (!user || viewportMode !== 'sim' || !showTrajectory || nbvPlan || autoPlanningNbv) return
    void runQuickNbvPlan(carrier, true)
  }, [user, viewportMode, showTrajectory, nbvPlan, autoPlanningNbv, carrier, runQuickNbvPlan])

  const handleToggleTrajectory = useCallback(() => {
    if (!showTrajectory) {
      setShowTrajectory(true)
      if (!nbvPlan) void runQuickNbvPlan(carrier, false)
    } else if (!nbvPlan) {
      void runQuickNbvPlan(carrier, false)
    } else {
      setShowTrajectory(false)
    }
  }, [showTrajectory, nbvPlan, setShowTrajectory, runQuickNbvPlan, carrier])

  const triggerShutterFlash = useCallback(() => {
    setShutterKey((k) => k + 1)
  }, [])

  const handleRulerMeasurement = useCallback((m: RulerMeasurement | null) => {
    setActiveMeasurement(m)
    if (m) {
      setRulerHistory((prev) => [m, ...prev].slice(0, 12))
      toast.success(`空间激光测距完成：${m.distanceMm.toFixed(1)} mm (${(m.distanceMm / 10).toFixed(2)} cm)`)
    }
  }, [])

  const handleQuickShutter = useCallback(async () => {
    if (!currentId || archived || viewportMode !== 'sim' || quickCapturing) return
    setQuickCapturing(true)
    triggerShutterFlash()
    try {
      const blob = await cameraRef.current?.capturePng()
      if (!blob) throw new Error('虚拟相机画布尚未就绪')
      const carrierTag = carrier === 'arm' ? 'arm' : 'rover'
      const viewLabel = `${simPose.layoutKey}:${carrierTag}_${simPose.posture}_az${Math.round(simPose.azimuthDeg)}`
      const form = new FormData()
      form.append(
        'image',
        new File([blob], `${carrierTag}_az${Math.round(simPose.azimuthDeg)}.png`, { type: 'image/png' }),
      )
      form.append('view_label', viewLabel)
      form.append('origin_kind', carrier === 'arm' ? 'sim_arm' : 'sim_rover')
      form.append('layout_key', simPose.layoutKey)
      form.append('sim_pose_json', JSON.stringify({ carrier, exhibitPreset: simExhibitPreset, ...simPose }))
      await scenesApi.uploadAsset(currentId, form)
      invalidate()
      toast.success(`快门已捕获并入库：${viewLabel}`)
    } catch (err) {
      toast.error(formatApiError(err))
    } finally {
      setQuickCapturing(false)
    }
  }, [currentId, archived, viewportMode, quickCapturing, triggerShutterFlash, simPose, carrier, invalidate])

  const handleSelectNbvStep = useCallback(
    (idx: number) => {
      if (!nbvPlan || !nbvPlan.steps[idx]) return
      const st = nbvPlan.steps[idx]
      setActiveNbvStepIndex(idx)
      updateSimPose({
        azimuthDeg: st.chosen_pose.azimuth_deg,
        distanceM: st.chosen_pose.radius_m,
        elevationDeg: elevationForStep(st),
        posture: postureForStep(st),
      })
      toast.info(`已飞跃至 NBV 视点 #${st.step} (${Math.round(st.chosen_pose.azimuth_deg)}°)`)
    },
    [nbvPlan, setActiveNbvStepIndex, updateSimPose],
  )

  const handleFlyToBlindSpot = useCallback(
    (azDeg: number, elDeg: number) => {
      updateSimPose({
        azimuthDeg: azDeg,
        elevationDeg: elDeg,
        posture:
          carrier === 'rover'
            ? elDeg >= 24
              ? 'raised'
              : 'low'
            : elDeg >= 35
              ? 'overhead'
              : elDeg >= 20
                ? 'mid'
                : 'low',
      })
      toast.info(`载体已飞跃至盲区补拍位：AZ ${azDeg}° · EL ${elDeg}°`)
    },
    [carrier, updateSimPose],
  )

  // Global Studio Keyboard Shortcuts
  useEffect(() => {
    if (!user) return
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null
      const typing =
        target instanceof HTMLInputElement ||
        target instanceof HTMLTextAreaElement ||
        target instanceof HTMLSelectElement ||
        target?.isContentEditable
      if (typing) return

      if (e.key === 'Tab') {
        e.preventDefault()
        setZenMode((z) => !z)
      } else if (e.key === 'Escape') {
        if (inspectAsset) setInspectAsset(null)
        else if (showShortcuts) setShowShortcuts(false)
        else if (sceneMenuOpen) setSceneMenuOpen(false)
        else if (rulerActive) setRulerActive(false)
        else if (zenMode) setZenMode(false)
      } else if (e.key === '1') {
        setRoverCaptureOpen(false)
        setViewportMode('sim')
      } else if (e.key === '2') {
        setRoverCaptureOpen(false)
        setViewportMode('point_cloud')
      } else if (e.key === '3') {
        setRoverCaptureOpen(false)
        setViewportMode('splat')
      } else if (e.key === '4') {
        setRoverCaptureOpen(true)
      } else if (e.key === 'p' || e.key === 'P') {
        if (!roverCaptureOpen && viewportMode === 'sim') {
          setSimCameraView(simCameraView === 'studio' ? 'eye' : 'studio')
        }
      } else if (e.key === 'r' || e.key === 'R') {
        cameraRef.current?.resetCamera()
      } else if (e.key === '?') {
        setShowShortcuts((v) => !v)
      } else if (e.code === 'Space' && !roverCaptureOpen && viewportMode === 'sim') {
        e.preventDefault()
        void handleQuickShutter()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [
    user,
    inspectAsset,
    showShortcuts,
    sceneMenuOpen,
    rulerActive,
    zenMode,
    viewportMode,
    simCameraView,
    setViewportMode,
    setSimCameraView,
    setRulerActive,
    handleQuickShutter,
  ])

  if (!user) {
    return (
      <div className="st-root grid place-items-center px-4">
        <div
          className="pointer-events-none absolute inset-0 opacity-40"
          style={{
            backgroundImage:
              'radial-gradient(ellipse 65% 55% at 50% 42%, rgba(52, 110, 196, 0.28), transparent 72%), linear-gradient(to right, rgba(143,211,255,0.06) 1px, transparent 1px), linear-gradient(to bottom, rgba(143,211,255,0.06) 1px, transparent 1px)',
            backgroundSize: '100% 100%, 36px 36px, 36px 36px',
          }}
        />
        <div className="st-glass at-frame relative z-10 w-full max-w-lg rounded-2xl p-8 text-center">
          <span className="at-corner" aria-hidden="true" />
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl border border-[var(--st-accent)]/40 bg-[var(--st-accent-soft)]">
            <Lock className="h-5 w-5 text-[var(--st-accent)]" />
          </div>
          <div className="mt-4 font-mono text-[10.5px] uppercase tracking-[0.24em] text-[var(--st-accent-ink)]">
            行视棱境 SPATIAL LAB · AUTH REQUIRED
          </div>
          <h2 className="at-display mt-2 text-2xl text-[var(--st-ink)]">
            登录后进入实拍导入与 SE-DGS 重建工作台
          </h2>
          <p className="mt-2.5 text-xs leading-relaxed text-[var(--st-sub)]">
            支持照片 / MP4 抽帧导入、不可变批次冻结、本机 GPU / 云端 SE-DGS 重建与三态证据验收，并附带载体运动学仿真机位校验。
          </p>
          <div className="mt-6 flex items-center justify-center gap-3">
            <button
              type="button"
              onClick={() => openAuth('login')}
              className="st-btn-primary px-6 py-2.5 text-xs"
            >
              登录 / 一键本地演示
            </button>
            <button
              type="button"
              onClick={() => openAuth('register')}
              className="st-btn-ghost px-5 py-2.5 text-xs"
            >
              注册团队账号
            </button>
          </div>
        </div>
      </div>
    )
  }

  const toNamedDownloadUrl = (a: ArtifactItem) =>
    a.download_url.endsWith('/download')
      ? `${a.download_url}/${encodeURIComponent(a.filename)}`
      : a.download_url

  const isRenderableGlb = (a: ArtifactItem) =>
    a.filename.toLowerCase().endsWith('.glb') && a.size_bytes >= 512

  const isRenderableSplat = (a: ArtifactItem) => {
    const lower = a.filename.toLowerCase()
    return lower.endsWith('.sog') || (lower.endsWith('.ply') && a.size_bytes >= 1024)
  }

  const succeededJobs = jobs.filter((j) => j.status === 'succeeded')
  const inspectedJob =
    (inspectedJobId ? succeededJobs.find((j) => j.job_id === inspectedJobId) : null) ??
    succeededJobs[0] ??
    null

  const findJobForArtifact = (
    preferredKinds: string[],
    predicate: (a: ArtifactItem) => boolean,
  ): JobRunItem | null => {
    if (inspectedJob && inspectedJob.artifacts.some(predicate)) {
      return inspectedJob
    }
    for (const k of preferredKinds) {
      const selectedId = selectedRunByKind[k]
      if (selectedId) {
        const hit = succeededJobs.find((j) => j.job_id === selectedId && j.artifacts.some(predicate))
        if (hit) return hit
      }
    }
    for (const k of preferredKinds) {
      const hit = succeededJobs.find((j) => j.job_kind === k && j.artifacts.some(predicate))
      if (hit) return hit
    }
    return succeededJobs.find((j) => j.artifacts.some(predicate)) ?? null
  }

  const pcJob = findJobForArtifact(['point_cloud', 'da3_purify', 'splat'], isRenderableGlb)
  const splatJob = findJobForArtifact(['splat', 'da3_purify'], isRenderableSplat)

  const realPointCloudUrl = (() => {
    const art = pcJob?.artifacts.find(isRenderableGlb)
    return art ? toNamedDownloadUrl(art) : null
  })()

  const realSplatUrls = (splatJob?.artifacts ?? [])
    .filter(isRenderableSplat)
    .sort((a, b) => {
      const rank = (name: string) =>
        name.endsWith('.sog') ? 0 : name === 'scene.ply' ? 1 : 2
      return rank(a.filename) - rank(b.filename)
    })
    .map(toNamedDownloadUrl)

  const effectivePointCloudUrl = demoPreviewPcUrl ?? realPointCloudUrl
  const effectiveSplatUrls = demoPreviewSplatUrl
    ? [demoPreviewSplatUrl]
    : realSplatUrls

  function handleInspectJob(job: JobRunItem) {
    setInspectedJobId(job.job_id)
    setSelectedRunForKind(job.job_kind, job.job_id)
    setDemoPreviewPcUrl(null)
    setDemoPreviewSplatUrl(null)
    setWorkflowStep(4)

    const hasGlb = job.artifacts.some(isRenderableGlb)
    const hasSplat = job.artifacts.some(isRenderableSplat)

    if (job.job_kind === 'point_cloud' && hasGlb) {
      setViewportMode('point_cloud')
      toast.success(`已装载 #${job.run_number} 点云成果至三维视口`)
      return
    }
    if (hasSplat) {
      setViewportMode('splat')
      toast.success(`已装载 #${job.run_number} 3DGS 高斯成果至三维视口`)
      return
    }
    if (hasGlb) {
      setViewportMode('point_cloud')
      toast.success(`已装载 #${job.run_number} 三维点云成果至视口`)
      return
    }
    if (job.job_kind === 'evaluate') {
      toast.success(`已打开 #${job.run_number} 评测指标报告`)
      return
    }

    // Legacy tiny placeholder artifact from an earlier run before 5-specimen upgrade
    toast.info(`#${job.run_number} 为旧版占位产物，请点击「重跑」生成与当前样件严格对照的实体三维成果`)
  }

  const activeNbvStep = nbvPlan?.steps[activeNbvStepIndex]

  async function handleCreateScene(e: React.FormEvent) {
    e.preventDefault()
    if (!newTitle.trim()) return
    try {
      const created = await scenesApi.create({ title: newTitle.trim(), source_kind: newSource })
      invalidate()
      setActiveSceneId(created.scene_id)
      setNewTitle('')
      setShowCreate(false)
      setSceneMenuOpen(false)
      toast.success(`已创建空间项目「${created.title}」`)
    } catch (err) {
      toast.error(formatApiError(err))
    }
  }

  async function handleFreezeRevision() {
    if (!currentId || selectedAssetIds.length === 0) return
    try {
      const rev = await scenesApi.createRevision(currentId, selectedAssetIds)
      invalidate()
      setActiveRevisionId(rev.revision_id)
      setWorkflowStep(3)
      setRightOpen(true)
      toast.success(`已冻结批次 v${rev.version}（${rev.asset_ids.length} 帧素材），已自动进入「③ 引擎重建」`)
    } catch (err) {
      toast.error(formatApiError(err))
    }
  }

  async function handleDeleteAsset(asset: AssetItem) {
    if (!currentId || archived || assetActionBusyId) return
    setAssetActionBusyId(asset.asset_id)
    try {
      await scenesApi.withdrawAsset(currentId, asset.asset_id, true)
      setSelectedAssetIds(selectedAssetIds.filter((id) => id !== asset.asset_id))
      if (inspectAsset?.asset_id === asset.asset_id) {
        setInspectAsset(null)
      }
      invalidate()
      toast.success(
        asset.in_revision
          ? `已移出照片「${asset.view_label}」（历史冻结记录已安全保留）`
          : `已删除照片「${asset.view_label}」`,
      )
    } catch (err) {
      toast.error(formatApiError(err))
    } finally {
      setAssetActionBusyId(null)
    }
  }

  async function handleBatchDeleteAssets() {
    if (!currentId || archived || batchDeleting || selectedAssetIds.length === 0) return
    setBatchDeleting(true)
    const idsToDelete = [...selectedAssetIds]
    try {
      let ok = 0
      for (const id of idsToDelete) {
        await scenesApi.withdrawAsset(currentId, id, true)
        ok++
      }
      setSelectedAssetIds([])
      if (inspectAsset && idsToDelete.includes(inspectAsset.asset_id)) {
        setInspectAsset(null)
      }
      invalidate()
      toast.success(`已批量删除 ${ok} 张照片`)
    } catch (err) {
      toast.error(formatApiError(err))
      invalidate()
    } finally {
      setBatchDeleting(false)
    }
  }

  async function handleRetakeReplaceAsset(asset: AssetItem) {
    if (!currentId || archived || assetActionBusyId) return
    if (viewportMode !== 'sim') {
      replaceTargetRef.current = asset
      replaceFileInputRef.current?.click()
      return
    }
    setAssetActionBusyId(asset.asset_id)
    triggerShutterFlash()
    try {
      const blob = await cameraRef.current?.capturePng()
      if (!blob) throw new Error('虚拟相机画布尚未就绪')
      const carrierTag = carrier === 'arm' ? 'arm' : 'rover'
      const viewLabel = `${simPose.layoutKey}:${carrierTag}_${simPose.posture}_az${Math.round(simPose.azimuthDeg)}`
      const form = new FormData()
      form.append(
        'image',
        new File([blob], `${carrierTag}_retake_az${Math.round(simPose.azimuthDeg)}.png`, {
          type: 'image/png',
        }),
      )
      form.append('view_label', viewLabel)
      form.append('origin_kind', carrier === 'arm' ? 'sim_arm' : 'sim_rover')
      form.append('layout_key', simPose.layoutKey)
      form.append(
        'sim_pose_json',
        JSON.stringify({ carrier, exhibitPreset: simExhibitPreset, ...simPose }),
      )
      const replaced = await scenesApi.replaceAsset(currentId, asset.asset_id, form)
      setSelectedAssetIds(
        selectedAssetIds.map((id) => (id === asset.asset_id ? replaced.asset_id : id)),
      )
      if (inspectAsset?.asset_id === asset.asset_id) {
        setInspectAsset(replaced)
      }
      invalidate()
      toast.success(`已用当前机位重拍替换「${replaced.view_label}」`)
    } catch (err) {
      toast.error(formatApiError(err))
    } finally {
      setAssetActionBusyId(null)
    }
  }

  function triggerFileReplaceAsset(asset: AssetItem) {
    if (!currentId || archived || assetActionBusyId) return
    replaceTargetRef.current = asset
    replaceFileInputRef.current?.click()
  }

  async function handleFileReplaceChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    e.target.value = ''
    const target = replaceTargetRef.current
    replaceTargetRef.current = null
    if (!file || !target || !currentId || archived) return
    setAssetActionBusyId(target.asset_id)
    try {
      const form = new FormData()
      form.append('image', file)
      form.append('view_label', target.view_label)
      form.append('origin_kind', 'user_photo')
      if (target.layout_key) form.append('layout_key', target.layout_key)
      const replaced = await scenesApi.replaceAsset(currentId, target.asset_id, form)
      setSelectedAssetIds(
        selectedAssetIds.map((id) => (id === target.asset_id ? replaced.asset_id : id)),
      )
      if (inspectAsset?.asset_id === target.asset_id) {
        setInspectAsset(replaced)
      }
      invalidate()
      toast.success(`已用本地图片替换「${replaced.view_label}」`)
    } catch (err) {
      toast.error(formatApiError(err))
    } finally {
      setAssetActionBusyId(null)
    }
  }

  function handleJumpToAssetPose(asset: AssetItem) {
    const pose = parseAssetPose(asset)
    if (!pose) return
    const raw = asset.sim_pose as Record<string, unknown> | null
    const savedCarrier = raw?.carrier
    if (savedCarrier === 'arm' || savedCarrier === 'rover') {
      setCarrier(savedCarrier)
    } else if (savedCarrier === 'snake') {
      setCarrier('rover')
    }
    const savedPosture = raw?.posture
    updateSimPose({
      azimuthDeg: pose.azimuthDeg,
      elevationDeg: pose.elevationDeg,
      distanceM: pose.distanceM,
      ...(savedPosture === 'low' ||
      savedPosture === 'mid' ||
      savedPosture === 'overhead' ||
      savedPosture === 'raised'
        ? { posture: savedPosture }
        : {}),
    })
    setViewportMode('sim')
    setInspectAsset(null)
    toast.info(`已飞跃回原拍摄机位：AZ ${Math.round(pose.azimuthDeg)}° · EL ${Math.round(pose.elevationDeg)}°`)
  }

  async function handleDeleteJob(job: JobRunItem) {
    if (archived) return
    try {
      await jobsApi.remove(job.job_id)
      if (inspectedJobId === job.job_id) {
        setInspectedJobId(null)
      }
      setDemoPreviewPcUrl(null)
      setDemoPreviewSplatUrl(null)
      invalidate()
      toast.success(`已删除重建记录 #${job.run_number}`)
    } catch (err) {
      toast.error(formatApiError(err))
    }
  }

  async function handlePublishShowcase() {
    if (!currentScene) return
    if (!realPointCloudUrl && realSplatUrls.length === 0) {
      toast.error('当前场景尚未产出真实三维结果，不可将预置演示资产发布为本场景成果')
      return
    }
    const latestMetrics =
      (inspectedJob?.metrics && Object.keys(inspectedJob.metrics).length > 0
        ? inspectedJob.metrics
        : splatJob?.metrics ?? pcJob?.metrics) ?? {}
    try {
      await showcaseApi.publish({
        scene_id: currentScene.scene_id,
        category: currentScene.source_kind,
        summary: currentScene.description || currentScene.title,
        preview_glb_url: realPointCloudUrl,
        preview_sog_url: realSplatUrls[0] ?? null,
        metrics_summary: latestMetrics,
      })
      invalidate()
      toast.success('已上传至团队公开档案与公开展厅')
    } catch (err) {
      toast.error(formatApiError(err))
    }
  }

  async function handleUnpublishShowcase() {
    if (!currentScene) return
    try {
      await showcaseApi.unpublish(currentScene.scene_id)
      invalidate()
      toast.success('已从公开展厅撤回该场景')
    } catch (err) {
      toast.error(formatApiError(err))
    }
  }

  function handleDemoPreview(kind: 'point_cloud' | 'splat') {
    const presetMedia: Partial<Record<SimExhibitPreset, { glb: string; sog: string; label: string }>> = {
      r7: { glb: R7_POINT_CLOUD_URL, sog: R7_SPLAT_URL, label: 'R7 样件' },
      dl3dv: { glb: '/showcase-media/dl3dv/points.glb', sog: '/showcase-media/dl3dv/scene.sog', label: 'DL3DV 室内' },
      self: { glb: '/self-capture/points.glb', sog: '/self-capture/scene.sog', label: '自建实拍' },
    }
    const matched = presetMedia[simExhibitPreset]
    if (!matched) {
      const existing = succeededJobs.find(
        (j) =>
          j.metrics?.exhibit_preset === simExhibitPreset &&
          (kind === 'point_cloud' ? j.artifacts.some(isRenderableGlb) : j.artifacts.some(isRenderableSplat)),
      )
      if (existing) {
        handleInspectJob(existing)
        setViewportMode(kind)
        return
      }
      const presetName = simExhibitPreset === 'cad' ? '航空涡轮 CAD' : '光学标定仪'
      toast.info(`当前样件为「${presetName}」，请直接点击上方「提交至算力调度队列」或「重跑」生成 1:1 对照的实体三维成果（约 2 秒完成）`)
      return
    }
    if (kind === 'point_cloud') {
      setDemoPreviewPcUrl(matched.glb)
      setViewportMode('point_cloud')
      setWorkflowStep(4)
      toast.success(`已装载「${matched.label}」标定点云 (.GLB)，进入「④ 成果验收」`)
    } else {
      setDemoPreviewSplatUrl(matched.sog)
      setViewportMode('splat')
      setWorkflowStep(4)
      toast.success(`已装载「${matched.label}」真实 3DGS 高斯场景 (.SOG)，进入「④ 成果验收」`)
    }
  }

  const showLeft = !zenMode && leftOpen && !roverCaptureOpen
  const showRight = !zenMode && rightOpen && !roverCaptureOpen
  const isDarkTheme = studioTheme === 'obsidian'

  if (studioMode === 'max') {
    return (
      <div className="st-root">
        <SpatialMissionStage
          scene={currentScene}
          scenes={scenes}
          disabled={Boolean(archived)}
          selectedRecipeOverride={selectedRecipeOverride}
          cameraRef={cameraRef}
          pipCanvasRef={pipCanvasRef}
          onSelectScene={(id) => setActiveSceneId(id)}
          onSceneCreated={(created) => {
            invalidate()
            setActiveSceneId(created.scene_id)
          }}
          onSwitchClassic={() => setStudioMode('classic')}
          onOpenRoverCapture={() => {
            setStudioMode('classic')
            setRoverCaptureOpen(true)
          }}
          onOpenModels={() => setModelDrawerOpen(true)}
        />
        <ModelRegistryDrawer
          open={modelDrawerOpen}
          onClose={() => setModelDrawerOpen(false)}
          onSelectRecipe={(rid) => {
            setSelectedRecipeOverride(rid)
            setModelDrawerOpen(false)
          }}
        />
      </div>
    )
  }

  return (
    <div className="st-root">
      {/* ══ LAYER 0: 100% FULL-BLEED 3D VIEWPORT CANVAS ══ */}
      <div className="absolute inset-0 z-0">
        {roverCaptureOpen ? <RoverCaptureStage /> : currentScene ? (
          <ViewerStage
            mode={viewportMode}
            carrier={carrier}
            simPose={simPose}
            nbvSteps={nbvPlan?.steps}
            activeNbvStepIndex={activeNbvStepIndex}
            customRobotGlbUrl={customRobotGlbUrl}
            exhibitPreset={simExhibitPreset}
            lightingPreset={simLightingPreset}
            cameraView={simCameraView}
            pipVisible={pipVisible && viewportMode === 'sim'}
            showGrid={showGrid}
            showFrustum={showFrustum}
            showTrajectory={showTrajectory}
            showVoxels={showVoxels}
            occlusionMode={occlusionMode}
            cameraFov={cameraFov}
            rulerActive={rulerActive}
            flythroughPlaying={flythroughPlaying}
            hoveredAssetPose={hoveredAssetPose}
            pipCanvasRef={pipCanvasRef}
            onSelectNbvStep={handleSelectNbvStep}
            onTelemetry={setTelemetry}
            onVoxelReport={setVoxelReport}
            onRulerMeasurement={handleRulerMeasurement}
            onSpecimenStatus={handleSpecimenStatus}
            cameraRef={cameraRef}
            pointCloudUrl={effectivePointCloudUrl}
            splatUrls={effectiveSplatUrls}
            lightBg={!isDarkTheme}
          />
        ) : (
          <div className="viewport-grid-bg flex h-full items-center justify-center font-mono text-xs tracking-wider text-slate-400">
            请点击左上角新建或选择一个场景，导入实拍照片 / MP4 启动重建
          </div>
        )}

        {!roverCaptureOpen && currentScene && viewportMode !== 'sim' && (demoPreviewPcUrl || demoPreviewSplatUrl || inspectedJob) && (
          <div className="pointer-events-none absolute top-[76px] left-1/2 z-20 -translate-x-1/2">
            {demoPreviewPcUrl || demoPreviewSplatUrl ? (
              <div className="st-glass pointer-events-auto flex items-center gap-2 rounded-full border border-amber-400/50 bg-amber-500/15 px-3.5 py-1 font-mono text-[11px] text-amber-200">
                <span>[公开预置回放] 非本次作业产出</span>
                <button
                  type="button"
                  onClick={() => {
                    setDemoPreviewPcUrl(null)
                    setDemoPreviewSplatUrl(null)
                  }}
                  className="rounded bg-amber-400/20 px-2 py-0.5 text-[10px] hover:bg-amber-400/35"
                >
                  切回本次作业
                </button>
              </div>
            ) : inspectedJob ? (
              <div className="st-glass pointer-events-auto flex items-center gap-2 rounded-full px-3.5 py-1 font-mono text-[11px] text-[var(--st-ink)]">
                <span
                  className={
                    inspectedJob.metrics?.engine === 'mock_pipeline' || inspectedJob.recipe_id.startsWith('mock-')
                      ? 'text-amber-300'
                      : 'text-emerald-300'
                  }
                >
                  {inspectedJob.metrics?.engine === 'mock_pipeline' || inspectedJob.recipe_id.startsWith('mock-')
                    ? '[模拟回放 Mock]'
                    : '[真实 GPU 作业产出]'}
                </span>
                <span>
                  #{inspectedJob.run_number} · 批次 {(inspectedJob.revision_id ?? '—').slice(0, 8)}
                </span>
              </div>
            ) : null}
          </div>
        )}

        {shutterKey > 0 && (
          <div key={shutterKey} className="st-shutter-flash absolute inset-0 z-10 bg-white/70" />
        )}
      </div>

      {/* ══ ZEN MODE EXIT PILL ══ */}
      {zenMode && (
        <div className="pointer-events-none absolute top-4 left-1/2 z-40 -translate-x-1/2">
          <button
            type="button"
            onClick={() => setZenMode(false)}
            className="st-glass pointer-events-auto inline-flex items-center gap-2 rounded-full px-4 py-1.5 font-mono text-[11px] text-[var(--st-ink)] transition hover:border-[var(--st-accent)]"
          >
            <Minimize2 className="h-3.5 w-3.5 text-[var(--st-accent)]" />
            纯净沉浸态 · 按 <kbd className="rounded border border-[var(--st-line-strong)] px-1.5 py-0.5 text-[10px]">Tab</kbd> 恢复仪控浮层
          </button>
        </div>
      )}

      {/* ══ LAYER 1: FLOATING TOP COMMAND BAR ══ */}
      {!zenMode && (
        <div className="pointer-events-none absolute inset-x-3 top-3 z-30 flex flex-wrap items-start justify-between gap-2.5">
          {/* Top-Left: Left Lab Toggle + Compact Scene Switcher Dropdown Pill */}
          <div className="relative pointer-events-auto">
            <div className="st-glass flex max-w-[360px] items-center gap-2 rounded-xl px-2.5 py-1.5">
              <button
                type="button"
                onClick={() => setLeftOpen((v) => !v)}
                className={`st-btn-ghost flex h-7 w-7 shrink-0 items-center justify-center ${leftOpen ? 'is-active' : ''}`}
                title={leftOpen ? '折叠左侧空间分析舱' : '展开左侧空间分析舱'}
              >
                {leftOpen ? <PanelLeftClose className="h-3.5 w-3.5" /> : <PanelLeftOpen className="h-3.5 w-3.5" />}
              </button>

              <button
                type="button"
                onClick={() => setSceneMenuOpen((v) => !v)}
                className="flex min-w-0 flex-1 items-center justify-between gap-2 rounded-lg px-1.5 py-0.5 text-left transition hover:bg-[var(--st-card-hover)]"
                title="点击切换或新建工作区项目"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span className="truncate text-xs font-semibold text-[var(--st-ink)]">
                      {currentScene ? currentScene.title : '选择空间项目'}
                    </span>
                  </div>
                  <div className="mt-0.5 flex items-center gap-2 font-mono text-[9.5px] text-[var(--st-sub)] tabular-nums">
                    <span>{revisions.length} REV · {assets.length} FRAMES</span>
                    {currentScene && (
                      <span className="hidden sm:inline-flex">
                        <SourceBadge kind={currentScene.source_kind} variant={isDarkTheme ? 'dark' : 'light'} />
                      </span>
                    )}
                  </div>
                </div>
                <ChevronDown
                  className={`h-3.5 w-3.5 shrink-0 text-[var(--st-sub)] transition ${sceneMenuOpen ? 'rotate-180' : ''}`}
                />
              </button>
            </div>

            {/* Scene Switcher & Creator Popover */}
            {sceneMenuOpen && (
              <div className="st-glass-strong at-frame absolute top-[54px] left-0 z-40 w-[310px] rounded-2xl p-3">
                <span className="at-corner" aria-hidden="true" />
                <div className="flex items-center justify-between border-b border-[var(--st-line)] pb-2">
                  <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.16em] text-[var(--st-sub)]">
                    WORKSPACE PROJECTS ({scenes.length})
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowCreate((v) => !v)}
                    className="st-btn-primary inline-flex items-center gap-1 px-2 py-0.5 text-[10.5px]"
                  >
                    <FolderPlus className="h-3 w-3" />
                    新建项目
                  </button>
                </div>

                <div className="mt-2 grid grid-cols-3 gap-0.5 rounded-lg bg-[var(--st-input)] p-0.5 text-[10px] font-medium">
                  {(['all', 'active', 'archived'] as const).map((st) => (
                    <button
                      key={st}
                      type="button"
                      onClick={() => setStatusFilter(st)}
                      className={`rounded-md py-1 transition ${
                        statusFilter === st ? 'bg-[var(--st-card-hover)] text-[var(--st-ink)]' : 'text-[var(--st-sub)]'
                      }`}
                    >
                      {st === 'all' ? '全部' : st === 'active' ? '进行中' : '已归档'}
                    </button>
                  ))}
                </div>

                {showCreate && (
                  <form
                    onSubmit={(e) => void handleCreateScene(e)}
                    className="mt-2 space-y-2 rounded-xl border border-[var(--st-accent)]/35 bg-[var(--st-accent-soft)] p-2.5"
                  >
                    <input
                      required
                      value={newTitle}
                      onChange={(e) => setNewTitle(e.target.value)}
                      placeholder="输入新空间项目名称"
                      className="st-input w-full px-2.5 py-1.5 text-xs"
                    />
                    <select
                      value={newSource}
                      onChange={(e) => setNewSource(e.target.value)}
                      className="st-input w-full px-2 py-1.5 text-xs"
                    >
                      <option value="sim_rover">STM32 平衡小车主动仿真</option>
                      <option value="sim_arm">6-DoF 机械臂主动仿真</option>
                      <option value="user_photo">实拍照片 / MP4 重建</option>
                      <option value="public_dataset">公开数据集验证</option>
                    </select>
                    <button type="submit" className="st-btn-primary w-full py-1.5 text-xs">
                      创建并切换
                    </button>
                  </form>
                )}

                <div className="st-scroll mt-2 max-h-60 space-y-1 overflow-y-auto pr-0.5">
                  {loadingScenes ? (
                    <div className="h-16 animate-pulse rounded-lg bg-[var(--st-card)]" />
                  ) : (
                    scenes.map((sc) => {
                      const active = sc.scene_id === currentId
                      return (
                        <button
                          key={sc.scene_id}
                          type="button"
                          onClick={() => {
                            setActiveSceneId(sc.scene_id)
                            setDemoPreviewPcUrl(null)
                            setDemoPreviewSplatUrl(null)
                            setSceneMenuOpen(false)
                          }}
                          className={`flex w-full items-center justify-between rounded-xl border px-2.5 py-2 text-left transition ${
                            active
                              ? 'border-[var(--st-accent)] bg-[var(--st-accent-soft)]'
                              : 'border-transparent hover:border-[var(--st-line)] hover:bg-[var(--st-card)]'
                          }`}
                        >
                          <div className="min-w-0 pr-2">
                            <div className="truncate text-xs font-medium text-[var(--st-ink)]">{sc.title}</div>
                            <div className="font-mono text-[9.5px] text-[var(--st-sub)]">
                              {sc.source_kind === 'sim_rover' ? 'STM32 平衡小车仿真' : sc.source_kind}
                            </div>
                          </div>
                          {active && <Check className="h-3.5 w-3.5 shrink-0 text-[var(--st-accent)]" />}
                        </button>
                      )
                    })
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Top-Center: Viewport Mode Pill + Inline Specimen Selector */}
          <div className="pointer-events-auto flex flex-col items-center gap-1.5">
            <div className="st-glass flex items-center gap-1 rounded-full p-1 text-[11px] font-medium">
              {(
                [
                  ['sim', '01', '双载体仿真'],
                  ['point_cloud', '02', '点云 GLB'],
                  ['splat', '03', '3DGS 漫游'],
                ] as const
              ).map(([mode, idx, label]) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => {
                    setRoverCaptureOpen(false)
                    setViewportMode(mode)
                  }}
                  className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1 transition ${
                    !roverCaptureOpen && viewportMode === mode
                      ? 'st-pill-active shadow-xs'
                      : 'text-[var(--st-sub)] hover:bg-[var(--st-card-hover)] hover:text-[var(--st-ink)]'
                  }`}
                >
                  <span className="font-mono text-[9.5px] opacity-75">{idx}</span>
                  <span>{label}</span>
                </button>
              ))}
              <button
                type="button"
                onClick={() => setRoverCaptureOpen(true)}
                className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1 transition ${
                  roverCaptureOpen
                    ? 'st-pill-active shadow-xs'
                    : 'text-[var(--st-sub)] hover:bg-[var(--st-card-hover)] hover:text-[var(--st-ink)]'
                }`}
              >
                <span className="font-mono text-[9.5px] opacity-75">04</span>
                <span>小车实拍</span>
              </button>
            </div>

            {!roverCaptureOpen && viewportMode === 'sim' && currentScene && (
              <div className="st-glass hidden items-center gap-1 rounded-full px-2 py-0.5 md:flex">
                <span className="px-1.5 font-mono text-[9.5px] uppercase tracking-wider text-[var(--st-mute)]">
                  样件
                </span>
                {EXHIBIT_OPTIONS.map((ex) => (
                  <button
                    key={ex.id}
                    type="button"
                    onClick={() => setSimExhibitPreset(ex.id)}
                    className={`rounded-full px-2.5 py-0.5 font-mono text-[10px] transition ${
                      simExhibitPreset === ex.id
                        ? 'bg-[var(--st-ice-soft)] font-semibold text-[var(--st-ice)] ring-1 ring-[var(--st-ice)]/45'
                        : 'text-[var(--st-sub)] hover:text-[var(--st-ink)]'
                    }`}
                  >
                    {ex.label}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Top-Right: Theme Switcher, Actions, Zen Mode, Inspector Toggle */}
          <div className="st-glass pointer-events-auto flex items-center gap-1.5 rounded-xl px-2 py-1.5">
            <div className="hidden items-center gap-0.5 rounded-lg border border-[var(--st-line)] bg-[var(--st-input)] p-0.5 md:flex">
              {THEME_OPTIONS.map((th) => (
                <button
                  key={th.id}
                  type="button"
                  onClick={() => setStudioTheme(th.id)}
                  className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 font-mono text-[10px] transition ${
                    studioTheme === th.id
                      ? 'bg-[var(--st-accent-soft)] font-semibold text-[var(--st-accent-ink)]'
                      : 'text-[var(--st-sub)] hover:text-[var(--st-ink)]'
                  }`}
                >
                  <span
                    className="h-2 w-2 rounded-full border border-white/30"
                    style={{ background: th.dot }}
                  />
                  {th.label}
                </button>
              ))}
            </div>

            {currentScene && user.role === 'admin' && !archived && (
              <button
                type="button"
                onClick={() => void handlePublishShowcase()}
                className="st-btn-ghost hidden items-center gap-1 px-2 py-1 text-[11px] sm:inline-flex"
                title="发布至免登录公开展厅"
              >
                <Globe className="h-3 w-3 text-[var(--st-ice)]" />
                发布
              </button>
            )}

            {currentScene && (
              <button
                type="button"
                onClick={() =>
                  void (archived
                    ? scenesApi
                        .restore(currentScene.scene_id)
                        .then(() => {
                          invalidate()
                          toast.success('场景已恢复')
                        })
                        .catch((e) => toast.error(formatApiError(e)))
                    : scenesApi
                        .archive(currentScene.scene_id)
                        .then(() => {
                          invalidate()
                          toast.success('场景已归档')
                        })
                        .catch((e) => toast.error(formatApiError(e))))
                }
                className="st-btn-ghost hidden items-center gap-1 px-2 py-1 text-[11px] sm:inline-flex"
                title={archived ? '恢复场景' : '归档场景'}
              >
                {archived ? <ArchiveRestore className="h-3 w-3" /> : <Archive className="h-3 w-3" />}
                {archived ? '恢复' : '归档'}
              </button>
            )}

            <button
              type="button"
              onClick={() => setStudioMode('max')}
              className="inline-flex items-center gap-1 rounded-lg border border-[var(--st-accent)]/55 bg-[var(--st-accent-soft)] px-2.5 py-1 text-[11px] font-semibold text-[var(--st-accent-ink)] transition hover:brightness-110"
              title="切换到 Max 任务画布：一站式拖入素材 → 一键生成 Demo → A/B 对照"
            >
              <Sparkles className="h-3 w-3" />
              Max 任务画布
            </button>

            <button
              type="button"
              onClick={() => setModelDrawerOpen(true)}
              className="st-btn-ghost hidden items-center gap-1 px-2 py-1 text-[11px] sm:inline-flex"
              title="查看模型配方与在线 GPU 算力节点"
            >
              <Server className="h-3 w-3 text-[var(--st-ice)]" />
              算力/配方
            </button>

            <button
              type="button"
              onClick={() => setShowShortcuts((v) => !v)}
              className={`st-btn-ghost flex h-7 w-7 items-center justify-center ${showShortcuts ? 'is-active' : ''}`}
              title="快捷键说明 (?)"
            >
              <Keyboard className="h-3.5 w-3.5" />
            </button>

            <button
              type="button"
              onClick={() => setZenMode(true)}
              className="st-btn-ghost flex h-7 w-7 items-center justify-center"
              title="纯净沉浸模式 (Tab)"
            >
              <Maximize2 className="h-3.5 w-3.5" />
            </button>

            <button
              type="button"
              onClick={() => setRightOpen((v) => !v)}
              className={`st-btn-ghost flex h-7 w-7 items-center justify-center ${rightOpen ? 'is-active' : ''}`}
              title={rightOpen ? '折叠右侧引导工作流' : '展开右侧引导工作流'}
            >
              {rightOpen ? <PanelRightClose className="h-3.5 w-3.5" /> : <PanelRightOpen className="h-3.5 w-3.5" />}
            </button>
          </div>
        </div>
      )}

      {/* ══ LAYER 2: FLOATING LEFT SPATIAL ANALYSIS LAB (3-IN-1) ══ */}
      {showLeft && (
        <aside className="st-glass at-frame st-drawer-left st-anim-left hidden flex-col overflow-hidden rounded-2xl lg:flex">
          <span className="at-corner" aria-hidden="true" />
          <SpatialLabLeftPanel
            cameraRef={cameraRef}
            voxelReport={voxelReport}
            rulerHistory={rulerHistory}
            activeMeasurement={activeMeasurement}
            onClearRulerHistory={() => {
              setRulerHistory([])
              cameraRef.current?.clearRuler()
            }}
            onFlyToBlindSpot={handleFlyToBlindSpot}
            onToggleTrajectory={handleToggleTrajectory}
          />
        </aside>
      )}

      {/* ══ LAYER 3: FLOATING RIGHT GUIDED 4-STEP WORKFLOW PANEL ══ */}
      {showRight && (
        <aside className="st-glass at-frame st-drawer-right st-anim-right hidden flex-col overflow-hidden rounded-2xl lg:flex">
          <span className="at-corner" aria-hidden="true" />
          {currentScene ? (
            <GuidedWorkflowPanel
              scene={currentScene}
              assets={assets}
              disabled={Boolean(archived)}
              isAdmin={user.role === 'admin'}
              currentUserId={user.user_id}
              cameraRef={cameraRef}
              telemetry={telemetry}
              voxelReport={voxelReport}
              onShutterFlash={triggerShutterFlash}
              onFreezeRevision={handleFreezeRevision}
              onPublishShowcase={handlePublishShowcase}
              onUnpublishShowcase={handleUnpublishShowcase}
              onDemoPreview={handleDemoPreview}
              inspectedJob={inspectedJob}
              onInspectJob={handleInspectJob}
              onBatchDeleteAssets={handleBatchDeleteAssets}
              onDeleteJob={handleDeleteJob}
              batchDeleting={batchDeleting}
              onOpenModelRegistry={() => setModelDrawerOpen(true)}
              selectedRecipeOverride={selectedRecipeOverride}
              isDemoPreview={Boolean(demoPreviewPcUrl || demoPreviewSplatUrl)}
              onClearDemoPreview={() => {
                setDemoPreviewPcUrl(null)
                setDemoPreviewSplatUrl(null)
              }}
            />
          ) : (
            <p className="p-8 text-center font-mono text-[11px] text-[var(--st-mute)]">
              请先选择或新建一个空间项目
            </p>
          )}
        </aside>
      )}

      {/* ══ LAYER 4: FLOATING TELEMETRY + VIEWPORT TOOL DOCK ══ */}
      {!zenMode && !roverCaptureOpen && currentScene && viewportMode === 'sim' && (
        <div
          className="pointer-events-none absolute top-[84px] z-20 hidden flex-col gap-2 transition-all duration-300 lg:flex"
          style={{ left: showLeft ? 306 : 14 }}
        >
          <div className="st-glass pointer-events-auto rounded-xl px-3 py-2 font-mono text-[10px] leading-relaxed tabular-nums">
            <div className="flex items-center gap-2">
              <span className="h-1.5 w-1.5 rounded-full bg-[var(--st-lime)] shadow-[0_0_8px_var(--st-lime)]" />
              <span className="font-semibold tracking-wider text-[var(--st-ice)]">
                {carrier === 'arm' ? '6-DOF TITANIUM ARM' : 'STM32 BALANCING ROVER'} · {simPose.posture.toUpperCase()}
              </span>
              {telemetry && (
                <span className="ml-auto text-[var(--st-mute)]">{telemetry.fps} FPS</span>
              )}
            </div>
            <div className="mt-0.5 text-[var(--st-ink)]">
              AZ {Math.round(telemetry?.azimuthDeg ?? simPose.azimuthDeg)}° · EL{' '}
              {Math.round(telemetry?.elevationDeg ?? simPose.elevationDeg)}° · R{' '}
              {(telemetry?.distanceM ?? simPose.distanceM).toFixed(2)}m · {fovToFocalMm(cameraFov)}mm
            </div>
            {rulerActive && (
              <div className="text-[var(--st-lime)]">
                LASER RULER ACTIVE · 点击画布中任意两点 (A → B) 测距
              </div>
            )}
            {!rulerActive && occlusionMode !== 'none' && (
              <div className="text-[var(--st-danger)]">
                OCCLUSION STRESS · {occlusionMode === 'wall' ? '单侧光学挡板已启用' : '双柱遮挡已启用'}
              </div>
            )}
            {!rulerActive && activeNbvStep && (
              <div className="text-[var(--st-accent-ink)]">
                NBV #{activeNbvStep.step} · SfM {(activeNbvStep.sfm_overlap_ratio * 100).toFixed(0)}% · 点击 3D 节点可飞跃
              </div>
            )}
            {hoveredAssetPose && (
              <div className="text-[var(--st-lime)]">
                GHOST POSE · {hoveredAssetPose.label} ({Math.round(hoveredAssetPose.azimuthDeg)}°)
              </div>
            )}
            {specimenStatus.state === 'loading' && (
              <div className="text-[var(--st-ice)]">
                LOADING CLOUD · {specimenStatus.message}
              </div>
            )}
            {specimenStatus.state === 'error' && (
              <div className="text-[var(--st-danger)]">
                LOAD ERROR · {specimenStatus.message}
              </div>
            )}
          </div>

          {/* Viewport Tool Strip */}
          <div className="st-glass pointer-events-auto flex items-center gap-1 rounded-xl p-1">
            <div className="flex items-center gap-0.5 border-r border-[var(--st-line)] pr-1">
              <SunMedium className="mx-1 h-3 w-3 text-[var(--st-sub)]" />
              {LIGHTING_OPTIONS.map((l) => (
                <button
                  key={l.id}
                  type="button"
                  onClick={() => setSimLightingPreset(l.id)}
                  className={`rounded-lg px-2 py-1 font-mono text-[10px] transition ${
                    simLightingPreset === l.id
                      ? 'bg-[var(--st-accent-soft)] font-semibold text-[var(--st-accent-ink)]'
                      : 'text-[var(--st-sub)] hover:text-[var(--st-ink)]'
                  }`}
                >
                  {l.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => setShowVoxels(!showVoxels)}
              className={`st-btn-ghost flex h-6 w-6 items-center justify-center ${showVoxels ? 'is-active' : ''}`}
              title="切换地面 360° 覆盖热力光环"
            >
              <Box className="h-3 w-3" />
            </button>
            <button
              type="button"
              onClick={() => setShowGrid(!showGrid)}
              className={`st-btn-ghost flex h-6 w-6 items-center justify-center ${showGrid ? 'is-active' : ''}`}
              title="切换工程坐标网格"
            >
              <Grid3X3 className="h-3 w-3" />
            </button>
            <button
              type="button"
              onClick={() => setShowFrustum(!showFrustum)}
              className={`st-btn-ghost flex h-6 w-6 items-center justify-center ${showFrustum ? 'is-active' : ''}`}
              title="切换相机视锥体"
            >
              <Scan className="h-3 w-3" />
            </button>
            <button
              type="button"
              onClick={handleToggleTrajectory}
              className={`st-btn-ghost flex h-6 w-6 items-center justify-center ${showTrajectory && nbvPlan ? 'is-active' : ''}`}
              title={nbvPlan ? '显示 / 隐藏 NBV 轨迹与节点' : '一键规划并显示 NBV 轨迹与节点'}
            >
              <Route className="h-3 w-3" />
            </button>
            <button
              type="button"
              onClick={() => {
                const next = !rulerActive
                setRulerActive(next)
                if (next) {
                  setLeftOpen(true)
                  setLeftLabTab('ruler')
                }
              }}
              className={`st-btn-ghost flex h-6 w-6 items-center justify-center ${rulerActive ? 'is-active' : ''}`}
              title="切换 3D 两点激光测距模式"
            >
              <Ruler className="h-3 w-3" />
            </button>
            <button
              type="button"
              onClick={() => setFlythroughPlaying(!flythroughPlaying)}
              className={`st-btn-ghost flex h-6 w-6 items-center justify-center ${flythroughPlaying ? 'is-active' : ''}`}
              title="电影级相机轨迹漫游"
            >
              <Film className="h-3 w-3" />
            </button>
            <button
              type="button"
              onClick={() => setPipVisible(!pipVisible)}
              className={`st-btn-ghost flex h-6 w-6 items-center justify-center ${pipVisible ? 'is-active' : ''}`}
              title="切换眼在手画中画取景器"
            >
              <PictureInPicture2 className="h-3 w-3" />
            </button>
            <button
              type="button"
              onClick={() => cameraRef.current?.resetCamera()}
              className="st-btn-ghost flex h-6 w-6 items-center justify-center"
              title="重置轨道观察视角 (R)"
            >
              <RotateCcw className="h-3 w-3" />
            </button>
          </div>
        </div>
      )}

      {/* ══ LAYER 5: REAL-TIME EYE-IN-HAND PiP OPTICAL VIEWFINDER ══ */}
      {!zenMode && !roverCaptureOpen && currentScene && viewportMode === 'sim' && pipVisible && (
        <div
          className="st-pip st-anim-up absolute z-20 hidden w-[228px] overflow-hidden rounded-xl transition-all duration-300 md:block"
          style={{
            right: showRight ? 380 : 14,
            bottom: filmstripOpen ? (assets.length > 0 ? 174 : 112) : 64,
          }}
        >
          <div className="flex items-center justify-between border-b border-white/10 bg-black/75 px-2.5 py-1 font-mono text-[9.5px] text-slate-200">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-[#3b82f6]" />
              {simCameraView === 'studio' ? `EYE · ${fovToFocalMm(cameraFov)}mm` : 'STUDIO ORBIT'}
            </span>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setSimCameraView(simCameraView === 'studio' ? 'eye' : 'studio')}
                className="rounded border border-white/15 bg-white/10 px-1.5 py-0.5 text-[9px] text-white transition hover:border-[#60a5fa] hover:text-[#93c5fd]"
                title="一键互换主视角与眼在手取景器 (P)"
              >
                切为主画面 (P)
              </button>
              <button
                type="button"
                onClick={() => setPipVisible(false)}
                className="rounded p-0.5 text-slate-400 hover:text-white"
                title="隐藏画中画"
              >
                <EyeOff className="h-3 w-3" />
              </button>
            </div>
          </div>

          <div className="relative aspect-[16/10] w-full bg-[#050810]">
            <canvas ref={pipCanvasRef} className="h-full w-full object-cover" />
            <div className="st-pip-grid pointer-events-none absolute inset-0" />
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
              <div className="relative h-7 w-7">
                <span className="absolute top-0 left-0 h-2 w-2 border-t border-l border-[#60a5fa]" />
                <span className="absolute top-0 right-0 h-2 w-2 border-t border-r border-[#60a5fa]" />
                <span className="absolute bottom-0 left-0 h-2 w-2 border-b border-l border-[#60a5fa]" />
                <span className="absolute right-0 bottom-0 h-2 w-2 border-r border-b border-[#60a5fa]" />
                <span className="absolute top-1/2 left-1/2 h-1 w-1 -translate-x-1/2 -translate-y-1/2 rounded-full bg-[#60a5fa]" />
              </div>
            </div>

            <div className="absolute inset-x-2 bottom-1.5 flex items-center justify-between font-mono text-[9px] text-white/90">
              <span className="rounded bg-black/60 px-1.5 py-0.5 backdrop-blur-xs tabular-nums">
                AZ {Math.round(simPose.azimuthDeg)}° · EL {Math.round(simPose.elevationDeg)}°
              </span>
              <button
                type="button"
                disabled={Boolean(archived) || quickCapturing}
                onClick={() => void handleQuickShutter()}
                className="inline-flex items-center gap-1 rounded-full bg-[#2563eb] px-2 py-0.5 font-semibold text-white shadow transition hover:bg-[#3b82f6] disabled:opacity-40"
                title="快门拍摄当前眼在手画面 (Space)"
              >
                <Camera className="h-2.5 w-2.5" />
                拍一帧
              </button>
            </div>
          </div>
        </div>
      )}

      {!zenMode && !roverCaptureOpen && currentScene && viewportMode === 'sim' && !pipVisible && (
        <button
          type="button"
          onClick={() => setPipVisible(true)}
          className="st-glass absolute z-20 hidden items-center gap-1.5 rounded-full px-3 py-1.5 font-mono text-[10px] text-[var(--st-ink)] transition hover:border-[var(--st-accent)] md:inline-flex"
          style={{
            right: showRight ? 380 : 14,
            bottom: filmstripOpen ? (assets.length > 0 ? 174 : 112) : 64,
          }}
        >
          <Video className="h-3 w-3 text-[var(--st-accent)]" />
          开启眼在手画中画
        </button>
      )}

      {/* ══ LAYER 6: FLOATING BOTTOM CINEMATIC FILMSTRIP DOCK (Auto-Compact Pill when Collapsed) ══ */}
      {!zenMode && !roverCaptureOpen && currentScene && (
        <div
          className={`st-glass st-anim-up absolute bottom-3 z-20 overflow-hidden transition-all duration-300 ${
            filmstripOpen ? 'rounded-2xl' : 'rounded-full'
          }`}
          style={
            filmstripOpen
              ? { left: showLeft ? 306 : 12, right: showRight ? 380 : 12 }
              : { left: showLeft ? 306 : 14 }
          }
        >
          <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2">
            <div className="flex items-center gap-3 text-xs">
              <button
                type="button"
                onClick={() => setFilmstripOpen((v) => !v)}
                className="inline-flex items-center gap-1.5 font-semibold text-[var(--st-ink)] transition hover:text-[var(--st-accent-ink)]"
              >
                {filmstripOpen ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronUp className="h-3.5 w-3.5" />}
                场景胶片坞
                <span className="rounded-md bg-[var(--st-card-hover)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--st-ice)] tabular-nums">
                  {assets.length}
                </span>
              </button>

              {assets.length > 0 && (
                <div className="flex items-center gap-2 font-mono text-[10.5px]">
                  <button
                    type="button"
                    onClick={() => setSelectedAssetIds(assets.map((a) => a.asset_id))}
                    className="text-[var(--st-ice)] hover:underline"
                  >
                    全选
                  </button>
                  <span className="opacity-30">|</span>
                  <button
                    type="button"
                    onClick={() => setSelectedAssetIds([])}
                    className="text-[var(--st-sub)] hover:underline"
                  >
                    清空
                  </button>
                  {!archived && selectedAssetIds.length > 0 && (
                    <>
                      <span className="opacity-30">|</span>
                      <button
                        type="button"
                        disabled={batchDeleting}
                        onClick={() => void handleBatchDeleteAssets()}
                        className="st-btn-danger inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[10px] font-medium disabled:opacity-50"
                      >
                        <Trash2 className="h-2.5 w-2.5" />
                        删除选中 ({selectedAssetIds.length})
                      </button>
                    </>
                  )}
                  <span className="hidden text-[10px] text-[var(--st-mute)] xl:inline">
                    · 悬停可精查 / 重拍替换 / 删除
                  </span>
                </div>
              )}
            </div>

            <button
              type="button"
              disabled={archived || selectedAssetIds.length === 0}
              onClick={() => void handleFreezeRevision()}
              className="st-btn-primary inline-flex items-center gap-1.5 px-3 py-1 text-[11px]"
            >
              <CheckSquare className="h-3.5 w-3.5" />
              冻结选中为新批次 ({selectedAssetIds.length})
            </button>
          </div>

          {filmstripOpen && (
            <div className="st-scroll overflow-x-auto border-t border-[var(--st-line)] px-3.5 py-2">
              {assets.length === 0 ? (
                <p className="py-2 text-center font-mono text-[10.5px] text-[var(--st-mute)]">
                  胶片坞为空 · 按 <kbd className="rounded border border-[var(--st-line-strong)] px-1 py-0.5 text-[10px]">Space</kbd> 拍摄小车/机械臂第一视角帧，或在右侧「① 采集」运行 NBV 一键巡检连拍
                </p>
              ) : (
                <div className="flex gap-2">
                  {assets.map((asset, idx) => {
                    const checked = selectedAssetIds.includes(asset.asset_id)
                    const pose = parseAssetPose(asset)
                    return (
                      <div
                        key={asset.asset_id}
                        onMouseEnter={() => {
                          if (pose) setHoveredAssetPose(pose)
                        }}
                        onMouseLeave={() => setHoveredAssetPose(null)}
                        className={`group relative w-[112px] shrink-0 overflow-hidden rounded-xl border bg-[var(--st-input)] text-[10.5px] transition ${
                          checked
                            ? 'border-[var(--st-accent)] ring-1 ring-[var(--st-accent)]/40'
                            : 'border-[var(--st-line)] hover:border-[var(--st-ice)]/60'
                        }`}
                      >
                        <div className="relative">
                          <button
                            type="button"
                            onClick={() => toggleAssetSelection(asset.asset_id)}
                            className="block w-full text-left"
                            title="点击勾选 / 取消勾选"
                          >
                            <img
                              src={asset.file_url}
                              alt={asset.view_label}
                              className="h-14 w-full bg-black/40 object-cover"
                              loading="lazy"
                            />
                          </button>

                          <button
                            type="button"
                            onClick={() => toggleAssetSelection(asset.asset_id)}
                            aria-label={`选择 ${asset.view_label}`}
                            className={`absolute top-1 left-1 flex h-4 w-4 items-center justify-center rounded border transition ${
                              checked
                                ? 'border-[var(--st-accent)] bg-[var(--st-accent)] text-[var(--st-on-accent)]'
                                : 'border-white/60 bg-black/50 text-transparent hover:border-white'
                            }`}
                          >
                            <Check className="h-2.5 w-2.5" />
                          </button>

                          <span className="pointer-events-none absolute top-1 right-1 rounded bg-black/65 px-1 font-mono text-[8.5px] text-white/80 tabular-nums">
                            #{String(idx + 1).padStart(2, '0')}
                          </span>

                          <div className="absolute inset-x-1 bottom-1 flex items-center justify-end gap-1 opacity-0 transition group-hover:opacity-100">
                            <button
                              type="button"
                              onClick={() => setInspectAsset(asset)}
                              className="inline-flex items-center gap-0.5 rounded bg-black/80 px-1.5 py-0.5 font-mono text-[8.5px] text-white hover:bg-black"
                              title="大图精查 / 替换 / 删除"
                            >
                              <Eye className="h-2.5 w-2.5" />
                              精查
                            </button>
                            {!archived && (
                              <>
                                <button
                                  type="button"
                                  disabled={assetActionBusyId === asset.asset_id}
                                  onClick={() => void handleRetakeReplaceAsset(asset)}
                                  className="inline-flex items-center justify-center rounded bg-black/80 p-1 text-[#8fd3ff] hover:bg-black disabled:opacity-40"
                                  title={viewportMode === 'sim' ? '用当前机位重拍替换此帧' : '上传本地图片替换此帧'}
                                  aria-label={`替换 ${asset.view_label}`}
                                >
                                  <RefreshCw className="h-2.5 w-2.5" />
                                </button>
                                <button
                                  type="button"
                                  disabled={assetActionBusyId === asset.asset_id}
                                  onClick={() => void handleDeleteAsset(asset)}
                                  className="inline-flex items-center justify-center rounded bg-black/80 p-1 text-rose-400 hover:bg-rose-950/90 disabled:opacity-40"
                                  title="删除此照片"
                                  aria-label={`删除 ${asset.view_label}`}
                                >
                                  <Trash2 className="h-2.5 w-2.5" />
                                </button>
                              </>
                            )}
                          </div>
                        </div>

                        <div className="truncate px-1.5 pt-1 font-medium text-[var(--st-ink)]">
                          {asset.view_label}
                        </div>
                        <div className="flex items-center justify-between gap-1 px-1.5 pb-1 font-mono text-[9px] text-[var(--st-mute)]">
                          <span className="truncate">
                            {asset.in_revision ? '已入批次' : asset.origin_kind}
                          </span>
                          {!archived && (
                            <div className="flex shrink-0 items-center gap-1">
                              <button
                                type="button"
                                disabled={assetActionBusyId === asset.asset_id}
                                onClick={() => void handleRetakeReplaceAsset(asset)}
                                className="text-[var(--st-ice)] opacity-75 transition hover:opacity-100 disabled:opacity-30"
                                title={viewportMode === 'sim' ? '重拍替换此帧' : '换图替换此帧'}
                              >
                                <RefreshCw className="h-2.5 w-2.5" />
                              </button>
                              <button
                                type="button"
                                disabled={assetActionBusyId === asset.asset_id}
                                onClick={() => void handleDeleteAsset(asset)}
                                className="text-[var(--st-danger)] opacity-80 transition hover:opacity-100 disabled:opacity-30"
                                title="删除此照片"
                              >
                                <Trash2 className="h-2.5 w-2.5" />
                              </button>
                            </div>
                          )}
                        </div>
                      </div>
                    )
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* ══ KEYBOARD SHORTCUTS POPOVER ══ */}
      {showShortcuts && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs"
          onClick={(e) => {
            if (e.target === e.currentTarget) setShowShortcuts(false)
          }}
        >
          <div className="st-glass-strong at-frame w-full max-w-md rounded-2xl p-5">
            <span className="at-corner" aria-hidden="true" />
            <div className="flex items-center justify-between border-b border-[var(--st-line)] pb-3">
              <span className="font-mono text-xs font-semibold uppercase tracking-[0.18em] text-[var(--st-accent-ink)]">
                STUDIO INSTRUMENT SHORTCUTS
              </span>
              <button type="button" onClick={() => setShowShortcuts(false)} className="st-btn-ghost p-1">
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
            <div className="mt-3 space-y-2 font-mono text-xs">
              {[
                ['Space', '眼在手相机快门拍摄并更新 3D 体素覆盖'],
                ['Tab', '切换纯净沉浸模式（隐藏全部悬浮面板）'],
                ['P', '一键互换主视口 ↔ 眼在手画中画取景器'],
                ['1 / 2 / 3', '切换「双载体仿真 / 点云 GLB / 3DGS 漫游」'],
                ['R', '重置三维轨道相机视角'],
                ['Esc', '退出测距 / 关闭弹窗或沉浸态'],
              ].map(([k, desc]) => (
                <div key={k} className="flex items-center justify-between border-b border-[var(--st-line)] py-1.5 last:border-0">
                  <span className="text-[var(--st-sub)]">{desc}</span>
                  <kbd className="rounded-md border border-[var(--st-line-strong)] bg-[var(--st-input)] px-2 py-0.5 text-[11px] text-[var(--st-ink)]">
                    {k}
                  </kbd>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* ══ PHOTO LIGHTBOX MODAL ══ */}
      {inspectAsset && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
          onClick={(e) => {
            if (e.target === e.currentTarget) setInspectAsset(null)
          }}
          role="dialog"
          aria-modal="true"
          aria-label={inspectAsset.view_label}
        >
          <div className="st-glass-strong at-frame w-full max-w-3xl overflow-hidden rounded-2xl">
            <span className="at-corner" aria-hidden="true" />
            <div className="flex items-center justify-between border-b border-[var(--st-line)] px-4 py-3 text-xs">
              <div className="flex flex-wrap items-center gap-2 font-mono">
                <span className="font-semibold text-[var(--st-ink)]">{inspectAsset.view_label}</span>
                <span className="text-[var(--st-sub)]">
                  {inspectAsset.width}×{inspectAsset.height} · {inspectAsset.origin_kind}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setInspectAsset(null)}
                className="st-btn-ghost p-1"
                aria-label="关闭大图"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="flex max-h-[68vh] items-center justify-center bg-black/80 p-4">
              <img
                src={inspectAsset.file_url}
                alt={inspectAsset.view_label}
                className="max-h-[62vh] max-w-full rounded-lg object-contain shadow-2xl"
              />
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--st-line)] px-4 py-2.5 text-xs">
              <div className="flex items-center gap-2">
                {parseAssetPose(inspectAsset) && (
                  <button
                    type="button"
                    onClick={() => handleJumpToAssetPose(inspectAsset)}
                    className="st-btn-ghost inline-flex items-center gap-1.5 px-2.5 py-1.5 text-[11px]"
                  >
                    <Crosshair className="h-3.5 w-3.5 text-[var(--st-ice)]" />
                    飞跃回原机位微调
                  </button>
                )}
              </div>
              {!archived && (
                <div className="flex flex-wrap items-center gap-2">
                  {viewportMode === 'sim' && (
                    <button
                      type="button"
                      disabled={assetActionBusyId === inspectAsset.asset_id}
                      onClick={() => void handleRetakeReplaceAsset(inspectAsset)}
                      className="st-btn-primary inline-flex items-center gap-1.5 px-3 py-1.5 text-[11px] disabled:opacity-50"
                    >
                      <RefreshCw className="h-3.5 w-3.5" />
                      用当前机位重拍替换
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={assetActionBusyId === inspectAsset.asset_id}
                    onClick={() => triggerFileReplaceAsset(inspectAsset)}
                    className="st-btn-ghost inline-flex items-center gap-1.5 px-2.5 py-1.5 text-[11px] disabled:opacity-50"
                  >
                    <Upload className="h-3.5 w-3.5 text-[var(--st-ice)]" />
                    本地换图替换
                  </button>
                  <button
                    type="button"
                    disabled={assetActionBusyId === inspectAsset.asset_id}
                    onClick={() => void handleDeleteAsset(inspectAsset)}
                    className="st-btn-danger inline-flex items-center gap-1.5 px-2.5 py-1.5 text-[11px] font-medium disabled:opacity-50"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    删除此照片
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Hidden file input for atomic photo replacement */}
      <input
        ref={replaceFileInputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        className="hidden"
        onChange={(e) => void handleFileReplaceChange(e)}
      />

      <ModelRegistryDrawer
        open={modelDrawerOpen}
        onClose={() => setModelDrawerOpen(false)}
        onSelectRecipe={(rid) => {
          setSelectedRecipeOverride(rid)
          setWorkflowStep(3)
          setRightOpen(true)
          toast.success(`已切换配方：${rid}`)
        }}
      />
    </div>
  )
}
