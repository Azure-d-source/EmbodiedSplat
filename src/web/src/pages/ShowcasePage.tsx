import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import {
  ArrowDownUp,
  ArrowRight,
  ArrowUpRight,
  Box,
  Camera,
  ChevronLeft,
  Cpu,
  Database,
  Eye,
  Images,
  Layers3,
  Maximize,
  Minimize,
  MoveHorizontal,
  Orbit,
  RotateCcw,
  ScanLine,
  Shapes,
  Sparkles,
  Terminal,
  Trash2,
  Waypoints,
  X,
} from 'lucide-react'
import { useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { CountUp, Reveal } from '../atelier/AtelierLayout'
import SuperSplatFrame from '../engine3d/SuperSplatFrame'
import { ViewerStage } from '../engine3d/ViewerStage'
import { CaptureSequence } from '../features/showcase/CaptureSequence'
import { FrontierAtlasSection } from '../features/showcase/FrontierAtlasSection'
import { SelfCaptureReel } from '../features/showcase/SelfCaptureReel'
import {
  ABLATION_PLATES,
  CURATED_ASSETS,
  CURTAIN_SCENES,
  type AssetWing,
  type CuratedAsset,
  type CurtainAblationScene,
} from '../features/showcase/catalog'
import { formatCount } from '../features/showcase/media'
import { formatApiError, scenesApi, showcaseApi, type ShowcaseItem } from '../services/api/client'
import { useCurrentUser, useShowcaseScenes } from '../services/api/hooks'
import { SlideOverDrawer } from '../shared/ui/SlideOverDrawer'
import { SourceBadge, formatSourceLabel } from '../shared/ui/SourceBadge'
import {
  useStudioStore,
  type CarrierKind,
  type ShowcaseTheme,
  type SimPoseState,
} from '../stores/useStudioStore'
import '../styles/showcase.css'

const PointCloudViewer = lazy(() => import('../engine3d/PointCloudViewer'))
const VisualModalityPavilion = lazy(() =>
  import('../features/showcase/VisualModalityPavilion').then(({ VisualModalityPavilion }) => ({
    default: VisualModalityPavilion,
  })),
)

type StageMode = 'splat' | 'point_cloud' | 'capture' | 'sim'

interface H200WeightMetric {
  rel: string
  views: number
  ply_mb: number
  sha256_short: string
  psnr: number
  ssim: number
  edge_mae: number
  z_mae_cm: number
  z_hit_5cm: number
  z_same_cm: number
  z_cross_cm: number
  train_cmd: string
}

const GALLERY_THEMES: { id: ShowcaseTheme; label: string; dot: string }[] = [
  { id: 'mist', label: '淡蓝雾面', dot: '#cfe2f7' },
  { id: 'ceramic', label: '白盒白馆', dot: '#f2efe7' },
  { id: 'gallery', label: '暖金画廊', dot: '#3a2b20' },
]

const FLOORPLAN = [
  { href: '#pavilion-rotunda', idx: '01', label: '主展台 · 3DGS' },
  { href: '#pavilion-vault', idx: '02', label: '训练资产珍藏库' },
  { href: '#pavilion-modalities', idx: '03', label: '视觉形态交互馆' },
  { href: '#pavilion-frontier', idx: '04', label: '前沿视觉谱系' },
  { href: '#pavilion-evidence', idx: '05', label: '消融与实景图鉴' },
  { href: '#pavilion-archive', idx: '06', label: '团队公开档案' },
]

const WING_FILTERS: { id: AssetWing; label: string }[] = [
  { id: 'all', label: '全部藏品 (6)' },
  { id: 'h200', label: '4× H200 实训权重 (3)' },
  { id: 'local', label: '4060 & 自建实拍 (2)' },
  { id: 'embodied', label: '具身主动环拍 (1)' },
]

const CATEGORY_LABELS: Record<string, string> = {
  public_exhibit: '公开样例',
  indoor: '室内空间',
  sim_rover: 'STM32 平衡小车',
  sim_arm: '6-DoF 机械臂',
  sim_dual: '双载体协同',
  user_photo: '用户实拍',
  video_frame: 'MP4 抽帧',
  public_dataset: '公开数据集',
  multi_source: '多源融合',
  cloud_h200: '云端 H200',
  sim_snake: 'STM32 平衡小车',
}

const METRIC_LABELS: Record<string, string> = {
  registered_views: '注册视角',
  gaussians: '高斯数量',
  sog_size_mib: 'SOG 体积（MiB）',
}

const SELF_CONTACT_FRAMES = [1, 4, 7, 10, 13, 16, 20, 24]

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
  if (value === null || value === undefined) return '—'
  return typeof value === 'object' ? JSON.stringify(value) : String(value)
}

function previewModeForApi(item: ShowcaseItem): StageMode | null {
  if (item.preview_sog_url) return 'splat'
  if (item.preview_glb_url) return 'point_cloud'
  return null
}

function scrollStageIntoView() {
  requestAnimationFrame(() => {
    const el = document.getElementById('showcase-stage')
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    el?.focus({ preventScroll: true })
    el?.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'center' })
  })
}

export function ShowcasePage() {
  const navigate = useNavigate()
  const qc = useQueryClient()
  const stageRef = useRef<HTMLDivElement>(null)
  const { data: user } = useCurrentUser()
  const showcase = useShowcaseScenes()
  const setAuthModalOpen = useStudioStore((s) => s.setAuthModalOpen)
  const setActiveSceneId = useStudioStore((s) => s.setActiveSceneId)
  const showcaseTheme = useStudioStore((s) => s.showcaseTheme)
  const setShowcaseTheme = useStudioStore((s) => s.setShowcaseTheme)

  // Stage state: either one of the 6 flagship curated trained assets OR a live backend exhibit
  const [activeCuratedId, setActiveCuratedId] = useState<string>(CURATED_ASSETS[0].id)
  const [apiExhibit, setApiExhibit] = useState<ShowcaseItem | null>(null)
  const [stageMode, setStageMode] = useState<StageMode>('splat')
  const [preset, setPreset] = useState(0)
  const [resetTick, setResetTick] = useState(0)
  const [fullscreen, setFullscreen] = useState(false)
  const [carrier, setCarrier] = useState<CarrierKind>('rover')
  const [elevated, setElevated] = useState(false)

  // Vault / Plate / Archive filters
  const [wing, setWing] = useState<AssetWing>('all')
  const [plateFilter, setPlateFilter] = useState<'all' | 'indoor' | 'sim'>('all')
  const [category, setCategory] = useState('')

  // Split curtain state (defaults to real 4x H200 MuSHRoom Computer Lab, switchable across 4 scenes)
  const [curtainId, setCurtainId] = useState<CurtainAblationScene['id']>('computer')
  const [split, setSplit] = useState(50)
  const [showRefFrame, setShowRefFrame] = useState(false)
  const activeCurtain = useMemo(
    () => CURTAIN_SCENES.find((s) => s.id === curtainId) ?? CURTAIN_SCENES[0],
    [curtainId],
  )

  // Drawers, lightbox, H200 metrics
  const [h200Weights, setH200Weights] = useState<Record<string, H200WeightMetric>>({})
  const [curatedDetail, setCuratedDetail] = useState<CuratedAsset | null>(null)
  const [apiDetail, setApiDetail] = useState<ShowcaseItem | null>(null)
  const [cloningId, setCloningId] = useState<string | null>(null)
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null)
  const [deletingId, setDeletingId] = useState<string | null>(null)
  const [lightbox, setLightbox] = useState<{ src: string; caption: string } | null>(null)

  useEffect(() => {
    fetch('/lab-data/h200-weights.json')
      .then((r) => (r.ok ? r.json() : {}))
      .then((d: Record<string, H200WeightMetric>) => setH200Weights(d))
      .catch(() => {})
  }, [])

  useEffect(() => {
    const syncFs = () => setFullscreen(document.fullscreenElement === stageRef.current)
    document.addEventListener('fullscreenchange', syncFs)
    return () => document.removeEventListener('fullscreenchange', syncFs)
  }, [])

  useEffect(() => {
    if (!lightbox) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setLightbox(null)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [lightbox])

  const activeCurated = useMemo(
    () => CURATED_ASSETS.find((a) => a.id === activeCuratedId) ?? CURATED_ASSETS[0],
    [activeCuratedId],
  )
  const activeH200 = activeCurated.h200Key ? h200Weights[activeCurated.h200Key] : undefined

  const visibleVault = useMemo(
    () => (wing === 'all' ? CURATED_ASSETS : CURATED_ASSETS.filter((a) => a.wing === wing)),
    [wing],
  )

  const visiblePlates = useMemo(
    () => (plateFilter === 'all' ? ABLATION_PLATES : ABLATION_PLATES.filter((p) => p.category === plateFilter)),
    [plateFilter],
  )

  const coffeeCompare = useMemo(() => {
    const defs = [
      { key: 'coffee-dn', label: 'DN-Splatter（深度+法向）', color: '#e6b87d', badge: '几何冠军' },
      { key: 'coffee-splatfacto', label: 'Splatfacto（3 SH）', color: '#8fd3ff', badge: '纹理冠军' },
      { key: 'coffee-3dgs', label: '3DGS 2023（基线）', color: '#ff6a2b', badge: '原始基线' },
    ]
    return defs
      .map((d) => (h200Weights[d.key] ? { ...d, data: h200Weights[d.key] } : null))
      .filter((x): x is NonNullable<typeof x> => Boolean(x))
  }, [h200Weights])

  const apiItems = showcase.data?.data.items ?? []
  const categories = [...new Set(apiItems.map((i) => i.category).filter(Boolean))]
  const displayedApiItems = category ? apiItems.filter((i) => i.category === category) : apiItems

  const simPose: SimPoseState = {
    ...BASE_SIM_POSE,
    elevationDeg: elevated ? (carrier === 'arm' ? 45 : 32) : carrier === 'arm' ? 20 : 12,
    posture: carrier === 'arm' ? (elevated ? 'overhead' : 'mid') : elevated ? 'raised' : 'low',
  }

  const stageTitle = apiExhibit ? apiExhibit.title : activeCurated.title
  const stageMeta = apiExhibit
    ? formatSourceLabel(apiExhibit.source_kind)
    : `${activeCurated.catalogNo} · ${activeCurated.computeTag}`
  const stageSplatUrl = apiExhibit ? apiExhibit.preview_sog_url : activeCurated.splatUrl
  const stageCloudUrl = apiExhibit ? apiExhibit.preview_glb_url : activeCurated.pointCloudUrl ?? null
  const stagePresets = apiExhibit ? [] : activeCurated.presets

  const availableModes = useMemo(() => {
    const modes: { id: StageMode; label: string; icon: typeof Box }[] = []
    if (stageSplatUrl) modes.push({ id: 'splat', label: '3DGS 实时漫游', icon: Box })
    if (stageCloudUrl) modes.push({ id: 'point_cloud', label: '三维真彩点云', icon: ScanLine })
    if (!apiExhibit && activeCurated.supportsCapture) {
      modes.push({
        id: 'capture',
        label: activeCurated.supportsCapture === 'r7' ? '24 帧环拍序列' : '26 帧实拍原图',
        icon: Camera,
      })
    }
    if (!apiExhibit && activeCurated.supportsSim) {
      modes.push({ id: 'sim', label: '双载体仿真', icon: Orbit })
    }
    return modes
  }, [apiExhibit, activeCurated, stageCloudUrl, stageSplatUrl])

  const selectCurated = (asset: CuratedAsset, mode: StageMode = 'splat', shouldScroll = false) => {
    setApiExhibit(null)
    setActiveCuratedId(asset.id)
    setStageMode(mode)
    setPreset(0)
    setResetTick((t) => t + 1)
    setCuratedDetail(null)
    if (shouldScroll) scrollStageIntoView()
  }

  const selectApiExhibit = (item: ShowcaseItem, mode: StageMode) => {
    setApiDetail(null)
    setApiExhibit(item)
    setStageMode(mode)
    setPreset(0)
    setResetTick((t) => t + 1)
    scrollStageIntoView()
  }

  async function toggleFullscreen() {
    try {
      if (fullscreen) await document.exitFullscreen()
      else await stageRef.current?.requestFullscreen()
    } catch {
      // Browser may deny fullscreen in sandboxed contexts.
    }
  }

  async function cloneToStudio(item: ShowcaseItem) {
    if (!user) {
      setApiDetail(null)
      setAuthModalOpen(true)
      return
    }
    setCloningId(item.showcase_id)
    try {
      const cloned = await scenesApi.importPublic(item.showcase_id)
      setActiveSceneId(cloned.scene_id)
      toast.success(`「${item.title}」已导入空间工作台`)
      navigate('/studio')
    } catch (error) {
      toast.error(formatApiError(error))
    } finally {
      setCloningId(null)
    }
  }

  async function deletePublicArchive(item: ShowcaseItem) {
    if (!user || deletingId) return
    setDeletingId(item.showcase_id)
    try {
      await showcaseApi.deleteScene(item.showcase_id)
      if (apiExhibit?.showcase_id === item.showcase_id) {
        setApiExhibit(null)
        setActiveCuratedId(CURATED_ASSETS[0].id)
        setStageMode('splat')
      }
      if (apiDetail?.showcase_id === item.showcase_id) {
        setApiDetail(null)
      }
      setConfirmDeleteId(null)
      void qc.invalidateQueries({ queryKey: ['showcase'] })
      void qc.invalidateQueries({ queryKey: ['scenes'] })
      toast.success(`已从团队公开档案删除「${item.title}」`)
    } catch (error) {
      toast.error(formatApiError(error))
    } finally {
      setDeletingId(null)
    }
  }

  return (
    <div className={`sh sh--${showcaseTheme}`}>
      {/* Ambient architectural spotlights */}
      <div className="sh-aura" aria-hidden="true" />

      <div className="sh-wrap">
        {/* ══ MASTHEAD: GRAND CURATORIAL OPENING ══ */}
        <section className="sh-hero" aria-labelledby="showcase-title">
          <div className="sh-hero__top">
            <div className="sh-hero__eyebrow">
              <span className="sh-live-dot" />
              <span className="at-mono">行视棱境 · 公开展厅 · 4× NVIDIA H200 SXM (564 GB HBM3e) 集群实训成果展</span>
            </div>

            <div className="sh-theme-switch" role="group" aria-label="切换展厅灯光氛围">
              {GALLERY_THEMES.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  className={showcaseTheme === t.id ? 'on' : ''}
                  onClick={() => setShowcaseTheme(t.id)}
                >
                  <i style={{ background: t.dot }} />
                  <span>{t.label}</span>
                </button>
              ))}
            </div>
          </div>

          <div className="sh-hero__grid">
            <div>
              <h1 id="showcase-title" className="at-display sh-hero__title">
                光场塑境 · <em>多维视觉</em>
                <br />
                数字公开展厅
              </h1>
              <p className="sh-hero__lead">
                超越单一演示页面，这是一座面向公众与评委开放的<strong>空间视觉主题展览馆</strong>。
                在这里，您可以零插件实时漫游我们由 <strong>4× NVIDIA H200 SXM（564 GB HBM3e）四卡并行集群</strong>与消费级 RTX 4060 产出的多场景真实 3DGS / 点云藏品，
                并在交互展馆中亲手剖析 3DGS、保边点云、表面法向、主动 NBV 体素、4D 动态光流与流形网格等前沿视觉形态。
              </p>

              <div className="sh-hero__actions">
                <button
                  type="button"
                  className="at-btn at-btn--ember at-btn--lg"
                  onClick={() => selectCurated(CURATED_ASSETS[0], 'splat', true)}
                >
                  进入主展台 · 3DGS 漫游 <ArrowUpRight />
                </button>
                <a href="#pavilion-modalities" className="at-btn at-btn--lg sh-btn-outline">
                  探索 6 种前沿视觉形态 <Sparkles />
                </a>
                <Link to="/lab" className="sh-text-link">
                  查阅 4× H200 全量 91 项报表 <ArrowUpRight className="w-4 h-4" />
                </Link>
              </div>
            </div>

            <div className="sh-hero__stats">
              <div className="sh-stat-tile">
                <span className="at-mono">4× NVIDIA H200 · 564 GB HBM3e</span>
                <b><CountUp value={91} /><sup>/91</sup></b>
                <small>四卡并行 88.25 GPU·h（12 场景 × 6 范式 · 295 切片）</small>
              </div>
              <div className="sh-stat-tile">
                <span className="at-mono">SOG STREAMING RATIO</span>
                <b><CountUp value={83.7} decimals={1} /><sup>×</sup></b>
                <small>226.1 MB 4× H200 PLY → 2.7 MB 秒开 SOG</small>
              </div>
              <div className="sh-stat-tile">
                <span className="at-mono">DN-SPLATTER DEPTH</span>
                <b><CountUp value={4.57} decimals={2} /><sup>cm</sup></b>
                <small>跨高度深度误差 Z-MAE（降幅 3.68×）</small>
              </div>
              <div className="sh-stat-tile">
                <span className="at-mono">MULTI-SCENE REAL GAIN</span>
                <b>+<CountUp value={12.15} decimals={2} /><sup>dB</sup></b>
                <small>真实室内跨高度覆盖峰值 PSNR 跃升（最高 7.03× 降误）</small>
              </div>
            </div>
          </div>

          {/* Museum Floorplan Navigation Strip */}
          <nav className="sh-floorplan" aria-label="展厅动线导览">
            {FLOORPLAN.map((f) => (
              <a key={f.href} href={f.href} className="sh-floorplan__item">
                <span className="at-mono">{f.idx}</span>
                <strong>{f.label}</strong>
              </a>
            ))}
          </nav>
        </section>

        {/* ══ PAVILION 01: GRAND ROTUNDA MASTER STAGE ══ */}
        <section id="pavilion-rotunda" className="sh-section" aria-labelledby="pavilion-rotunda-title">
          <div className="sh-section__head">
            <div>
              <span className="at-kicker"><b>PAVILION 01</b> MASTER ROTUNDA · LIVE 3DGS &amp; POINT CLOUD STAGE</span>
              <h2 id="pavilion-rotunda-title" className="at-display mt-3">
                核心藏品<em>主展台</em>
              </h2>
            </div>
            <div className="sh-rotunda-switcher" role="tablist" aria-label="快速切换主展台藏品">
              {CURATED_ASSETS.map((a) => {
                const on = !apiExhibit && activeCurated.id === a.id
                return (
                  <button
                    key={a.id}
                    type="button"
                    role="tab"
                    aria-selected={on}
                    className={`sh-rotunda-pill ${on ? 'on' : ''}`}
                    onClick={() => selectCurated(a, 'splat', false)}
                  >
                    <span className="at-mono">{a.catalogNo}</span>
                    <strong>{a.shortTitle}</strong>
                  </button>
                )
              })}
            </div>
          </div>

          <div className="sh-rotunda-grid">
            {/* Main Interactive Viewport */}
            <div
              id="showcase-stage"
              ref={stageRef}
              tabIndex={-1}
              className="sh-stage at-frame"
              aria-label="主展厅三维交互展台"
            >
              <span className="at-corner" aria-hidden="true" />

              {/* Stage Header */}
              <div className="sh-stage__head">
                <div className="sh-stage__title">
                  <span className="sh-stage__mark"><Sparkles className="w-4 h-4" /></span>
                  <div className="min-w-0">
                    <strong title={stageTitle}>{stageTitle}</strong>
                    <span className="at-mono">{stageMeta}</span>
                  </div>
                </div>

                <div className="sh-stage__controls">
                  {apiExhibit && (
                    <button
                      type="button"
                      className="sh-hud-btn"
                      onClick={() => selectCurated(CURATED_ASSETS[0], 'splat', false)}
                    >
                      <ChevronLeft className="w-3.5 h-3.5" /> 返回馆藏主展件
                    </button>
                  )}

                  {stageMode === 'splat' && stagePresets.length > 0 && (
                    <div className="sh-preset-group" role="group" aria-label="切换标定观赏机位">
                      {stagePresets.map((lbl, idx) => (
                        <button
                          key={lbl}
                          type="button"
                          className={`sh-hud-btn ${preset === idx ? 'on' : ''}`}
                          onClick={() => {
                            setPreset(idx)
                            setResetTick((t) => t + 1)
                          }}
                        >
                          <Camera className="w-3 h-3" /> {lbl}
                        </button>
                      ))}
                      <button
                        type="button"
                        className="sh-hud-btn"
                        title="重置视角"
                        onClick={() => setResetTick((t) => t + 1)}
                      >
                        <RotateCcw className="w-3 h-3" />
                      </button>
                    </div>
                  )}

                  {document.fullscreenEnabled && (
                    <button
                      type="button"
                      className="sh-hud-btn"
                      onClick={() => void toggleFullscreen()}
                      aria-label={fullscreen ? '退出全屏' : '全屏沉浸观赏'}
                    >
                      {fullscreen ? <Minimize className="w-3.5 h-3.5" /> : <Maximize className="w-3.5 h-3.5" />}
                    </button>
                  )}
                </div>
              </div>

              {/* Stage Viewport */}
              <div className="sh-stage__viewport">
                {stageMode === 'splat' && stageSplatUrl ? (
                  <SuperSplatFrame
                    key={`${stageSplatUrl}-${preset}-${resetTick}`}
                    urls={[stageSplatUrl]}
                    posterUrl={!apiExhibit ? activeCurated.posterUrl : undefined}
                    preset={preset}
                    clean
                    lightBg={showcaseTheme !== 'gallery'}
                  />
                ) : stageMode === 'point_cloud' && stageCloudUrl ? (
                  <Suspense
                    fallback={
                      <div className="sh-stage__fallback at-mono">正在初始化三维点云渲染器…</div>
                    }
                  >
                    <PointCloudViewer
                      key={`${stageCloudUrl}-${showcaseTheme}`}
                      url={stageCloudUrl}
                      defaultLightBg={showcaseTheme !== 'gallery'}
                    />
                  </Suspense>
                ) : stageMode === 'capture' ? (
                  activeCurated.supportsCapture === 'self' ? (
                    <SelfCaptureReel />
                  ) : (
                    <CaptureSequence />
                  )
                ) : stageMode === 'sim' ? (
                  <div className="relative h-full w-full">
                    <ViewerStage
                      mode="sim"
                      carrier={carrier}
                      simPose={simPose}
                      pointCloudUrl={stageCloudUrl}
                      splatUrls={stageSplatUrl ? [stageSplatUrl] : []}
                    />
                    <div className="sh-stage__sim-dock">
                      <div className="sh-dock-seg" role="group" aria-label="仿真载体">
                        <button
                          type="button"
                          className={carrier === 'rover' ? 'on' : ''}
                          onClick={() => setCarrier('rover')}
                        >
                          小车
                        </button>
                        <button
                          type="button"
                          className={carrier === 'arm' ? 'on' : ''}
                          onClick={() => setCarrier('arm')}
                        >
                          6-DOF 机械臂
                        </button>
                      </div>
                      <button
                        type="button"
                        className={`sh-hud-btn ${elevated ? 'on' : ''}`}
                        onClick={() => setElevated((v) => !v)}
                      >
                        <Waypoints className="w-3.5 h-3.5" /> {elevated ? '已抬高机位' : '抬高机位'}
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="sh-stage__fallback at-mono">当前展件暂不支持该预览模态</div>
                )}
              </div>

              {/* Mode Switch Footer */}
              <div className="sh-stage__modes" role="group" aria-label="切换主展台观察模态">
                {availableModes.map(({ id, label, icon: Icon }) => (
                  <button
                    key={id}
                    type="button"
                    aria-pressed={stageMode === id}
                    className={`sh-mode-btn ${stageMode === id ? 'on' : ''}`}
                    onClick={() => setStageMode(id)}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    <span>{label}</span>
                  </button>
                ))}
                <span className="sh-stage__hint at-mono">
                  {stageMode === 'splat'
                    ? '左键环绕 · 右键平移 · 滚轮缩放 · 双击聚焦'
                    : stageMode === 'point_cloud'
                      ? '实时 WebGL 点云 · 支持点尺寸与底色切换'
                      : '交互式序列与具身采集验证'}
                </span>
              </div>
            </div>

            {/* Right Curatorial Telemetry & Provenance Inspector */}
            <aside className="sh-inspector">
              {apiExhibit ? (
                <>
                  <div className="sh-inspector__head">
                    <SourceBadge kind={apiExhibit.source_kind} />
                    <h3 className="at-display text-2xl mt-2">{apiExhibit.title}</h3>
                    <p className="sh-inspector__desc mt-2">
                      {apiExhibit.description || apiExhibit.summary}
                    </p>
                  </div>
                  {Object.keys(apiExhibit.metrics_summary).length > 0 && (
                    <div className="sh-inspector__kpis">
                      {Object.entries(apiExhibit.metrics_summary).map(([k, v]) => (
                        <div key={k} className="sh-kpi-box">
                          <span className="at-mono">{METRIC_LABELS[k] ?? k}</span>
                          <strong>{metricValue(v)}</strong>
                        </div>
                      ))}
                    </div>
                  )}
                  <div className="mt-auto flex flex-col gap-2.5 pt-4">
                    <button
                      type="button"
                      className="at-btn at-btn--ember justify-center"
                      onClick={() => void cloneToStudio(apiExhibit)}
                      disabled={cloningId !== null}
                    >
                      {cloningId === apiExhibit.showcase_id ? '导入中…' : '一键导入空间工作台'}
                      <ArrowRight />
                    </button>
                    <button
                      type="button"
                      className="at-btn justify-center sh-btn-outline"
                      onClick={() => selectCurated(CURATED_ASSETS[0], 'splat', false)}
                    >
                      返回馆藏主力资产
                    </button>
                  </div>
                </>
              ) : (
                <>
                  <div className="sh-inspector__head">
                    <div className="flex items-center justify-between gap-2">
                      <span className="sh-badge-gold at-mono">{activeCurated.badge}</span>
                      <span className="at-mono text-[11px] opacity-65">{activeCurated.catalogNo}</span>
                    </div>
                    <h3 className="at-display text-2xl mt-3">{activeCurated.shortTitle}</h3>
                    <p className="at-mono text-[11px] opacity-70 mt-1">{activeCurated.algorithm}</p>
                  </div>

                  {/* 4 Key Quantitative Telemetry Tiles */}
                  <div className="sh-inspector__kpis">
                    <div className="sh-kpi-box">
                      <span className="at-mono">留出均值 PSNR</span>
                      <strong className="accent">
                        {activeH200 ? `${activeH200.psnr.toFixed(2)} dB` : activeCurated.psnr}
                      </strong>
                    </div>
                    <div className="sh-kpi-box">
                      <span className="at-mono">结构相似 SSIM</span>
                      <strong>
                        {activeH200 ? activeH200.ssim.toFixed(4) : activeCurated.ssim}
                      </strong>
                    </div>
                    <div className="sh-kpi-box">
                      <span className="at-mono">{activeCurated.geoLabel}</span>
                      <strong className="ice">
                        {activeH200 && activeCurated.id === 'coffee-dn'
                          ? `${activeH200.z_mae_cm.toFixed(2)} cm`
                          : activeCurated.geoMetric}
                      </strong>
                    </div>
                    <div className="sh-kpi-box">
                      <span className="at-mono">高斯原语数量</span>
                      <strong>{activeCurated.gaussians}</strong>
                    </div>
                  </div>

                  {/* Asset Compression Provenance Bar */}
                  <div className="sh-compress-box">
                    <div className="flex items-center justify-between at-mono text-[10.5px]">
                      <span>资产轻量化交付（SOG）</span>
                      <strong className="text-[var(--sh-gold)]">{activeCurated.compressionRatio}</strong>
                    </div>
                    <div className="sh-compress-box__flow at-mono">
                      <span>{activeCurated.plySize} PLY</span>
                      <i />
                      <b>{activeCurated.sogSize} SOG</b>
                    </div>
                  </div>

                  <p className="sh-inspector__desc">{activeCurated.curatorialNote}</p>

                  <ul className="sh-inspector__list">
                    {activeCurated.highlights.map((h) => (
                      <li key={h}>{h}</li>
                    ))}
                  </ul>

                  <div className="sh-inspector__foot">
                    <button
                      type="button"
                      className="at-btn at-btn--ember flex-1 justify-center"
                      onClick={() => setCuratedDetail(activeCurated)}
                    >
                      藏品技术档案 <ArrowUpRight />
                    </button>
                    <Link to="/platform?station=gallery" className="at-btn sh-btn-outline justify-center">
                      系统平台
                    </Link>
                  </div>
                </>
              )}
            </aside>
          </div>
        </section>

        {/* ══ PAVILION 02: TRAINED ASSET VAULT ══ */}
        <section id="pavilion-vault" className="sh-section" aria-labelledby="pavilion-vault-title">
          <div className="sh-section__head">
            <div>
              <span className="at-kicker"><b>PAVILION 02</b> TRAINED MODEL &amp; 3D ASSET VAULT</span>
              <h2 id="pavilion-vault-title" className="at-display mt-3">
                训练产出<em>重要资产珍藏库</em>
              </h2>
              <p className="sh-lede mt-3">
                完整收录来自 NVIDIA H200 第一轮正式实验与本机 RTX 4060 实拍管线抛出的 6 组核心 3DGS / 点云资产。每件藏品均保留原始权重体积、SOG 压缩收益与留出视角实测指标，点击即可调入主展台全息漫游。
              </p>
            </div>

            <div className="sh-filter-pills" role="group" aria-label="按算力与来源筛选训练资产">
              {WING_FILTERS.map((f) => (
                <button
                  key={f.id}
                  type="button"
                  aria-pressed={wing === f.id}
                  className={wing === f.id ? 'on' : ''}
                  onClick={() => setWing(f.id)}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>

          <div className="sh-vault-grid">
            {visibleVault.map((asset, idx) => {
              const selected = !apiExhibit && activeCurated.id === asset.id
              return (
                <Reveal key={asset.id} delay={idx * 0.05}>
                  <article className={`sh-vault-card ${selected ? 'is-selected' : ''}`}>
                    <div className="sh-vault-card__top">
                      <span className="sh-vault-card__no at-mono">{asset.catalogNo}</span>
                      <span className="sh-badge-gold at-mono">{asset.badge}</span>
                    </div>

                    <div className="sh-vault-card__rep at-mono">{asset.representation}</div>
                    <h3 className="at-display sh-vault-card__title">{asset.title}</h3>
                    <p className="sh-vault-card__sub">{asset.subtitle}</p>

                    <div className="sh-vault-card__metrics">
                      <div>
                        <span className="at-mono">PSNR</span>
                        <b>{asset.psnr}</b>
                      </div>
                      <div>
                        <span className="at-mono">SSIM</span>
                        <b>{asset.ssim}</b>
                      </div>
                      <div>
                        <span className="at-mono">SOG 压缩</span>
                        <b>{asset.sogSize} ({asset.compressionRatio})</b>
                      </div>
                    </div>

                    <p className="sh-vault-card__note">{asset.curatorialNote}</p>

                    <div className="sh-vault-card__actions">
                      <button
                        type="button"
                        className="at-btn at-btn--ember"
                        onClick={() => selectCurated(asset, 'splat', true)}
                      >
                        漫游 3DGS <ArrowUpRight />
                      </button>
                      {asset.pointCloudUrl && (
                        <button
                          type="button"
                          className="at-btn sh-btn-outline"
                          onClick={() => selectCurated(asset, 'point_cloud', true)}
                        >
                          查看点云
                        </button>
                      )}
                      <button
                        type="button"
                        className="sh-text-link ml-auto"
                        onClick={() => setCuratedDetail(asset)}
                      >
                        技术档案 <ArrowRight className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </article>
                </Reveal>
              )
            })}
          </div>

          {/* 4× NVIDIA H200 SXM Cluster Benchmark Strip */}
          {coffeeCompare.length > 0 && (
            <div className="sh-benchmark-strip">
              <div className="sh-benchmark-strip__head">
                <div>
                  <span className="at-kicker"><b>4× NVIDIA H200 SXM CLUSTER</b> 564 GB HBM3e · 91 JOBS · 88.25 GPU·h</span>
                  <h3 className="at-display text-xl mt-1.5">4 卡 H200 集群实训工作量 &amp; 同场景三范式权重对照</h3>
                </div>
                <Link to="/lab" className="sh-text-link">
                  进入完整 91 项实验矩阵 <ArrowUpRight className="w-4 h-4" />
                </Link>
              </div>

              <div className="sh-cluster-strip">
                <div className="sh-cluster-cell">
                  <span className="at-mono">COMPUTE CLUSTER</span>
                  <b>4× NVIDIA H200 SXM</b>
                  <small>4 × 141 GB = 564 GB HBM3e 四卡并行</small>
                </div>
                <div className="sh-cluster-cell">
                  <span className="at-mono">EFFECTIVE COMPUTE</span>
                  <b>88.25 GPU·h</b>
                  <small>四卡并发约 22.1 小时连续满载攻坚</small>
                </div>
                <div className="sh-cluster-cell">
                  <span className="at-mono">BENCHMARK MATRIX</span>
                  <b>91 作业 · 295 切片</b>
                  <small>12 场景 × 6 重建范式 × 9 视角分布协议</small>
                </div>
                <div className="sh-cluster-cell">
                  <span className="at-mono">CURATED DELIVERABLES</span>
                  <b>54 图版 · 6 实景 SOG</b>
                  <small>原始 154–1001 MB PLY 无损感知压制</small>
                </div>
              </div>

              <div className="sh-benchmark-strip__grid">
                {coffeeCompare.map((row) => (
                  <div key={row.key} className="sh-bench-cell">
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-2 font-semibold text-sm">
                        <i className="w-2.5 h-2.5 rounded-xs" style={{ background: row.color }} />
                        {row.label}
                      </span>
                      <span className="at-mono text-[10px] opacity-70">{row.badge}</span>
                    </div>
                    <div className="sh-bench-cell__nums at-mono">
                      <div><span>PSNR</span><b>{row.data.psnr.toFixed(2)} dB</b></div>
                      <div><span>深度 Z-MAE</span><b style={{ color: row.color }}>{row.data.z_mae_cm.toFixed(2)} cm</b></div>
                      <div><span>5cm 命中</span><b>{row.data.z_hit_5cm}%</b></div>
                      <div><span>原始 PLY</span><b>{row.data.ply_mb} MB</b></div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>

        {/* ══ PAVILION 03: INTERACTIVE 6-MODALITY WEBGL PAVILION ══ */}
        <Suspense
          fallback={
            <section id="pavilion-modalities" className="sh-section">
              <div className="sh-archive-notice at-mono">正在初始化多模态 WebGL 三维视觉展馆…</div>
            </section>
          }
        >
          <VisualModalityPavilion isLight={showcaseTheme !== 'gallery'} />
        </Suspense>

        {/* ══ PAVILION 04: FRONTIER SPATIAL VISION ATLAS & RADAR ══ */}
        <FrontierAtlasSection isLight={showcaseTheme !== 'gallery'} />

        {/* ══ PAVILION 05: VISUAL ABLATION & CURATORIAL PLATES ══ */}
        <section id="pavilion-evidence" className="sh-section" aria-labelledby="pavilion-evidence-title">
          <div className="sh-section__head">
            <div>
              <span className="at-kicker"><b>PAVILION 05</b> 4× H200 MULTI-SCENE ABLATION &amp; CURATORIAL PLATES</span>
              <h2 id="pavilion-evidence-title" className="at-display mt-3">
                多场景视角消融与<em>实景图鉴</em>
              </h2>
              <p className="sh-lede mt-3">
                眼见为实。直接切换 <strong>3 个 4× NVIDIA H200 实训真实室内大场景（Computer 机房 / Koivu 会议室 / Kokko 廊道）</strong>与仿真标定件，
                滑动中线逐像素对比「局域稀疏采集」与「跨高度全局覆盖」的重建鸿沟，并放大检视多方法算法图版与自建实拍原片。
              </p>
            </div>
            <Link to="/benchmarks" className="sh-text-link">
              打开学术评测台 <ArrowUpRight className="w-4 h-4" />
            </Link>
          </div>

          {/* 4-Scene Ablation Selector Bar (Defaults to real H200 Computer Lab instead of repetitive R7) */}
          <div className="sh-curtain-tabs" role="tablist" aria-label="切换视角消融实测场景">
            {CURTAIN_SCENES.map((sc) => {
              const active = sc.id === activeCurtain.id
              return (
                <button
                  key={sc.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  className={`sh-curtain-tab ${active ? 'on' : ''}`}
                  onClick={() => {
                    setCurtainId(sc.id)
                    setShowRefFrame(false)
                    setSplit(50)
                  }}
                >
                  <strong>{sc.tabLabel}</strong>
                  <span className="at-mono">{sc.sceneBadge}</span>
                </button>
              )
            })}
          </div>

          {/* Interactive Split Curtain Card */}
          <div className="sh-curtain-card">
            <div className="sh-curtain-stage">
              <div className="sh-curtain-media">
                {showRefFrame ? (
                  <img
                    src={activeCurtain.refImg}
                    alt={`${activeCurtain.tabLabel} 真值参考渲染`}
                    style={{ objectPosition: activeCurtain.objectPosition }}
                    loading="lazy"
                  />
                ) : (
                  <>
                    <img
                      src={activeCurtain.rightImg}
                      alt={`${activeCurtain.tabLabel} 全局跨高度重建画面`}
                      style={{ objectPosition: activeCurtain.objectPosition }}
                      loading="lazy"
                    />
                    <img
                      className="sh-curtain-front"
                      style={{
                        clipPath: `inset(0 ${100 - split}% 0 0)`,
                        objectPosition: activeCurtain.objectPosition,
                      }}
                      src={activeCurtain.leftImg}
                      alt={`${activeCurtain.tabLabel} 局域稀疏采集重建画面`}
                      loading="lazy"
                    />
                    <div className="sh-curtain-handle" style={{ left: `${split}%` }} aria-hidden="true">
                      <span><MoveHorizontal className="w-4 h-4" /></span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      value={split}
                      onChange={(e) => setSplit(e.currentTarget.valueAsNumber)}
                      aria-label={`拖动对比${activeCurtain.tabLabel}局域采集与全局覆盖重建画面`}
                      aria-valuetext={`左侧占 ${split}%，右侧占 ${100 - split}%`}
                    />
                  </>
                )}

                <span className="sh-curtain-tag sh-curtain-tag--left at-mono">
                  {showRefFrame ? activeCurtain.refTag : activeCurtain.leftTag}
                </span>
                {!showRefFrame && (
                  <span className="sh-curtain-tag sh-curtain-tag--right at-mono">
                    {activeCurtain.rightTag}
                  </span>
                )}
              </div>

              <div className="sh-curtain-foot">
                <span className="at-mono text-xs opacity-75">{activeCurtain.footNote}</span>
                <button
                  type="button"
                  className={`sh-hud-btn ${showRefFrame ? 'on' : ''}`}
                  onClick={() => setShowRefFrame((v) => !v)}
                >
                  <Camera className="w-3.5 h-3.5" />
                  {showRefFrame ? '返回卷帘对比' : '查看留出真值帧'}
                </button>
              </div>
            </div>

            <div className="sh-curtain-copy">
              <span className="at-kicker"><b><ArrowDownUp className="w-3 h-3 inline" /></b> {activeCurtain.kicker}</span>
              <h3 className="at-display text-2xl mt-2">{activeCurtain.headline}</h3>
              <div className="sh-curtain-scores">
                <div>
                  <span className="at-mono">{activeCurtain.leftScoreLabel}</span>
                  <b>{activeCurtain.leftScoreVal} <small>dB</small></b>
                  <small className="sh-curtain-sub at-mono">{activeCurtain.leftScoreSub}</small>
                </div>
                <div className="is-best">
                  <span className="at-mono">{activeCurtain.rightScoreLabel}</span>
                  <b>{activeCurtain.rightScoreVal} <small>dB</small></b>
                  <small className="sh-curtain-sub at-mono">{activeCurtain.rightScoreSub}</small>
                </div>
              </div>
              <p className="sh-curtain-desc">
                {activeCurtain.description} <strong>{activeCurtain.gainHighlight}</strong>。
              </p>
              <div className="flex flex-wrap gap-2.5 pt-2">
                <button
                  type="button"
                  className="at-btn at-btn--ember"
                  onClick={() => {
                    const targetAsset =
                      CURATED_ASSETS.find((a) => a.id === activeCurtain.primaryAssetId) ?? CURATED_ASSETS[0]
                    selectCurated(targetAsset, activeCurtain.primaryMode, true)
                  }}
                >
                  {activeCurtain.primaryCtaLabel} <ArrowUpRight />
                </button>
                {activeCurtain.secondaryTo === 'capture-r7' ? (
                  <button
                    type="button"
                    className="at-btn sh-btn-outline"
                    onClick={() => selectCurated(CURATED_ASSETS[5], 'capture', true)}
                  >
                    {activeCurtain.secondaryCtaLabel}
                  </button>
                ) : (
                  <Link to={activeCurtain.secondaryTo} className="at-btn sh-btn-outline">
                    {activeCurtain.secondaryCtaLabel} <ArrowUpRight className="w-4 h-4" />
                  </Link>
                )}
              </div>
            </div>
          </div>

          {/* 4× H200 Multi-Method Comparison Plate Wall */}
          <div className="sh-plates-block">
            <div className="sh-plates-block__head">
              <div>
                <span className="at-kicker"><b>4× H200 QUALITATIVE PLATES</b> 3DGS · DN-SPLATTER · SPLATFACTO</span>
                <h3 className="at-display text-2xl mt-1.5">4 卡 H200 真实室内与双高度仿真多方法对比图版</h3>
              </div>
              <div className="sh-filter-pills" role="group" aria-label="按场景类型筛选对比图版">
                {([
                  { id: 'all', label: '全部图版 (8)' },
                  { id: 'indoor', label: '真实室内 MuSHRoom (6)' },
                  { id: 'sim', label: '双高度仿真 (2)' },
                ] as const).map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    aria-pressed={plateFilter === f.id}
                    className={plateFilter === f.id ? 'on' : ''}
                    onClick={() => setPlateFilter(f.id)}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="sh-plates-grid">
              {visiblePlates.map((plate) => (
                <figure key={plate.id} className="sh-plate-card">
                  <button
                    type="button"
                    className="sh-plate-card__media"
                    onClick={() => setLightbox({ src: plate.img, caption: `${plate.title} — ${plate.note}` })}
                  >
                    <img src={plate.img} alt={plate.title} loading="lazy" />
                    <span className="sh-plate-card__zoom at-mono">
                      <Eye className="w-3.5 h-3.5" /> 放大检视
                    </span>
                  </button>
                  <figcaption className="sh-plate-card__body">
                    <div className="flex items-center justify-between gap-2 at-mono text-[10.5px]">
                      <span className="text-[var(--sh-gold)]">{plate.protocol}</span>
                      <span className="opacity-70">{plate.metricBadge}</span>
                    </div>
                    <h4>{plate.title}</h4>
                    <p>{plate.note}</p>
                  </figcaption>
                </figure>
              ))}
            </div>
          </div>

          {/* Self-Capture Raw Contact Sheet */}
          <div className="sh-contact-block">
            <div className="flex flex-wrap items-end justify-between gap-3 mb-4">
              <div>
                <span className="at-kicker"><b><Images className="w-3 h-3 inline" /></b> SELF-CAPTURE ARCHIVE</span>
                <h3 className="at-display text-xl mt-1">团队自建实拍原始影像底片廊（26 帧抽样）</h3>
              </div>
              <button
                type="button"
                className="sh-text-link"
                onClick={() => selectCurated(CURATED_ASSETS[4], 'splat', true)}
              >
                在主展台查看自建 3DGS（SSIM 0.9195） <ArrowUpRight className="w-4 h-4" />
              </button>
            </div>
            <div className="sh-contact-grid">
              {SELF_CONTACT_FRAMES.map((num) => {
                const src = `/self-capture/view-${String(num).padStart(2, '0')}.webp`
                return (
                  <button
                    key={num}
                    type="button"
                    className="sh-contact-thumb"
                    onClick={() => setLightbox({ src, caption: `团队自建实拍原图 · VIEW ${String(num).padStart(2, '0')} / 26` })}
                  >
                    <img src={src} alt={`自建实拍第 ${num} 帧`} loading="lazy" />
                    <span className="at-mono">VIEW {String(num).padStart(2, '0')}</span>
                  </button>
                )
              })}
            </div>
          </div>
        </section>

        {/* ══ PAVILION 06: LIVE BACKEND PUBLIC ARCHIVE ══ */}
        <section id="pavilion-archive" className="sh-section" aria-labelledby="pavilion-archive-title">
          <div className="sh-section__head">
            <div>
              <span className="at-kicker"><b>PAVILION 06</b> LIVE PUBLIC ARCHIVE &amp; STUDIO BRIDGE</span>
              <h2 id="pavilion-archive-title" className="at-display mt-3">
                团队公开档案与<em>工作台直连</em>
              </h2>
              <p className="sh-lede mt-3">
                同步对接行视棱境后端公开展品目录（`/api/v1/showcase/scenes`）。经团队审核发布的公开重建场景可在此直接调入主展台浏览，或一键克隆导入「空间工作台」继续二次采集与重建实验。
              </p>
            </div>
            {categories.length > 0 && (
              <div className="sh-filter-pills" role="group" aria-label="按类别筛选后端公开档案">
                {['', ...categories].map((key) => (
                  <button
                    key={key}
                    type="button"
                    aria-pressed={category === key}
                    className={category === key ? 'on' : ''}
                    onClick={() => setCategory(key)}
                  >
                    {key ? CATEGORY_LABELS[key] ?? key : '全部档案'}
                  </button>
                ))}
              </div>
            )}
          </div>

          {showcase.isLoading ? (
            <div className="sh-archive-notice at-mono" role="status">
              <Database className="w-4 h-4" /> 正在连接后端展品档案服务…
            </div>
          ) : showcase.isError && !showcase.data ? (
            <div className="sh-archive-notice" role="status">
              <div className="flex items-center gap-3">
                <Database className="w-4 h-4 text-[var(--sh-gold)] shrink-0" />
                <span>
                  当前处于离线策展预览模式（本地后端 API 未启动）。上方 6 组 H200 / 本地实训 3DGS 与点云藏品已全部静态就绪并可完整交互。
                </span>
              </div>
              <button type="button" className="sh-text-link shrink-0" onClick={() => void showcase.refetch()}>
                重新连接 API <RotateCcw className="w-3.5 h-3.5" />
              </button>
            </div>
          ) : displayedApiItems.length === 0 ? (
            <div className="sh-archive-notice at-mono">当前类别暂无后端公开发布档案。</div>
          ) : (
            <div className="sh-archive-list">
              {displayedApiItems.map((item) => {
                const mode = previewModeForApi(item)
                return (
                  <article key={item.showcase_id} className="sh-archive-item">
                    <div className="sh-archive-item__icon">
                      <Layers3 className="w-5 h-5" />
                    </div>
                    <div className="sh-archive-item__info">
                      <div className="flex flex-wrap items-center gap-2">
                        <SourceBadge kind={item.source_kind} />
                        <span className="at-mono text-[10.5px] opacity-60">
                          {CATEGORY_LABELS[item.category] ?? item.category}
                        </span>
                        {item.creator_name && (
                          <span className="at-mono text-[10.5px] opacity-65">
                            · 上传者：{item.creator_name}
                          </span>
                        )}
                        {user && item.creator_id === user.user_id && (
                          <span className="rounded-full border border-emerald-500/35 bg-emerald-500/10 px-2 py-0.5 font-mono text-[10px] font-medium text-emerald-700">
                            我的公开档案
                          </span>
                        )}
                      </div>
                      <h3>{item.title}</h3>
                      <p>{item.summary || item.description}</p>
                    </div>
                    <div className="sh-archive-item__actions">
                      {mode && (
                        <button
                          type="button"
                          className="at-btn at-btn--ember"
                          onClick={() => selectApiExhibit(item, mode)}
                        >
                          调入主展台 <ArrowUpRight />
                        </button>
                      )}
                      <button
                        type="button"
                        className="at-btn sh-btn-outline"
                        onClick={() => setApiDetail(item)}
                      >
                        档案详情
                      </button>
                      <button
                        type="button"
                        className="sh-text-link"
                        onClick={() => void cloneToStudio(item)}
                        disabled={cloningId !== null}
                      >
                        {cloningId === item.showcase_id ? '导入中…' : '导入工作台'}
                        <ArrowRight className="w-3.5 h-3.5" />
                      </button>
                      {item.can_delete && (
                        confirmDeleteId === item.showcase_id ? (
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              disabled={deletingId !== null}
                              onClick={() => void deletePublicArchive(item)}
                              className="rounded-full bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-rose-700 disabled:opacity-50 cursor-pointer"
                            >
                              {deletingId === item.showcase_id ? '删除中…' : '确认删除'}
                            </button>
                            <button
                              type="button"
                              disabled={deletingId !== null}
                              onClick={() => setConfirmDeleteId(null)}
                              className="rounded-full border border-slate-300 px-2.5 py-1.5 text-xs text-slate-600 transition hover:bg-slate-100 cursor-pointer"
                            >
                              取消
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(item.showcase_id)}
                            className="inline-flex items-center gap-1 rounded-full border border-rose-300/70 px-3 py-1.5 text-xs font-medium text-rose-700 transition hover:bg-rose-50 cursor-pointer"
                            title={
                              user?.role === 'admin' && item.creator_id !== user.user_id
                                ? '管理员删除该用户上传的公开档案'
                                : '删除自己上传的公开档案'
                            }
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            删除公开档案
                          </button>
                        )
                      )}
                    </div>
                  </article>
                )
              })}
            </div>
          )}

          {/* Closing Museum Portal CTA */}
          <div className="sh-closing">
            <div>
              <span className="at-kicker"><b>CONTINUE EXPLORING</b> 行视棱境 ECOSYSTEM</span>
              <h3 className="at-display text-3xl mt-2">从公开展厅步入<em>科研与创作现场</em></h3>
              <p className="mt-2 text-sm opacity-75 max-w-2xl">
                前往系统平台体验机械臂与平衡小车实时采集、在资产工作台查阅 91 项 H200 量化图表，或进入空间工作台亲手上传您的实拍素材生成专属 3DGS。
              </p>
            </div>
            <div className="sh-closing__actions">
              <Link to="/platform" className="at-btn at-btn--ember at-btn--lg">
                进入系统平台 <ArrowUpRight />
              </Link>
              <Link to="/studio" className="at-btn at-btn--lg sh-btn-outline">
                打开空间工作台 <Shapes />
              </Link>
              <Link to="/models" className="sh-text-link">
                模型与算力中心 <Cpu className="w-4 h-4" />
              </Link>
            </div>
          </div>
        </section>
      </div>

      {/* ══ DRAWER: CURATED ASSET TECHNICAL DOSSIER ══ */}
      <SlideOverDrawer
        open={Boolean(curatedDetail)}
        onClose={() => setCuratedDetail(null)}
        title={curatedDetail ? `${curatedDetail.catalogNo} · ${curatedDetail.shortTitle}` : ''}
      >
        {curatedDetail && (
          <div className="space-y-5 text-sm">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-full bg-amber-500/15 px-3 py-1 font-mono text-xs font-semibold text-amber-700">
                {curatedDetail.badge}
              </span>
              <span className="rounded-full border border-slate-200 px-3 py-1 font-mono text-xs text-slate-600">
                {curatedDetail.computeTag}
              </span>
            </div>

            <div>
              <h4 className="font-semibold text-slate-900 text-base">{curatedDetail.title}</h4>
              <p className="mt-1.5 leading-relaxed text-slate-600">{curatedDetail.curatorialNote}</p>
            </div>

            <dl className="divide-y divide-slate-200 rounded-xl border border-slate-200">
              {[
                ['算法管线', curatedDetail.algorithm],
                ['三维表征', curatedDetail.representation],
                ['高斯数量', curatedDetail.gaussians],
                ['压缩收益', `${curatedDetail.plySize} PLY → ${curatedDetail.sogSize} SOG (${curatedDetail.compressionRatio})`],
                ['留出 PSNR / SSIM', `${curatedDetail.psnr} / ${curatedDetail.ssim}`],
                [curatedDetail.geoLabel, curatedDetail.geoMetric],
                ['视角规模', curatedDetail.viewsLabel],
              ].map(([k, v]) => (
                <div key={k} className="flex flex-wrap justify-between gap-2 px-3.5 py-2.5">
                  <dt className="text-slate-500">{k}</dt>
                  <dd className="font-medium text-slate-900 text-right">{v}</dd>
                </div>
              ))}
            </dl>

            {curatedDetail.h200Key && h200Weights[curatedDetail.h200Key]?.train_cmd && (
              <div className="space-y-2">
                <div className="flex items-center gap-1.5 font-mono text-xs font-semibold text-slate-700">
                  <Terminal className="w-3.5 h-3.5" />
                  H200 实训复现命令（SHA {h200Weights[curatedDetail.h200Key].sha256_short}）
                </div>
                <pre className="max-h-40 overflow-auto rounded-xl bg-slate-950 p-3 font-mono text-[11px] leading-relaxed text-slate-200 whitespace-pre-wrap break-all">
                  {h200Weights[curatedDetail.h200Key].train_cmd}
                </pre>
              </div>
            )}

            <div className="flex flex-wrap gap-3 pt-2">
              <button
                type="button"
                className="inline-flex items-center gap-1.5 rounded-full bg-slate-900 px-5 py-2.5 text-xs font-semibold text-white hover:bg-slate-800 cursor-pointer"
                onClick={() => selectCurated(curatedDetail, 'splat', true)}
              >
                调入主展台 3DGS 漫游 <ArrowUpRight className="w-3.5 h-3.5" />
              </button>
              {curatedDetail.pointCloudUrl && (
                <button
                  type="button"
                  className="inline-flex items-center gap-1.5 rounded-full border border-slate-300 px-5 py-2.5 text-xs font-semibold text-slate-800 hover:bg-slate-100 cursor-pointer"
                  onClick={() => selectCurated(curatedDetail, 'point_cloud', true)}
                >
                  查看真彩点云 <ScanLine className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>
        )}
      </SlideOverDrawer>

      {/* ══ DRAWER: BACKEND ARCHIVE DETAIL ══ */}
      <SlideOverDrawer
        open={Boolean(apiDetail)}
        onClose={() => setApiDetail(null)}
        title={apiDetail?.title ?? ''}
      >
        {apiDetail && (
          <div className="space-y-5 text-sm">
            <SourceBadge kind={apiDetail.source_kind} />
            <p className="leading-relaxed text-slate-700">{apiDetail.description || apiDetail.summary}</p>
            {Object.keys(apiDetail.metrics_summary).length > 0 && (
              <dl className="divide-y divide-slate-200 rounded-xl border border-slate-200">
                {Object.entries(apiDetail.metrics_summary).map(([key, value]) => (
                  <div key={key} className="flex flex-wrap justify-between gap-2 px-3 py-2.5">
                    <dt className="text-slate-600">{METRIC_LABELS[key] ?? key}</dt>
                    <dd className="max-w-full break-words font-medium tabular-nums text-slate-900">
                      {metricValue(value)}
                    </dd>
                  </div>
                ))}
              </dl>
            )}
            <div className="flex flex-wrap gap-3">
              {previewModeForApi(apiDetail) && (
                <button
                  type="button"
                  className="inline-flex items-center gap-1.5 rounded-full border border-slate-300 px-5 py-2.5 text-xs font-semibold text-slate-800 hover:bg-slate-100 cursor-pointer"
                  onClick={() => selectApiExhibit(apiDetail, previewModeForApi(apiDetail)!)}
                >
                  在主展台查看 <ArrowUpRight className="w-3.5 h-3.5" />
                </button>
              )}
              <button
                type="button"
                className="inline-flex items-center gap-1.5 rounded-full bg-slate-900 px-5 py-2.5 text-xs font-semibold text-white hover:bg-slate-800 cursor-pointer"
                onClick={() => void cloneToStudio(apiDetail)}
                disabled={cloningId !== null}
              >
                {cloningId === apiDetail.showcase_id ? '导入中…' : '导入空间工作台'}
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
              {apiDetail.can_delete && (
                <button
                  type="button"
                  disabled={deletingId !== null}
                  onClick={() => void deletePublicArchive(apiDetail)}
                  className="inline-flex items-center gap-1.5 rounded-full border border-rose-300 bg-rose-50 px-5 py-2.5 text-xs font-semibold text-rose-700 hover:bg-rose-100 disabled:opacity-50 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  {deletingId === apiDetail.showcase_id ? '删除中…' : '删除公开档案'}
                </button>
              )}
            </div>
          </div>
        )}
      </SlideOverDrawer>

      {/* ══ MUSEUM FULLSCREEN LIGHTBOX ══ */}
      {lightbox && (
        <div
          className="at-lightbox"
          role="dialog"
          aria-modal="true"
          aria-label="放大检视图版"
          onClick={() => setLightbox(null)}
        >
          <figure className="relative max-w-6xl" onClick={(e) => e.stopPropagation()}>
            <button
              type="button"
              onClick={() => setLightbox(null)}
              aria-label="关闭大图预览"
              className="absolute -top-10 right-0 inline-flex items-center gap-1 rounded-full border border-white/20 bg-black/60 px-3 py-1 text-xs text-white hover:bg-white/20 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" /> 关闭 (ESC)
            </button>
            <img src={lightbox.src} alt={lightbox.caption} />
            <figcaption>{lightbox.caption}</figcaption>
          </figure>
        </div>
      )}
    </div>
  )
}
