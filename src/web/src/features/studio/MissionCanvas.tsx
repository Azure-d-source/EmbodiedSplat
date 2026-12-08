import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { ChangeEvent, DragEvent } from 'react'
import {
  ArrowLeft,
  ArrowUpRight,
  Boxes,
  CheckCircle2,
  CloudUpload,
  Columns2,
  Cpu,
  Download,
  FlaskConical,
  FolderPlus,
  Images,
  Layers,
  Play,
  RefreshCw,
  Server,
  Sparkles,
  X,
  Zap,
} from 'lucide-react'
import { toast } from 'sonner'
import {
  formatApiError,
  jobsApi,
  scenesApi,
  type ArtifactItem,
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
import { useStudioStore, type PlatformTheme } from '../../stores/useStudioStore'
import { filterReconstructionRecipes } from './GuidedWorkflowPanel'

const SuperSplatFrame = lazy(() => import('../../engine3d/SuperSplatFrame'))
const PointCloudViewer = lazy(() => import('../../engine3d/PointCloudViewer'))

type Preset = 'fast' | 'quality'
type ViewKind = 'splat' | 'glb'

const PIPELINE_STAGES = [
  { key: 'sfm', label: 'SfM 注册', hint: 'PyCOLMAP 位姿与稀疏点' },
  { key: 'prior', label: '深度先验', hint: '冻结先验 + 公制对齐' },
  { key: 'segate', label: 'SE-Gate', hint: '证实 / 序数 / 否决 三态路由' },
  { key: 'train', label: 'CUDA 训练', hint: 'DMOS 双粒度几何优化' },
  { key: 'export', label: 'SOG 封装', hint: '压缩封装并回传产物' },
] as const

function artifactUrl(a: ArtifactItem): string {
  return a.download_url.endsWith('/download')
    ? `${a.download_url}/${encodeURIComponent(a.filename)}`
    : a.download_url
}

function splatUrlsOf(job: JobRunItem | null | undefined): string[] {
  if (!job) return []
  return job.artifacts
    .filter((a) => {
      const n = a.filename.toLowerCase()
      return n.endsWith('.sog') || (n.endsWith('.ply') && a.size_bytes >= 1024)
    })
    .sort((a, b) => Number(!a.filename.toLowerCase().endsWith('.sog')) - Number(!b.filename.toLowerCase().endsWith('.sog')))
    .map(artifactUrl)
}

function glbUrlOf(job: JobRunItem | null | undefined): string | null {
  if (!job) return null
  const hit = job.artifacts.find((a) => a.filename.toLowerCase().endsWith('.glb') && a.size_bytes >= 512)
  return hit ? artifactUrl(hit) : null
}

function hasOutput(job: JobRunItem): boolean {
  return job.status === 'succeeded' && (splatUrlsOf(job).length > 0 || glbUrlOf(job) !== null)
}

function isMockJob(job: JobRunItem): boolean {
  const m = job.metrics ?? {}
  return m.engine === 'mock_pipeline' || job.recipe_id.startsWith('mock-') || m.is_mock === 1
}

function num(v: unknown): number | null {
  return typeof v === 'number' && Number.isFinite(v) ? v : null
}

function stageIndexOf(job: JobRunItem): number {
  const pct = job.progress_pct ?? 0
  const stage = (job.progress_stage || '').toLowerCase()
  if (stage.includes('export') || stage.includes('sog') || pct >= 88) return 4
  if (stage.includes('train') || stage.includes('3dgs') || pct >= 58) return 3
  if (stage.includes('gate') || stage.includes('support') || pct >= 40) return 2
  if (stage.includes('prior') || stage.includes('depth') || pct >= 20) return 1
  return 0
}

interface MissionCanvasProps {
  scene: SceneItem | null
  scenes: SceneItem[]
  disabled: boolean
  selectedRecipeOverride?: string | null
  onSelectScene: (sceneId: string) => void
  onSceneCreated: (scene: SceneItem) => void
  onSwitchClassic: () => void
  onOpenModels: () => void
}

export function MissionCanvas({
  scene,
  scenes,
  disabled,
  selectedRecipeOverride,
  onSelectScene,
  onSceneCreated,
  onSwitchClassic,
  onOpenModels,
}: MissionCanvasProps) {
  const sceneId = scene?.scene_id ?? null
  const invalidate = useInvalidateScene(sceneId)
  const { data: assets = [] } = useSceneAssets(sceneId)
  const { data: revisions = [] } = useSceneRevisions(sceneId)
  const { data: jobs = [] } = useSceneJobs(sceneId)
  const { data: recipes = [] } = useRecipes(true)
  const { data: workers = [] } = useWorkers(true)

  const [preset, setPreset] = useState<Preset>('fast')
  const [recipeId, setRecipeId] = useState('se-dgs-gsplat-v1')
  const [busy, setBusy] = useState<null | 'ingest' | 'run' | 'create'>(null)
  const [ingestMsg, setIngestMsg] = useState('')
  const [dragging, setDragging] = useState(false)
  const [selectedJobId, setSelectedJobId] = useState<string | null>(null)
  const [viewKind, setViewKind] = useState<ViewKind>('splat')
  const [compareOn, setCompareOn] = useState(false)
  const [cmpA, setCmpA] = useState<string | null>(null)
  const [cmpB, setCmpB] = useState<string | null>(null)
  const [zoomImg, setZoomImg] = useState<{ src: string; name: string } | null>(null)
  const watchedJobRef = useRef<string | null>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)

  const selectable = useMemo(() => {
    const all = filterReconstructionRecipes(recipes)
    const realOnly = all.filter((r) => r.engine_key !== 'mock_pipeline' && !r.recipe_id.startsWith('mock-'))
    const list = realOnly.length > 0 ? realOnly : all
    return [...list].sort((a, b) => {
      if (a.recipe_id === 'se-dgs-gsplat-v1') return -1
      if (b.recipe_id === 'se-dgs-gsplat-v1') return 1
      return 0
    })
  }, [recipes])
  const studioTheme = useStudioStore((s) => s.studioTheme)
  const setStudioTheme = useStudioStore((s) => s.setStudioTheme)

  useEffect(() => {
    if (selectedRecipeOverride) {
      setRecipeId(selectedRecipeOverride)
    }
  }, [selectedRecipeOverride])

  useEffect(() => {
    if (selectable.length === 0) return
    if (!selectable.some((r) => r.recipe_id === recipeId)) {
      const preferred =
        selectable.find((r) => r.recipe_id === 'se-dgs-gsplat-v1') ??
        selectable.find((r) => r.engine_key !== 'mock_pipeline') ??
        selectable[0]
      setRecipeId(preferred.recipe_id)
    }
  }, [selectable, recipeId])

  const sortedJobs = useMemo(() => [...jobs].sort((a, b) => b.run_number - a.run_number), [jobs])
  const activeJob = useMemo(
    () => sortedJobs.find((j) => j.status === 'running' || j.status === 'queued') ?? null,
    [sortedJobs],
  )
  const results = useMemo(() => sortedJobs.filter(hasOutput), [sortedJobs])
  const selectedJob = useMemo(
    () => results.find((j) => j.job_id === selectedJobId) ?? results[0] ?? null,
    [results, selectedJobId],
  )

  // Reset per-scene transient state when switching project
  useEffect(() => {
    setSelectedJobId(null)
    setCompareOn(false)
    setCmpA(null)
    setCmpB(null)
    watchedJobRef.current = null
  }, [sceneId])

  // Auto-focus finished run produced by autopilot
  useEffect(() => {
    const watched = watchedJobRef.current
    if (!watched) return
    const job = jobs.find((j) => j.job_id === watched)
    if (!job) return
    if (job.status === 'succeeded') {
      watchedJobRef.current = null
      setSelectedJobId(job.job_id)
      setCompareOn(false)
      setViewKind(splatUrlsOf(job).length > 0 ? 'splat' : 'glb')
      toast.success(`Demo 已生成：作业 #${job.run_number} 已载入主舞台`)
    } else if (job.status === 'failed' || job.status === 'cancelled') {
      watchedJobRef.current = null
      toast.error(`作业 #${job.run_number} 未完成：${job.error_message || job.status}`)
    }
  }, [jobs])

  const realGpuOnline = workers.some((w) => w.status === 'online' && w.has_gpu && !w.is_mock)
  const anyWorkerOnline = workers.some((w) => w.status === 'online')

  const readinessPct = Math.min(100, Math.round((assets.length / 8) * 100))
  const readinessLabel =
    assets.length >= 8
      ? '达到推荐视角密度'
      : assets.length >= 3
        ? '满足最低 3 帧，建议 ≥ 8 帧'
        : '至少需要 3 帧才能启动 SfM'

  const createDemoScene = useCallback(
    async (title?: string): Promise<SceneItem | null> => {
      setBusy('create')
      try {
        const stamp = new Date().toLocaleTimeString('zh-CN', { hour12: false })
        const created = await scenesApi.create({
          title: title ?? `Demo 想法 · ${stamp}`,
          description: 'Max 任务画布创建的初步 Demo 项目',
          source_kind: 'user_photo',
        })
        onSceneCreated(created)
        toast.success(`已创建 Demo 项目「${created.title}」`)
        return created
      } catch (err) {
        toast.error(formatApiError(err))
        return null
      } finally {
        setBusy(null)
      }
    },
    [onSceneCreated],
  )

  const ingestFiles = useCallback(
    async (files: File[], targetSceneId: string) => {
      const images = files.filter((f) => /^image\/(jpeg|png|webp)$/.test(f.type))
      const videos = files.filter((f) => f.type === 'video/mp4' || f.name.toLowerCase().endsWith('.mp4'))
      if (images.length === 0 && videos.length === 0) {
        toast.error('仅支持 JPG / PNG / WebP 照片与 MP4 视频')
        return
      }
      setBusy('ingest')
      try {
        let done = 0
        const total = images.length + videos.length
        for (const file of images) {
          setIngestMsg(`上传照片 ${done + 1}/${total}`)
          const form = new FormData()
          form.append('image', file)
          form.append('view_label', `实拍-${String(done + 1).padStart(2, '0')}`)
          form.append('origin_kind', 'user_photo')
          await scenesApi.uploadAsset(targetSceneId, form)
          done++
        }
        for (const video of videos) {
          setIngestMsg(`MP4 抽帧中：${video.name}`)
          const imported = await scenesApi.uploadVideo(targetSceneId, video, {
            start_seconds: 0,
            fps: 2,
            max_frames: 24,
          })
          const ids = imported.candidates.map((c) => c.candidate_id)
          if (ids.length > 0) {
            await scenesApi.importVideoCandidates(targetSceneId, imported.video_id, {
              candidate_ids: ids,
            })
          }
          done++
        }
        invalidate()
        toast.success(`素材已入库：${images.length} 张照片${videos.length ? ` + ${videos.length} 段 MP4` : ''}`)
      } catch (err) {
        toast.error(formatApiError(err))
      } finally {
        setBusy(null)
        setIngestMsg('')
      }
    },
    [invalidate],
  )

  const handleFiles = useCallback(
    async (files: File[]) => {
      if (disabled || files.length === 0) return
      let target = scene
      if (!target) {
        target = await createDemoScene()
        if (!target) return
      }
      await ingestFiles(files, target.scene_id)
    },
    [createDemoScene, disabled, ingestFiles, scene],
  )

  const loadSample = useCallback(async () => {
    if (disabled) return
    let target = scene
    if (!target) {
      target = await createDemoScene('Demo · 8 帧团队手持样例')
      if (!target) return
    }
    setBusy('ingest')
    try {
      for (let i = 1; i <= 8; i++) {
        const idx = String(i).padStart(2, '0')
        setIngestMsg(`载入样例帧 ${i}/8`)
        const resp = await fetch(`/self-capture/view-${idx}.webp`)
        if (!resp.ok) throw new Error(`读取内置样例失败: view-${idx}.webp`)
        const blob = await resp.blob()
        const form = new FormData()
        form.append('image', new File([blob], `handheld_view_${idx}.webp`, { type: 'image/webp' }))
        form.append('view_label', `手持样例-${idx}`)
        form.append('origin_kind', 'user_photo')
        form.append('layout_key', 'selfcap_8v')
        await scenesApi.uploadAsset(target.scene_id, form)
      }
      invalidate()
      toast.success('8 帧团队手持样例已载入（非实车现场采集）')
    } catch (err) {
      toast.error(err instanceof Error ? err.message : formatApiError(err))
    } finally {
      setBusy(null)
      setIngestMsg('')
    }
  }, [createDemoScene, disabled, invalidate, scene])

  const runAutopilot = useCallback(async () => {
    if (!scene || disabled) return
    if (assets.length < 3) {
      toast.error('素材不足：至少需要 3 张照片（或一段 MP4）')
      return
    }
    setBusy('run')
    try {
      const ids = assets.map((a) => a.asset_id)
      const idSet = new Set(ids)
      let revision = revisions.find(
        (r) => r.asset_ids.length === ids.length && r.asset_ids.every((id) => idSet.has(id)),
      )
      if (!revision) revision = await scenesApi.createRevision(scene.scene_id, ids)

      const params: Record<string, unknown> = {}
      if (recipeId === 'se-dgs-gsplat-v1') {
        const steps = preset === 'fast' ? 150 : 450
        params.steps = steps
        params.local_max_steps = steps
        params.max_side = preset === 'fast' ? 192 : 256
      }
      const job = await jobsApi.submit({
        scene_id: scene.scene_id,
        revision_id: revision.revision_id,
        recipe_id: recipeId,
        params_override: params,
      })
      watchedJobRef.current = job.job_id
      invalidate()
      toast.success(`已自动冻结批次并提交作业 #${job.run_number}`)
    } catch (err) {
      toast.error(formatApiError(err))
    } finally {
      setBusy(null)
    }
  }, [assets, disabled, invalidate, preset, recipeId, revisions, scene])

  const onDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault()
    setDragging(false)
    void handleFiles(Array.from(e.dataTransfer.files))
  }

  const onPick = (e: ChangeEvent<HTMLInputElement>) => {
    const list = Array.from(e.target.files ?? [])
    e.target.value = ''
    void handleFiles(list)
  }

  const toggleCompare = (jobId: string, slot: 'A' | 'B') => {
    if (slot === 'A') setCmpA((cur) => (cur === jobId ? null : jobId))
    else setCmpB((cur) => (cur === jobId ? null : jobId))
    setCompareOn(true)
  }

  const cmpJobA = results.find((j) => j.job_id === cmpA) ?? null
  const cmpJobB = results.find((j) => j.job_id === cmpB) ?? null
  const showCompare = compareOn && cmpJobA && cmpJobB

  const selMetrics = selectedJob?.metrics ?? {}
  const corr = num(selMetrics.corroborated_ratio)
  const unconf = num(selMetrics.unconfirmed_ratio)
  const rej = num(selMetrics.rejected_ratio)
  const gatePanels = selectedJob?.artifacts.filter((a) => a.kind === 'se_gate_panel' || a.filename.startsWith('se_gate_')) ?? []

  const renderViewer = (job: JobRunItem, kind: ViewKind) => {
    const splats = splatUrlsOf(job)
    const glb = glbUrlOf(job)
    const useSplat = kind === 'splat' && splats.length > 0
    const loading = (
      <div className="flex h-full items-center justify-center font-mono text-xs text-[var(--st-sub)]">
        正在装载三维引擎…
      </div>
    )
    if (useSplat) {
      return (
        <Suspense fallback={loading}>
          <SuperSplatFrame key={splats[0]} urls={splats} />
        </Suspense>
      )
    }
    if (glb) {
      return (
        <Suspense fallback={loading}>
          <PointCloudViewer key={glb} url={glb} />
        </Suspense>
      )
    }
    if (splats.length > 0) {
      return (
        <Suspense fallback={loading}>
          <SuperSplatFrame key={splats[0]} urls={splats} />
        </Suspense>
      )
    }
    return (
      <div className="flex h-full items-center justify-center font-mono text-xs text-[var(--st-sub)]">
        该作业没有可渲染的三维产物
      </div>
    )
  }

  const previewAssets = assets.slice(0, 12)

  return (
    <div className="absolute inset-0 z-10 flex flex-col text-[var(--st-ink)]">
      {/* ═══ MISSION TOP BAR ═══ */}
      <header className="flex flex-wrap items-center justify-between gap-2 px-3 pt-3">
        <div className="st-glass flex items-center gap-2.5 rounded-xl px-3 py-1.5">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--st-accent-soft)] px-2.5 py-0.5 font-mono text-[10px] font-semibold tracking-[0.14em] text-[var(--st-accent-ink)]">
            <Sparkles className="h-3 w-3" /> MISSION CANVAS · MAX
          </span>
          <select
            value={scene?.scene_id ?? ''}
            onChange={(e) => onSelectScene(e.target.value)}
            className="st-input max-w-[240px] px-2 py-1 text-xs"
            aria-label="切换 Demo 项目"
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
            onClick={() => void createDemoScene()}
            className="st-btn-ghost inline-flex items-center gap-1 px-2 py-1 text-[11px] disabled:opacity-50"
          >
            <FolderPlus className="h-3 w-3" /> 新 Demo
          </button>
        </div>

        <div className="st-glass flex items-center gap-1.5 rounded-xl px-2 py-1">
          <span
            className="inline-flex items-center gap-1.5 rounded-full bg-[var(--st-card)] px-2.5 py-0.5 font-mono text-[10.5px]"
            title="GPU Worker 在线状态"
          >
            <span
              className={`h-1.5 w-1.5 rounded-full ${
                realGpuOnline
                  ? 'bg-emerald-400 shadow-[0_0_8px_#34d399]'
                  : anyWorkerOnline
                    ? 'bg-amber-400'
                    : 'bg-slate-500'
              }`}
            />
            {realGpuOnline ? 'NVIDIA GPU 在线' : anyWorkerOnline ? '仅回放 Worker' : 'Worker 离线'}
          </span>
          <div className="hidden items-center gap-0.5 rounded-full border border-[var(--st-line)] bg-[var(--st-input)] p-0.5 sm:flex" role="group" aria-label="切换工作台主题">
            {(
              [
                ['obsidian', '曜夜'],
                ['ceramic', '陶瓷'],
                ['mist', '雾蓝'],
              ] as [PlatformTheme, string][]
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setStudioTheme(id)}
                className={`rounded-full px-2 py-0.5 font-mono text-[9.5px] transition ${
                  studioTheme === id
                    ? 'bg-[var(--st-accent)] text-white font-semibold'
                    : 'text-[var(--st-sub)] hover:text-[var(--st-ink)]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
          <button type="button" onClick={onOpenModels} className="st-btn-ghost inline-flex items-center gap-1 px-2.5 py-1 text-[11px]">
            <Server className="h-3 w-3 text-[var(--st-ice)]" /> 算力/配方
          </button>
          <button type="button" onClick={onSwitchClassic} className="st-btn-ghost inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold">
            <ArrowLeft className="h-3 w-3" /> 经典仿真仪控台
          </button>
        </div>
      </header>

      <div className="grid min-h-0 flex-1 gap-3 p-3 lg:grid-cols-[304px_minmax(0,1fr)_332px]">
        {/* ═══ LEFT: MISSION RAIL ═══ */}
        <aside className="st-glass at-frame flex min-h-0 flex-col gap-3 overflow-y-auto rounded-2xl p-3.5 st-scroll">
          <span className="at-corner" aria-hidden="true" />

          {/* 01 Source */}
          <section className="space-y-2">
            <div className="flex items-center justify-between font-mono text-[10px] uppercase tracking-[0.14em] text-[var(--st-accent-ink)]">
              <span>01 · 素材</span>
              <span className="tabular-nums">{assets.length} 帧</span>
            </div>
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--st-card-hover)]">
              <div
                className="h-full rounded-full bg-gradient-to-r from-sky-400 to-emerald-400 transition-all duration-300"
                style={{ width: `${readinessPct}%` }}
              />
            </div>
            <div className="text-[10.5px] text-[var(--st-sub)]">{readinessLabel}</div>
            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept="image/jpeg,image/png,image/webp,video/mp4"
              className="hidden"
              onChange={onPick}
            />
            <button
              type="button"
              disabled={busy !== null || disabled}
              onClick={() => fileInputRef.current?.click()}
              className="st-btn-ghost flex w-full items-center justify-center gap-1.5 py-2 text-[11px] font-medium disabled:opacity-50"
            >
              <CloudUpload className="h-3.5 w-3.5 text-[var(--st-ice)]" />
              选择照片 / MP4（也可直接拖入舞台）
            </button>
            <button
              type="button"
              disabled={busy !== null || disabled}
              onClick={() => void loadSample()}
              className="st-btn-ghost flex w-full items-center justify-center gap-1.5 py-2 text-[11px] font-medium disabled:opacity-50"
            >
              <Images className="h-3.5 w-3.5 text-[var(--st-accent-ink)]" />
              一键载入 8 帧团队手持样例
            </button>
            {busy === 'ingest' && (
              <div className="rounded-lg bg-[var(--st-ice-soft)] px-2.5 py-1.5 font-mono text-[10.5px] text-[var(--st-ice)]">
                {ingestMsg || '处理中…'}
              </div>
            )}
          </section>

          {/* 02 Recipe */}
          <section className="space-y-2">
            <div className="font-mono text-[10px] uppercase tracking-[0.14em] text-[var(--st-accent-ink)]">
              02 · 重建配方
            </div>
            <div className="flex flex-wrap gap-1.5">
              {selectable.length === 0 && (
                <span className="text-[10.5px] text-[var(--st-mute)]">正在读取配方…</span>
              )}
              {selectable.slice(0, 6).map((r) => (
                <button
                  key={r.recipe_id}
                  type="button"
                  onClick={() => setRecipeId(r.recipe_id)}
                  title={r.description || r.name}
                  className={`rounded-full border px-2.5 py-1 text-[10.5px] transition ${
                    recipeId === r.recipe_id
                      ? 'border-[var(--st-accent)] bg-[var(--st-accent-soft)] font-semibold text-[var(--st-ink)]'
                      : 'border-[var(--st-line)] bg-[var(--st-input)] text-[var(--st-sub)] hover:border-[var(--st-line-strong)]'
                  }`}
                >
                  {r.name}
                </button>
              ))}
            </div>
            {recipeId === 'se-dgs-gsplat-v1' && (
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => setPreset('fast')}
                  className={`rounded-lg border px-2 py-1.5 text-left transition ${
                    preset === 'fast'
                      ? 'border-[var(--st-accent)] bg-[var(--st-accent-soft)]'
                      : 'border-[var(--st-line)] bg-[var(--st-input)] text-[var(--st-sub)]'
                  }`}
                >
                  <div className="flex items-center gap-1 text-[10.5px] font-semibold">
                    <Zap className="h-3 w-3" /> 极速档
                  </div>
                  <div className="font-mono text-[9px] opacity-75">150 步 · 约 19 秒</div>
                </button>
                <button
                  type="button"
                  onClick={() => setPreset('quality')}
                  className={`rounded-lg border px-2 py-1.5 text-left transition ${
                    preset === 'quality'
                      ? 'border-[var(--st-accent)] bg-[var(--st-accent-soft)]'
                      : 'border-[var(--st-line)] bg-[var(--st-input)] text-[var(--st-sub)]'
                  }`}
                >
                  <div className="flex items-center gap-1 text-[10.5px] font-semibold">
                    <Layers className="h-3 w-3" /> 精训档
                  </div>
                  <div className="font-mono text-[9px] opacity-75">450 步 · 更高细节</div>
                </button>
              </div>
            )}
          </section>

          {/* 03 Run */}
          <section className="space-y-2">
            <div className="font-mono text-[10px] uppercase tracking-[0.14em] text-[var(--st-accent-ink)]">
              03 · 一键运行
            </div>
            <button
              type="button"
              disabled={busy !== null || disabled || assets.length < 3 || Boolean(activeJob)}
              onClick={() => void runAutopilot()}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#1d56b8] via-[#2563eb] to-[#0ea5c6] px-3 py-3 text-sm font-semibold text-white shadow-[0_16px_34px_-14px_rgba(37,99,235,0.8)] transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-45"
            >
              {busy === 'run' ? (
                <RefreshCw className="h-4 w-4 animate-spin" />
              ) : (
                <Play className="h-4 w-4" />
              )}
              {activeJob ? '作业运行中…' : '一键生成 Demo'}
            </button>
            <p className="text-[10.5px] leading-relaxed text-[var(--st-sub)]">
              自动冻结当前全部素材为不可变批次并提交作业，完成后自动载入主舞台。
            </p>
          </section>

          {/* 04 Result summary */}
          <section className="mt-auto rounded-xl border border-[var(--st-line)] bg-[var(--st-card)] p-2.5 text-[10.5px] text-[var(--st-sub)]">
            <div className="flex items-center justify-between font-mono text-[10px] uppercase tracking-[0.14em] text-[var(--st-accent-ink)]">
              <span>04 · 验收</span>
              <span>{results.length} 个成果</span>
            </div>
            <div className="mt-1.5">
              需要仿真采集 / 仿真机位规划？
              <button
                type="button"
                onClick={onSwitchClassic}
                className="ml-1 font-medium text-[var(--st-ice)] hover:underline"
              >
                切回经典仪控台 →
              </button>
            </div>
          </section>
        </aside>

        {/* ═══ CENTER: MISSION STAGE ═══ */}
        <main
          className="st-glass at-frame relative min-h-0 overflow-hidden rounded-2xl"
          onDragOver={(e) => {
            e.preventDefault()
            setDragging(true)
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={onDrop}
        >
          <span className="at-corner" aria-hidden="true" />

          {dragging && (
            <div className="absolute inset-0 z-30 flex items-center justify-center bg-[var(--st-accent-soft)] backdrop-blur-sm">
              <div className="rounded-2xl border-2 border-dashed border-[var(--st-accent)] bg-[var(--st-glass-strong)] px-8 py-6 text-center">
                <CloudUpload className="mx-auto h-8 w-8 text-[var(--st-accent)]" />
                <div className="mt-2 text-sm font-semibold">松开即可导入照片 / MP4</div>
              </div>
            </div>
          )}

          {/* STATE: running pipeline */}
          {activeJob ? (
            <div className="relative flex h-full flex-col">
              <div className="grid flex-1 grid-cols-4 gap-1.5 p-3 opacity-60">
                {previewAssets.map((a) => (
                  <img key={a.asset_id} src={a.file_url} alt={a.view_label} className="h-full w-full rounded-lg object-cover" />
                ))}
              </div>
              <div className="st-scanline pointer-events-none absolute inset-0" aria-hidden="true" />
              <div className="absolute inset-x-6 bottom-6 z-10 rounded-2xl border border-[var(--st-ice)]/40 bg-[var(--st-glass-strong)] p-4 shadow-xl">
                <div className="flex items-center justify-between font-mono text-xs text-[var(--st-ice)]">
                  <span className="inline-flex items-center gap-2 font-semibold">
                    <span className="h-2 w-2 animate-pulse rounded-full bg-sky-400 shadow-[0_0_8px_#38bdf8]" />
                    LIVE PIPELINE · 作业 #{activeJob.run_number} ·{' '}
                    {activeJob.status === 'queued' ? '排队等待 Worker 领单' : 'GPU 运算中'}
                  </span>
                  <span className="text-base font-bold tabular-nums">{activeJob.progress_pct ?? 0}%</span>
                </div>
                <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-[var(--st-card-hover)]">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-sky-400 via-cyan-300 to-emerald-400 transition-all duration-500"
                    style={{ width: `${Math.max(5, activeJob.progress_pct ?? 0)}%` }}
                  />
                </div>
                <div className="mt-3 grid grid-cols-5 gap-2">
                  {PIPELINE_STAGES.map((st, idx) => {
                    const cur = activeJob.status === 'running' ? stageIndexOf(activeJob) : -1
                    const done = idx < cur
                    const on = idx === cur
                    return (
                      <div
                        key={st.key}
                        className={`rounded-lg border px-2 py-1.5 text-center transition ${
                          done
                            ? 'border-emerald-400/45 bg-emerald-500/15 text-emerald-300'
                            : on
                              ? 'border-sky-400/70 bg-sky-500/20 font-semibold text-[var(--st-ink)]'
                              : 'border-[var(--st-line)] bg-[var(--st-input)] text-[var(--st-mute)]'
                        }`}
                      >
                        <div className="text-[11px]">
                          {done && <CheckCircle2 className="mr-0.5 inline h-3 w-3" />}
                          {idx + 1} · {st.label}
                        </div>
                        <div className="mt-0.5 hidden text-[9px] opacity-80 xl:block">{st.hint}</div>
                      </div>
                    )
                  })}
                </div>
                <div className="mt-2 font-mono text-[10px] text-[var(--st-sub)]">
                  当前阶段：{activeJob.progress_stage || '等待 Worker 领单'}
                </div>
              </div>
            </div>
          ) : showCompare && cmpJobA && cmpJobB ? (
            /* STATE: A/B compare */
            <div className="flex h-full flex-col">
              <div className="flex items-center justify-between border-b border-[var(--st-line)] px-3 py-2 text-xs">
                <span className="inline-flex items-center gap-1.5 font-semibold">
                  <Columns2 className="h-3.5 w-3.5 text-[var(--st-accent)]" />
                  A / B 对照舞台 · 作业 #{cmpJobA.run_number} vs #{cmpJobB.run_number}
                </span>
                <button type="button" onClick={() => setCompareOn(false)} className="st-btn-ghost inline-flex items-center gap-1 px-2 py-1 text-[11px]">
                  <X className="h-3 w-3" /> 退出对照
                </button>
              </div>
              <div className="grid min-h-0 flex-1 grid-cols-2 gap-px bg-[var(--st-line)]">
                {[cmpJobA, cmpJobB].map((job, i) => (
                  <div key={job.job_id} className="relative min-h-0 bg-[var(--st-canvas)]">
                    <span className="absolute left-2 top-2 z-10 rounded-full bg-[var(--st-glass-strong)] px-2.5 py-0.5 font-mono text-[10px] font-semibold">
                      {i === 0 ? 'A' : 'B'} · #{job.run_number} · {job.recipe_id}
                    </span>
                    {renderViewer(job, 'splat')}
                  </div>
                ))}
              </div>
            </div>
          ) : selectedJob ? (
            /* STATE: result viewer */
            <div className="relative flex h-full flex-col">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--st-line)] px-3 py-2">
                <div className="flex items-center gap-2 text-xs">
                  <span
                    className={`rounded-full border px-2.5 py-0.5 font-mono text-[10px] font-semibold ${
                      isMockJob(selectedJob)
                        ? 'border-amber-400/45 bg-amber-500/15 text-amber-300'
                        : 'border-emerald-400/45 bg-emerald-500/15 text-emerald-300'
                    }`}
                  >
                    {isMockJob(selectedJob) ? '模拟回放 (Mock)' : '真实 GPU 重建'}
                  </span>
                  <span className="font-mono text-[10.5px] text-[var(--st-sub)]">
                    作业 #{selectedJob.run_number} · {selectedJob.recipe_id}
                  </span>
                </div>
                <div className="flex items-center gap-1.5">
                  <div className="st-glass flex items-center gap-0.5 rounded-full p-0.5 text-[11px]">
                    {(['splat', 'glb'] as const).map((k) => (
                      <button
                        key={k}
                        type="button"
                        onClick={() => setViewKind(k)}
                        className={`rounded-full px-3 py-0.5 transition ${
                          viewKind === k
                            ? 'st-pill-active'
                            : 'text-[var(--st-sub)] hover:text-[var(--st-ink)]'
                        }`}
                      >
                        {k === 'splat' ? '3DGS 漫游' : '点云 GLB'}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
              <div className="min-h-0 flex-1 bg-[var(--st-canvas)]">{renderViewer(selectedJob, viewKind)}</div>
              <div className="flex flex-wrap items-center gap-1.5 border-t border-[var(--st-line)] px-3 py-1.5">
                {selectedJob.artifacts.slice(0, 8).map((a) => (
                  <a
                    key={a.artifact_id}
                    href={a.download_url}
                    className="inline-flex items-center gap-1 rounded-md border border-[var(--st-line)] bg-[var(--st-input)] px-2 py-0.5 font-mono text-[9.5px] text-[var(--st-sub)] hover:text-[var(--st-ink)]"
                  >
                    <Download className="h-2.5 w-2.5" />
                    {a.filename}
                  </a>
                ))}
              </div>
            </div>
          ) : assets.length > 0 ? (
            /* STATE: ready to run */
            <div className="relative flex h-full flex-col">
              <div className="grid flex-1 auto-rows-fr grid-cols-3 gap-2 p-3 md:grid-cols-4">
                {previewAssets.map((a) => (
                  <img
                    key={a.asset_id}
                    src={a.file_url}
                    alt={a.view_label}
                    loading="lazy"
                    className="h-full w-full rounded-xl border border-[var(--st-line)] object-cover"
                  />
                ))}
              </div>
              <div className="pointer-events-none absolute inset-0 flex items-end justify-center bg-gradient-to-t from-[var(--st-canvas)]/90 via-transparent to-transparent p-6">
                <div className="pointer-events-auto flex flex-col items-center gap-2 text-center">
                  <div className="font-mono text-[11px] tracking-[0.14em] text-[var(--st-ice)]">
                    {assets.length} 帧素材就绪
                  </div>
                  <button
                    type="button"
                    disabled={busy !== null || disabled || assets.length < 3}
                    onClick={() => void runAutopilot()}
                    className="inline-flex items-center gap-2 rounded-full bg-gradient-to-r from-[#1d56b8] via-[#2563eb] to-[#0ea5c6] px-7 py-3 text-sm font-semibold text-white shadow-[0_18px_40px_-14px_rgba(37,99,235,0.85)] transition hover:scale-[1.03] disabled:opacity-45"
                  >
                    <Play className="h-4 w-4" />
                    一键生成 Demo
                  </button>
                </div>
              </div>
            </div>
          ) : (
            /* STATE: empty dropzone */
            <div className="flex h-full flex-col items-center justify-center gap-4 p-8 text-center">
              <div className="flex h-16 w-16 items-center justify-center rounded-2xl border border-dashed border-[var(--st-line-strong)] bg-[var(--st-card)]">
                <CloudUpload className="h-7 w-7 text-[var(--st-ice)]" />
              </div>
              <div>
                <h2 className="text-lg font-semibold">把你的 Demo 想法拖进来</h2>
                <p className="mt-1.5 max-w-md text-xs leading-relaxed text-[var(--st-sub)]">
                  拖入多角度照片或一段环拍 MP4，或载入内置 8 帧样例。随后点击「一键生成 Demo」，系统自动冻结批次、
                  调度重建并把结果载入这块舞台。
                </p>
              </div>
              <div className="flex flex-wrap items-center justify-center gap-2.5">
                <button
                  type="button"
                  disabled={busy !== null || disabled}
                  onClick={() => fileInputRef.current?.click()}
                  className="st-btn-primary inline-flex items-center gap-1.5 px-5 py-2.5 text-xs"
                >
                  <CloudUpload className="h-3.5 w-3.5" /> 选择照片 / MP4
                </button>
                <button
                  type="button"
                  disabled={busy !== null || disabled}
                  onClick={() => void loadSample()}
                  className="st-btn-ghost inline-flex items-center gap-1.5 px-5 py-2.5 text-xs"
                >
                  <Images className="h-3.5 w-3.5" /> 载入 8 帧样例
                </button>
                <button
                  type="button"
                  onClick={onSwitchClassic}
                  className="st-btn-ghost inline-flex items-center gap-1.5 px-5 py-2.5 text-xs"
                >
                  <Boxes className="h-3.5 w-3.5" /> 去仿真舱采集
                </button>
              </div>
              {!scene && (
                <div className="font-mono text-[10.5px] text-[var(--st-mute)]">
                  当前没有项目：导入素材时会自动创建 Demo 项目
                </div>
              )}
            </div>
          )}
        </main>

        {/* ═══ RIGHT: RUN CASSETTES + INSPECTOR ═══ */}
        <aside className="st-glass at-frame flex min-h-0 flex-col gap-3 overflow-y-auto rounded-2xl p-3.5 st-scroll">
          <span className="at-corner" aria-hidden="true" />
          <div className="flex items-center justify-between font-mono text-[10px] uppercase tracking-[0.14em] text-[var(--st-accent-ink)]">
            <span>运行卡带 · RUNS</span>
            <span>{sortedJobs.length}</span>
          </div>

          {sortedJobs.length === 0 ? (
            <div className="rounded-xl border border-dashed border-[var(--st-line)] p-4 text-center font-mono text-[10.5px] text-[var(--st-mute)]">
              还没有运行记录
            </div>
          ) : (
            <div className="space-y-1.5">
              {sortedJobs.slice(0, 10).map((job) => {
                const ok = hasOutput(job)
                const active = selectedJob?.job_id === job.job_id && !showCompare
                const psnr = num(job.metrics?.psnr_mean)
                return (
                  <div
                    key={job.job_id}
                    className={`rounded-xl border p-2 transition ${
                      active
                        ? 'border-[var(--st-accent)] bg-[var(--st-accent-soft)]'
                        : 'border-[var(--st-line)] bg-[var(--st-input)]'
                    }`}
                  >
                    <button
                      type="button"
                      disabled={!ok}
                      onClick={() => {
                        setSelectedJobId(job.job_id)
                        setCompareOn(false)
                      }}
                      className="flex w-full items-center justify-between gap-2 text-left disabled:cursor-default"
                    >
                      <div className="min-w-0">
                        <div className="truncate text-[11px] font-semibold">
                          #{job.run_number} · {job.recipe_id}
                        </div>
                        <div className="font-mono text-[9.5px] text-[var(--st-sub)]">
                          {psnr !== null ? `PSNR ${psnr.toFixed(2)} dB` : job.status}
                          {job.status === 'failed' && job.error_message && (
                      <div className="mt-1.5 rounded-lg border border-rose-400/35 bg-rose-500/10 p-2 text-[10px] leading-relaxed text-rose-300">
                        <div className="font-semibold">真实失败原因：</div>
                        <div className="mt-0.5 break-words font-mono text-[9.5px] opacity-90">
                          {job.error_message}
                        </div>
                        {job.error_message.includes('COLMAP registered no model') && (
                          <div className="mt-1 text-amber-200">
                            建议：当前场景照片视角重叠度不足（或仅 4 帧），请点击左侧「一键载入 8 帧团队手持样例」或上传 6–12 张连续环拍照片后重试。
                          </div>
                        )}
                      </div>
                    )}
                    {ok && (isMockJob(job) ? ' · Mock' : ' · 真实')}
                        </div>
                      </div>
                      <span
                        className={`shrink-0 rounded-md px-1.5 py-0.5 font-mono text-[9px] ${
                          job.status === 'succeeded'
                            ? 'bg-emerald-500/15 text-emerald-300'
                            : job.status === 'failed'
                              ? 'bg-rose-500/15 text-rose-300'
                              : 'bg-sky-500/15 text-sky-300'
                        }`}
                      >
                        {job.status}
                      </span>
                    </button>
                    {job.status === 'failed' && job.error_message && (
                      <div className="mt-1.5 rounded-lg border border-rose-400/35 bg-rose-500/10 p-2 text-[10px] leading-relaxed text-rose-300">
                        <div className="font-semibold">真实失败原因：</div>
                        <div className="mt-0.5 break-words font-mono text-[9.5px] opacity-90">
                          {job.error_message}
                        </div>
                        {job.error_message.includes('COLMAP registered no model') && (
                          <div className="mt-1 text-amber-200">
                            建议：当前场景照片视角重叠度不足（或仅 4 帧），请点击左侧「一键载入 8 帧团队手持样例」或上传 6–12 张连续环拍照片后重试。
                          </div>
                        )}
                      </div>
                    )}
                    {ok && (
                      <div className="mt-1.5 flex items-center gap-1 font-mono text-[9.5px]">
                        <span className="text-[var(--st-mute)]">对照</span>
                        <button
                          type="button"
                          onClick={() => toggleCompare(job.job_id, 'A')}
                          className={`rounded px-1.5 py-0.5 ${
                            cmpA === job.job_id ? 'bg-[var(--st-accent)] text-white' : 'bg-[var(--st-card-hover)] text-[var(--st-sub)]'
                          }`}
                        >
                          设为 A
                        </button>
                        <button
                          type="button"
                          onClick={() => toggleCompare(job.job_id, 'B')}
                          className={`rounded px-1.5 py-0.5 ${
                            cmpB === job.job_id ? 'bg-[var(--st-accent)] text-white' : 'bg-[var(--st-card-hover)] text-[var(--st-sub)]'
                          }`}
                        >
                          设为 B
                        </button>
                      </div>
                    )}
                  </div>
                )
              })}
            </div>
          )}

          {/* Inspector of selected result */}
          {selectedJob && !activeJob && (
            <div className="space-y-2.5 rounded-xl border border-[var(--st-line)] bg-[var(--st-card)] p-2.5">
              <div className="flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-[0.14em] text-[var(--st-accent-ink)]">
                <Cpu className="h-3 w-3" /> 作业 #{selectedJob.run_number} 实跑明细
              </div>
              <div className="space-y-0.5 font-mono text-[10px] leading-relaxed text-[var(--st-sub)]">
                <div>
                  深度先验：
                  {typeof selMetrics.prior_source === 'string' && selMetrics.prior_source
                    ? selMetrics.prior_source
                    : isMockJob(selectedJob)
                      ? 'mock_synthetic'
                      : '未记录'}
                </div>
                <div>
                  光栅器：
                  {typeof selMetrics.rasterizer_backend === 'string' && selMetrics.rasterizer_backend
                    ? selMetrics.rasterizer_backend
                    : isMockJob(selectedJob)
                      ? 'mock_renderer'
                      : '未记录'}
                </div>
                <div>
                  输入 / 注册：{num(selMetrics.input_count) ?? '—'} / {num(selMetrics.registered_count) ?? '—'} · 步数：
                  {num(selMetrics.steps) ?? '—'}
                  {selMetrics.is_degraded === 1 && num(selMetrics.requested_steps) !== null
                    ? `（由 ${num(selMetrics.requested_steps)} 步降级）`
                    : ''}
                </div>
                <div>
                  PSNR {num(selMetrics.psnr_mean)?.toFixed(2) ?? '—'} dB · SSIM {num(selMetrics.ssim_mean)?.toFixed(3) ?? '—'}
                  {num(selMetrics.elapsed_sec) !== null ? ` · 耗时 ${num(selMetrics.elapsed_sec)} s` : ''}
                </div>
              </div>

              {(corr !== null || unconf !== null || rej !== null) && (
                <div className="space-y-1.5">
                  <div className="flex items-center gap-1 font-mono text-[9.5px] uppercase tracking-wider text-[var(--st-ice)]">
                    <FlaskConical className="h-3 w-3" /> B1 SE-Gate 三态占比
                    {selMetrics.vis_norm_triggered === 1 && (
                      <span className="ml-1 rounded bg-[var(--st-accent-soft)] px-1 text-[var(--st-accent-ink)]">Opt A 已触发</span>
                    )}
                  </div>
                  <div className="flex h-2 w-full overflow-hidden rounded-full">
                    <i className="bg-emerald-400" style={{ width: `${(corr ?? 0) * 100}%` }} />
                    <i className="bg-amber-400" style={{ width: `${(unconf ?? 0) * 100}%` }} />
                    <i className="bg-rose-400" style={{ width: `${(rej ?? 0) * 100}%` }} />
                  </div>
                  <div className="grid grid-cols-3 gap-1 text-center font-mono text-[9px] tabular-nums">
                    <span className="text-emerald-300">证实 {corr !== null ? (corr * 100).toFixed(1) : '—'}%</span>
                    <span className="text-amber-300">序数 {unconf !== null ? (unconf * 100).toFixed(1) : '—'}%</span>
                    <span className="text-rose-300">否决 {rej !== null ? (rej * 100).toFixed(1) : '—'}%</span>
                  </div>
                </div>
              )}

              {gatePanels.length > 0 && (
                <div className="grid grid-cols-3 gap-1.5">
                  {gatePanels.slice(0, 3).map((p) => (
                    <button
                      key={p.artifact_id}
                      type="button"
                      onClick={() => setZoomImg({ src: p.download_url, name: p.filename })}
                      className="overflow-hidden rounded-md border border-[var(--st-line)] transition hover:border-[var(--st-ice)]"
                      title="点击放大 SE-Gate 诊断图"
                    >
                      <img src={p.download_url} alt={p.filename} className="h-14 w-full object-cover" />
                    </button>
                  ))}
                </div>
              )}

              <button
                type="button"
                onClick={onSwitchClassic}
                className="inline-flex items-center gap-1 font-mono text-[10px] text-[var(--st-ice)] hover:underline"
              >
                发布展厅 / 更多管理请切回经典仪控台 <ArrowUpRight className="h-3 w-3" />
              </button>
            </div>
          )}
        </aside>
      </div>

      {zoomImg && (
        <div
          className="fixed inset-0 z-[80] flex items-center justify-center bg-black/80 p-6"
          role="dialog"
          aria-modal="true"
          onClick={() => setZoomImg(null)}
        >
          <figure className="max-h-full max-w-5xl" onClick={(e) => e.stopPropagation()}>
            <img src={zoomImg.src} alt={zoomImg.name} className="max-h-[80vh] rounded-xl" />
            <figcaption className="mt-2 text-center font-mono text-xs text-slate-200">{zoomImg.name}（点击空白处关闭）</figcaption>
          </figure>
        </div>
      )}
    </div>
  )
}
