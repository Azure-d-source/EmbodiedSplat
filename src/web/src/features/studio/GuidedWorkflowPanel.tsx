import { useEffect, useRef, useState } from 'react'
import type { RefObject } from 'react'
import {
  ArrowRight,
  Camera,
  Check,
  CheckSquare,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Compass,
  Cpu,
  Download,
  FileJson,
  Film,
  Globe,
  Layers,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  SlidersHorizontal,
  Sparkles,
  Square,
  Trash2,
  XCircle,
} from 'lucide-react'
import { toast } from 'sonner'
import type {
  SimLiveTelemetry,
  VirtualCameraHandle,
  VoxelCoverageReport,
} from '../../engine3d/VirtualCameraCanvas'
import { formatApiError, jobsApi, scenesApi, simApi } from '../../services/api/client'
import type { AssetItem, JobRunItem, NBVStep, RecipeItem, SceneItem } from '../../services/api/client'
import {
  useInvalidateScene,
  useRecipes,
  useSceneJobs,
  useSceneRevisions,
} from '../../services/api/hooks'
import { useStudioStore, type WorkflowStep } from '../../stores/useStudioStore'
import { IngestPanel } from './IngestPanel'
import { PolarOrbitPad } from './PolarOrbitPad'
import {
  buildCoverageReportJson,
  buildNerfstudioTransformsJson,
  triggerJsonDownload,
} from './transformsExport'

export function elevationForStep(step: NBVStep): number {
  const dy = Math.max(0.06, Math.max(0.22, step.chosen_pose.height_m) - 0.16)
  const r = Math.max(0.35, step.chosen_pose.radius_m)
  const deg = Math.round((Math.atan2(dy, r) * 180) / Math.PI)
  return Math.min(55, Math.max(6, deg))
}

export function postureForStep(step: NBVStep): 'low' | 'mid' | 'overhead' | 'raised' {
  if (step.chosen_pose.posture === 'overhead') return 'overhead'
  if (step.chosen_pose.posture === 'raised' || step.chosen_pose.posture === 'lift') return 'raised'
  if (step.chosen_pose.posture === 'mid') return 'mid'
  return 'low'
}

const RECONSTRUCTION_JOB_KINDS = new Set(['point_cloud', 'da3_purify', 'splat'])
const STAGE_ORDER: Record<string, number> = { point_cloud: 0, da3_purify: 1, splat: 2 }

export function filterReconstructionRecipes(recipes: RecipeItem[]): RecipeItem[] {
  return recipes
    .filter((r) => r.engine_key !== 'prebuilt_import' && RECONSTRUCTION_JOB_KINDS.has(r.job_kind))
    .sort((a, b) => {
      const stageDiff = (STAGE_ORDER[a.job_kind] ?? 9) - (STAGE_ORDER[b.job_kind] ?? 9)
      if (stageDiff !== 0) return stageDiff
      return a.min_vram_gb - b.min_vram_gb
    })
}

const ARM_TELE_LABELS = ['J1 底座', 'J2 肩俯', 'J3 肘折', 'J4 腕滚', 'J5 腕俯', 'J6 法兰']
const ROVER_TELE_LABELS = ['HDG 航向', 'PID 倾角', 'MAST 桅高', 'SPD 轮速', 'IMU 横滚', 'FOV 视场']
const ROVER_TELE_UNITS = ['°', '°', 'cm', 'cm/s', '°', '°']
const ROVER_TELE_RANGES: [number, number][] = [
  [-180, 180],
  [-20, 20],
  [18, 42],
  [0, 120],
  [-10, 10],
  [25, 85],
]

export function telemetryBarPct(carrier: 'arm' | 'rover', idx: number, val: number): number {
  const [min, max] = carrier === 'arm' ? [-180, 180] : (ROVER_TELE_RANGES[idx] ?? [-180, 180])
  const ratio = (val - min) / Math.max(max - min, 1e-3)
  return Math.min(100, Math.max(8, ratio * 100))
}

const EXHIBIT_PRESET_LABELS: Record<string, string> = {
  calibration: '光学标定仪',
  cad: '航空涡轮 CAD',
  r7: 'R7 样件',
  dl3dv: 'DL3DV 室内',
  self: '自建实拍',
}

function jobKindLabel(kind: string): string {
  if (kind === 'point_cloud') return '点云融合'
  if (kind === 'da3_purify') return 'DA3 净化融合'
  if (kind === 'evaluate') return '质量评测'
  return '3DGS 重建'
}

function recipeOutputLabel(kind: string): string {
  if (kind === 'point_cloud') return '3D 稠密点云 (.GLB)'
  if (kind === 'da3_purify') return '净化点云 + 高斯场 (.GLB / .SOG)'
  if (kind === 'evaluate') return 'PSNR / SSIM / Edge MAE 报告'
  return '3DGS 高斯场 + 点云 (.SOG / .GLB)'
}

function formatMetricChips(job: JobRunItem): string[] {
  const m = job.metrics ?? {}
  const chips: string[] = []
  if (typeof m.psnr_mean === 'number') chips.push(`PSNR ${m.psnr_mean.toFixed(2)} dB`)
  if (typeof m.ssim_mean === 'number') chips.push(`SSIM ${m.ssim_mean.toFixed(3)}`)
  if (typeof m.corroborated_ratio === 'number') {
    chips.push(`度量证实 ${(m.corroborated_ratio * 100).toFixed(1)}%`)
  }
  if (typeof m.rejected_ratio === 'number') {
    chips.push(`冲突屏蔽 ${(m.rejected_ratio * 100).toFixed(1)}%`)
  }
  if (typeof m.edge_mae_mean === 'number') chips.push(`Edge MAE ${m.edge_mae_mean.toFixed(3)}`)
  if (typeof m.edge_retention_pct === 'number') chips.push(`保边 ${m.edge_retention_pct.toFixed(1)}%`)
  if (typeof m.gaussians === 'number') chips.push(`${m.gaussians.toLocaleString()} GS`)
  else if (typeof m.purified_points === 'number') chips.push(`${m.purified_points.toLocaleString()} 点`)
  else if (typeof m.point_count === 'number') chips.push(`${m.point_count.toLocaleString()} 点`)
  const mainArt = job.artifacts.find((a) => a.filename.endsWith('.sog') || a.filename.endsWith('.glb'))
  if (mainArt && mainArt.size_bytes >= 1024) {
    chips.push(`${(mainArt.size_bytes / 1024).toFixed(0)} KB`)
  }
  return chips.slice(0, 4)
}

interface GuidedWorkflowPanelProps {
  scene: SceneItem
  assets: AssetItem[]
  disabled: boolean
  isAdmin: boolean
  currentUserId: string
  cameraRef: RefObject<VirtualCameraHandle | null>
  telemetry: SimLiveTelemetry | null
  voxelReport: VoxelCoverageReport | null
  onShutterFlash: () => void
  onFreezeRevision: () => Promise<void>
  onPublishShowcase: () => Promise<void>
  onUnpublishShowcase: () => Promise<void>
  onDemoPreview: (kind: 'point_cloud' | 'splat') => void
  inspectedJob: JobRunItem | null
  onInspectJob: (job: JobRunItem) => void
  onBatchDeleteAssets: () => Promise<void>
  onDeleteJob: (job: JobRunItem) => Promise<void>
  batchDeleting?: boolean
  onOpenModelRegistry?: () => void
  selectedRecipeOverride?: string | null
  isDemoPreview?: boolean
  onClearDemoPreview?: () => void
}

export function GuidedWorkflowPanel({
  scene,
  assets,
  disabled,
  isAdmin,
  currentUserId,
  cameraRef,
  telemetry,
  voxelReport,
  onShutterFlash,
  onFreezeRevision,
  onPublishShowcase,
  onUnpublishShowcase,
  onDemoPreview,
  inspectedJob,
  onInspectJob,
  onBatchDeleteAssets,
  onDeleteJob,
  batchDeleting = false,
  onOpenModelRegistry,
  selectedRecipeOverride,
  isDemoPreview = false,
  onClearDemoPreview,
}: GuidedWorkflowPanelProps) {
  const sceneId = scene.scene_id
  const invalidate = useInvalidateScene(sceneId)
  const { data: revisions = [] } = useSceneRevisions(sceneId)
  const { data: recipes = [] } = useRecipes(true)
  const { data: jobs = [] } = useSceneJobs(sceneId)

  const workflowStep = useStudioStore((s) => s.workflowStep)
  const setWorkflowStep = useStudioStore((s) => s.setWorkflowStep)
  const carrier = useStudioStore((s) => s.carrier)
  const setCarrier = useStudioStore((s) => s.setCarrier)
  const simPose = useStudioStore((s) => s.simPose)
  const updateSimPose = useStudioStore((s) => s.updateSimPose)
  const nbvPlan = useStudioStore((s) => s.nbvPlan)
  const setNbvPlan = useStudioStore((s) => s.setNbvPlan)
  const activeStep = useStudioStore((s) => s.activeNbvStepIndex)
  const setActiveStep = useStudioStore((s) => s.setActiveNbvStepIndex)
  const customRobotGlbUrl = useStudioStore((s) => s.customRobotGlbUrl)
  const setCustomRobotGlbUrl = useStudioStore((s) => s.setCustomRobotGlbUrl)
  const selectedAssetIds = useStudioStore((s) => s.selectedAssetIds)
  const setSelectedAssetIds = useStudioStore((s) => s.setSelectedAssetIds)
  const activeRevisionId = useStudioStore((s) => s.activeRevisionId)
  const setActiveRevisionId = useStudioStore((s) => s.setActiveRevisionId)
  const selectedRunByKind = useStudioStore((s) => s.selectedRunByKind)
  const viewportMode = useStudioStore((s) => s.viewportMode)
  const setViewportMode = useStudioStore((s) => s.setViewportMode)
  const flythroughPlaying = useStudioStore((s) => s.flythroughPlaying)
  const setFlythroughPlaying = useStudioStore((s) => s.setFlythroughPlaying)
  const cameraFov = useStudioStore((s) => s.cameraFov)
  const occlusionMode = useStudioStore((s) => s.occlusionMode)
  const simExhibitPreset = useStudioStore((s) => s.simExhibitPreset)
  const currentPresetLabel = EXHIBIT_PRESET_LABELS[simExhibitPreset] ?? simExhibitPreset

  const [step1Source, setStep1Source] = useState<'sim' | 'ingest'>('sim')
  const [seDgsPreset, setSeDgsPreset] = useState<'fast' | 'quality'>('fast')
  const prevRunningJobIdRef = useRef<string | null>(null)
  const [advancedOpen, setAdvancedOpen] = useState(false)
  const [budget, setBudget] = useState(6)
  const [planning, setPlanning] = useState(false)
  const [capturing, setCapturing] = useState(false)
  const [playing, setPlaying] = useState(false)
  const [autoProgress, setAutoProgress] = useState<{ current: number; total: number } | null>(null)
  const cancelAutoRef = useRef(false)

  const [selectedRecipeId, setSelectedRecipeId] = useState('se-dgs-gsplat-v1')
  const [jobBusy, setJobBusy] = useState(false)
  const [zoomSeGateUrl, setZoomSeGateUrl] = useState<{ url: string; name: string } | null>(null)

  useEffect(() => {
    if (selectedRecipeOverride) {
      setSelectedRecipeId(selectedRecipeOverride)
    }
  }, [selectedRecipeOverride])

  const currentRevId = activeRevisionId || revisions[0]?.revision_id || ''
  const selectableRecipes = filterReconstructionRecipes(recipes)

  useEffect(() => {
    if (selectableRecipes.length === 0) return
    const exists = selectableRecipes.some((r) => r.recipe_id === selectedRecipeId)
    if (!exists) {
      const preferred =
        selectableRecipes.find((r) => r.recipe_id === 'se-dgs-gsplat-v1') ??
        selectableRecipes.find((r) => r.engine_key !== 'mock_pipeline') ??
        selectableRecipes[0]
      if (preferred) setSelectedRecipeId(preferred.recipe_id)
    }
  }, [selectableRecipes, selectedRecipeId])
  const hasQueuedJobs = jobs.some((j) => j.status === 'queued')
  const activePipelineJob = jobs.find((j) => j.status === 'running' || j.status === 'queued') ?? null

  // Auto-load newly finished GPU job directly into Step 4 + 3D viewport
  useEffect(() => {
    if (activePipelineJob) {
      prevRunningJobIdRef.current = activePipelineJob.job_id
      return
    }
    const prevId = prevRunningJobIdRef.current
    if (!prevId) return
    const finished = jobs.find((j) => j.job_id === prevId && j.status === 'succeeded')
    if (finished) {
      prevRunningJobIdRef.current = null
      onInspectJob(finished)
    }
  }, [activePipelineJob, jobs, onInspectJob])
  const hasSucceededJobs = jobs.some((j) => j.status === 'succeeded')
  const activeNbvStep = nbvPlan?.steps[activeStep]
  const overlapPct = activeNbvStep ? Math.round(activeNbvStep.sfm_overlap_ratio * 100) : null

  function jumpToStep(idx: number) {
    if (!nbvPlan || nbvPlan.steps.length === 0) return
    const bounded = ((idx % nbvPlan.steps.length) + nbvPlan.steps.length) % nbvPlan.steps.length
    const st = nbvPlan.steps[bounded]
    setActiveStep(bounded)
    updateSimPose({
      azimuthDeg: st.chosen_pose.azimuth_deg,
      distanceM: st.chosen_pose.radius_m,
      elevationDeg: elevationForStep(st),
      posture: postureForStep(st),
    })
  }

  useEffect(() => {
    if (!playing || !nbvPlan || nbvPlan.steps.length <= 1) return
    const timer = window.setInterval(() => {
      const nextIdx = (activeStep + 1) % nbvPlan.steps.length
      const st = nbvPlan.steps[nextIdx]
      setActiveStep(nextIdx)
      updateSimPose({
        azimuthDeg: st.chosen_pose.azimuth_deg,
        distanceM: st.chosen_pose.radius_m,
        elevationDeg: elevationForStep(st),
        posture: postureForStep(st),
      })
    }, 1250)
    return () => window.clearInterval(timer)
  }, [playing, nbvPlan, activeStep, setActiveStep, updateSimPose])

  useEffect(() => {
    return () => {
      cancelAutoRef.current = true
    }
  }, [])

  async function handlePlanNbv() {
    setPlanning(true)
    setPlaying(false)
    try {
      const plan = await simApi.planNbv({
        carrier,
        total_budget: budget,
        plan_stride: 4,
      })
      setNbvPlan(plan)
      if (plan.steps.length > 0) {
        const first = plan.steps[0]
        updateSimPose({
          azimuthDeg: first.chosen_pose.azimuth_deg,
          distanceM: first.chosen_pose.radius_m,
          elevationDeg: elevationForStep(first),
          posture: postureForStep(first),
        })
      }
      toast.success(
        `Embodied-NBV 已规划 ${plan.selected_poses.length} 站 · 预期覆盖 ${(plan.final_surface_recall * 100).toFixed(1)}%`,
      )
    } catch (err) {
      toast.error(formatApiError(err))
    } finally {
      setPlanning(false)
    }
  }

  async function captureCurrentPose(poseOverride?: {
    azimuthDeg: number
    elevationDeg: number
    distanceM: number
    posture: 'low' | 'mid' | 'overhead' | 'raised'
  }) {
    const pose = poseOverride ? { ...simPose, ...poseOverride } : simPose
    onShutterFlash()
    const blob = await cameraRef.current?.capturePng()
    if (!blob) throw new Error('虚拟相机画布尚未就绪')
    const carrierTag = carrier === 'arm' ? 'arm' : 'rover'
    const viewLabel = `${pose.layoutKey}:${carrierTag}_${pose.posture}_az${Math.round(pose.azimuthDeg)}`
    const form = new FormData()
    form.append(
      'image',
      new File([blob], `${carrierTag}_az${Math.round(pose.azimuthDeg)}.png`, { type: 'image/png' }),
    )
    form.append('view_label', viewLabel)
    form.append('origin_kind', carrier === 'arm' ? 'sim_arm' : 'sim_rover')
    form.append('layout_key', pose.layoutKey)
    form.append('sim_pose_json', JSON.stringify({ carrier, exhibitPreset: simExhibitPreset, ...pose }))
    await scenesApi.uploadAsset(sceneId, form)
    invalidate()
    return viewLabel
  }

  async function handleSnapSingle() {
    if (disabled || capturing) return
    setCapturing(true)
    try {
      const label = await captureCurrentPose()
      toast.success(`快门已采集入库：${label}`)
    } catch (err) {
      toast.error(formatApiError(err))
    } finally {
      setCapturing(false)
    }
  }

  async function handleAutoCaptureSequence() {
    if (disabled || !nbvPlan || nbvPlan.steps.length === 0 || autoProgress) return
    setPlaying(false)
    cancelAutoRef.current = false
    const total = nbvPlan.steps.length
    setAutoProgress({ current: 0, total })

    let capturedCount = 0
    try {
      for (let i = 0; i < total; i++) {
        if (cancelAutoRef.current) break
        const st = nbvPlan.steps[i]
        const nextPose = {
          azimuthDeg: st.chosen_pose.azimuth_deg,
          distanceM: st.chosen_pose.radius_m,
          elevationDeg: elevationForStep(st),
          posture: postureForStep(st),
        }
        setActiveStep(i)
        updateSimPose(nextPose)
        setAutoProgress({ current: i + 1, total })
        await new Promise((r) => window.setTimeout(r, 680))
        if (cancelAutoRef.current) break
        await captureCurrentPose(nextPose)
        capturedCount++
      }
      if (cancelAutoRef.current) {
        toast.info(`已中止巡检连拍，共完成 ${capturedCount}/${total} 帧`)
      } else {
        toast.success(`巡检连拍完成：${capturedCount} 帧已入库，可前往「② 冻结」创建批次`)
      }
    } catch (err) {
      toast.error(formatApiError(err))
    } finally {
      setAutoProgress(null)
    }
  }

  async function handleSubmitJob(e: React.FormEvent) {
    e.preventDefault()
    if (!currentRevId || disabled) return
    setJobBusy(true)
    try {
      const paramsOverride: Record<string, unknown> = { exhibit_preset: simExhibitPreset }
      if (selectedRecipeId === 'se-dgs-gsplat-v1') {
        if (seDgsPreset === 'fast') {
          paramsOverride.steps = 150
          paramsOverride.local_max_steps = 150
          paramsOverride.max_side = 192
        } else {
          paramsOverride.steps = 450
          paramsOverride.local_max_steps = 450
          paramsOverride.max_side = 256
        }
      }
      const job = await jobsApi.submit({
        scene_id: sceneId,
        revision_id: currentRevId,
        recipe_id: selectedRecipeId,
        params_override: paramsOverride,
      })
      invalidate()
      toast.success(`已提交「${currentPresetLabel}」计算作业 #${job.run_number} (${job.recipe_id})`)
    } catch (err) {
      toast.error(formatApiError(err))
    } finally {
      setJobBusy(false)
    }
  }

  async function handleRerun(jobId: string) {
    setJobBusy(true)
    try {
      const next = await jobsApi.rerun(jobId, crypto.randomUUID(), {
        exhibit_preset: simExhibitPreset,
      })
      invalidate()
      toast.success(`已按当前样件「${currentPresetLabel}」创建重跑 #${next.run_number}`)
    } catch (err) {
      toast.error(formatApiError(err))
    } finally {
      setJobBusy(false)
    }
  }

  async function handleCancel(jobId: string) {
    setJobBusy(true)
    try {
      await jobsApi.cancel(jobId)
      invalidate()
      toast.info('已取消排队作业')
    } catch (err) {
      toast.error(formatApiError(err))
    } finally {
      setJobBusy(false)
    }
  }

  const steps: { id: WorkflowStep; num: string; label: string; done: boolean; badge: string }[] = [
    { id: 1, num: '01', label: '采集', done: assets.length > 0, badge: `${assets.length}帧` },
    { id: 2, num: '02', label: '冻结', done: revisions.length > 0, badge: `v${revisions.length}` },
    { id: 3, num: '03', label: '重建', done: hasSucceededJobs, badge: `${jobs.length}次` },
    { id: 4, num: '04', label: '验收', done: false, badge: '导出' },
  ]

  const teleLabels = carrier === 'arm' ? ARM_TELE_LABELS : ROVER_TELE_LABELS
  const teleValues = telemetry?.joints ?? [0, 0, 0, 0, 0, 0]

  return (
    <div className="flex h-full min-h-0 flex-col">
      {/* ── Top 4-Step Connected Guided Pipeline Stepper ── */}
      <div className="border-b border-[var(--st-line)] px-2.5 py-2.5">
        <div className="grid grid-cols-4 gap-1 rounded-xl bg-[var(--st-input)] p-1">
          {steps.map((st) => {
            const active = workflowStep === st.id
            return (
              <button
                key={st.id}
                type="button"
                onClick={() => setWorkflowStep(st.id)}
                className={`flex flex-col items-center justify-center gap-1 rounded-lg px-1 py-1.5 text-center leading-none transition ${
                  active
                    ? 'st-pill-active shadow-xs'
                    : 'text-[var(--st-sub)] hover:bg-[var(--st-card-hover)] hover:text-[var(--st-ink)]'
                }`}
              >
                <div className="flex items-center gap-1 font-mono text-[9.5px] leading-none">
                  {st.done && !active ? (
                    <Check className="h-2.5 w-2.5 text-[var(--st-lime)]" />
                  ) : (
                    <span className="opacity-75">{st.num}</span>
                  )}
                  <span className="font-sans text-[11px] font-semibold">{st.label}</span>
                </div>
                <span className={`font-mono text-[9px] leading-none tabular-nums ${active ? 'opacity-90' : 'opacity-65'}`}>
                  {st.badge}
                </span>
              </button>
            )
          })}
        </div>
      </div>

      {/* ── Main Scrollable Step Content ── */}
      <div className="st-scroll flex-1 space-y-3 overflow-y-auto p-3.5 text-xs text-[var(--st-ink)]">
        {/* ════════════ STEP 1: CAPTURE / INGEST ════════════ */}
        {workflowStep === 1 && (
          <>
            {/* Clear 2-mode switch */}
            <div className="grid grid-cols-2 gap-1 rounded-xl border border-[var(--st-line)] bg-[var(--st-input)] p-1 text-[11px] font-medium">
              <button
                type="button"
                onClick={() => setStep1Source('sim')}
                className={`inline-flex items-center justify-center gap-1.5 rounded-lg py-1.5 transition ${
                  step1Source === 'sim'
                    ? 'bg-[var(--st-card-hover)] text-[var(--st-ink)] shadow-xs'
                    : 'text-[var(--st-sub)] hover:text-[var(--st-ink)]'
                }`}
              >
                <Compass className="h-3.5 w-3.5 text-[var(--st-accent)]" />
                双载体主动采集
              </button>
              <button
                type="button"
                onClick={() => setStep1Source('ingest')}
                className={`inline-flex items-center justify-center gap-1.5 rounded-lg py-1.5 transition ${
                  step1Source === 'ingest'
                    ? 'bg-[var(--st-card-hover)] text-[var(--st-ink)] shadow-xs'
                    : 'text-[var(--st-sub)] hover:text-[var(--st-ink)]'
                }`}
              >
                <Layers className="h-3.5 w-3.5 text-[var(--st-ice)]" />
                实拍 / MP4 导入
              </button>
            </div>

            {step1Source === 'sim' ? (
              <>
                {/* Dual Carrier Switcher: STM32 Rover vs 6-DoF Arm */}
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setPlaying(false)
                      setCarrier('rover')
                    }}
                    className={`rounded-xl border px-3 py-2 text-left transition ${
                      carrier === 'rover'
                        ? 'border-[var(--st-ice)] bg-[var(--st-ice-soft)] text-[var(--st-ink)]'
                        : 'border-[var(--st-line)] bg-[var(--st-card)] text-[var(--st-sub)] hover:bg-[var(--st-card-hover)]'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-semibold">STM32 平衡小车</span>
                      <span className={`h-1.5 w-1.5 rounded-full ${carrier === 'rover' ? 'bg-[var(--st-ice)]' : 'bg-[var(--st-mute)]'}`} />
                    </div>
                    <div className="mt-0.5 font-mono text-[9.5px] opacity-80">自平衡底盘 · 升降桅杆</div>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setPlaying(false)
                      setCarrier('arm')
                    }}
                    className={`rounded-xl border px-3 py-2 text-left transition ${
                      carrier === 'arm'
                        ? 'border-[var(--st-accent)] bg-[var(--st-accent-soft)] text-[var(--st-ink)]'
                        : 'border-[var(--st-line)] bg-[var(--st-card)] text-[var(--st-sub)] hover:bg-[var(--st-card-hover)]'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-semibold">6-DoF 机械臂</span>
                      <span className={`h-1.5 w-1.5 rounded-full ${carrier === 'arm' ? 'bg-[var(--st-accent)]' : 'bg-[var(--st-mute)]'}`} />
                    </div>
                    <div className="mt-0.5 font-mono text-[9.5px] opacity-80">解析逆解 · 全向包络</div>
                  </button>
                </div>

                {/* 2D Polar Orbit Radar + Vertical Telescopic Height Vernier */}
                <PolarOrbitPad
                  azimuthDeg={simPose.azimuthDeg}
                  elevationDeg={simPose.elevationDeg}
                  distanceM={simPose.distanceM}
                  exhibitYawDeg={simPose.exhibitYawDeg}
                  carrier={carrier}
                  nbvSteps={nbvPlan?.steps}
                  activeStepIndex={activeStep}
                  onChangePose={(az, el) =>
                    updateSimPose({
                      azimuthDeg: az,
                      elevationDeg: el,
                      posture:
                        carrier === 'rover'
                          ? el >= 24
                            ? 'raised'
                            : 'low'
                          : el >= 35
                            ? 'overhead'
                            : el >= 20
                              ? 'mid'
                              : 'low',
                    })
                  }
                  onSelectStep={(idx) => {
                    setPlaying(false)
                    jumpToStep(idx)
                  }}
                />

                {/* Core Action Bar: Single Shutter + NBV Plan */}
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    disabled={disabled || capturing || Boolean(autoProgress)}
                    onClick={() => void handleSnapSingle()}
                    className="st-btn-primary flex items-center justify-center gap-1.5 py-2 text-[11px]"
                  >
                    <Camera className="h-3.5 w-3.5" />
                    {capturing ? '拍摄中…' : '快门拍 1 帧'}
                  </button>
                  <button
                    type="button"
                    disabled={planning || Boolean(autoProgress)}
                    onClick={() => void handlePlanNbv()}
                    className="st-btn-ghost flex items-center justify-center gap-1.5 py-2 text-[11px] font-semibold"
                  >
                    <Sparkles className="h-3.5 w-3.5 text-[var(--st-accent)]" />
                    {planning ? '计算中…' : 'NBV 轨迹规划'}
                  </button>
                </div>

                {/* Embodied-NBV Plan Summary & Auto-Capture */}
                <div className="st-card space-y-2.5 p-3">
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-[var(--st-accent-ink)]">
                      EMBODIED-NBV 自动规划
                    </span>
                    <label className="flex items-center gap-1.5 font-mono text-[10px] text-[var(--st-sub)]">
                      视点数
                      <input
                        type="number"
                        min={2}
                        max={24}
                        value={budget}
                        onChange={(e) => setBudget(Number(e.target.value))}
                        className="st-input w-12 px-1 py-0.5 text-center font-mono text-[10.5px]"
                      />
                    </label>
                  </div>

                  {nbvPlan ? (
                    <div className="space-y-2">
                      <div className="grid grid-cols-3 gap-1.5 text-center font-mono text-[10.5px] tabular-nums">
                        <div className="rounded-lg border border-[var(--st-line)] bg-[var(--st-input)] p-1.5">
                          <div className="text-[9px] text-[var(--st-sub)]">预期覆盖</div>
                          <div className="font-bold text-[var(--st-lime)]">
                            {(nbvPlan.final_surface_recall * 100).toFixed(1)}%
                          </div>
                        </div>
                        <div className="rounded-lg border border-[var(--st-line)] bg-[var(--st-input)] p-1.5">
                          <div className="text-[9px] text-[var(--st-sub)]">背面 07 靶</div>
                          <div className="font-bold text-[var(--st-accent-ink)]">
                            {(nbvPlan.final_badge_recall * 100).toFixed(1)}%
                          </div>
                        </div>
                        <div className="rounded-lg border border-[var(--st-line)] bg-[var(--st-input)] p-1.5">
                          <div className="text-[9px] text-[var(--st-sub)]">运动代价</div>
                          <div className="font-bold text-[var(--st-ice)]">
                            {nbvPlan.total_motion_cost.toFixed(2)}
                          </div>
                        </div>
                      </div>

                      {autoProgress ? (
                        <div className="space-y-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              cancelAutoRef.current = true
                            }}
                            className="st-btn-danger flex w-full items-center justify-center gap-1.5 py-2 font-mono text-[11px] font-semibold"
                          >
                            <Square className="h-3 w-3 fill-current" />
                            中止巡检连拍 ({autoProgress.current}/{autoProgress.total})
                          </button>
                          <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--st-line)]">
                            <div
                              className="h-full rounded-full bg-[var(--st-lime)] transition-all duration-300"
                              style={{ width: `${(autoProgress.current / autoProgress.total) * 100}%` }}
                            />
                          </div>
                        </div>
                      ) : (
                        <button
                          type="button"
                          disabled={disabled}
                          onClick={() => void handleAutoCaptureSequence()}
                          className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-[var(--st-lime)]/45 bg-[var(--st-lime-soft)] py-2 text-[11px] font-semibold text-[var(--st-lime)] transition hover:brightness-110 disabled:opacity-40"
                        >
                          <Camera className="h-3.5 w-3.5" />
                          沿轨迹一键自动巡检连拍 ({nbvPlan.steps.length} 帧)
                        </button>
                      )}

                      {overlapPct !== null && (
                        <div className="flex items-center justify-between rounded-lg border border-[var(--st-line)] bg-[var(--st-input)] px-2.5 py-1.5 font-mono text-[10px]">
                          <span className="text-[var(--st-sub)]">当前站 SfM 共视重叠</span>
                          <span
                            className={`font-semibold tabular-nums ${
                              overlapPct >= 30 && overlapPct <= 60
                                ? 'text-[var(--st-lime)]'
                                : overlapPct < 30
                                  ? 'text-[var(--st-danger)]'
                                  : 'text-[var(--st-accent-ink)]'
                            }`}
                          >
                            {overlapPct}% ({overlapPct >= 30 && overlapPct <= 60 ? '安全窗内' : overlapPct < 30 ? '偏低' : '冗余'})
                          </span>
                        </div>
                      )}

                      <div className="flex items-center justify-between gap-1 rounded-lg border border-[var(--st-line)] bg-[var(--st-input)] p-1">
                        <button
                          type="button"
                          onClick={() => {
                            setPlaying(false)
                            jumpToStep(activeStep - 1)
                          }}
                          className="inline-flex items-center gap-0.5 rounded-md px-2 py-1 text-[10.5px] text-[var(--st-sub)] hover:text-[var(--st-ink)]"
                        >
                          <ChevronLeft className="h-3.5 w-3.5" />
                          上一步
                        </button>
                        <button
                          type="button"
                          onClick={() => setPlaying((p) => !p)}
                          className="inline-flex items-center gap-1 rounded-md bg-[var(--st-card-hover)] px-2.5 py-1 text-[10.5px] font-medium text-[var(--st-ink)]"
                        >
                          {playing ? <Pause className="h-3 w-3" /> : <Play className="h-3 w-3" />}
                          {playing ? '暂停' : '轨迹巡航'}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setPlaying(false)
                            jumpToStep(activeStep + 1)
                          }}
                          className="inline-flex items-center gap-0.5 rounded-md px-2 py-1 text-[10.5px] text-[var(--st-sub)] hover:text-[var(--st-ink)]"
                        >
                          下一步
                          <ChevronRight className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  ) : (
                    <p className="text-[11px] leading-relaxed text-[var(--st-sub)]">
                      点击上方「NBV 轨迹规划」自动计算最优多视角路径，再一键自动连拍即可完成全向无盲区采集。
                    </p>
                  )}
                </div>

                {/* Collapsible Advanced Kinematics & Hardware Telemetry */}
                <div className="st-card overflow-hidden">
                  <button
                    type="button"
                    onClick={() => setAdvancedOpen((v) => !v)}
                    className="flex w-full items-center justify-between px-3 py-2 text-[11px] font-medium text-[var(--st-sub)] hover:text-[var(--st-ink)]"
                  >
                    <span className="inline-flex items-center gap-1.5">
                      <SlidersHorizontal className="h-3.5 w-3.5 text-[var(--st-ice)]" />
                      高级运动学微调 &amp; 硬件遥测
                    </span>
                    {advancedOpen ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
                  </button>

                  {advancedOpen && (
                    <div className="space-y-2.5 border-t border-[var(--st-line)] p-3">
                      <div className="flex justify-end">
                        <button
                          type="button"
                          onClick={() => cameraRef.current?.resetCamera()}
                          className="inline-flex items-center gap-1 font-mono text-[10px] text-[var(--st-sub)] hover:text-[var(--st-ink)]"
                        >
                          <RotateCcw className="h-3 w-3" />
                          重置观察视角 (R)
                        </button>
                      </div>

                      <div className="grid grid-cols-2 gap-2.5">
                        <label className="block space-y-1">
                          <div className="flex justify-between text-[10.5px] text-[var(--st-sub)]">
                            <span>工作距 R</span>
                            <span className="font-mono text-[var(--st-ink)] tabular-nums">{simPose.distanceM.toFixed(2)}m</span>
                          </div>
                          <input
                            type="range"
                            min={0.55}
                            max={1.35}
                            step={0.02}
                            value={simPose.distanceM}
                            onChange={(e) => updateSimPose({ distanceM: Number(e.target.value) })}
                            className="st-slider"
                          />
                        </label>
                        <label className="block space-y-1">
                          <div className="flex justify-between text-[10.5px] text-[var(--st-sub)]">
                            <span>展品旋转</span>
                            <span className="font-mono text-[var(--st-ink)] tabular-nums">{simPose.exhibitYawDeg}°</span>
                          </div>
                          <input
                            type="range"
                            min={-180}
                            max={180}
                            step={5}
                            value={simPose.exhibitYawDeg}
                            onChange={(e) => updateSimPose({ exhibitYawDeg: Number(e.target.value) })}
                            className="st-slider"
                          />
                        </label>
                      </div>

                      <div className="grid grid-cols-3 gap-1.5">
                        {teleLabels.map((lbl, idx) => {
                          const val = teleValues[idx] ?? 0
                          const unit = carrier === 'arm' ? '°' : (ROVER_TELE_UNITS[idx] ?? '')
                          const pct = telemetryBarPct(carrier, idx, val)
                          return (
                            <div key={lbl} className="rounded-lg border border-[var(--st-line)] bg-[var(--st-input)] px-2 py-1">
                              <div className="flex items-center justify-between font-mono text-[8.5px] text-[var(--st-sub)]">
                                <span>{lbl.split(' ')[0]}</span>
                                <span className="text-[var(--st-ink)] tabular-nums">{val.toFixed(0)}{unit}</span>
                              </div>
                              <div className="mt-1 h-1 w-full overflow-hidden rounded-full bg-[var(--st-line)]">
                                <div
                                  className="h-full rounded-full"
                                  style={{
                                    width: `${pct}%`,
                                    background: carrier === 'arm' ? 'var(--st-accent)' : 'var(--st-ice)',
                                  }}
                                />
                              </div>
                            </div>
                          )
                        })}
                      </div>

                      <label className="block">
                        <span className="font-mono text-[9.5px] text-[var(--st-sub)]">外挂自定义 GLB 载体 URL（可选）</span>
                        <input
                          type="text"
                          value={customRobotGlbUrl ?? ''}
                          onChange={(e) => setCustomRobotGlbUrl(e.target.value.trim() || null)}
                          placeholder="留空使用内置 STM32 小车 / 6-DoF 机械臂"
                          className="st-input mt-1 w-full px-2.5 py-1 font-mono text-[10px]"
                        />
                      </label>
                    </div>
                  )}
                </div>
              </>
            ) : (
              <IngestPanel sceneId={sceneId} disabled={disabled} assetCount={assets.length} />
            )}
          </>
        )}

        {/* ════════════ STEP 2: QC & FREEZE REVISION ════════════ */}
        {workflowStep === 2 && (
          <>
            <div className="st-card space-y-3 p-3.5">
              <div className="flex items-center justify-between">
                <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-[var(--st-ice)]">
                  STEP 02 · 视角质检与批次冻结
                </span>
                <span className="font-mono text-[10px] text-[var(--st-sub)] tabular-nums">
                  {selectedAssetIds.length}/{assets.length} 已选
                </span>
              </div>
              <p className="text-[11px] leading-relaxed text-[var(--st-sub)]">
                将当前已采集的图像冻结为不可变数据版本（Revision），确保后续点云融合与 3DGS 训练实验完全可复现。
              </p>

              <div className="grid grid-cols-2 gap-2 font-mono text-[10.5px] tabular-nums">
                <div className="rounded-lg border border-[var(--st-line)] bg-[var(--st-input)] p-2">
                  <div className="text-[9.5px] text-[var(--st-sub)]">素材帧充足度</div>
                  <div className={`mt-0.5 font-bold ${assets.length >= 6 ? 'text-[var(--st-lime)]' : 'text-[var(--st-accent-ink)]'}`}>
                    {assets.length} 帧 · {assets.length >= 6 ? '满足重建' : '建议 ≥ 6 帧'}
                  </div>
                </div>
                <div className="rounded-lg border border-[var(--st-line)] bg-[var(--st-input)] p-2">
                  <div className="text-[9.5px] text-[var(--st-sub)]">体素空间覆盖</div>
                  <div className="mt-0.5 font-bold text-[var(--st-ice)]">
                    {voxelReport ? `${voxelReport.coveragePct.toFixed(0)}%` : '待扫描'}
                  </div>
                </div>
              </div>

              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={assets.length === 0}
                  onClick={() => setSelectedAssetIds(assets.map((a) => a.asset_id))}
                  className="st-btn-ghost flex-1 py-2 text-[11px] font-medium"
                >
                  全选全部 ({assets.length})
                </button>
                <button
                  type="button"
                  disabled={selectedAssetIds.length === 0}
                  onClick={() => setSelectedAssetIds([])}
                  className="st-btn-ghost px-3 py-2 text-[11px]"
                >
                  清空
                </button>
              </div>

              <button
                type="button"
                disabled={disabled || selectedAssetIds.length === 0}
                onClick={async () => {
                  await onFreezeRevision()
                  setWorkflowStep(3)
                }}
                className="st-btn-primary flex w-full items-center justify-center gap-1.5 py-2.5 text-xs"
              >
                <CheckSquare className="h-3.5 w-3.5" />
                冻结 {selectedAssetIds.length} 帧为新批次 v{revisions.length + 1} 并前往重建
              </button>

              {!disabled && selectedAssetIds.length > 0 && (
                <button
                  type="button"
                  disabled={batchDeleting}
                  onClick={() => void onBatchDeleteAssets()}
                  className="st-btn-danger flex w-full items-center justify-center gap-1.5 py-1.5 text-[11px] font-medium disabled:opacity-50"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  {batchDeleting ? '正在删除选中照片…' : `删除选中不满意照片 (${selectedAssetIds.length})`}
                </button>
              )}
            </div>

            {/* Existing Frozen Revisions */}
            <div className="st-card space-y-2 p-3">
              <div className="flex items-center justify-between font-mono text-[10px] uppercase tracking-[0.14em] text-[var(--st-sub)]">
                <span>历史冻结批次 ({revisions.length})</span>
              </div>
              {revisions.length === 0 ? (
                <p className="py-3 text-center text-[11px] text-[var(--st-mute)]">
                  尚未冻结批次。点击上方按钮即可一键创建 v1。
                </p>
              ) : (
                <div className="space-y-1.5">
                  {revisions.map((rev) => {
                    const isRev = rev.revision_id === currentRevId
                    return (
                      <div
                        key={rev.revision_id}
                        className={`flex items-center justify-between rounded-xl border px-3 py-2 transition ${
                          isRev
                            ? 'border-[var(--st-accent)] bg-[var(--st-accent-soft)]'
                            : 'border-[var(--st-line)] bg-[var(--st-input)]'
                        }`}
                      >
                        <div>
                          <div className="font-mono text-xs font-semibold">v{rev.version}</div>
                          <div className="font-mono text-[10px] text-[var(--st-sub)]">
                            {rev.asset_ids.length} 帧 · {rev.layout_key || '默认布局'}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setActiveRevisionId(rev.revision_id)
                            setWorkflowStep(3)
                          }}
                          className="st-btn-ghost inline-flex items-center gap-1 px-2.5 py-1 text-[10.5px] font-medium"
                        >
                          去重建 <ArrowRight className="h-3 w-3" />
                        </button>
                      </div>
                    )
                  })}
                </div>
              )}
            </div>
          </>
        )}

        {/* ════════════ STEP 3: RECONSTRUCTION DISPATCH ════════════ */}
        {workflowStep === 3 && (
          <>
            {activePipelineJob && (() => {
              const pct = Math.max(0, Math.min(100, activePipelineJob.progress_pct ?? 0))
              const stage = (activePipelineJob.progress_stage || '').toLowerCase()
              const stages = [
                { key: 'sfm', label: '01 SfM 注册', threshold: 15 },
                { key: 'prior', label: '02 深度先验', threshold: 35 },
                { key: 'segate', label: '03 SE-Gate', threshold: 52 },
                { key: 'train', label: '04 CUDA 训练', threshold: 78 },
                { key: 'export', label: '05 SOG 导出', threshold: 95 },
              ]
              const activeStageIdx =
                stage.includes('export') || stage.includes('sog') || pct >= 88
                  ? 4
                  : stage.includes('train') || stage.includes('3dgs') || pct >= 58
                    ? 3
                    : stage.includes('gate') || stage.includes('support') || pct >= 40
                      ? 2
                      : stage.includes('prior') || stage.includes('depth') || pct >= 20
                        ? 1
                        : 0
              return (
                <div className="st-card space-y-2.5 border-[var(--st-ice)]/45 bg-[var(--st-ice-soft)] p-3">
                  <div className="flex items-center justify-between font-mono text-[10px] text-[var(--st-ice)]">
                    <span className="inline-flex items-center gap-1.5 font-semibold">
                      <span className="h-2 w-2 animate-pulse rounded-full bg-sky-400 shadow-[0_0_8px_#38bdf8]" />
                      LIVE PIPELINE · #{activePipelineJob.run_number} ({activePipelineJob.status === 'queued' ? '排队中' : 'GPU 运算中'})
                    </span>
                    <span className="tabular-nums font-bold">{pct}%</span>
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-black/30">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-sky-400 via-cyan-300 to-emerald-400 transition-all duration-500"
                      style={{ width: `${Math.max(6, pct)}%` }}
                    />
                  </div>
                  <div className="grid grid-cols-5 gap-1 text-center font-mono text-[8.5px]">
                    {stages.map((st, idx) => {
                      const done = activePipelineJob.status === 'running' && idx < activeStageIdx
                      const cur = activePipelineJob.status === 'running' && idx === activeStageIdx
                      return (
                        <div
                          key={st.key}
                          className={`rounded-md border px-1 py-1 transition ${
                            done
                              ? 'border-emerald-400/40 bg-emerald-500/15 text-emerald-300'
                              : cur
                                ? 'border-sky-400/60 bg-sky-500/20 text-sky-200 font-semibold'
                                : 'border-[var(--st-line)] bg-[var(--st-input)] text-[var(--st-mute)]'
                          }`}
                        >
                          {st.label}
                        </div>
                      )
                    })}
                  </div>
                  <div className="font-mono text-[9.5px] text-[var(--st-sub)]">
                    当前阶段：{activePipelineJob.progress_stage || '等待 Worker 领单'} · 完成后自动载入主视口
                  </div>
                </div>
              )
            })()}

            <form onSubmit={(e) => void handleSubmitJob(e)} className="st-card space-y-2.5 p-3">
              <div className="flex items-center justify-between">
                <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-[var(--st-accent-ink)]">
                  STEP 03 · 3D 重建引擎调度
                </span>
                <Cpu className="h-3.5 w-3.5 text-[var(--st-ice)]" />
              </div>

              <div>
                <div className="flex items-center justify-between gap-2">
                  <label className="block text-[10.5px] text-[var(--st-sub)]">数据批次版本</label>
                  <span className="rounded-md border border-[var(--st-accent)]/35 bg-[var(--st-accent-soft)] px-1.5 py-0.5 font-mono text-[9.5px] text-[var(--st-accent-ink)]">
                    目标样件：{currentPresetLabel}
                  </span>
                </div>
                <select
                  value={currentRevId}
                  onChange={(e) => setActiveRevisionId(e.target.value)}
                  className="st-input mt-1 w-full px-2.5 py-1.5 text-[11px]"
                >
                  {revisions.length === 0 ? (
                    <option value="">请先在「② 冻结」创建批次</option>
                  ) : (
                    revisions.map((r) => (
                      <option key={r.revision_id} value={r.revision_id}>
                        v{r.version} · {r.asset_ids.length} 帧 · {r.layout_key || '默认布局'}
                      </option>
                    ))
                  )}
                </select>
              </div>

              {/* Clean Visual Recipe Cards */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <label className="block text-[10.5px] text-[var(--st-sub)]">选择重建引擎配方</label>
                  {onOpenModelRegistry && (
                    <button
                      type="button"
                      onClick={onOpenModelRegistry}
                      className="font-mono text-[10px] text-[var(--st-ice)] hover:underline"
                    >
                      配方规格与算力节点 →
                    </button>
                  )}
                </div>
                <div className="st-scroll max-h-56 space-y-1.5 overflow-y-auto pr-0.5">
                  {selectableRecipes.map((r) => {
                    const active = selectedRecipeId === r.recipe_id
                    const tier =
                      r.min_vram_gb === 0
                        ? 'CPU / 极速'
                        : r.min_vram_gb <= 8
                          ? `${r.min_vram_gb}GB · NVIDIA RTX 4060`
                          : `${r.min_vram_gb}GB+ · NVIDIA H200`
                    return (
                      <button
                        key={r.recipe_id}
                        type="button"
                        onClick={() => setSelectedRecipeId(r.recipe_id)}
                        className={`flex w-full items-center justify-between rounded-xl border px-2.5 py-2 text-left transition ${
                          active
                            ? 'border-[var(--st-accent)] bg-[var(--st-accent-soft)]'
                            : 'border-[var(--st-line)] bg-[var(--st-input)] hover:border-[var(--st-line-strong)]'
                        }`}
                      >
                        <div className="min-w-0 pr-2">
                          <div className="truncate text-[11px] font-semibold">{r.name}</div>
                          <div className="font-mono text-[9.5px] text-[var(--st-sub)]">
                            输出：{recipeOutputLabel(r.job_kind)}
                          </div>
                        </div>
                        <span className="shrink-0 rounded-md border border-[var(--st-line)] bg-[var(--st-card)] px-1.5 py-0.5 font-mono text-[9.5px] text-[var(--st-ice)]">
                          {tier}
                        </span>
                      </button>
                    )
                  })}
                </div>
                {(() => {
                  const chosen = selectableRecipes.find((r) => r.recipe_id === selectedRecipeId)
                  if (!chosen?.description) return null
                  return (
                    <div className="rounded-lg border border-[var(--st-line)] bg-[var(--st-input)] p-2 text-[10.5px] leading-relaxed text-[var(--st-sub)]">
                      {chosen.description}
                    </div>
                  )
                })()}
                {selectedRecipeId === 'se-dgs-gsplat-v1' && (
                  <div className="space-y-1.5 rounded-xl border border-[var(--st-ice)]/30 bg-[var(--st-ice-soft)] p-2.5">
                    <div className="font-mono text-[9.5px] uppercase tracking-wider text-[var(--st-ice)]">
                      SE-DGS 实跑档位（NVIDIA RTX 4060 本地闭环）
                    </div>
                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        onClick={() => setSeDgsPreset('fast')}
                        className={`rounded-lg border px-2 py-1.5 text-left transition ${
                          seDgsPreset === 'fast'
                            ? 'border-[var(--st-accent)] bg-[var(--st-accent-soft)] text-[var(--st-ink)]'
                            : 'border-[var(--st-line)] bg-[var(--st-input)] text-[var(--st-sub)]'
                        }`}
                      >
                        <div className="text-[10.5px] font-semibold">⚡ 现场极速档</div>
                        <div className="font-mono text-[9px] opacity-80">150 步 · ~19 秒直出</div>
                      </button>
                      <button
                        type="button"
                        onClick={() => setSeDgsPreset('quality')}
                        className={`rounded-lg border px-2 py-1.5 text-left transition ${
                          seDgsPreset === 'quality'
                            ? 'border-[var(--st-accent)] bg-[var(--st-accent-soft)] text-[var(--st-ink)]'
                            : 'border-[var(--st-line)] bg-[var(--st-input)] text-[var(--st-sub)]'
                        }`}
                      >
                        <div className="text-[10.5px] font-semibold">💎 标准精训档</div>
                        <div className="font-mono text-[9px] opacity-80">450 步 · 更高细节</div>
                      </button>
                    </div>
                  </div>
                )}
              </div>

              <button
                type="submit"
                disabled={disabled || jobBusy || !currentRevId}
                className="st-btn-primary flex w-full items-center justify-center gap-1.5 py-2 text-xs"
              >
                <Play className="h-3.5 w-3.5" />
                提交至算力调度队列
              </button>
            </form>

            <details className="st-card border-amber-400/25 p-2.5">
              <summary className="flex cursor-pointer items-center justify-between font-mono text-[10px] text-amber-300/90">
                <span>⚠ 备用回放 · 无 GPU / 超时应急预置（非本次作业）</span>
                {hasQueuedJobs && <span className="text-[var(--st-accent-ink)]">排队中</span>}
              </summary>
              <div className="mt-2 space-y-2">
                <p className="text-[10px] leading-relaxed text-[var(--st-sub)]">
                  仅在无 GPU Worker 或现场超时时应急装载；激活后视口将明确挂出「公开预置回放」警告且不可发布为本场景成果：
                </p>
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={() => onDemoPreview('point_cloud')}
                    className="st-btn-ghost py-1.5 text-[10.5px] font-medium"
                  >
                    回放预置点云 .GLB
                  </button>
                  <button
                    type="button"
                    onClick={() => onDemoPreview('splat')}
                    className="st-btn-ghost py-1.5 text-[10.5px] font-medium text-amber-300"
                  >
                    回放预置 3DGS .SOG
                  </button>
                </div>
              </div>
            </details>

            {/* Job Queue List (with crisp high-contrast cancel & badges) */}
            <div className="space-y-2">
              <div className="flex items-center justify-between font-mono text-[10px] uppercase tracking-[0.14em] text-[var(--st-sub)]">
                <span>调度队列与产物</span>
                <span>{jobs.length} runs</span>
              </div>
              {jobs.length === 0 ? (
                <div className="rounded-xl border border-dashed border-[var(--st-line)] p-4 text-center font-mono text-[10.5px] text-[var(--st-mute)]">
                  尚无作业记录
                </div>
              ) : (
                <div className="space-y-2">
                  {jobs.map((job) => {
                    const isSelected = selectedRunByKind[job.job_kind] === job.job_id
                    const statusStyle =
                      job.status === 'succeeded'
                        ? 'border-[var(--st-lime)]/45 bg-[var(--st-lime-soft)] text-[var(--st-lime)]'
                        : job.status === 'failed'
                          ? 'border-[var(--st-danger-border)] bg-[var(--st-danger-soft)] text-[var(--st-danger)]'
                          : job.status === 'running'
                            ? 'border-[var(--st-ice)]/45 bg-[var(--st-ice-soft)] text-[var(--st-ice)]'
                            : 'border-[var(--st-line-strong)] bg-[var(--st-card)] text-[var(--st-sub)]'
                    return (
                      <div
                        key={job.job_id}
                        className={`rounded-xl border p-2.5 ${
                          isSelected
                            ? 'border-[var(--st-accent)] bg-[var(--st-accent-soft)]'
                            : 'border-[var(--st-line)] bg-[var(--st-card)]'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono text-[11px] font-semibold">
                            #{job.run_number} · {jobKindLabel(job.job_kind)}
                          </span>
                          <span className={`rounded-full border px-2 py-0.5 font-mono text-[9.5px] font-medium ${statusStyle}`}>
                            {job.status === 'succeeded'
                              ? '已完成'
                              : job.status === 'queued'
                                ? '等待 Worker'
                                : job.status === 'running'
                                  ? `计算中 ${job.progress_pct}%`
                                  : job.status}
                          </span>
                        </div>
                        <div className="mt-1 flex items-center justify-between gap-2 font-mono text-[10px] text-[var(--st-sub)]">
                          <span className="truncate">{job.recipe_id}</span>
                          {typeof job.metrics?.exhibit_label === 'string' && (
                            <span className="shrink-0 rounded border border-[var(--st-line)] bg-[var(--st-input)] px-1.5 py-0.2 text-[9px] text-[var(--st-ice)]">
                              {job.metrics.exhibit_label}
                            </span>
                          )}
                        </div>

                        {job.status === 'succeeded' && formatMetricChips(job).length > 0 && (
                          <div className="mt-1.5 flex flex-wrap gap-1">
                            {formatMetricChips(job).map((chip) => (
                              <span
                                key={chip}
                                className="rounded-md border border-[var(--st-lime)]/30 bg-[var(--st-lime-soft)] px-1.5 py-0.5 font-mono text-[9.5px] text-[var(--st-lime)] tabular-nums"
                              >
                                {chip}
                              </span>
                            ))}
                          </div>
                        )}

                        {job.artifacts.length > 0 && (
                          <div className="mt-2 flex flex-wrap gap-1.5">
                            {job.artifacts.map((art) => (
                              <a
                                key={art.artifact_id}
                                href={art.download_url}
                                className="inline-flex items-center gap-1 rounded-md border border-[var(--st-line)] bg-[var(--st-input)] px-2 py-0.5 font-mono text-[10px] text-[var(--st-sub)] hover:text-[var(--st-ink)]"
                              >
                                <Download className="h-2.5 w-2.5" />
                                {art.filename}
                              </a>
                            ))}
                          </div>
                        )}

                        <div className="mt-2 flex flex-wrap items-center gap-1.5">
                          {job.status === 'succeeded' && (
                            <button
                              type="button"
                              onClick={() => onInspectJob(job)}
                              className="st-btn-primary px-2.5 py-1 text-[10px]"
                            >
                              {isSelected ? '正在检视' : '装载并验收'}
                            </button>
                          )}
                          {(job.status === 'succeeded' || job.status === 'failed' || job.status === 'cancelled') && !disabled && (
                            <button
                              type="button"
                              onClick={() => void handleRerun(job.job_id)}
                              className="st-btn-ghost inline-flex items-center gap-1 px-2 py-1 text-[10px]"
                            >
                              <RefreshCw className="h-2.5 w-2.5" />
                              更新重跑
                            </button>
                          )}
                          {job.status === 'queued' && !disabled && (
                            <button
                              type="button"
                              onClick={() => void handleCancel(job.job_id)}
                              className="st-btn-danger inline-flex items-center gap-1 px-2.5 py-1 text-[10px] font-medium"
                            >
                              <XCircle className="h-3 w-3" />
                              取消排队
                            </button>
                          )}
                          {job.status !== 'running' && !disabled && (
                            <button
                              type="button"
                              onClick={() => void onDeleteJob(job)}
                              className="st-btn-danger inline-flex items-center gap-1 px-2 py-1 text-[10px] font-medium"
                              title="删除此重建记录与产物"
                            >
                              <Trash2 className="h-2.5 w-2.5" />
                              删除
                            </button>
                          )}
                        </div>
                      </div>
                    )
                  })}
                </div>
              )}
            </div>
          </>
        )}

        {/* ════════════ STEP 4: INSPECTION, FLYTHROUGH & ACADEMIC EXPORT ════════════ */}
        {workflowStep === 4 && (
          <>
            {isDemoPreview && (
              <div className="st-card flex items-center justify-between gap-2 border-amber-400/45 bg-amber-500/10 p-2.5 text-[10.5px] text-amber-200">
                <span>当前视口显示【公开预置回放】，非本次作业产出。</span>
                {onClearDemoPreview && (
                  <button
                    type="button"
                    onClick={onClearDemoPreview}
                    className="shrink-0 rounded border border-amber-400/50 px-2 py-0.5 font-mono text-[10px] hover:bg-amber-400/20"
                  >
                    切回作业产物
                  </button>
                )}
              </div>
            )}
            {inspectedJob && (() => {
              const m = inspectedJob.metrics ?? {}
              const isMockRun =
                m.engine === 'mock_pipeline' ||
                inspectedJob.recipe_id.startsWith('mock-') ||
                m.is_mock === 1
              const reqSteps = typeof m.requested_steps === 'number' ? m.requested_steps : null
              const effSteps = typeof m.steps === 'number' ? m.steps : null
              const isDegraded =
                m.is_degraded === 1 || (reqSteps !== null && effSteps !== null && effSteps < reqSteps)
              return (
              <div className="st-card space-y-2.5 p-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-[var(--st-accent-ink)]">
                    作业 #{inspectedJob.run_number} · 批次 {(inspectedJob.revision_id ?? '—').slice(0, 8)}
                  </span>
                  <span
                    className={`rounded-full border px-2 py-0.5 font-mono text-[9px] ${
                      isMockRun
                        ? 'border-amber-400/45 bg-amber-500/15 text-amber-300'
                        : 'border-emerald-400/45 bg-emerald-500/15 text-emerald-300'
                    }`}
                  >
                    {isMockRun ? '模拟回放 (Mock)' : '真实 GPU 重建'}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2 font-mono text-[10.5px] text-[var(--st-sub)]">
                  <span className="truncate">配方：{inspectedJob.recipe_id}</span>
                  {typeof m.exhibit_label === 'string' && (
                    <span className="shrink-0 rounded-md border border-[var(--st-accent)]/35 bg-[var(--st-accent-soft)] px-1.5 py-0.5 text-[9.5px] text-[var(--st-accent-ink)]">
                      {m.exhibit_label}
                    </span>
                  )}
                </div>
                <div className="rounded-lg border border-[var(--st-line)] bg-[var(--st-input)] px-2.5 py-1.5 font-mono text-[9.5px] leading-relaxed text-[var(--st-sub)] space-y-0.5">
                  <div>
                    深度先验：{typeof m.prior_source === 'string' && m.prior_source ? m.prior_source : isMockRun ? 'mock_synthetic' : '未知'} · 光栅器：
                    {typeof m.rasterizer_backend === 'string' && m.rasterizer_backend ? m.rasterizer_backend : isMockRun ? 'mock_renderer' : '未知'}
                  </div>
                  <div>
                    输入/注册：{typeof m.input_count === 'number' ? m.input_count : '—'} / {typeof m.registered_count === 'number' ? m.registered_count : '—'} · 有效步数：
                    {effSteps !== null ? effSteps : '—'}
                    {isDegraded && reqSteps !== null ? ` (由 ${reqSteps} 步降级)` : ''}
                    {typeof m.elapsed_sec === 'number' ? ` · 耗时 ${m.elapsed_sec}s` : ''}
                  </div>
                </div>
                {formatMetricChips(inspectedJob).length > 0 && (
                  <div className="grid grid-cols-2 gap-1.5 text-center font-mono tabular-nums">
                    {formatMetricChips(inspectedJob).map((chip) => (
                      <div
                        key={chip}
                        className="rounded-lg border border-[var(--st-line)] bg-[var(--st-input)] px-1.5 py-1.5 text-[10px] font-semibold text-[var(--st-ink)]"
                      >
                        {chip}
                      </div>
                    ))}
                  </div>
                )}
                {(() => {
                  const m = inspectedJob.metrics ?? {}
                  const seGatePanels = inspectedJob.artifacts.filter(
                    (a) => a.kind === 'se_gate_panel' || a.filename.startsWith('se_gate_'),
                  )
                  const hasSeMetrics =
                    typeof m.corroborated_ratio === 'number' || typeof m.rejected_ratio === 'number'
                  if (!hasSeMetrics && seGatePanels.length === 0) return null
                  const corrPct =
                    typeof m.corroborated_ratio === 'number' ? (m.corroborated_ratio * 100).toFixed(1) : null
                  const unconfPct =
                    typeof m.unconfirmed_ratio === 'number' ? (m.unconfirmed_ratio * 100).toFixed(1) : null
                  const rejPct =
                    typeof m.rejected_ratio === 'number' ? (m.rejected_ratio * 100).toFixed(1) : null
                  return (
                    <div className="space-y-2 rounded-xl border border-[var(--st-ice)]/30 bg-[var(--st-ice-soft)] p-2.5">
                      <div className="flex items-center justify-between font-mono text-[9.5px] uppercase tracking-wider text-[var(--st-ice)]">
                        <span>B1 SE-GATE 三态证据路由</span>
                        {m.vis_norm_triggered === 1 && (
                          <span className="rounded bg-[var(--st-accent-soft)] px-1.5 py-0.5 text-[9px] text-[var(--st-accent-ink)]">
                            OPT-A 低重叠已激活
                          </span>
                        )}
                      </div>
                      {hasSeMetrics && (
                        <div className="grid grid-cols-3 gap-1 text-center font-mono text-[9.5px] tabular-nums">
                          <div className="rounded border border-emerald-400/30 bg-emerald-500/10 px-1 py-1 text-emerald-300">
                            <div>度量证实</div>
                            <div className="font-bold">{corrPct ?? '—'}%</div>
                          </div>
                          <div className="rounded border border-amber-400/30 bg-amber-500/10 px-1 py-1 text-amber-300">
                            <div>序数约束</div>
                            <div className="font-bold">{unconfPct ?? '—'}%</div>
                          </div>
                          <div className="rounded border border-rose-400/30 bg-rose-500/10 px-1 py-1 text-rose-300">
                            <div>冲突否决</div>
                            <div className="font-bold">{rejPct ?? '—'}%</div>
                          </div>
                        </div>
                      )}
                      {seGatePanels.length > 0 && (
                        <div className="space-y-1">
                          <div className="text-[9.5px] text-[var(--st-sub)]">
                            RGB | 深度 | 置信度 | SE-Gate 三态图（点击放大）
                          </div>
                          <div className="grid grid-cols-2 gap-1.5">
                            {seGatePanels.slice(0, 4).map((panel) => (
                              <button
                                key={panel.artifact_id}
                                type="button"
                                onClick={() =>
                                  setZoomSeGateUrl({ url: panel.download_url, name: panel.filename })
                                }
                                className="overflow-hidden rounded-lg border border-[var(--st-line)] bg-black/40 transition hover:border-[var(--st-ice)]"
                              >
                                <img
                                  src={panel.download_url}
                                  alt={panel.filename}
                                  className="h-16 w-full object-cover"
                                />
                              </button>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  )
                })()}
                {inspectedJob.artifacts.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {inspectedJob.artifacts.map((art) => (
                      <a
                        key={art.artifact_id}
                        href={art.download_url}
                        className="inline-flex items-center gap-1 rounded-md border border-[var(--st-line)] bg-[var(--st-input)] px-2 py-0.5 font-mono text-[9.5px] text-[var(--st-sub)] hover:text-[var(--st-ink)]"
                      >
                        <Download className="h-2.5 w-2.5" />
                        {art.filename}
                      </a>
                    ))}
                  </div>
                )}
                {!disabled && (
                  <div className="grid grid-cols-2 gap-1.5 border-t border-[var(--st-line)] pt-2">
                    <button
                      type="button"
                      disabled={jobBusy}
                      onClick={async () => {
                        await handleRerun(inspectedJob.job_id)
                        setWorkflowStep(3)
                      }}
                      className="st-btn-ghost inline-flex items-center justify-center gap-1 py-1.5 text-[10.5px] font-medium disabled:opacity-50"
                      title="按当前样件重新计算并替换三维成果"
                    >
                      <RefreshCw className="h-3 w-3 text-[var(--st-ice)]" />
                      更新替换成果
                    </button>
                    <button
                      type="button"
                      disabled={jobBusy}
                      onClick={() => void onDeleteJob(inspectedJob)}
                      className="st-btn-danger inline-flex items-center justify-center gap-1 py-1.5 text-[10.5px] font-medium disabled:opacity-50"
                      title="删除此重建记录与产物"
                    >
                      <Trash2 className="h-3 w-3" />
                      删除此成果
                    </button>
                  </div>
                )}
              </div>
              )
            })()}

            <div className="st-card space-y-2.5 p-3">
              <div className="font-mono text-[10px] uppercase tracking-[0.14em] text-[var(--st-lime)]">
                STEP 04 · 多模态视口检视
              </div>
              <div className="grid grid-cols-3 gap-1.5">
                {(
                  [
                    ['sim', '双载体台'],
                    ['point_cloud', '点云 GLB'],
                    ['splat', '3DGS 漫游'],
                  ] as const
                ).map(([m, label]) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setViewportMode(m)}
                    className={`rounded-xl border py-2 text-[11px] font-semibold transition ${
                      viewportMode === m
                        ? 'st-pill-active border-transparent'
                        : 'border-[var(--st-line)] bg-[var(--st-input)] text-[var(--st-sub)] hover:text-[var(--st-ink)]'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            {/* Nerfstudio / SuperSplat Style Camera Flythrough */}
            <div className="st-card space-y-2.5 p-3">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-[0.14em] text-[var(--st-ice)]">
                  <Film className="h-3.5 w-3.5" />
                  CAMERA PATH FLYTHROUGH
                </span>
                <span className="font-mono text-[9.5px] text-[var(--st-mute)]">SPLINE ORBIT</span>
              </div>
              <p className="text-[11px] leading-relaxed text-[var(--st-sub)]">
                一键启动电影级样条相机漫游，自动双高度环绕展示三维几何与体素覆盖结构（仅在仿真视口生效）。
              </p>
              <button
                type="button"
                onClick={() => {
                  if (viewportMode !== 'sim') setViewportMode('sim')
                  setFlythroughPlaying(!flythroughPlaying)
                }}
                className={`flex w-full items-center justify-center gap-1.5 py-2 text-xs font-semibold ${
                  flythroughPlaying ? 'st-btn-danger' : 'st-btn-primary'
                }`}
              >
                {flythroughPlaying ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
                {flythroughPlaying ? '停止相机轨迹漫游' : '启动电影级轨迹漫游'}
              </button>
            </div>

            {/* Academic Data Export (Nerfstudio transforms.json + Voxel Report) */}
            <div className="st-card space-y-2.5 p-3">
              <div className="flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-[0.14em] text-[var(--st-accent-ink)]">
                <FileJson className="h-3.5 w-3.5" />
                学术标准协议导出
              </div>
              <p className="text-[11px] leading-relaxed text-[var(--st-sub)]">
                实时解算当前采样机位的 4×4 相机外参矩阵与针孔内参，直接对接 Nerfstudio / COLMAP / 3DGS 官方训练管线。
              </p>
              <button
                type="button"
                onClick={() => {
                  const data = buildNerfstudioTransformsJson({
                    sceneTitle: scene.title,
                    fovDeg: cameraFov,
                    assets,
                    nbvPlan,
                  })
                  triggerJsonDownload('transforms.json', data)
                  toast.success(`已导出标准 transforms.json（${data.frames.length} 组相机外参矩阵）`)
                }}
                className="st-btn-ghost flex w-full items-center justify-center gap-1.5 py-2 text-[11px] font-semibold"
              >
                <Download className="h-3.5 w-3.5 text-[var(--st-ice)]" />
                导出 Nerfstudio / COLMAP transforms.json
              </button>

              <button
                type="button"
                onClick={() => {
                  const rep = buildCoverageReportJson({
                    sceneTitle: scene.title,
                    carrier,
                    occlusionMode,
                    voxelReport,
                    nbvPlan,
                  })
                  triggerJsonDownload('xingshi-lingjing-spatial-report.json', rep)
                  toast.success('已导出体素覆盖率与 NBV 空间评估报告')
                }}
                className="st-btn-ghost flex w-full items-center justify-center gap-1.5 py-2 text-[11px] font-medium"
              >
                <Download className="h-3.5 w-3.5 text-[var(--st-lime)]" />
                导出体素覆盖与遮挡压测报告 (.json)
              </button>
            </div>

            {!disabled && (isAdmin || scene.creator_id === currentUserId) && (
              <div className="st-card space-y-2 p-3">
                <div className="flex items-center justify-between font-mono text-[10px] uppercase tracking-[0.14em] text-[var(--st-ice)]">
                  <span>TEAM PUBLIC ARCHIVE</span>
                  <span
                    className={`rounded px-1.5 py-0.5 text-[9px] font-semibold ${
                      scene.visibility === 'public'
                        ? 'bg-[var(--st-lime-soft)] text-[var(--st-lime)]'
                        : 'bg-[var(--st-input)] text-[var(--st-sub)]'
                    }`}
                  >
                    {scene.visibility === 'public' ? '已在公开展厅展示' : '仅团队私有'}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => void onPublishShowcase()}
                  className="st-btn-primary flex w-full items-center justify-center gap-1.5 py-2.5 text-xs"
                >
                  <Globe className="h-3.5 w-3.5" />
                  {scene.visibility === 'public'
                    ? '更新同步至团队公开档案'
                    : '上传至团队公开档案与公开展厅'}
                </button>
                {scene.visibility === 'public' && (
                  <button
                    type="button"
                    onClick={() => void onUnpublishShowcase()}
                    className="st-btn-danger flex w-full items-center justify-center gap-1.5 py-2 text-[11px] font-medium"
                  >
                    从公开展厅撤回（转为私有）
                  </button>
                )}
              </div>
            )}
          </>
        )}
      </div>

      {/* ── Smart Guided Next-Step Footer Bar ── */}
      {workflowStep === 1 && (
        <div className="border-t border-[var(--st-line)] bg-[var(--st-card)] px-3.5 py-2.5">
          {assets.length > 0 ? (
            <button
              type="button"
              onClick={() => {
                if (selectedAssetIds.length === 0) {
                  setSelectedAssetIds(assets.map((a) => a.asset_id))
                }
                setWorkflowStep(2)
              }}
              className="st-btn-primary flex w-full items-center justify-between px-3 py-2 text-[11px]"
            >
              <span>已入库 {assets.length} 帧素材</span>
              <span className="inline-flex items-center gap-1 font-semibold">
                下一步：质检冻结 <ArrowRight className="h-3.5 w-3.5" />
              </span>
            </button>
          ) : (
            <div className="flex items-center justify-between font-mono text-[10px] text-[var(--st-sub)]">
              <span>① 先快门拍几帧或一键 NBV 连拍</span>
              <button
                type="button"
                onClick={() => setWorkflowStep(3)}
                className="text-[var(--st-ice)] hover:underline"
              >
                已有批次？跳过 →
              </button>
            </div>
          )}
        </div>
      )}
      {zoomSeGateUrl && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-xs"
          onClick={() => setZoomSeGateUrl(null)}
        >
          <div
            className="max-w-4xl space-y-2 rounded-2xl border border-white/15 bg-slate-950 p-4 text-white"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between font-mono text-xs">
              <span>SE-Gate 三态证据图 · {zoomSeGateUrl.name}（RGB | Depth | Conf | 绿=度量/黄=序数/红=否决）</span>
              <button
                type="button"
                onClick={() => setZoomSeGateUrl(null)}
                className="rounded px-2 py-1 text-slate-300 hover:bg-white/10"
              >
                关闭
              </button>
            </div>
            <img src={zoomSeGateUrl.url} alt={zoomSeGateUrl.name} className="max-h-[75vh] w-full object-contain rounded-lg" />
          </div>
        </div>
      )}
    </div>
  )
}
