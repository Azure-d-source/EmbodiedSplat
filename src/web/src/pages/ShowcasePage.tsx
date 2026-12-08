import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import {
  ArrowRight,
  ArrowUpRight,
  Box,
  Camera,
  Maximize,
  Minimize,
  Orbit,
  RotateCcw,
  ScanLine,
  Sparkles,
  Trash2,
} from 'lucide-react'
import { useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import SuperSplatFrame from '../engine3d/SuperSplatFrame'
import { ViewerStage } from '../engine3d/ViewerStage'
import { CaptureSequence } from '../features/showcase/CaptureSequence'
import { FrontierAtlasSection } from '../features/showcase/FrontierAtlasSection'
import { SeDgsEvidencePavilion } from '../features/showcase/SeDgsEvidencePavilion'
import { SelfCaptureReel } from '../features/showcase/SelfCaptureReel'
import { ShowcaseCurtainCompare } from '../features/showcase/ShowcaseCurtainCompare'
import {
  CURATED_ASSETS,
  type AssetWing,
  type CuratedAsset,
} from '../features/showcase/catalog'
import { formatCount } from '../features/showcase/media'
import {
  formatApiError,
  scenesApi,
  showcaseApi,
  type ShowcaseItem,
} from '../services/api/client'
import { useCurrentUser, useShowcaseScenes } from '../services/api/hooks'
import { SourceBadge, formatSourceLabel } from '../shared/ui/SourceBadge'
import {
  useStudioStore,
  type CarrierKind,
  type ShowcaseTheme,
  type SimPoseState,
} from '../stores/useStudioStore'
import '../styles/showcase.css'

const PointCloudViewer = lazy(() => import('../engine3d/PointCloudViewer'))

type StageMode = 'splat' | 'point_cloud' | 'capture' | 'sim'

const GALLERY_THEMES: { id: ShowcaseTheme; label: string; dot: string }[] = [
  { id: 'mist', label: '雾蓝光馆', dot: '#cfe2f7' },
  { id: 'ceramic', label: '瓷白画廊', dot: '#f2efe7' },
  { id: 'gallery', label: '暗金特展', dot: '#3a2b20' },
]

const FLOORPLAN = [
  { href: '#pavilion-rotunda', idx: '01', label: '主画廊 · 3DGS' },
  { href: '#pavilion-modalities', idx: '02', label: 'SE-DGS 特展' },
  { href: '#pavilion-evidence', idx: '03', label: '光学卷帘对比' },
  { href: '#pavilion-frontier', idx: '04', label: 'SE-DGS 架构图' },
  { href: '#pavilion-archive', idx: '05', label: '团队公开档案' },
]

const WING_FILTERS: { id: AssetWing; label: string }[] = [
  { id: 'all', label: '全部馆藏 (6)' },
  { id: 'h200', label: '4× NVIDIA H200 (3)' },
  { id: 'local', label: 'NVIDIA RTX 4060 & 实拍 (2)' },
  { id: 'embodied', label: '具身主动环拍 (1)' },
]

const BASE_SIM_POSE: SimPoseState = {
  azimuthDeg: 38,
  elevationDeg: 14,
  distanceM: 0.85,
  posture: 'low',
  layoutKey: 'layout_a',
  exhibitX: 0,
  exhibitZ: 0,
  exhibitYawDeg: 0,
}

function metricValue(value: unknown) {
  if (typeof value === 'number' && Number.isInteger(value)) return formatCount(value)
  if (typeof value === 'number') return value.toFixed(2)
  if (value === null || value === undefined) return '—'
  return typeof value === 'object' ? JSON.stringify(value) : String(value)
}

export function ShowcasePage() {
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const qc = useQueryClient()
  const stageRef = useRef<HTMLDivElement>(null)
  const { data: user } = useCurrentUser()
  const showcase = useShowcaseScenes()
  const setAuthModalOpen = useStudioStore((s) => s.setAuthModalOpen)
  const setActiveSceneId = useStudioStore((s) => s.setActiveSceneId)
  const showcaseTheme = useStudioStore((s) => s.showcaseTheme)
  const setShowcaseTheme = useStudioStore((s) => s.setShowcaseTheme)

  const requestedExhibit = searchParams.get('exhibit')
  const initialExhibit =
    (requestedExhibit ? CURATED_ASSETS.find((a) => a.id === requestedExhibit)?.id : null) ??
    CURATED_ASSETS[0].id

  const [activeCuratedId, setActiveCuratedId] = useState<string>(initialExhibit)
  const [apiExhibit, setApiExhibit] = useState<ShowcaseItem | null>(null)
  const [stageMode, setStageMode] = useState<StageMode>('splat')
  const [preset, setPreset] = useState(0)
  const [resetTick, setResetTick] = useState(0)
  const [fullscreen, setFullscreen] = useState(false)
  const [carrier, setCarrier] = useState<CarrierKind>('rover')
  const [wing, setWing] = useState<AssetWing>('all')
  const [cloningId, setCloningId] = useState<string | null>(null)
  const [deletingId, setDeletingId] = useState<string | null>(null)

  useEffect(() => {
    if (!requestedExhibit) return
    const matched = CURATED_ASSETS.find((a) => a.id === requestedExhibit)
    if (matched) {
      setActiveCuratedId(matched.id)
      setApiExhibit(null)
    }
  }, [requestedExhibit])

  useEffect(() => {
    const syncFs = () => setFullscreen(document.fullscreenElement === stageRef.current)
    document.addEventListener('fullscreenchange', syncFs)
    return () => document.removeEventListener('fullscreenchange', syncFs)
  }, [])

  const activeCurated = useMemo(
    () => CURATED_ASSETS.find((a) => a.id === activeCuratedId) ?? CURATED_ASSETS[0],
    [activeCuratedId],
  )
  const visibleCurated = useMemo(
    () => (wing === 'all' ? CURATED_ASSETS : CURATED_ASSETS.filter((a) => a.wing === wing)),
    [wing],
  )
  const apiItems = showcase.data?.data.items ?? []

  const stageTitle = apiExhibit ? apiExhibit.title : activeCurated.title
  const stageMeta = apiExhibit
    ? formatSourceLabel(apiExhibit.source_kind)
    : `${activeCurated.catalogNo} · ${activeCurated.computeTag}`
  const stageSplatUrl = apiExhibit ? apiExhibit.preview_sog_url : activeCurated.splatUrl
  const stageCloudUrl = apiExhibit
    ? apiExhibit.preview_glb_url
    : (activeCurated.pointCloudUrl ?? null)
  const stagePresets = apiExhibit ? [] : activeCurated.presets
  const isLightStage = showcaseTheme !== 'gallery'
  const isCoffeePair = !apiExhibit && (activeCurated.id === 'coffee-dn' || activeCurated.id === 'coffee-splatfacto')

  // Only show genuinely available modes for the selected exhibit (zero greyed-out buttons)
  const availableModes = useMemo(() => {
    const list: { id: StageMode; label: string; icon: typeof Box }[] = []
    if (stageSplatUrl) list.push({ id: 'splat', label: '3DGS 实景', icon: Box })
    if (stageCloudUrl) list.push({ id: 'point_cloud', label: '真彩点云', icon: ScanLine })
    if (!apiExhibit && activeCurated.supportsCapture) {
      list.push({
        id: 'capture',
        label: activeCurated.supportsCapture === 'r7' ? '24 帧环拍' : '26 帧原图',
        icon: Camera,
      })
    }
    if (!apiExhibit && activeCurated.supportsSim) {
      list.push({ id: 'sim', label: '双载体仿真', icon: Orbit })
    }
    return list
  }, [activeCurated, apiExhibit, stageCloudUrl, stageSplatUrl])

  const selectCurated = (asset: CuratedAsset, mode: StageMode = 'splat') => {
    setApiExhibit(null)
    setActiveCuratedId(asset.id)
    setStageMode(mode)
    setPreset(0)
    setResetTick((t) => t + 1)
  }

  const selectApiExhibit = (item: ShowcaseItem, mode: StageMode) => {
    setApiExhibit(item)
    setStageMode(mode)
    setPreset(0)
    setResetTick((t) => t + 1)
    stageRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' })
  }

  async function toggleFullscreen() {
    try {
      if (fullscreen) await document.exitFullscreen()
      else await stageRef.current?.requestFullscreen()
    } catch {
      /* ignore fullscreen denial */
    }
  }

  async function cloneToStudio(item: ShowcaseItem) {
    if (!user) {
      setAuthModalOpen(true)
      return
    }
    setCloningId(item.showcase_id)
    try {
      const cloned = await scenesApi.importPublic(item.showcase_id)
      setActiveSceneId(cloned.scene_id)
      toast.success(`「${item.title}」已一键导入空间工作台`)
      navigate('/studio')
    } catch (error) {
      toast.error(formatApiError(error))
    } finally {
      setCloningId(null)
    }
  }

  async function deleteArchive(item: ShowcaseItem) {
    if (!user || deletingId) return
    setDeletingId(item.showcase_id)
    try {
      await showcaseApi.unpublish(item.scene_id)
      if (apiExhibit?.showcase_id === item.showcase_id) setApiExhibit(null)
      await qc.invalidateQueries({ queryKey: ['showcase'] })
      toast.success(`已从公开画廊撤回「${item.title}」`)
    } catch (error) {
      toast.error(formatApiError(error))
    } finally {
      setDeletingId(null)
    }
  }

  return (
    <div className={`sh sh--${showcaseTheme}`}>
      <div className="sh-wrap space-y-14">
        {/* ══ EDITORIAL MUSEUM HEADER + FLOORPLAN NAV ══ */}
        <header className="flex flex-col gap-5 border-b border-[var(--sh-line)] pb-6 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <span className="at-kicker">
              <b>EXHIBITION HALL</b> 行视棱境 · 多维视觉公开展厅
            </span>
            <h1 className="at-display mt-2.5 text-3xl sm:text-4xl">
              空间光场美术馆 · <em>实景 3DGS 与核心算法特展</em>
            </h1>
            <p className="sh-lede mt-2.5 max-w-2xl">
              集中呈现 4× NVIDIA H200 集群实训、NVIDIA RTX 4060 本地闭环与具身主动环拍的真实三维资产，以及 SE-DGS v1.5 三态门控与前沿视觉技术谱系。
            </p>
          </div>

          <div className="flex flex-col items-start gap-3 lg:items-end">
            {/* 3-Atmosphere Switcher */}
            <div
              className="inline-flex items-center gap-1 rounded-full border border-[var(--sh-hud-line)] bg-[var(--sh-hud-bg)] p-1"
              role="group"
              aria-label="切换展厅光场氛围"
            >
              {GALLERY_THEMES.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setShowcaseTheme(t.id)}
                  className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium transition ${
                    showcaseTheme === t.id
                      ? 'bg-[var(--sh-hud-active-bg)] text-[var(--sh-hud-active-ink)]'
                      : 'text-[var(--sh-hud-ink)] opacity-75 hover:opacity-100'
                  }`}
                >
                  <span
                    className="h-2.5 w-2.5 rounded-full border border-black/15"
                    style={{ background: t.dot }}
                  />
                  {t.label}
                </button>
              ))}
            </div>

            {/* Floorplan Anchor Strip */}
            <nav className="flex flex-wrap items-center gap-x-4 gap-y-1.5" aria-label="展馆楼层导览">
              {FLOORPLAN.map((f) => (
                <a
                  key={f.href}
                  href={f.href}
                  className="inline-flex items-center gap-1.5 text-xs text-[var(--sh-sub)] transition hover:text-[var(--sh-gold)]"
                >
                  <span className="font-mono text-[10px] font-bold text-[var(--sh-gold)]">
                    {f.idx}
                  </span>
                  <span>{f.label}</span>
                </a>
              ))}
            </nav>
          </div>
        </header>

        {/* ══ PAVILION 01: 72% PURE 3D STAGE + 28% CURATORIAL PLACARD ══ */}
        <section id="pavilion-rotunda" className="space-y-4">
          <div className="grid items-stretch gap-5 lg:grid-cols-[minmax(0,1fr)_360px]">
            {/* LEFT 72%: PURE UNOBSTRUCTED 3D VIEWPORT (EXPLICIT HEIGHT — NEVER COLLAPSES!) */}
            <div
              ref={stageRef}
              className="relative h-[460px] w-full overflow-hidden rounded-[24px] border border-[var(--sh-line-2)] bg-[var(--sh-webgl-bg)] shadow-[var(--sh-shadow)] sm:h-[540px] lg:h-[620px]"
            >
              {stageMode === 'splat' && stageSplatUrl ? (
                <SuperSplatFrame
                  key={`${stageSplatUrl}-${preset}-${resetTick}`}
                  urls={[stageSplatUrl]}
                  posterUrl={!apiExhibit ? activeCurated.posterUrl : undefined}
                  preset={preset}
                  lightBg={isLightStage}
                />
              ) : stageMode === 'point_cloud' && stageCloudUrl ? (
                <Suspense
                  fallback={
                    <div className="flex h-full w-full items-center justify-center font-mono text-xs text-[var(--sh-sub)]">
                      正在加载三维真彩点云引擎…
                    </div>
                  }
                >
                  <PointCloudViewer
                    key={`${stageCloudUrl}-${resetTick}`}
                    url={stageCloudUrl}
                    defaultLightBg={isLightStage}
                  />
                </Suspense>
              ) : stageMode === 'capture' && !apiExhibit && activeCurated.supportsCapture === 'r7' ? (
                <div className="flex h-full w-full items-center justify-center overflow-auto p-6">
                  <CaptureSequence />
                </div>
              ) : stageMode === 'capture' && !apiExhibit && activeCurated.supportsCapture === 'self' ? (
                <div className="flex h-full w-full items-center justify-center overflow-auto p-6">
                  <SelfCaptureReel />
                </div>
              ) : stageMode === 'sim' ? (
                <div className="relative h-full w-full">
                  <ViewerStage
                    mode="sim"
                    carrier={carrier}
                    simPose={BASE_SIM_POSE}
                    exhibitPreset="r7"
                    lightingPreset={isLightStage ? 'nordic' : 'twilight'}
                    showGrid
                    showFrustum
                    showVoxels
                    lightBg={isLightStage}
                  />
                  <div className="absolute bottom-4 left-4 z-20 flex items-center gap-1 rounded-full border border-[var(--sh-hud-line)] bg-[var(--sh-hud-bg)] p-1 backdrop-blur">
                    {(['rover', 'arm'] as const).map((c) => (
                      <button
                        key={c}
                        type="button"
                        onClick={() => setCarrier(c)}
                        className={`rounded-full px-3 py-1 text-[11px] font-semibold ${
                          carrier === c
                            ? 'bg-[var(--sh-hud-active-bg)] text-[var(--sh-hud-active-ink)]'
                            : 'text-[var(--sh-hud-ink)]'
                        }`}
                      >
                        {c === 'rover' ? '平衡巡检小车' : '6-DoF 机械臂'}
                      </button>
                    ))}
                  </div>
                </div>
              ) : (
                <div className="flex h-full w-full items-center justify-center text-xs text-[var(--sh-sub)]">
                  请选择下方馆藏展品开启实时三维漫游
                </div>
              )}

              {/* Discreet Bottom-Right Reset & Fullscreen Only (Zero Clutter) */}
              <div className="absolute right-3.5 bottom-3.5 z-20 flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setResetTick((t) => t + 1)}
                  className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-[var(--sh-hud-line)] bg-[var(--sh-hud-bg)] text-[var(--sh-hud-ink)] shadow-sm backdrop-blur transition hover:border-[var(--sh-gold)]"
                  title="复位视角"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => void toggleFullscreen()}
                  className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-[var(--sh-hud-line)] bg-[var(--sh-hud-bg)] text-[var(--sh-hud-ink)] shadow-sm backdrop-blur transition hover:border-[var(--sh-gold)]"
                  title={fullscreen ? '退出全屏' : '全屏沉浸漫游'}
                >
                  {fullscreen ? <Minimize className="h-3.5 w-3.5" /> : <Maximize className="h-3.5 w-3.5" />}
                </button>
              </div>
            </div>

            {/* RIGHT 28%: MUSEUM CURATORIAL PLACARD & CONTROLS */}
            <aside className="flex flex-col justify-between rounded-[24px] border border-[var(--sh-line)] bg-[var(--sh-surface)] p-5 shadow-[var(--sh-shadow)] backdrop-blur-xl lg:h-[620px]">
              <div className="space-y-4 overflow-y-auto pr-0.5">
                <div>
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--sh-gold-soft)] px-2.5 py-0.5 font-mono text-[10px] font-semibold tracking-wider text-[var(--sh-gold)]">
                    <Sparkles className="h-3 w-3" /> {stageMeta}
                  </span>
                  <h2 className="mt-2.5 text-lg font-bold leading-snug text-[var(--sh-ink)]">
                    {stageTitle}
                  </h2>
                  <p className="mt-2 text-xs leading-relaxed text-[var(--sh-sub)]">
                    {apiExhibit ? apiExhibit.summary || apiExhibit.description : activeCurated.curatorialNote}
                  </p>
                </div>

                {/* Key Quantitative Metrics */}
                {!apiExhibit && (
                  <div className="grid grid-cols-2 gap-2.5 font-mono">
                    <div className="rounded-xl border border-[var(--sh-line)] bg-[var(--sh-card)] p-2.5">
                      <div className="text-[9.5px] uppercase text-[var(--sh-mute)]">PSNR / SSIM</div>
                      <div className="mt-0.5 text-sm font-bold text-[var(--sh-ink)]">
                        {activeCurated.psnr}
                      </div>
                      <div className="text-[10px] text-[var(--sh-sub)]">SSIM {activeCurated.ssim}</div>
                    </div>
                    <div className="rounded-xl border border-[var(--sh-line)] bg-[var(--sh-card)] p-2.5">
                      <div className="text-[9.5px] uppercase text-[var(--sh-mute)]">SOG 压缩交付</div>
                      <div className="mt-0.5 text-sm font-bold text-[var(--sh-gold)]">
                        {activeCurated.sogSize}
                      </div>
                      <div className="text-[10px] text-[var(--sh-sub)]">
                        {activeCurated.plySize} → {activeCurated.compressionRatio}
                      </div>
                    </div>
                    <div className="col-span-2 flex items-center justify-between rounded-xl border border-[var(--sh-line)] bg-[var(--sh-card)] px-3 py-2 text-[11px]">
                      <span className="text-[var(--sh-sub)]">{activeCurated.geoLabel}</span>
                      <strong className="text-[var(--sh-ink)]">{activeCurated.geoMetric}</strong>
                    </div>
                  </div>
                )}

                {/* Modality Switcher (Only Available Modes) */}
                {availableModes.length > 1 && (
                  <div>
                    <div className="mb-1.5 font-mono text-[10px] uppercase tracking-wider text-[var(--sh-mute)]">
                      检视模态切换
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {availableModes.map(({ id, label, icon: Icon }) => (
                        <button
                          key={id}
                          type="button"
                          onClick={() => setStageMode(id)}
                          className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition ${
                            stageMode === id
                              ? 'border-[var(--sh-gold)] bg-[var(--sh-hud-active-bg)] text-[var(--sh-hud-active-ink)]'
                              : 'border-[var(--sh-line)] bg-[var(--sh-card)] text-[var(--sh-ink)] hover:border-[var(--sh-line-2)]'
                          }`}
                        >
                          <Icon className="h-3.5 w-3.5" /> {label}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {/* Camera Presets */}
                {stageMode === 'splat' && stagePresets.length > 1 && (
                  <div>
                    <div className="mb-1.5 font-mono text-[10px] uppercase tracking-wider text-[var(--sh-mute)]">
                      策展标定机位
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {stagePresets.map((label, idx) => (
                        <button
                          key={label}
                          type="button"
                          onClick={() => setPreset(idx)}
                          className={`rounded-lg border px-2.5 py-1 text-[11px] font-medium transition ${
                            preset === idx
                              ? 'border-[var(--sh-gold)] bg-[var(--sh-gold-soft)] text-[var(--sh-gold)]'
                              : 'border-[var(--sh-line)] bg-[var(--sh-card)] text-[var(--sh-sub)] hover:text-[var(--sh-ink)]'
                          }`}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {/* Coffee Room Live A/B 3DGS Toggle */}
                {isCoffeePair && (
                  <div className="rounded-xl border border-[var(--sh-gold)] bg-[var(--sh-gold-soft)] p-3">
                    <div className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[var(--sh-gold)]">
                      同场景 3DGS 实时对照
                    </div>
                    <div className="mt-2 grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          const found = CURATED_ASSETS.find((a) => a.id === 'coffee-dn')
                          if (found) selectCurated(found, 'splat')
                        }}
                        className={`rounded-lg px-2 py-1.5 text-[11px] font-semibold transition ${
                          activeCurated.id === 'coffee-dn'
                            ? 'bg-[var(--sh-hud-active-bg)] text-[var(--sh-hud-active-ink)]'
                            : 'bg-[var(--sh-card)] text-[var(--sh-ink)]'
                        }`}
                      >
                        DN 几何版 (4.57cm)
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const found = CURATED_ASSETS.find((a) => a.id === 'coffee-splatfacto')
                          if (found) selectCurated(found, 'splat')
                        }}
                        className={`rounded-lg px-2 py-1.5 text-[11px] font-semibold transition ${
                          activeCurated.id === 'coffee-splatfacto'
                            ? 'bg-[var(--sh-hud-active-bg)] text-[var(--sh-hud-active-ink)]'
                            : 'bg-[var(--sh-card)] text-[var(--sh-ink)]'
                        }`}
                      >
                        Splatfacto (22.6dB)
                      </button>
                    </div>
                  </div>
                )}
              </div>

              <div className="mt-4 flex items-center justify-between gap-2 border-t border-[var(--sh-line)] pt-3.5">
                <Link
                  to="/lab"
                  className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--sh-gold)] hover:underline"
                >
                  科研台看消融 <ArrowUpRight className="h-3.5 w-3.5" />
                </Link>
                <Link
                  to="/studio"
                  className="inline-flex items-center gap-1 rounded-full bg-[var(--sh-hud-active-bg)] px-3.5 py-1.5 text-xs font-semibold text-[var(--sh-hud-active-ink)] transition hover:brightness-110"
                >
                  工作台实跑 <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>
            </aside>
          </div>

          {/* 6-Exhibit Minimal Curatorial Selector Rail */}
          <div className="rounded-2xl border border-[var(--sh-line)] bg-[var(--sh-surface)] p-3.5 backdrop-blur-xl">
            <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                {WING_FILTERS.map((w) => (
                  <button
                    key={w.id}
                    type="button"
                    onClick={() => setWing(w.id)}
                    className={`rounded-full px-3 py-1 font-mono text-[10.5px] transition ${
                      wing === w.id
                        ? 'bg-[var(--sh-hud-active-bg)] font-semibold text-[var(--sh-hud-active-ink)]'
                        : 'bg-[var(--sh-card)] text-[var(--sh-sub)] hover:text-[var(--sh-ink)]'
                    }`}
                  >
                    {w.label}
                  </button>
                ))}
              </div>
              <span className="font-mono text-[10.5px] text-[var(--sh-mute)]">
                点击馆藏即刻切换上方 3D 主舞台
              </span>
            </div>

            <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
              {visibleCurated.map((item) => {
                const selected = !apiExhibit && activeCuratedId === item.id
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => selectCurated(item, 'splat')}
                    className={`flex flex-col justify-between rounded-xl border p-3 text-left transition ${
                      selected
                        ? 'border-[var(--sh-gold)] bg-[var(--sh-gold-soft)] shadow-sm'
                        : 'border-[var(--sh-line)] bg-[var(--sh-card)] hover:border-[var(--sh-line-2)] hover:bg-[var(--sh-card-hover)]'
                    }`}
                  >
                    <div className="flex items-center justify-between font-mono text-[10px]">
                      <span className="font-bold text-[var(--sh-gold)]">{item.catalogNo}</span>
                      <span className="text-[var(--sh-mute)]">{item.sogSize}</span>
                    </div>
                    <div className="mt-1 truncate text-xs font-semibold text-[var(--sh-ink)]">
                      {item.shortTitle}
                    </div>
                    <div className="mt-1 flex items-center justify-between font-mono text-[10px] text-[var(--sh-sub)]">
                      <span>{item.psnr}</span>
                      <span>{item.gaussians} GS</span>
                    </div>
                  </button>
                )
              })}
            </div>
          </div>
        </section>

        {/* ══ PAVILION 02: CORE INNOVATION — SE-DGS v1.5 SE-GATE & REAL POINT CLOUDS ══ */}
        <SeDgsEvidencePavilion isLight={isLightStage} />

        {/* ══ PAVILION 03: INTERACTIVE SPLIT-CURTAIN ABLATION WALL ══ */}
        <ShowcaseCurtainCompare />

        {/* ══ PAVILION 04: FRONTIER VISUAL ATLAS & 4-STAGE PARADIGM DIAGRAM ══ */}
        <FrontierAtlasSection isLight={isLightStage} />

        {/* ══ PAVILION 05: LIVE TEAM PUBLIC ARCHIVE WALL ══ */}
        <section id="pavilion-archive" className="sh-section" aria-labelledby="pavilion-archive-title">
          <div className="sh-section__head">
            <div>
              <span className="at-kicker">
                <b>PAVILION 05</b> LIVE TEAM ARCHIVE · 团队真机实跑公开画廊
              </span>
              <h2 id="pavilion-archive-title" className="at-display mt-3">
                团队实跑成果档案：<em>一键漫游或克隆复现</em>
              </h2>
            </div>
            <Link
              to="/studio"
              className="at-btn at-btn--ember inline-flex items-center gap-1.5"
            >
              前往光场任务剧场发布新作 <ArrowUpRight className="h-4 w-4" />
            </Link>
          </div>

          {apiItems.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-[var(--sh-line-2)] p-10 text-center text-xs text-[var(--sh-sub)]">
              当前暂无团队公开档案，可在「空间重建工作台」完成真机训练后一键发布上墙。
            </div>
          ) : (
            <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
              {apiItems.map((item) => {
                const metricsEntries = Object.entries(item.metrics_summary ?? {}).slice(0, 3)
                return (
                  <article
                    key={item.showcase_id}
                    className="flex flex-col justify-between rounded-2xl border border-[var(--sh-line)] bg-[var(--sh-card)] p-5 transition hover:border-[var(--sh-gold)]"
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <SourceBadge kind={item.source_kind} />
                        <span className="font-mono text-[10px] text-[var(--sh-mute)]">
                          by {item.creator_name}
                        </span>
                      </div>
                      <h3 className="mt-3 text-base font-bold text-[var(--sh-ink)]">
                        {item.title}
                      </h3>
                      <p className="mt-1.5 line-clamp-2 text-xs leading-relaxed text-[var(--sh-sub)]">
                        {item.summary || item.description}
                      </p>

                      {metricsEntries.length > 0 && (
                        <div className="mt-3 flex flex-wrap gap-1.5">
                          {metricsEntries.map(([k, v]) => (
                            <span
                              key={k}
                              className="rounded-lg bg-[var(--sh-surface-2)] px-2 py-0.5 font-mono text-[10px] text-[var(--sh-sub)]"
                            >
                              {k}: <strong className="text-[var(--sh-ink)]">{metricValue(v)}</strong>
                            </span>
                          ))}
                        </div>
                      )}
                    </div>

                    <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-[var(--sh-line)] pt-3.5">
                      {item.preview_sog_url && (
                        <button
                          type="button"
                          onClick={() => selectApiExhibit(item, 'splat')}
                          className="inline-flex items-center gap-1 rounded-lg bg-[var(--sh-hud-active-bg)] px-3 py-1.5 text-xs font-semibold text-[var(--sh-hud-active-ink)]"
                        >
                          <Box className="h-3.5 w-3.5" /> 3DGS 漫游
                        </button>
                      )}
                      {item.preview_glb_url && (
                        <button
                          type="button"
                          onClick={() => selectApiExhibit(item, 'point_cloud')}
                          className="inline-flex items-center gap-1 rounded-lg border border-[var(--sh-line-2)] bg-[var(--sh-surface)] px-3 py-1.5 text-xs font-medium text-[var(--sh-ink)]"
                        >
                          <ScanLine className="h-3.5 w-3.5" /> 点云
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={cloningId === item.showcase_id}
                        onClick={() => void cloneToStudio(item)}
                        className="inline-flex items-center gap-1 rounded-lg border border-[var(--sh-line-2)] bg-[var(--sh-surface)] px-3 py-1.5 text-xs font-medium text-[var(--sh-gold)] hover:border-[var(--sh-gold)] disabled:opacity-50"
                      >
                        <Orbit className="h-3.5 w-3.5" />
                        {cloningId === item.showcase_id ? '导入中…' : '导入工作台'}
                      </button>
                      {item.can_delete && (
                        <button
                          type="button"
                          disabled={deletingId === item.showcase_id}
                          onClick={() => void deleteArchive(item)}
                          className="ml-auto inline-flex h-8 w-8 items-center justify-center rounded-lg border border-rose-500/30 bg-rose-500/10 text-rose-500 hover:bg-rose-500/20"
                          title="从公开展厅撤回"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </article>
                )
              })}
            </div>
          )}
        </section>
      </div>
    </div>
  )
}

export default ShowcasePage
