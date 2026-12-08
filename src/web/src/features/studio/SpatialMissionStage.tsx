import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { DragEvent, RefObject } from 'react'
import {
  AlertTriangle,
  ArrowLeft,
  Camera,
  CheckCircle2,
  Compass,
  Cpu,
  Download,
  Eye,
  Film,
  FolderPlus,
  ImagePlus,
  Layers,
  Loader2,
  Play,
  RefreshCw,
  RotateCcw,
  Route,
  Server,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Square,
  Trash2,
  Upload,
  X,
  Zap,
} from 'lucide-react'
import { toast } from 'sonner'
import { ViewerStage } from '../../engine3d/ViewerStage'
import type {
  SimLiveTelemetry,
  VirtualCameraHandle,
  VoxelCoverageReport,
} from '../../engine3d/VirtualCameraCanvas'
import {
  formatApiError,
  jobsApi,
  scenesApi,
  simApi,
  type ArtifactItem,
  type AssetItem,
  type JobRunItem,
  type SceneItem,
} from '../../services/api/client'
import {
  useInvalidateScene,
  useRecipes,
  useSceneAssets,
  useSceneJobs,
  useSceneRevisions,
  useWorkers,
} from '../../services/api/hooks'
import {
  useStudioStore,
  type OcclusionMode,
  type PlatformTheme,
  type SimExhibitPreset,
  type SimLightingPreset,
} from '../../stores/useStudioStore'
import {
  elevationForStep,
  filterReconstructionRecipes,
  postureForStep,
} from './GuidedWorkflowPanel'
import { ModelProofOverlay } from './ModelProofOverlay'

type MissionTrack = 'sim' | 'reconstruct' | 'proof'
type DockPopover = null | 'mission' | 'assets' | 'reconstruct'
type TrainPreset = 'fast' | 'quality'

const PIPELINE_STAGES = [
  { key: 'sfm', label: 'PyCOLMAP 位姿' },
  { key: 'prior', label: '深度先验' },
  { key: 'segate', label: 'B1 SE-Gate 门控' },
  { key: 'train', label: 'CUDA DMOS 训练' },
  { key: 'export', label: 'SOG 封装' },
] as const

const EXHIBIT_OPTIONS: { id: SimExhibitPreset; label: string; hint: string }[] = [
  { id: 'r7', label: 'R7 盲区样件', hint: '遮挡盲区补拍基准' },
  { id: 'cad', label: '航空涡轮 CAD', hint: '复杂金属叶片结构' },
  { id: 'calibration', label: '光学标定仪', hint: '标准几何标定体' },
  { id: 'dl3dv', label: 'DL3DV 室内', hint: '32 视角公开场景' },
  { id: 'self', label: '自建实拍', hint: '本地真机样件' },
]

const LIGHTING_OPTIONS: { id: SimLightingPreset; label: string }[] = [
  { id: 'nordic', label: '雾蓝棚' },
  { id: 'porcelain', label: '瓷白棚' },
  { id: 'twilight', label: '暮光棚' },
  { id: 'gallery', label: '暖画廊' },
]

const OCCLUSION_OPTIONS: { id: OcclusionMode; label: string }[] = [
  { id: 'none', label: '无遮挡' },
  { id: 'wall', label: '遮挡墙' },
  { id: 'pillars', label: '立柱阵列' },
]

function artifactUrl(a: ArtifactItem): string {
  return a.download_url.endsWith('/download')
    ? `${a.download_url}/${encodeURIComponent(a.filename)}`
    : a.download_url
}

function isSplatFile(a: ArtifactItem): boolean {
  const f = a.filename.toLowerCase()
  return f.endsWith('.sog') || f.endsWith('.ply')
}

function isGlbFile(a: ArtifactItem): boolean {
  return a.filename.toLowerCase().endsWith('.glb')
}

function stageIndexFromProgress(stage: string, pct: number): number {
  const s = (stage || '').toLowerCase()
  if (s.includes('export') || s.includes('sog') || s.includes('done') || pct >= 92) return 4
  if (s.includes('se_dgs:step') || s.includes('train') || pct >= 40) return 3
  if (s.includes('se_gate') || s.includes('b1:') || pct >= 35) return 2
  if (s.includes('prior') || s.includes('init') || pct >= 22) return 1
  return 0
}

function isNonMockRecipe(recipeId: string, engineKey: string): boolean {
  return !recipeId.startsWith('mock-') && engineKey !== 'mock_pipeline'
}

export interface SpatialMissionStageProps {
  scene: SceneItem | null
  scenes: SceneItem[]
  disabled?: boolean
  selectedRecipeOverride?: string | null
  cameraRef: RefObject<VirtualCameraHandle | null>
  pipCanvasRef: RefObject<HTMLCanvasElement | null>
  onSelectScene: (sceneId: string) => void
  onSceneCreated: (scene: SceneItem) => void
  onSwitchClassic: () => void
  onOpenRoverCapture: () => void
  onOpenModels: () => void
}

export function SpatialMissionStage({
  scene,
  scenes,
  disabled = false,
  selectedRecipeOverride,
  cameraRef,
  pipCanvasRef,
  onSelectScene,
  onSceneCreated,
  onSwitchClassic,
  onOpenRoverCapture,
  onOpenModels,
}: SpatialMissionStageProps) {
  const sceneId = scene?.scene_id ?? null
  const invalidate = useInvalidateScene(sceneId)

  const { data: assets = [] } = useSceneAssets(sceneId)
  const { data: revisions = [] } = useSceneRevisions(sceneId)
  const { data: jobs = [] } = useSceneJobs(sceneId)
  const { data: allRecipes = [] } = useRecipes()
  const { data: workers = [] } = useWorkers()

  // Store state shared with VirtualCameraCanvas
  const studioTheme = useStudioStore((s) => s.studioTheme)
  const setStudioTheme = useStudioStore((s) => s.setStudioTheme)
  const carrier = useStudioStore((s) => s.carrier)
  const setCarrier = useStudioStore((s) => s.setCarrier)
  const simPose = useStudioStore((s) => s.simPose)
  const updateSimPose = useStudioStore((s) => s.updateSimPose)
  const nbvPlan = useStudioStore((s) => s.nbvPlan)
  const setNbvPlan = useStudioStore((s) => s.setNbvPlan)
  const activeNbvStepIndex = useStudioStore((s) => s.activeNbvStepIndex)
  const setActiveNbvStepIndex = useStudioStore((s) => s.setActiveNbvStepIndex)
  const simExhibitPreset = useStudioStore((s) => s.simExhibitPreset)
  const setSimExhibitPreset = useStudioStore((s) => s.setSimExhibitPreset)
  const simLightingPreset = useStudioStore((s) => s.simLightingPreset)
  const setSimLightingPreset = useStudioStore((s) => s.setSimLightingPreset)
  const occlusionMode = useStudioStore((s) => s.occlusionMode)
  const setOcclusionMode = useStudioStore((s) => s.setOcclusionMode)
  const showVoxels = useStudioStore((s) => s.showVoxels)
  const setShowVoxels = useStudioStore((s) => s.setShowVoxels)
  const showTrajectory = useStudioStore((s) => s.showTrajectory)
  const setShowTrajectory = useStudioStore((s) => s.setShowTrajectory)
  const cameraFov = useStudioStore((s) => s.cameraFov)
  const setCameraFov = useStudioStore((s) => s.setCameraFov)

  // Local A+C stage state
  const [track, setTrack] = useState<MissionTrack>('sim')
  const [viewMode, setViewMode] = useState<'sim' | 'splat' | 'point_cloud'>('sim')
  const [showWelcome, setShowWelcome] = useState<boolean>(() => {
    try {
      return window.sessionStorage.getItem('studio.stage.welcomed') !== '1'
    } catch {
      return true
    }
  })
  const [popover, setPopover] = useState<DockPopover>(null)
  const [drawerOpen, setDrawerOpen] = useState(false)
  const [preset, setPreset] = useState<TrainPreset>('fast')
  const [recipeId, setRecipeId] = useState<string>('se-dgs-gsplat-v1')
  const [selectedJobId, setSelectedJobId] = useState<string | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [dragOver, setDragOver] = useState(false)
  const [shutterFlash, setShutterFlash] = useState(0)
  const [telemetry, setTelemetry] = useState<SimLiveTelemetry | null>(null)
  const [voxelReport, setVoxelReport] = useState<VoxelCoverageReport | null>(null)
  const [autoDemoRunning, setAutoDemoRunning] = useState(false)
  const autoDemoAbortRef = useRef(false)
  const fileInputRef = useRef<HTMLInputElement | null>(null)

  const isDarkTheme = studioTheme === 'obsidian'

  // Filter out all mock recipes; prioritize se-dgs-gsplat-v1
  const recipes = useMemo(
    () =>
      filterReconstructionRecipes(allRecipes)
        .filter((r) => isNonMockRecipe(r.recipe_id, r.engine_key))
        .sort((a, b) => {
          if (a.recipe_id === 'se-dgs-gsplat-v1') return -1
          if (b.recipe_id === 'se-dgs-gsplat-v1') return 1
          return 0
        }),
    [allRecipes],
  )

  useEffect(() => {
    if (selectedRecipeOverride && recipes.some((r) => r.recipe_id === selectedRecipeOverride)) {
      setRecipeId(selectedRecipeOverride)
      return
    }
    if (recipes.length > 0 && !recipes.some((r) => r.recipe_id === recipeId)) {
      setRecipeId(recipes[0].recipe_id)
    }
  }, [recipes, recipeId, selectedRecipeOverride])

  // Online worker inspection
  const realGpuWorker = useMemo(
    () => workers.find((w) => w.status === 'online' && w.has_gpu && !w.is_mock) ?? null,
    [workers],
  )
  const anyWorkerOnline = useMemo(() => workers.some((w) => w.status === 'online'), [workers])

  // Jobs sorting & active inspection
  const sortedJobs = useMemo(
    () => [...jobs].sort((a, b) => b.run_number - a.run_number),
    [jobs],
  )
  const activeRun = useMemo(
    () => sortedJobs.find((j) => j.status === 'queued' || j.status === 'running') ?? null,
    [sortedJobs],
  )
  const latestSucceeded = useMemo(
    () => sortedJobs.find((j) => j.status === 'succeeded' && j.artifacts.length > 0) ?? null,
    [sortedJobs],
  )
  const focusedJob: JobRunItem | null = useMemo(() => {
    if (selectedJobId) {
      const found = sortedJobs.find((j) => j.job_id === selectedJobId)
      if (found) return found
    }
    return latestSucceeded ?? sortedJobs[0] ?? null
  }, [selectedJobId, sortedJobs, latestSucceeded])

  // Resolve 3D artifact URLs for ViewerStage
  const splatUrls = useMemo(() => {
    const jobArts = (focusedJob?.artifacts ?? []).filter(isSplatFile).sort((a, b) => {
      const aSog = a.filename.toLowerCase().endsWith('.sog') ? 0 : 1
      const bSog = b.filename.toLowerCase().endsWith('.sog') ? 0 : 1
      return aSog - bSog
    })
    if (jobArts.length > 0) return jobArts.map(artifactUrl)
    if (scene?.source_kind === 'public_dataset') return ['/showcase-media/dl3dv/scene.sog']
    return []
  }, [focusedJob, scene])

  const pointCloudUrl = useMemo(() => {
    const glb = (focusedJob?.artifacts ?? []).find(isGlbFile)
    if (glb) return artifactUrl(glb)
    if (scene?.source_kind === 'public_dataset') return '/showcase-media/dl3dv/points.glb'
    return null
  }, [focusedJob, scene])

  // Auto-switch to 3DGS stage when a running GPU job finishes!
  const prevActiveIdRef = useRef<string | null>(null)
  useEffect(() => {
    const prev = prevActiveIdRef.current
    prevActiveIdRef.current = activeRun?.job_id ?? null
    if (prev && !activeRun) {
      const done = sortedJobs.find((j) => j.job_id === prev)
      if (done?.status === 'succeeded') {
        setSelectedJobId(done.job_id)
        setTrack('reconstruct')
        setViewMode(done.artifacts.some(isSplatFile) ? 'splat' : 'point_cloud')
        toast.success(`真机 SE-DGS 训练完成 (#${done.run_number})，已直接切入 3DGS 实景舞台`)
      } else if (done?.status === 'failed') {
        setSelectedJobId(done.job_id)
        setTrack('proof')
        toast.error(done.error_message || '重建引擎返回错误，已打开实证诊断台')
      }
    }
  }, [activeRun, sortedJobs])

  // Clean up auto-demo loop on unmount
  useEffect(() => {
    return () => {
      autoDemoAbortRef.current = true
    }
  }, [])

  const dismissWelcome = () => {
    setShowWelcome(false)
    try {
      window.sessionStorage.setItem('studio.stage.welcomed', '1')
    } catch {
      /* ignore */
    }
  }

  // Switch between the 3 C-Style mission tracks
  const enterMissionTrack = useCallback(
    (next: MissionTrack) => {
      dismissWelcome()
      setPopover(null)
      setTrack(next)
      if (next === 'sim') {
        setViewMode('sim')
        setShowTrajectory(true)
        setShowVoxels(true)
      } else if (next === 'reconstruct') {
        if (splatUrls.length > 0) {
          setViewMode('splat')
        } else if (pointCloudUrl) {
          setViewMode('point_cloud')
        } else {
          // Prefer switching to verified RTX 4060 scene if available
          const realScene = scenes.find((s) => s.source_kind === 'user_photo')
          if (realScene && realScene.scene_id !== sceneId) {
            onSelectScene(realScene.scene_id)
          }
          setViewMode('splat')
        }
      }
    },
    [onSelectScene, pointCloudUrl, sceneId, scenes, setShowTrajectory, setShowVoxels, splatUrls.length],
  )

  // Ensure a writable scene exists
  async function ensureWritableScene(defaultPrefix = 'Demo 实验'): Promise<string | null> {
    if (scene && scene.status !== 'archived' && scene.source_kind !== 'public_dataset') {
      return scene.scene_id
    }
    const stamp = new Date().toLocaleTimeString('zh-CN', { hour12: false })
    const created = await scenesApi.create({
      title: `${defaultPrefix} · ${stamp}`,
      description: '由光场任务剧场创建的交互式重建项目',
      source_kind: track === 'sim' ? (carrier === 'arm' ? 'sim_arm' : 'sim_rover') : 'user_photo',
    })
    onSceneCreated(created)
    return created.scene_id
  }

  async function handleCreateNewScene() {
    setBusy('正在创建新项目…')
    try {
      const stamp = new Date().toLocaleTimeString('zh-CN', { hour12: false })
      const created = await scenesApi.create({
        title: `空间 Demo · ${stamp}`,
        description: '光场任务剧场新建演示项目',
        source_kind: 'user_photo',
      })
      onSceneCreated(created)
      setSelectedJobId(null)
      setTrack('reconstruct')
      setPopover('assets')
      toast.success(`已创建「${created.title}」，可直接拖入照片或一键载入 8 帧真机样件`)
    } catch (err) {
      toast.error(formatApiError(err))
    } finally {
      setBusy(null)
    }
  }

  // Capture a single frame from the 3D Virtual Camera
  const captureVirtualFrame = useCallback(
    async (targetSceneId?: string, silent = false) => {
      const blob = await cameraRef.current?.capturePng()
      if (!blob) {
        if (!silent) toast.error('虚拟相机画布尚未就绪')
        return false
      }
      setShutterFlash((k) => k + 1)
      const sid = targetSceneId ?? (await ensureWritableScene('主动补盲仿真'))
      if (!sid) return false
      const carrierTag = carrier === 'arm' ? 'arm' : 'rover'
      const form = new FormData()
      form.append(
        'image',
        new File([blob], `${carrierTag}_az${Math.round(simPose.azimuthDeg)}.png`, {
          type: 'image/png',
        }),
      )
      form.append('view_label', `${carrierTag}_az${Math.round(simPose.azimuthDeg)}_el${Math.round(simPose.elevationDeg)}`)
      form.append('origin_kind', carrier === 'arm' ? 'sim_arm' : 'sim_rover')
      form.append('layout_key', simPose.layoutKey)
      form.append(
        'sim_pose_json',
        JSON.stringify({ carrier, exhibitPreset: simExhibitPreset, ...simPose }),
      )
      await scenesApi.uploadAsset(sid, form)
      invalidate()
      if (!silent) {
        toast.success(`已抓拍视角 AZ ${Math.round(simPose.azimuthDeg)}° · EL ${Math.round(simPose.elevationDeg)}°`)
      }
      return true
    },
    [cameraRef, carrier, invalidate, simExhibitPreset, simPose],
  )

  // One-Click Embodied-NBV Autonomous Blind-Spot Demo!
  async function handleRunAutonomousNbvDemo() {
    if (autoDemoRunning) {
      autoDemoAbortRef.current = true
      setAutoDemoRunning(false)
      return
    }
    dismissWelcome()
    setTrack('sim')
    setViewMode('sim')
    setShowTrajectory(true)
    setShowVoxels(true)
    setAutoDemoRunning(true)
    autoDemoAbortRef.current = false
    setBusy('正在调用 Embodied-NBV 规划主动补盲轨迹…')
    try {
      const plan = await simApi.planNbv({
        carrier,
        total_budget: 6,
        plan_stride: 4,
      })
      setNbvPlan(plan)
      setBusy(null)
      toast.success(
        `NBV 规划完成：${plan.steps.length} 站主动补盲弧线（预计表面覆盖 ${(plan.final_surface_recall * 100).toFixed(1)}%）`,
      )

      for (let i = 0; i < plan.steps.length; i++) {
        if (autoDemoAbortRef.current) break
        const step = plan.steps[i]
        setActiveNbvStepIndex(i)
        updateSimPose({
          azimuthDeg: step.chosen_pose.azimuth_deg,
          elevationDeg: elevationForStep(step),
          distanceM: step.chosen_pose.radius_m,
          posture: postureForStep(step),
        })
        await new Promise((r) => setTimeout(r, 850))
        if (autoDemoAbortRef.current) break
        setShutterFlash((k) => k + 1)
        await new Promise((r) => setTimeout(r, 350))
      }
      if (!autoDemoAbortRef.current) {
        toast.success('主动补盲巡检演练完成！可点击「真机 3D 重建」查看或运行真机 SE-DGS 模型')
      }
    } catch (err) {
      toast.error(formatApiError(err))
    } finally {
      setBusy(null)
      setAutoDemoRunning(false)
    }
  }

  // Upload local photos or MP4
  async function handleIngestFiles(list: FileList | File[]) {
    if (disabled) return
    const files = Array.from(list)
    if (files.length === 0) return
    const videos = files.filter((f) => f.type.startsWith('video/') || f.name.toLowerCase().endsWith('.mp4'))
    const images = files.filter(
      (f) => f.type.startsWith('image/') || /\.(jpe?g|png|webp)$/i.test(f.name),
    )
    if (images.length === 0 && videos.length === 0) {
      toast.error('请拖入 JPG / PNG / WEBP 照片或 MP4 环绕视频')
      return
    }
    setBusy('正在导入多视角素材…')
    try {
      const sid = await ensureWritableScene('实拍重建 Demo')
      if (!sid) return
      let added = 0
      for (let i = 0; i < images.length; i++) {
        setBusy(`上传照片 ${i + 1}/${images.length}…`)
        const fd = new FormData()
        fd.append('image', images[i])
        fd.append('view_label', images[i].name.replace(/\.[^.]+$/, '').slice(0, 48) || `view-${i + 1}`)
        fd.append('origin_kind', 'user_photo')
        await scenesApi.uploadAsset(sid, fd)
        added++
      }
      for (const vid of videos) {
        setBusy(`抽取视频关键帧 ${vid.name}…`)
        const imp = await scenesApi.uploadVideo(sid, vid, {
          start_seconds: 0,
          fps: 1.5,
          max_frames: 12,
        })
        if (imp.candidates.length > 0) {
          await scenesApi.importVideoCandidates(sid, imp.video_id, {
            candidate_ids: imp.candidates.map((c) => c.candidate_id),
            view_label_prefix: 'video',
          })
          added += imp.candidates.length
        }
      }
      invalidate()
      toast.success(`已导入 ${added} 帧实拍素材，点击底栏按钮即可在本机 GPU 启动真机 SE-DGS 训练`)
    } catch (err) {
      toast.error(formatApiError(err))
    } finally {
      setBusy(null)
    }
  }

  // Load 8 verified real self-capture frames
  async function handleLoadSample8() {
    setBusy('正在载入 8 帧实拍样件…')
    try {
      const sid = await ensureWritableScene('自采 8 帧复现')
      if (!sid) return
      let added = 0
      for (let i = 1; i <= 8; i++) {
        const name = `self-${String(i).padStart(2, '0')}.webp`
        setBusy(`载入实拍样件 ${i}/8…`)
        const resp = await fetch(`/self-capture/sample-frames/${name}`)
        if (!resp.ok) throw new Error(`读取样例帧 ${name} 失败`)
        const blob = await resp.blob()
        const fd = new FormData()
        fd.append('image', new File([blob], name, { type: blob.type || 'image/webp' }))
        fd.append('view_label', `self-${String(i).padStart(2, '0')}`)
        fd.append('origin_kind', 'user_photo')
        await scenesApi.uploadAsset(sid, fd)
        added++
      }
      invalidate()
      toast.success(`已载入 ${added} 帧实拍样件，现在可直接点击「RTX 4060 一键重建」`)
    } catch (err) {
      toast.error(formatApiError(err))
    } finally {
      setBusy(null)
    }
  }

  // One-click real NVIDIA GPU SE-DGS submission
  async function handleOneClickTrain() {
    if (!sceneId || disabled) return
    if (assets.length < 3) {
      setPopover('assets')
      toast.error('至少需要 3 帧照片（建议 8 帧高重叠环绕实拍）才能运行真实 PyCOLMAP + SE-DGS')
      return
    }
    setBusy('正在冻结版本并提交至本机 NVIDIA GPU 算力队列…')
    try {
      let revId = revisions[0]?.revision_id
      const latestAssetCount = revisions[0]?.asset_ids.length ?? 0
      if (!revId || latestAssetCount !== assets.length) {
        const rev = await scenesApi.createRevision(
          sceneId,
          assets.map((a) => a.asset_id),
        )
        revId = rev.revision_id
      }
      const chosenRecipe = recipeId || recipes[0]?.recipe_id || 'se-dgs-gsplat-v1'
      const paramsOverride: Record<string, unknown> =
        chosenRecipe === 'se-dgs-gsplat-v1'
          ? preset === 'fast'
            ? { steps: 180, local_max_steps: 180, max_side: 224 }
            : { steps: 450, local_max_steps: 450, max_side: 256 }
          : {}
      const job = await jobsApi.submit({
        scene_id: sceneId,
        revision_id: revId,
        recipe_id: chosenRecipe,
        params_override: paramsOverride,
      })
      setSelectedJobId(job.job_id)
      setPopover(null)
      setTrack('reconstruct')
      invalidate()
      toast.success(
        `已提交真实 GPU 作业 #${job.run_number}（${chosenRecipe} · ${preset === 'fast' ? '180 步极速档' : '450 步精训档'}）`,
      )
    } catch (err) {
      toast.error(formatApiError(err))
    } finally {
      setBusy(null)
    }
  }

  async function handleDeleteAsset(asset: AssetItem) {
    if (!sceneId || disabled) return
    try {
      await scenesApi.withdrawAsset(sceneId, asset.asset_id, true)
      invalidate()
      toast.success(`已移除 ${asset.view_label}`)
    } catch (err) {
      toast.error(formatApiError(err))
    }
  }

  async function handleDeleteJob(job: JobRunItem) {
    if (disabled) return
    try {
      await jobsApi.remove(job.job_id)
      if (selectedJobId === job.job_id) setSelectedJobId(null)
      invalidate()
      toast.success(`已删除运行记录 #${job.run_number}`)
    } catch (err) {
      toast.error(formatApiError(err))
    }
  }

  const onDropStage = (e: DragEvent) => {
    e.preventDefault()
    setDragOver(false)
    if (e.dataTransfer.files?.length) {
      dismissWelcome()
      setTrack('reconstruct')
      void handleIngestFiles(e.dataTransfer.files)
    }
  }

  const activeStageIdx = activeRun
    ? stageIndexFromProgress(activeRun.progress_stage, activeRun.progress_pct)
    : -1

  const coveragePct = voxelReport
    ? Math.round(voxelReport.coveragePct)
    : nbvPlan
      ? Math.round(nbvPlan.final_surface_recall * 100)
      : null

  return (
    <div
      className="relative h-full w-full overflow-hidden select-none"
      data-theme={studioTheme}
      onDragOver={(e) => {
        e.preventDefault()
        setDragOver(true)
      }}
      onDragLeave={() => setDragOver(false)}
      onDrop={onDropStage}
    >
      {/* Hidden multi-file picker */}
      <input
        ref={fileInputRef}
        type="file"
        multiple
        accept="image/jpeg,image/png,image/webp,video/mp4"
        className="hidden"
        onChange={(e) => {
          if (e.target.files?.length) void handleIngestFiles(e.target.files)
          e.target.value = ''
        }}
      />

      {/* ══ LAYER 0: 100% FULL-BLEED 3D OPTICAL STAGE ══ */}
      <div className="absolute inset-0 z-0">
        {viewMode !== 'sim' && splatUrls.length === 0 && !pointCloudUrl ? (
          /* Clean Light-Field Dropzone Stage when reconstructing an empty scene */
          <div className="flex h-full w-full flex-col items-center justify-center gap-5 px-6 text-center">
            <div className="st-glass-strong max-w-xl rounded-3xl p-8">
              <div className="mx-auto inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--st-accent-soft)] text-[var(--st-accent-ink)]">
                <Upload className="h-6 w-6" />
              </div>
              <h2 className="mt-4 text-lg font-semibold text-[var(--st-ink)]">
                拖入实拍多视角照片 / MP4，本地 NVIDIA RTX 4060 真机重建 3DGS
              </h2>
              <p className="mt-2 text-xs leading-relaxed text-[var(--st-sub)]">
                建议围绕目标拍摄 8–16 张相邻重叠 ≥ 60% 的照片，系统将执行真实 PyCOLMAP SfM + B1 SE-Gate 三态门控 + PyTorch CUDA DMOS 3DGS 训练并生成可旋转的 PlayCanvas .SOG 模型。
              </p>
              <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
                <button
                  type="button"
                  disabled={busy !== null}
                  onClick={() => fileInputRef.current?.click()}
                  className="st-cta-gradient inline-flex items-center gap-1.5 rounded-xl px-4 py-2.5 text-xs"
                >
                  <ImagePlus className="h-4 w-4" /> 选择我的照片 / MP4
                </button>
                <button
                  type="button"
                  disabled={busy !== null}
                  onClick={() => void handleLoadSample8()}
                  className="st-btn-ghost inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-medium"
                >
                  <Sparkles className="h-4 w-4 text-[var(--st-accent-ink)]" /> 一键载入 8 帧真机样件
                </button>
              </div>
            </div>
          </div>
        ) : (
          <ViewerStage
            mode={viewMode}
            carrier={carrier}
            simPose={simPose}
            nbvSteps={nbvPlan?.steps}
            activeNbvStepIndex={activeNbvStepIndex}
            exhibitPreset={simExhibitPreset}
            lightingPreset={simLightingPreset}
            cameraView="studio"
            pipVisible={viewMode === 'sim' && track !== 'proof'}
            showGrid
            showFrustum
            showTrajectory={showTrajectory}
            showVoxels={showVoxels}
            occlusionMode={occlusionMode}
            cameraFov={cameraFov}
            pipCanvasRef={pipCanvasRef}
            onSelectNbvStep={(idx) => {
              setActiveNbvStepIndex(idx)
              const step = nbvPlan?.steps[idx]
              if (step) {
                updateSimPose({
                  azimuthDeg: step.chosen_pose.azimuth_deg,
                  elevationDeg: elevationForStep(step),
                  distanceM: step.chosen_pose.radius_m,
                  posture: postureForStep(step),
                })
              }
            }}
            onTelemetry={setTelemetry}
            onVoxelReport={setVoxelReport}
            cameraRef={cameraRef}
            pointCloudUrl={pointCloudUrl}
            splatUrls={splatUrls}
            lightBg={!isDarkTheme}
          />
        )}
      </div>

      {/* Soft edge vignette */}
      <div className="st-stage-vignette absolute inset-0 z-[1]" />

      {/* Optical shutter flash */}
      {shutterFlash > 0 && (
        <div key={shutterFlash} className="st-shutter-flash absolute inset-0 z-30 bg-white/80" />
      )}

      {/* Drag-and-drop overlay */}
      {dragOver && (
        <div className="pointer-events-none absolute inset-4 z-40 flex items-center justify-center rounded-3xl border-2 border-dashed border-[var(--st-accent)] bg-[var(--st-accent-soft)] backdrop-blur-md">
          <div className="st-glass-strong rounded-2xl px-6 py-4 text-center">
            <Upload className="mx-auto h-7 w-7 text-[var(--st-accent)]" />
            <div className="mt-2 text-sm font-semibold text-[var(--st-ink)]">
              松开鼠标立即导入照片 / MP4 至当前项目
            </div>
          </div>
        </div>
      )}

      {/* ══ LAYER 1: SLENDER FLOATING TOP COMMAND BAR ══ */}
      <header className="pointer-events-none absolute inset-x-3 top-3 z-20 flex flex-wrap items-center justify-between gap-2">
        {/* Left: Brand + 3-Task Segmented Switcher + Scene Selector */}
        <div className="st-glass pointer-events-auto flex flex-wrap items-center gap-2 rounded-2xl px-2.5 py-1.5">
          <span className="hidden items-center gap-1.5 rounded-xl bg-[var(--st-accent-soft)] px-2.5 py-1 font-mono text-[10px] font-semibold tracking-[0.12em] text-[var(--st-accent-ink)] xl:inline-flex">
            <Sparkles className="h-3 w-3" /> 光场任务剧场
          </span>

          {/* 3-Task C-Mode Segmented Control */}
          <div
            className="flex items-center gap-0.5 rounded-xl border border-[var(--st-line)] bg-[var(--st-input)] p-0.5"
            role="tablist"
            aria-label="切换工作台任务模式"
          >
            {(
              [
                ['sim', '① 主动补盲仿真', Route],
                ['reconstruct', '② 真机 3D 重建', Cpu],
                ['proof', '③ 模型层实证', ShieldCheck],
              ] as const
            ).map(([id, label, Icon]) => {
              const active = track === id
              return (
                <button
                  key={id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => enterMissionTrack(id)}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-[11.5px] font-medium transition ${
                    active
                      ? 'bg-[var(--st-accent)] text-white shadow-sm'
                      : 'text-[var(--st-sub)] hover:text-[var(--st-ink)]'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  <span>{label}</span>
                </button>
              )
            })}
          </div>

          <button
            type="button"
            onClick={onOpenRoverCapture}
            className="st-btn-primary inline-flex shrink-0 items-center gap-1.5 px-3 py-1.5 text-xs font-semibold"
            title="检查小车与相机连接、实时预览并录制实车视频"
          >
            <Camera className="h-3.5 w-3.5" /> 04 小车实拍
          </button>

          {/* Compact Scene Picker */}
          <select
            value={scene?.scene_id ?? ''}
            onChange={(e) => {
              setSelectedJobId(null)
              onSelectScene(e.target.value)
            }}
            className="st-input max-w-[215px] px-2 py-1 text-[11.5px]"
            aria-label="切换当前项目"
          >
            {scenes.length === 0 && <option value="">暂无项目</option>}
            {scenes.map((s) => (
              <option key={s.scene_id} value={s.scene_id}>
                {s.title}
              </option>
            ))}
          </select>

          <button
            type="button"
            disabled={busy !== null}
            onClick={() => void handleCreateNewScene()}
            className="st-btn-ghost inline-flex items-center gap-1 px-2 py-1 text-[11px]"
            title="新建一个干净的 Demo 项目"
          >
            <FolderPlus className="h-3.5 w-3.5" /> 新建
          </button>
        </div>

        {/* Right: GPU Telemetry + 3-Theme + Engineering Drawer + Classic Switch (ALL inside st-glass!) */}
        <div className="st-glass pointer-events-auto flex items-center gap-1.5 rounded-2xl px-2.5 py-1.5">
          <button
            type="button"
            onClick={() => enterMissionTrack('proof')}
            className="inline-flex items-center gap-1.5 rounded-full border border-[var(--st-line)] bg-[var(--st-card)] px-2.5 py-1 font-mono text-[10.5px] text-[var(--st-ink)] transition hover:border-[var(--st-accent)]"
            title="点击打开模型层实证透视台"
          >
            <span
              className={`h-2 w-2 rounded-full ${
                realGpuWorker
                  ? 'bg-emerald-500 shadow-[0_0_8px_#10b981]'
                  : anyWorkerOnline
                    ? 'bg-amber-400'
                    : 'bg-slate-400'
              }`}
            />
            {realGpuWorker
              ? realGpuWorker.hardware_profile === 'rtx-4060-local'
                ? 'NVIDIA RTX 4060 在线'
                : 'NVIDIA GPU 在线'
              : anyWorkerOnline
                ? '仅回放 Worker'
                : 'Worker 离线'}
          </button>

          {/* 3-Theme Switcher */}
          <div
            className="hidden items-center gap-0.5 rounded-full border border-[var(--st-line)] bg-[var(--st-input)] p-0.5 md:flex"
            role="group"
            aria-label="切换光场主题"
          >
            {(
              [
                ['mist', '雾蓝'],
                ['ceramic', '瓷白'],
                ['obsidian', '曜夜'],
              ] as [PlatformTheme, string][]
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setStudioTheme(id)}
                className={`rounded-full px-2 py-0.5 font-mono text-[10px] transition ${
                  studioTheme === id
                    ? 'bg-[var(--st-accent)] font-semibold text-white'
                    : 'text-[var(--st-sub)] hover:text-[var(--st-ink)]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setDrawerOpen((v) => !v)}
            className={`st-btn-ghost inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium ${
              drawerOpen ? 'is-active' : ''
            }`}
          >
            <SlidersHorizontal className="h-3.5 w-3.5" /> 专家抽屉
          </button>

          <button
            type="button"
            onClick={onSwitchClassic}
            className="st-btn-ghost hidden items-center gap-1 px-2.5 py-1 text-[11px] sm:inline-flex"
            title="切换到传统三栏仿真仪控台"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> 经典台
          </button>
        </div>
      </header>

      {/* ══ FLOATING TOP-CENTER: LIVE GPU PIPELINE PROGRESS OR VIEWPORT SWITCHER ══ */}
      {track !== 'proof' && (
        <div className="pointer-events-none absolute top-[66px] left-1/2 z-20 -translate-x-1/2">
          {activeRun ? (
            <div className="st-glass-strong pointer-events-auto relative overflow-hidden rounded-2xl px-4 py-2.5">
              <div className="st-scanline pointer-events-none absolute inset-0" />
              <div className="relative flex flex-wrap items-center gap-3">
                <span className="inline-flex items-center gap-1.5 font-mono text-[11px] font-semibold text-[var(--st-accent-ink)]">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  RTX 4060 真机运行中 · {activeRun.progress_pct}%
                </span>
                <div className="flex items-center gap-1">
                  {PIPELINE_STAGES.map((st, idx) => {
                    const done = idx < activeStageIdx
                    const curr = idx === activeStageIdx
                    return (
                      <span
                        key={st.key}
                        className={`rounded-full px-2 py-0.5 font-mono text-[9.5px] ${
                          curr
                            ? 'bg-[var(--st-accent)] font-semibold text-white'
                            : done
                              ? 'bg-emerald-500/20 text-emerald-600 dark:text-emerald-300'
                              : 'bg-[var(--st-card)] text-[var(--st-mute)]'
                        }`}
                      >
                        {st.label}
                      </span>
                    )
                  })}
                </div>
                <span className="font-mono text-[10px] text-[var(--st-sub)]">
                  {activeRun.progress_stage}
                </span>
              </div>
            </div>
          ) : (
            <div className="st-glass pointer-events-auto flex items-center gap-1 rounded-full p-1">
              {(
                [
                  ['sim', '虚拟仿真试验场', Compass],
                  ['splat', '3DGS 高斯实景 (.sog)', Sparkles],
                  ['point_cloud', '净化点云 (.glb)', Layers],
                ] as const
              ).map(([m, label, Icon]) => {
                const isActive = viewMode === m
                const disabledMode =
                  (m === 'splat' && splatUrls.length === 0) ||
                  (m === 'point_cloud' && !pointCloudUrl)
                return (
                  <button
                    key={m}
                    type="button"
                    disabled={disabledMode}
                    onClick={() => {
                      setViewMode(m)
                      if (m === 'sim') setTrack('sim')
                      else setTrack('reconstruct')
                    }}
                    className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-medium transition disabled:opacity-40 ${
                      isActive
                        ? 'bg-[var(--st-accent)] text-white shadow-sm'
                        : 'text-[var(--st-sub)] hover:text-[var(--st-ink)]'
                    }`}
                  >
                    <Icon className="h-3 w-3" /> {label}
                  </button>
                )
              })}
              {focusedJob?.status === 'succeeded' && (
                <button
                  type="button"
                  onClick={() => setTrack('proof')}
                  className="inline-flex items-center gap-1 rounded-full border border-emerald-500/35 bg-emerald-500/15 px-2.5 py-1 font-mono text-[10.5px] font-semibold text-emerald-700 transition hover:bg-emerald-500/25 dark:text-emerald-300"
                >
                  <ShieldCheck className="h-3 w-3" />
                  {typeof focusedJob.metrics?.psnr_mean === 'number'
                    ? `PSNR ${focusedJob.metrics.psnr_mean.toFixed(2)} dB · 看实证`
                    : '查看真机实证'}
                </button>
              )}
            </div>
          )}
        </div>
      )}

      {/* ══ C-STYLE 3-ENTRY ZERO-BARRIER MISSION WELCOME CARDS ══ */}
      {showWelcome && track !== 'proof' && (
        <div className="pointer-events-auto absolute inset-0 z-30 flex items-center justify-center bg-black/20 p-4 backdrop-blur-[3px]">
          <div className="st-glass-strong st-anim-up w-full max-w-[920px] rounded-3xl p-6 sm:p-7">
            <div className="flex items-start justify-between gap-4">
              <div>
                <div className="inline-flex items-center gap-1.5 rounded-full bg-[var(--st-accent-soft)] px-3 py-1 font-mono text-[10px] font-semibold tracking-[0.14em] text-[var(--st-accent-ink)]">
                  <Sparkles className="h-3 w-3" /> 行视棱境 · EMBEDDED SPATIAL MISSION STAGE
                </div>
                <h1 className="mt-2.5 text-xl font-bold tracking-tight text-[var(--st-ink)] sm:text-2xl">
                  你想从哪个任务开始？3 种零门槛入口，即点即用
                </h1>
                <p className="mt-1 text-xs text-[var(--st-sub)]">
                  融合虚拟具身补盲仿真与本机 NVIDIA RTX 4060 真实 SE-DGS 3DGS 训练，随时可在顶部一行切换。
                </p>
              </div>
              <button
                type="button"
                onClick={dismissWelcome}
                className="st-btn-ghost inline-flex h-8 w-8 shrink-0 items-center justify-center"
                title="直接进入当前 3D 舞台"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-5 grid gap-3.5 md:grid-cols-3">
              {/* Card 1: Embodied-NBV Sim */}
              <button
                type="button"
                onClick={() => {
                  enterMissionTrack('sim')
                  void handleRunAutonomousNbvDemo()
                }}
                className="st-mission-card group flex flex-col justify-between rounded-2xl p-5 text-left"
              >
                <div>
                  <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-sky-500/15 text-sky-600 dark:text-sky-300">
                    <Route className="h-5 w-5" />
                  </span>
                  <div className="mt-3 flex items-center gap-2">
                    <span className="font-mono text-[10px] font-semibold text-[var(--st-accent-ink)]">
                      01 · ZERO ASSETS
                    </span>
                    <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-medium text-emerald-700 dark:text-emerald-300">
                      推荐演示
                    </span>
                  </div>
                  <h3 className="mt-1.5 text-base font-semibold text-[var(--st-ink)]">
                    体验机器人主动补盲
                  </h3>
                  <p className="mt-1.5 text-xs leading-relaxed text-[var(--st-sub)]">
                    直接进入 3D 光场试验场，观察巡检小车/机械臂沿 Embodied-NBV 规划弧线绕行补拍，实时看盲区体素从红变绿。
                  </p>
                </div>
                <div className="mt-4 inline-flex items-center gap-1 text-xs font-semibold text-[var(--st-accent-ink)] group-hover:translate-x-0.5 transition">
                  立即启动自动补盲演练 →
                </div>
              </button>

              {/* Card 2: Real RTX 4060 SE-DGS Demo */}
              <button
                type="button"
                onClick={() => enterMissionTrack('reconstruct')}
                className="st-mission-card group flex flex-col justify-between rounded-2xl p-5 text-left"
              >
                <div>
                  <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-teal-500/15 text-teal-600 dark:text-teal-300">
                    <Cpu className="h-5 w-5" />
                  </span>
                  <div className="mt-3 flex items-center gap-2">
                    <span className="font-mono text-[10px] font-semibold text-[var(--st-accent-ink)]">
                      02 · REAL GPU
                    </span>
                    <span className="rounded-full bg-[var(--st-accent-soft)] px-2 py-0.5 text-[10px] font-medium text-[var(--st-accent-ink)]">
                      NVIDIA RTX 4060
                    </span>
                  </div>
                  <h3 className="mt-1.5 text-base font-semibold text-[var(--st-ink)]">
                    拍图秒变真机 3D Demo
                  </h3>
                  <p className="mt-1.5 text-xs leading-relaxed text-[var(--st-sub)]">
                    拖入实拍多视角照片/MP4 或检视已跑通的 8 帧真机样件，在本机 GPU 上运行完整 PyCOLMAP + B1 SE-Gate + 3DGS 训练。
                  </p>
                </div>
                <div className="mt-4 inline-flex items-center gap-1 text-xs font-semibold text-[var(--st-accent-ink)] group-hover:translate-x-0.5 transition">
                  进入真机 3D 重建舞台 →
                </div>
              </button>

              {/* Card 3: SE-DGS Model Proof Inspector */}
              <button
                type="button"
                onClick={() => enterMissionTrack('proof')}
                className="st-mission-card group flex flex-col justify-between rounded-2xl p-5 text-left"
              >
                <div>
                  <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-300">
                    <ShieldCheck className="h-5 w-5" />
                  </span>
                  <div className="mt-3 flex items-center gap-2">
                    <span className="font-mono text-[10px] font-semibold text-emerald-700 dark:text-emerald-300">
                      03 · PROOF AUDIT
                    </span>
                    <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-medium text-emerald-700 dark:text-emerald-300">
                      is_mock = false
                    </span>
                  </div>
                  <h3 className="mt-1.5 text-base font-semibold text-[var(--st-ink)]">
                    模型层实证透视室
                  </h3>
                  <p className="mt-1.5 text-xs leading-relaxed text-[var(--st-sub)]">
                    直接核验本机 RTX 4060 真实 Loss 下降曲线、B1 SE-Gate 三态诊断原图、PSNR/SSIM 与可逐字节下载的 .SOG/.PLY/CSV 落盘文件。
                  </p>
                </div>
                <div className="mt-4 inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 dark:text-emerald-300 group-hover:translate-x-0.5 transition">
                  打开模型层实证核验 →
                </div>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ══ LAYER 2: MODEL PROOF OVERLAY (TRACK 3) ══ */}
      {track === 'proof' && (
        <ModelProofOverlay
          job={focusedJob}
          workers={workers}
          onClose={() => {
            setTrack(viewMode === 'sim' ? 'sim' : 'reconstruct')
          }}
          onOpenSplat={() => {
            setTrack('reconstruct')
            setViewMode('splat')
          }}
          onRunNow={() => {
            setTrack('reconstruct')
            void handleOneClickTrain()
          }}
        />
      )}

      {/* ══ FLOATING SIM TELEMETRY + ONBOARD PiP (SIM MODE ONLY) ══ */}
      {viewMode === 'sim' && track !== 'proof' && (
        <>
          {/* Compact Left-Bottom Telemetry Pill */}
          <div className="st-glass pointer-events-auto absolute bottom-[92px] left-4 z-20 hidden w-[238px] rounded-2xl p-3 sm:block">
            <div className="flex items-center justify-between font-mono text-[10px] uppercase tracking-wider text-[var(--st-accent-ink)]">
              <span>{carrier === 'rover' ? '巡检小车 · ROVER' : '机械臂 · 6-DOF ARM'}</span>
              {coveragePct !== null && (
                <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 font-semibold text-emerald-700 dark:text-emerald-300">
                  覆盖 {coveragePct}%
                </span>
              )}
            </div>
            <div className="mt-2 grid grid-cols-3 gap-1.5 font-mono text-[10.5px]">
              <div className="rounded-lg bg-[var(--st-card)] px-2 py-1 text-center">
                <div className="text-[9px] text-[var(--st-mute)]">AZ</div>
                <div className="font-semibold text-[var(--st-ink)]">
                  {Math.round(simPose.azimuthDeg)}°
                </div>
              </div>
              <div className="rounded-lg bg-[var(--st-card)] px-2 py-1 text-center">
                <div className="text-[9px] text-[var(--st-mute)]">EL</div>
                <div className="font-semibold text-[var(--st-ink)]">
                  {Math.round(simPose.elevationDeg)}°
                </div>
              </div>
              <div className="rounded-lg bg-[var(--st-card)] px-2 py-1 text-center">
                <div className="text-[9px] text-[var(--st-mute)]">DIST</div>
                <div className="font-semibold text-[var(--st-ink)]">
                  {simPose.distanceM.toFixed(2)}m
                </div>
              </div>
            </div>
            {telemetry && (
              <div className="mt-1.5 flex items-center justify-between font-mono text-[9.5px] text-[var(--st-sub)]">
                <span>实时渲染 {Math.round(telemetry.fps)} FPS</span>
                <span>{voxelReport ? `${voxelReport.observedCount}/${voxelReport.totalVoxels} 体素` : 'NBV 待命'}</span>
              </div>
            )}
          </div>

          {/* Bottom-Right Onboard First-Person Camera PiP */}
          <div className="st-pip pointer-events-auto absolute right-4 bottom-[92px] z-20 hidden w-[236px] overflow-hidden rounded-2xl md:block">
            <div className="flex items-center justify-between border-b border-white/10 px-2.5 py-1.5 font-mono text-[9.5px] text-sky-200">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-400" />
                机载第一视角相机 · PiP
              </span>
              <span className="text-slate-400">{cameraFov}° FOV</span>
            </div>
            <div className="relative aspect-[16/10] w-full bg-[#050912]">
              <canvas ref={pipCanvasRef} className="h-full w-full object-cover" />
              <div className="st-pip-grid pointer-events-none absolute inset-0" />
            </div>
            <div className="flex items-center justify-between gap-2 px-2.5 py-1.5">
              <span className="font-mono text-[9.5px] text-slate-300">
                已存 {assets.length} 帧
              </span>
              <button
                type="button"
                disabled={busy !== null || disabled}
                onClick={() => void captureVirtualFrame()}
                className="inline-flex items-center gap-1 rounded-lg bg-sky-500/25 px-2 py-1 font-mono text-[10px] font-semibold text-sky-100 transition hover:bg-sky-500/40 disabled:opacity-40"
              >
                <Camera className="h-3 w-3" /> 抓拍视角
              </button>
            </div>
          </div>
        </>
      )}

      {/* ══ FLOATING POPOVER ABOVE BOTTOM DOCK ══ */}
      {popover !== null && (
        <div className="pointer-events-auto absolute bottom-[88px] left-1/2 z-30 w-[min(94vw,660px)] -translate-x-1/2">
          <div className="st-glass-strong st-anim-up rounded-2xl p-4">
            <div className="mb-3 flex items-center justify-between">
              <div className="font-mono text-[10.5px] font-semibold uppercase tracking-wider text-[var(--st-accent-ink)]">
                {popover === 'mission' && '① 选定任务目标、载体与试验场'}
                {popover === 'assets' && `② 多视角素材管理（当前 ${assets.length} 帧）`}
                {popover === 'reconstruct' && '③ 本机 NVIDIA GPU · SE-DGS 实跑配置'}
              </div>
              <button
                type="button"
                onClick={() => setPopover(null)}
                className="st-btn-ghost inline-flex h-6 w-6 items-center justify-center"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>

            {popover === 'mission' && (
              <div className="space-y-3">
                <div className="grid grid-cols-2 gap-2">
                  {(
                    [
                      ['rover', '轮式巡检小车 (Rover)', '地面环绕低仰角补盲'],
                      ['arm', '6-DoF 工业机械臂 (Arm)', '半球空间多仰角扫拍'],
                    ] as const
                  ).map(([id, title, sub]) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => {
                        setCarrier(id)
                        setViewMode('sim')
                        setTrack('sim')
                      }}
                      className={`rounded-xl border p-2.5 text-left transition ${
                        carrier === id
                          ? 'border-[var(--st-accent)] bg-[var(--st-accent-soft)]'
                          : 'border-[var(--st-line)] bg-[var(--st-card)] hover:bg-[var(--st-card-hover)]'
                      }`}
                    >
                      <div className="text-xs font-semibold text-[var(--st-ink)]">{title}</div>
                      <div className="mt-0.5 text-[10.5px] text-[var(--st-sub)]">{sub}</div>
                    </button>
                  ))}
                </div>
                <div>
                  <div className="mb-1.5 font-mono text-[10px] text-[var(--st-sub)]">目标展品样件</div>
                  <div className="flex flex-wrap gap-1.5">
                    {EXHIBIT_OPTIONS.map((ex) => (
                      <button
                        key={ex.id}
                        type="button"
                        onClick={() => {
                          setSimExhibitPreset(ex.id)
                          setViewMode('sim')
                          setTrack('sim')
                        }}
                        className={`rounded-lg border px-2.5 py-1.5 text-xs transition ${
                          simExhibitPreset === ex.id
                            ? 'border-[var(--st-accent)] bg-[var(--st-accent)] font-semibold text-white'
                            : 'border-[var(--st-line)] bg-[var(--st-card)] text-[var(--st-ink)] hover:bg-[var(--st-card-hover)]'
                        }`}
                      >
                        {ex.label}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--st-line)] pt-2.5">
                  <div className="flex items-center gap-1.5">
                    <span className="font-mono text-[10px] text-[var(--st-sub)]">遮挡环境：</span>
                    {OCCLUSION_OPTIONS.map((o) => (
                      <button
                        key={o.id}
                        type="button"
                        onClick={() => setOcclusionMode(o.id)}
                        className={`rounded-md px-2 py-0.5 text-[11px] ${
                          occlusionMode === o.id
                            ? 'bg-[var(--st-accent-soft)] font-semibold text-[var(--st-accent-ink)]'
                            : 'text-[var(--st-sub)] hover:text-[var(--st-ink)]'
                        }`}
                      >
                        {o.label}
                      </button>
                    ))}
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setPopover(null)
                      setShowWelcome(true)
                    }}
                    className="font-mono text-[10.5px] text-[var(--st-accent-ink)] hover:underline"
                  >
                    重新打开 3 入口引导卡 →
                  </button>
                </div>
              </div>
            )}

            {popover === 'assets' && (
              <div className="space-y-3">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={busy !== null || disabled}
                    onClick={() => fileInputRef.current?.click()}
                    className="st-cta-gradient inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs"
                  >
                    <ImagePlus className="h-3.5 w-3.5" /> 上传照片 / MP4
                  </button>
                  <button
                    type="button"
                    disabled={busy !== null || disabled}
                    onClick={() => void handleLoadSample8()}
                    className="st-btn-ghost inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium"
                  >
                    <Sparkles className="h-3.5 w-3.5 text-[var(--st-accent-ink)]" /> 一键载入 8 帧真机样件
                  </button>
                  {viewMode === 'sim' && (
                    <button
                      type="button"
                      disabled={busy !== null || disabled}
                      onClick={() => void captureVirtualFrame()}
                      className="st-btn-ghost inline-flex items-center gap-1.5 px-3 py-2 text-xs"
                    >
                      <Camera className="h-3.5 w-3.5" /> 抓拍当前虚拟视角
                    </button>
                  )}
                </div>

                {assets.length > 0 ? (
                  <div className="st-scroll flex gap-2 overflow-x-auto pb-1">
                    {assets.map((a) => (
                      <div
                        key={a.asset_id}
                        className="group relative h-20 w-24 shrink-0 overflow-hidden rounded-xl border border-[var(--st-line)] bg-black/10"
                      >
                        <img
                          src={a.file_url}
                          alt={a.view_label}
                          className="h-full w-full object-cover"
                        />
                        <div className="absolute inset-x-0 bottom-0 truncate bg-black/65 px-1.5 py-0.5 font-mono text-[9px] text-white">
                          {a.view_label}
                        </div>
                        {!disabled && (
                          <button
                            type="button"
                            onClick={() => void handleDeleteAsset(a)}
                            className="absolute top-1 right-1 hidden h-5 w-5 items-center justify-center rounded-full bg-rose-500/90 text-white group-hover:flex"
                            title="删除该帧"
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="rounded-xl bg-[var(--st-card)] p-3 text-xs text-[var(--st-sub)]">
                    当前项目暂无视角素材；可直接把多视角照片/MP4 拖进页面任意位置，或点上方按钮载入 8 帧真机实拍样件。
                  </p>
                )}
              </div>
            )}

            {popover === 'reconstruct' && (
              <div className="space-y-3">
                <div className="grid grid-cols-2 gap-2">
                  {(
                    [
                      ['fast', '⚡ 现场极速档', '180 步 · RTX 4060 约 18–25 秒出图'],
                      ['quality', '✦ 标准精训档', '450 步 · 更高几何细节与 PSNR'],
                    ] as const
                  ).map(([id, title, sub]) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setPreset(id)}
                      className={`rounded-xl border p-2.5 text-left transition ${
                        preset === id
                          ? 'border-[var(--st-accent)] bg-[var(--st-accent-soft)]'
                          : 'border-[var(--st-line)] bg-[var(--st-card)]'
                      }`}
                    >
                      <div className="text-xs font-semibold text-[var(--st-ink)]">{title}</div>
                      <div className="mt-0.5 text-[10.5px] text-[var(--st-sub)]">{sub}</div>
                    </button>
                  ))}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-[10px] text-[var(--st-sub)]">引擎配方：</span>
                    <select
                      value={recipeId}
                      onChange={(e) => setRecipeId(e.target.value)}
                      className="st-input px-2.5 py-1 text-xs"
                    >
                      {recipes.map((r) => (
                        <option key={r.recipe_id} value={r.recipe_id}>
                          {r.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <button
                    type="button"
                    disabled={busy !== null || activeRun !== null || disabled}
                    onClick={() => void handleOneClickTrain()}
                    className="st-cta-gradient inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs"
                  >
                    <Zap className="h-3.5 w-3.5" /> 立即启动真机训练
                  </button>
                </div>

                {focusedJob?.status === 'failed' && (
                  <div className="rounded-xl border border-[var(--st-danger-border)] bg-[var(--st-danger-soft)] p-2.5 text-[11px] text-[var(--st-danger)]">
                    <div className="font-semibold">
                      最近一次作业 #{focusedJob.run_number} 失败原因（真实引擎输出）：
                    </div>
                    <div className="mt-0.5 font-mono text-[10.5px] break-all text-[var(--st-ink)]">
                      {focusedJob.error_message}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ══ LAYER 3: VISIONOS BOTTOM FLOATING 4-STEP NARRATIVE DOCK ══ */}
      <nav
        className="pointer-events-none absolute inset-x-3 bottom-3.5 z-20 flex justify-center"
        aria-label="四步任务流程栏"
      >
        <div className="st-dock-capsule pointer-events-auto flex flex-wrap items-center justify-center gap-1.5 rounded-2xl px-2.5 py-2">
          {/* Step 1 */}
          <button
            type="button"
            onClick={() => setPopover((p) => (p === 'mission' ? null : 'mission'))}
            className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-medium transition ${
              popover === 'mission'
                ? 'bg-[var(--st-accent-soft)] text-[var(--st-accent-ink)]'
                : 'text-[var(--st-ink)] hover:bg-[var(--st-card-hover)]'
            }`}
          >
            <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-[var(--st-card-hover)] font-mono text-[10px] font-bold">
              1
            </span>
            <span>任务与目标</span>
          </button>

          <span className="hidden text-[var(--st-mute)] sm:inline">→</span>

          {/* Step 2 */}
          <button
            type="button"
            onClick={() => setPopover((p) => (p === 'assets' ? null : 'assets'))}
            className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-medium transition ${
              popover === 'assets'
                ? 'bg-[var(--st-accent-soft)] text-[var(--st-accent-ink)]'
                : 'text-[var(--st-ink)] hover:bg-[var(--st-card-hover)]'
            }`}
          >
            <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-[var(--st-card-hover)] font-mono text-[10px] font-bold">
              2
            </span>
            <span>视角素材</span>
            <span className="rounded-full bg-[var(--st-accent-soft)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--st-accent-ink)]">
              {assets.length}
            </span>
          </button>

          <span className="hidden text-[var(--st-mute)] sm:inline">→</span>

          {/* Step 3 */}
          <button
            type="button"
            onClick={() => setPopover((p) => (p === 'reconstruct' ? null : 'reconstruct'))}
            className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-medium transition ${
              popover === 'reconstruct'
                ? 'bg-[var(--st-accent-soft)] text-[var(--st-accent-ink)]'
                : 'text-[var(--st-ink)] hover:bg-[var(--st-card-hover)]'
            }`}
          >
            <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-[var(--st-card-hover)] font-mono text-[10px] font-bold">
              3
            </span>
            <span>真机 SE-DGS</span>
          </button>

          <span className="hidden text-[var(--st-mute)] sm:inline">→</span>

          {/* Step 4 */}
          <button
            type="button"
            onClick={() => {
              setPopover(null)
              setTrack((t) => (t === 'proof' ? 'reconstruct' : 'proof'))
            }}
            className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-medium transition ${
              track === 'proof'
                ? 'bg-emerald-500/20 text-emerald-700 dark:text-emerald-300'
                : 'text-[var(--st-ink)] hover:bg-[var(--st-card-hover)]'
            }`}
          >
            <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-emerald-500/20 font-mono text-[10px] font-bold text-emerald-700 dark:text-emerald-300">
              4
            </span>
            <span>成果与实证</span>
          </button>

          <div className="mx-1 hidden h-6 w-px bg-[var(--st-line)] sm:block" />

          {/* Single Unmistakable Adaptive Primary CTA */}
          {busy ? (
            <div className="inline-flex items-center gap-2 rounded-xl bg-[var(--st-accent-soft)] px-4 py-2 font-mono text-xs font-semibold text-[var(--st-accent-ink)]">
              <Loader2 className="h-3.5 w-3.5 animate-spin" /> {busy}
            </div>
          ) : activeRun ? (
            <button
              type="button"
              onClick={() => setTrack('proof')}
              className="st-cta-gradient inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs"
            >
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              CUDA 训练中 {activeRun.progress_pct}%
            </button>
          ) : track === 'sim' ? (
            <button
              type="button"
              onClick={() => void handleRunAutonomousNbvDemo()}
              className="st-cta-gradient inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs"
            >
              {autoDemoRunning ? (
                <>
                  <Square className="h-3.5 w-3.5" /> 停止补盲演练
                </>
              ) : (
                <>
                  <Play className="h-3.5 w-3.5" /> 一键主动补盲演练
                </>
              )}
            </button>
          ) : (
            <button
              type="button"
              disabled={disabled}
              onClick={() => void handleOneClickTrain()}
              className="st-cta-gradient inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs"
            >
              <Zap className="h-3.5 w-3.5" /> RTX 4060 一键真机重建
            </button>
          )}
        </div>
      </nav>

      {/* ══ ON-DEMAND RIGHT SLIDE-OVER ENGINEERING DRAWER (CLOSED BY DEFAULT) ══ */}
      {drawerOpen && (
        <aside className="st-glass-strong st-anim-right pointer-events-auto absolute top-[66px] right-3 bottom-[88px] z-30 flex w-[348px] max-w-[calc(100vw-24px)] flex-col overflow-hidden rounded-2xl">
          <div className="flex items-center justify-between border-b border-[var(--st-line)] px-4 py-3">
            <div className="flex items-center gap-2">
              <SlidersHorizontal className="h-4 w-4 text-[var(--st-accent-ink)]" />
              <span className="text-xs font-semibold text-[var(--st-ink)]">工程专家抽屉</span>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={onOpenModels}
                className="st-btn-ghost inline-flex items-center gap-1 px-2 py-1 text-[10.5px]"
              >
                <Server className="h-3 w-3" /> 算力注册表
              </button>
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                className="st-btn-ghost inline-flex h-7 w-7 items-center justify-center"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          <div className="st-scroll flex-1 space-y-4 overflow-y-auto p-4">
            {/* Optical Lighting & Pose Sliders */}
            <section className="space-y-2.5">
              <div className="font-mono text-[10px] uppercase tracking-wider text-[var(--st-accent-ink)]">
                虚拟相机与光棚参数
              </div>
              <div className="flex flex-wrap gap-1.5">
                {LIGHTING_OPTIONS.map((l) => (
                  <button
                    key={l.id}
                    type="button"
                    onClick={() => setSimLightingPreset(l.id)}
                    className={`rounded-lg border px-2.5 py-1 text-[11px] ${
                      simLightingPreset === l.id
                        ? 'border-[var(--st-accent)] bg-[var(--st-accent-soft)] font-semibold text-[var(--st-accent-ink)]'
                        : 'border-[var(--st-line)] bg-[var(--st-card)] text-[var(--st-sub)]'
                    }`}
                  >
                    {l.label}
                  </button>
                ))}
              </div>
              <div className="space-y-2 rounded-xl border border-[var(--st-line)] bg-[var(--st-card)] p-3 text-[11px]">
                <label className="block">
                  <div className="mb-1 flex justify-between font-mono text-[10px] text-[var(--st-sub)]">
                    <span>方位角 AZ</span>
                    <span>{Math.round(simPose.azimuthDeg)}°</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={359}
                    value={Math.round(simPose.azimuthDeg)}
                    onChange={(e) => updateSimPose({ azimuthDeg: Number(e.target.value) })}
                    className="st-slider"
                  />
                </label>
                <label className="block">
                  <div className="mb-1 flex justify-between font-mono text-[10px] text-[var(--st-sub)]">
                    <span>俯仰角 EL</span>
                    <span>{Math.round(simPose.elevationDeg)}°</span>
                  </div>
                  <input
                    type="range"
                    min={5}
                    max={65}
                    value={Math.round(simPose.elevationDeg)}
                    onChange={(e) => updateSimPose({ elevationDeg: Number(e.target.value) })}
                    className="st-slider"
                  />
                </label>
                <label className="block">
                  <div className="mb-1 flex justify-between font-mono text-[10px] text-[var(--st-sub)]">
                    <span>视场 FOV</span>
                    <span>{cameraFov}°</span>
                  </div>
                  <input
                    type="range"
                    min={28}
                    max={75}
                    value={cameraFov}
                    onChange={(e) => setCameraFov(Number(e.target.value))}
                    className="st-slider"
                  />
                </label>
              </div>
            </section>

            {/* Real Job Run History */}
            <section className="space-y-2">
              <div className="flex items-center justify-between font-mono text-[10px] uppercase tracking-wider text-[var(--st-accent-ink)]">
                <span>真实作业记录 ({sortedJobs.length})</span>
                <button
                  type="button"
                  onClick={() => invalidate()}
                  className="inline-flex items-center gap-1 text-[10px] text-[var(--st-sub)] hover:text-[var(--st-ink)]"
                >
                  <RefreshCw className="h-3 w-3" /> 刷新
                </button>
              </div>

              {sortedJobs.length === 0 ? (
                <div className="rounded-xl border border-[var(--st-line)] bg-[var(--st-card)] p-3 text-xs text-[var(--st-sub)]">
                  当前项目暂无训练作业。
                </div>
              ) : (
                <div className="space-y-2">
                  {sortedJobs.map((j) => {
                    const isSelected = focusedJob?.job_id === j.job_id
                    const psnrVal =
                      typeof j.metrics?.psnr_mean === 'number' ? j.metrics.psnr_mean : null
                    return (
                      <div
                        key={j.job_id}
                        className={`rounded-xl border p-3 transition ${
                          isSelected
                            ? 'border-[var(--st-accent)] bg-[var(--st-accent-soft)]'
                            : 'border-[var(--st-line)] bg-[var(--st-card)]'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="font-mono text-[11px] font-semibold text-[var(--st-ink)]">
                            #{j.run_number} · {j.recipe_id}
                          </div>
                          <span
                            className={`rounded-full px-2 py-0.5 font-mono text-[9.5px] font-semibold ${
                              j.status === 'succeeded'
                                ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                                : j.status === 'failed'
                                  ? 'bg-rose-500/15 text-rose-600 dark:text-rose-300'
                                  : 'bg-sky-500/15 text-sky-600 dark:text-sky-300'
                            }`}
                          >
                            {j.status === 'running' ? `${j.progress_pct}%` : j.status}
                          </span>
                        </div>

                        {psnrVal !== null && (
                          <div className="mt-1 font-mono text-[10.5px] text-[var(--st-sub)]">
                            PSNR {psnrVal.toFixed(2)} dB · {j.artifacts.length} 个落盘产物
                          </div>
                        )}

                        {j.status === 'failed' && j.error_message && (
                          <div className="mt-1.5 rounded-lg bg-[var(--st-danger-soft)] p-2 font-mono text-[10px] break-all text-[var(--st-danger)]">
                            {j.error_message}
                          </div>
                        )}

                        <div className="mt-2 flex flex-wrap items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedJobId(j.job_id)
                              setTrack('proof')
                              setDrawerOpen(false)
                            }}
                            className="st-btn-ghost inline-flex items-center gap-1 px-2 py-1 text-[10.5px]"
                          >
                            <Eye className="h-3 w-3" /> 看实证
                          </button>
                          {j.artifacts.some(isSplatFile) && (
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedJobId(j.job_id)
                                setTrack('reconstruct')
                                setViewMode('splat')
                                setDrawerOpen(false)
                              }}
                              className="st-btn-ghost inline-flex items-center gap-1 px-2 py-1 text-[10.5px]"
                            >
                              <Sparkles className="h-3 w-3" /> 载入 3DGS
                            </button>
                          )}
                          {!disabled && (
                            <button
                              type="button"
                              onClick={() => void handleDeleteJob(j)}
                              className="st-btn-danger ml-auto inline-flex items-center gap-1 px-2 py-1 text-[10.5px]"
                            >
                              <Trash2 className="h-3 w-3" />
                            </button>
                          )}
                        </div>
                      </div>
                    )
                  })}
                </div>
              )}
            </section>
          </div>
        </aside>
      )}
    </div>
  )
}
