import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  ArrowRight,
  ArrowUpRight,
  Box,
  CopyCheck,
  Eye,
  FlaskConical,
  Info,
  Layers,
  Sparkles,
} from 'lucide-react'
import { toast } from 'sonner'
import { ViewerStage } from '../engine3d/ViewerStage'
import { formatApiError, scenesApi } from '../services/api/client'
import type { ShowcaseItem } from '../services/api/client'
import { useCurrentUser, useShowcaseScenes } from '../services/api/hooks'
import { SlideOverDrawer } from '../shared/ui/SlideOverDrawer'
import { SourceBadge } from '../shared/ui/SourceBadge'
import { SplitSliderDiff } from '../shared/ui/SplitSliderDiff'
import type { ViewportMode } from '../stores/useStudioStore'
import { useStudioStore } from '../stores/useStudioStore'

const PIPELINE_STEPS = [
  {
    step: '01',
    title: '双载体 / 多源采集',
    detail: '6-DoF 机械臂、0.18↔0.36 m 仿生蛇形与自采照片 / MP4 抽帧统一接入',
  },
  {
    step: '02',
    title: 'Embodied-NBV 规划',
    detail: '体素占据 + 擦边不确定性场，强制约束 30%–60% SfM 共视安全窗',
  },
  {
    step: '03',
    title: 'DA3 保边净化 Sim3',
    detail: '深度断层剔除与 RANSAC Umeyama 对齐注入 sparse/0，抑制漂浮伪影',
  },
  {
    step: '04',
    title: 'Edge-Aware SOG 交付',
    detail: '24.5 MiB PLY 压缩至 1.89 MiB 同源 SOG，浏览器 2.58 s 首帧漫游',
  },
] as const

function defaultModeForExhibit(item: ShowcaseItem | null): ViewportMode {
  if (!item) return 'sim'
  if (item.preview_sog_url) return 'splat'
  if (item.preview_glb_url) return 'point_cloud'
  return 'sim'
}

export function ShowcasePage() {
  const navigate = useNavigate()
  const { data: user } = useCurrentUser()
  const { data: showcaseResp, isLoading } = useShowcaseScenes()
  const setAuthModalOpen = useStudioStore((s) => s.setAuthModalOpen)
  const setActiveSceneId = useStudioStore((s) => s.setActiveSceneId)
  const simPose = useStudioStore((s) => s.simPose)

  const exhibits = showcaseResp?.data.items ?? []

  const [selectedExhibitId, setSelectedExhibitId] = useState<string | null>(null)
  const [stageModeOverride, setStageModeOverride] = useState<ViewportMode | null>(null)
  const [stageCarrier, setStageCarrier] = useState<'snake' | 'arm'>('snake')
  const [activeCategory, setActiveCategory] = useState<string>('all')
  const [detailItem, setDetailItem] = useState<ShowcaseItem | null>(null)
  const [cloningId, setCloningId] = useState<string | null>(null)

  const featuredExhibit = useMemo(() => {
    if (selectedExhibitId) {
      const match = exhibits.find((e) => e.showcase_id === selectedExhibitId)
      if (match) return match
    }
    return (
      exhibits.find((e) => e.preview_sog_url) ??
      exhibits.find((e) => e.preview_glb_url) ??
      exhibits[0] ??
      null
    )
  }, [exhibits, selectedExhibitId])

  const effectiveMode: ViewportMode = stageModeOverride ?? defaultModeForExhibit(featuredExhibit)

  const categories = useMemo(() => {
    const set = new Set<string>()
    exhibits.forEach((e) => {
      if (e.category) set.add(e.category)
    })
    return ['all', ...Array.from(set)]
  }, [exhibits])

  const filteredExhibits = useMemo(() => {
    if (activeCategory === 'all') return exhibits
    return exhibits.filter((e) => e.category === activeCategory)
  }, [activeCategory, exhibits])

  async function handleCloneToStudio(item: ShowcaseItem) {
    if (!user) {
      setAuthModalOpen(true)
      return
    }
    setCloningId(item.showcase_id)
    try {
      const cloned = await scenesApi.importPublic(item.showcase_id)
      setActiveSceneId(cloned.scene_id)
      toast.success(`已将「${item.title}」克隆至空间工作台`)
      navigate('/studio')
    } catch (err) {
      toast.error(formatApiError(err))
    } finally {
      setCloningId(null)
    }
  }

  function focusOnStage(item: ShowcaseItem) {
    setSelectedExhibitId(item.showcase_id)
    setStageModeOverride(defaultModeForExhibit(item))
    document.getElementById('hero-stage')?.scrollIntoView({ behavior: 'smooth', block: 'center' })
  }

  return (
    <div className="space-y-14 pb-8">
      {/* 1. Editorial Hero + Immersive Dark 3D Stage */}
      <section className="grid gap-8 lg:grid-cols-[0.95fr_1.25fr] lg:items-center">
        <div className="space-y-5">
          <div className="inline-flex items-center gap-2 rounded-full border border-slate-200 bg-white px-3 py-1 font-mono text-[11px] font-medium tracking-wider uppercase text-slate-600">
            <span className="h-1.5 w-1.5 rounded-full bg-teal-600" />
            EmbodiedSplat · Active Spatial Vision
          </div>

          <h1 className="text-3xl font-bold tracking-tight text-slate-950 sm:text-[2.45rem] sm:leading-[1.15]">
            以统一空间智能，驱动双载体主动感知与{' '}
            <span className="text-teal-700">Edge-Aware 3DGS</span> 重建
          </h1>

          <p className="max-w-xl text-sm leading-relaxed text-slate-600">
            打通「双载体运动学仿真采集 → Embodied-NBV 下一最优视角规划 → 保边型 DA3 几何净化 Sim3 注入 → 浏览器同源 SOG 漫游」完整闭环，同时兼容公开数据集、多视角实拍与直接 MP4 抽帧。
          </p>

          <div className="flex flex-wrap items-center gap-3 pt-1">
            <button
              type="button"
              onClick={() => (user ? navigate('/studio') : setAuthModalOpen(true))}
              className="inline-flex items-center gap-2 rounded-xl bg-slate-900 px-5 py-2.5 text-sm font-medium text-white transition hover:bg-teal-800"
            >
              <Box className="h-4 w-4" />
              {user ? '进入空间工作台' : '登录 / 进入工作台'}
              <ArrowRight className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => navigate('/benchmarks')}
              className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-800 transition hover:bg-slate-100"
            >
              <FlaskConical className="h-4 w-4 text-teal-700" />
              探索学术评测台
            </button>
          </div>
        </div>

        {/* Immersive 3D Stage Island */}
        <div
          id="hero-stage"
          className="relative h-[380px] overflow-hidden rounded-2xl border border-slate-800 bg-[#0b1017] shadow-lg sm:h-[430px]"
        >
          <ViewerStage
            mode={effectiveMode}
            carrier={stageCarrier}
            simPose={simPose}
            pointCloudUrl={featuredExhibit?.preview_glb_url}
            splatUrls={featuredExhibit?.preview_sog_url ? [featuredExhibit.preview_sog_url] : []}
          />

          {/* Top-Left Stage HUD */}
          <div className="pointer-events-none absolute top-3 left-3 z-10 flex max-w-[60%] flex-col gap-1.5">
            <div className="pointer-events-auto inline-flex items-center gap-2 rounded-lg border border-white/15 bg-slate-950/75 px-3 py-1.5 backdrop-blur-md">
              <span className="h-2 w-2 rounded-full bg-teal-400" />
              <span className="truncate text-xs font-medium text-white">
                {featuredExhibit ? featuredExhibit.title : '双载体主动感知三维预演舞台'}
              </span>
            </div>
            {featuredExhibit ? (
              <div className="pointer-events-auto self-start">
                <SourceBadge kind={featuredExhibit.source_kind} variant="dark" />
              </div>
            ) : null}
          </div>

          {/* Top-Right Stage Mode Switcher */}
          <div className="absolute top-3 right-3 z-10 flex items-center gap-1 rounded-lg border border-white/15 bg-slate-950/75 p-1 text-[11px] font-medium text-slate-300 backdrop-blur-md">
            {featuredExhibit?.preview_sog_url ? (
              <button
                type="button"
                onClick={() => setStageModeOverride('splat')}
                className={`rounded-md px-2.5 py-1 transition ${
                  effectiveMode === 'splat' ? 'bg-teal-600 text-white' : 'hover:text-white'
                }`}
              >
                3DGS
              </button>
            ) : null}
            {featuredExhibit?.preview_glb_url ? (
              <button
                type="button"
                onClick={() => setStageModeOverride('point_cloud')}
                className={`rounded-md px-2.5 py-1 transition ${
                  effectiveMode === 'point_cloud' ? 'bg-teal-600 text-white' : 'hover:text-white'
                }`}
              >
                点云
              </button>
            ) : null}
            <button
              type="button"
              onClick={() => setStageModeOverride('sim')}
              className={`rounded-md px-2.5 py-1 transition ${
                effectiveMode === 'sim' ? 'bg-teal-600 text-white' : 'hover:text-white'
              }`}
            >
              具身仿真
            </button>
          </div>

          {/* Bottom-Left Carrier Quick Toggle when in sim mode */}
          {effectiveMode === 'sim' ? (
            <div className="absolute bottom-3 left-3 z-10 flex items-center gap-1.5 rounded-lg border border-white/15 bg-slate-950/75 p-1 text-[11px] backdrop-blur-md">
              <button
                type="button"
                onClick={() => setStageCarrier('snake')}
                className={`rounded-md px-2.5 py-1 transition ${
                  stageCarrier === 'snake'
                    ? 'bg-white text-slate-900 font-medium'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                仿生蛇形
              </button>
              <button
                type="button"
                onClick={() => setStageCarrier('arm')}
                className={`rounded-md px-2.5 py-1 transition ${
                  stageCarrier === 'arm'
                    ? 'bg-white text-slate-900 font-medium'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                6-DoF 机械臂
              </button>
            </div>
          ) : null}

          <div className="pointer-events-none absolute right-3 bottom-3 z-10 hidden rounded-md border border-white/10 bg-slate-950/65 px-2.5 py-1 font-mono text-[10px] text-slate-300 backdrop-blur-xs sm:block">
            左键拖拽旋转 · 滚轮缩放
          </div>
        </div>
      </section>

      {/* Hairline Editorial Metric Anchor Strip */}
      <section className="grid grid-cols-2 divide-y divide-slate-200 border-y border-slate-200 lg:grid-cols-4 lg:divide-x lg:divide-y-0">
        <div className="px-4 py-5 first:pl-1">
          <div className="font-mono text-[11px] uppercase tracking-wider text-slate-500">
            H200 Round 1 Matrix
          </div>
          <div className="mt-1.5 font-mono text-2xl font-bold tracking-tight text-slate-950 tabular-nums">
            91 / 91
          </div>
          <p className="mt-1 text-xs text-slate-600">10 个 MuSHRoom 真实房 + 2 个双高度仿真</p>
        </div>

        <div className="px-4 py-5">
          <div className="font-mono text-[11px] uppercase tracking-wider text-slate-500">
            Dual-Height Synergy
          </div>
          <div className="mt-1.5 font-mono text-2xl font-bold tracking-tight text-teal-700 tabular-nums">
            +6.29 dB
          </div>
          <p className="mt-1 text-xs text-slate-600">同 16 帧交替低姿/抬头，深度 MAE 骤降 -79%</p>
        </div>

        <div className="px-4 py-5">
          <div className="font-mono text-[11px] uppercase tracking-wider text-slate-500">
            Web SOG Delivery
          </div>
          <div className="mt-1.5 font-mono text-2xl font-bold tracking-tight text-slate-950 tabular-nums">
            1.89 MiB
          </div>
          <p className="mt-1 text-xs text-slate-600">24.55 MiB PLY 压缩交付，浏览器 2.58 s 首帧</p>
        </div>

        <div className="px-4 py-5 last:pr-1">
          <div className="font-mono text-[11px] uppercase tracking-wider text-slate-500">
            SfM Safe Window
          </div>
          <div className="mt-1.5 font-mono text-2xl font-bold tracking-tight text-slate-950 tabular-nums">
            30%–60%
          </div>
          <p className="mt-1 text-xs text-slate-600">Embodied-NBV 共视门控，杜绝稀疏补拍断链</p>
        </div>
      </section>

      {/* 2. Dual-Carrier Unified Spatial Narrative (Skild AI inspired) */}
      <section className="space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="max-w-2xl space-y-1.5">
            <div className="font-mono text-[11px] font-semibold tracking-widest uppercase text-teal-700">
              One Embodied Vision Brain · Two Kinematic Vessels
            </div>
            <h2 className="text-2xl font-bold tracking-tight text-slate-950">
              双载体具身协同：一套主动规划引擎，互补覆盖空间盲区
            </h2>
          </div>
          <span className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 font-mono text-[11px] text-slate-600">
            Pure-Vision NBV · No Grasping Physics
          </span>
        </div>

        <div className="grid gap-5 md:grid-cols-2">
          {/* Carrier 1: 6-DoF Arm */}
          <article className="group flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-6 transition hover:border-slate-300">
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <span className="font-mono text-xs font-semibold text-indigo-700">
                  CARRIER 01 · 6-DOF EYE-IN-HAND ARM
                </span>
                <SourceBadge kind="sim_arm" />
              </div>

              <div className="overflow-hidden rounded-xl border border-slate-200 bg-[#0b1017] p-4">
                <svg viewBox="0 0 360 110" className="h-24 w-full" aria-hidden="true">
                  <line x1="20" y1="95" x2="340" y2="95" stroke="#334155" strokeWidth="1" />
                  <rect x="246" y="58" width="44" height="37" rx="3" fill="#1e293b" stroke="#475569" />
                  <path
                    d="M72 95 L72 68 L128 32 L182 46"
                    fill="none"
                    stroke="#818cf8"
                    strokeWidth="4"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                  <circle cx="72" cy="68" r="4" fill="#e0e7ff" />
                  <circle cx="128" cy="32" r="4" fill="#e0e7ff" />
                  <circle cx="182" cy="46" r="5" fill="#2dd4bf" />
                  <polygon points="187,46 250,36 250,74" fill="rgba(45,212,191,0.14)" stroke="#2dd4bf" strokeDasharray="3 3" />
                  <text x="20" y="22" fill="#94a3b8" fontSize="10" fontFamily="monospace">
                    low / mid / overhead IK · solve_6dof_arm_ik()
                  </text>
                </svg>
              </div>

              <div>
                <h3 className="text-lg font-semibold text-slate-900">六轴眼在手机械臂</h3>
                <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
                  围绕工作台构建 <code className="rounded bg-slate-100 px-1 py-0.5 font-mono text-[11px]">low / mid / overhead</code> 多仰角半球视场，结合加权关节运动代价实现高俯仰角绕飞与顶部/背面遮挡清理。
                </p>
              </div>
            </div>

            <div className="mt-5 flex items-center justify-between border-t border-slate-100 pt-3 font-mono text-[11px] text-slate-500">
              <span>URDF / GLTF 载体可扩展</span>
              <span className="text-indigo-700">高精度局部补拍</span>
            </div>
          </article>

          {/* Carrier 2: Bionic Snake */}
          <article className="group flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-6 transition hover:border-slate-300">
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <span className="font-mono text-xs font-semibold text-teal-700">
                  CARRIER 02 · DUAL-HEIGHT BIONIC SNAKE
                </span>
                <SourceBadge kind="sim_snake" />
              </div>

              <div className="overflow-hidden rounded-xl border border-slate-200 bg-[#0b1017] p-4">
                <svg viewBox="0 0 360 110" className="h-24 w-full" aria-hidden="true">
                  <line x1="20" y1="95" x2="340" y2="95" stroke="#334155" strokeWidth="1" />
                  <rect x="246" y="58" width="44" height="37" rx="3" fill="#1e293b" stroke="#475569" />
                  <path
                    d="M52 90 Q86 84 114 90 Q142 94 166 78 L184 42"
                    fill="none"
                    stroke="#2dd4bf"
                    strokeWidth="4"
                    strokeLinecap="round"
                  />
                  <circle cx="184" cy="42" r="5" fill="#f8fafc" />
                  <line x1="168" y1="90" x2="168" y2="42" stroke="#64748b" strokeDasharray="2 2" />
                  <polygon points="189,42 250,34 250,76" fill="rgba(45,212,191,0.16)" stroke="#2dd4bf" strokeDasharray="3 3" />
                  <text x="20" y="22" fill="#94a3b8" fontSize="10" fontFamily="monospace">
                    0.18 m 低姿穿行 ↔ 0.36 m 原地抬头 (+6.29 dB)
                  </text>
                </svg>
              </div>

              <div>
                <h3 className="text-lg font-semibold text-slate-900">双高度仿生蛇形载体</h3>
                <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
                  在 <code className="rounded bg-slate-100 px-1 py-0.5 font-mono text-[11px]">0.18 m</code> 贴地穿行与 <code className="rounded bg-slate-100 px-1 py-0.5 font-mono text-[11px]">0.36 m</code> 原地抬头间动态切换，以极低运动代价注入垂直视差，消除纯低姿俯仰畸变。
                </p>
              </div>
            </div>

            <div className="mt-5 flex items-center justify-between border-t border-slate-100 pt-3 font-mono text-[11px] text-slate-500">
              <span>狭窄空间 / 低矮穿行</span>
              <span className="text-teal-700">垂直视差超加性增益</span>
            </div>
          </article>
        </div>

        {/* Unified 4-Step Pipeline Convergence Strip */}
        <div className="grid gap-3 rounded-2xl border border-slate-200 bg-white p-4 sm:grid-cols-2 lg:grid-cols-4">
          {PIPELINE_STEPS.map((s) => (
            <div key={s.step} className="rounded-xl bg-slate-50/70 p-3.5">
              <div className="font-mono text-[11px] font-bold text-teal-700">STEP {s.step}</div>
              <div className="mt-1 text-sm font-semibold text-slate-900">{s.title}</div>
              <p className="mt-1 text-xs leading-relaxed text-slate-600">{s.detail}</p>
            </div>
          ))}
        </div>
      </section>

      {/* 3. Interactive Evidence Teaser (Depth Anything 3 inspired) */}
      <section className="grid gap-8 rounded-2xl border border-slate-200 bg-white p-6 lg:grid-cols-[0.82fr_1.18fr] lg:items-center lg:p-8">
        <div className="space-y-4">
          <div className="font-mono text-[11px] font-semibold tracking-widest uppercase text-teal-700">
            Quantitative Evidence · H200 Benchmark
          </div>
          <h2 className="text-2xl font-bold tracking-tight text-slate-950">
            视角策略与保边几何的杠杆率，是单纯换算法的 2.9×
          </h2>
          <p className="text-xs leading-relaxed text-slate-600">
            在 MuSHRoom 10 房与双高度仿真布景共计 91 项独立实验上，仅通过 Embodied-NBV 分散采样与双高度交替，即可在同 16 帧预算下实现{' '}
            <strong className="font-semibold text-slate-900">+6.29 dB PSNR</strong> 与{' '}
            <strong className="font-semibold text-slate-900">-79% 深度 MAE</strong> 改善；结合 DA3 保边净化 Sim3 注入，显著消除弱纹理拉丝与背面漂浮伪影。
          </p>
          <div className="pt-1">
            <button
              type="button"
              onClick={() => navigate('/benchmarks')}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-900 transition hover:bg-slate-900 hover:text-white"
            >
              进入完整学术评测实验室
              <ArrowUpRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        <SplitSliderDiff
          title="sim_corner 留出视角对照（同 16 帧预算）"
          leftLabel="Baseline · 全低姿 (low16)"
          rightLabel="Ours · 双高度 Embodied-NBV + Edge-Aware"
        />
      </section>

      {/* 4. Curated Exhibit Gallery (Polycam inspired, distilled cards) */}
      <section className="space-y-5">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <div className="font-mono text-[11px] font-semibold tracking-widest uppercase text-teal-700">
              Curated Spatial Gallery
            </div>
            <h2 className="mt-1 text-2xl font-bold tracking-tight text-slate-950">
              多元空间三维展厅
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              点击任意展品即可载入首屏 3D 主舞台交互漫游，或登录一键克隆至工作台继续补拍重跑
            </p>
          </div>

          {categories.length > 1 ? (
            <div className="flex flex-wrap gap-1.5">
              {categories.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setActiveCategory(cat)}
                  className={`rounded-lg border px-3 py-1 text-xs font-medium transition ${
                    activeCategory === cat
                      ? 'border-slate-900 bg-slate-900 text-white'
                      : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  {cat === 'all' ? '全部空间' : cat}
                </button>
              ))}
            </div>
          ) : null}
        </div>

        {isLoading ? (
          <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
            {[1, 2, 3].map((n) => (
              <div
                key={n}
                className="h-72 animate-pulse rounded-2xl border border-slate-200 bg-white p-4"
              />
            ))}
          </div>
        ) : filteredExhibits.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-12 text-center text-sm text-slate-500">
            暂未发布公开展示场景；管理员可在工作台将任意完成场景发布至此。
          </div>
        ) : (
          <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
            {filteredExhibits.map((item) => {
              const isStageActive = featuredExhibit?.showcase_id === item.showcase_id
              return (
                <article
                  key={item.showcase_id}
                  className={`group flex flex-col justify-between overflow-hidden rounded-2xl border bg-white transition ${
                    isStageActive
                      ? 'border-teal-600 ring-1 ring-teal-600/30'
                      : 'border-slate-200 hover:border-slate-300'
                  }`}
                >
                  {/* 16:10 Dark Studio Thumbnail Header */}
                  <div className="viewport-grid-bg relative aspect-[16/10] overflow-hidden border-b border-slate-800 p-3.5">
                    <div className="flex items-start justify-between gap-2">
                      <SourceBadge kind={item.source_kind} variant="dark" />
                      <div className="flex items-center gap-1 font-mono text-[10px]">
                        {item.preview_sog_url ? (
                          <span className="rounded border border-teal-400/30 bg-teal-950/80 px-1.5 py-0.5 text-teal-200">
                            SOG
                          </span>
                        ) : null}
                        {item.preview_glb_url ? (
                          <span className="rounded border border-sky-400/30 bg-sky-950/80 px-1.5 py-0.5 text-sky-200">
                            GLB
                          </span>
                        ) : null}
                        {!item.preview_sog_url && !item.preview_glb_url ? (
                          <span className="rounded border border-slate-600/60 bg-slate-900/80 px-1.5 py-0.5 text-slate-300">
                            SIM
                          </span>
                        ) : null}
                      </div>
                    </div>

                    <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                      <div className="flex h-14 w-14 items-center justify-center rounded-2xl border border-white/10 bg-slate-900/60 text-teal-300/80 transition group-hover:scale-105 group-hover:border-teal-400/40 group-hover:text-teal-300">
                        <Layers className="h-6 w-6" />
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => focusOnStage(item)}
                      className="absolute right-3 bottom-3 inline-flex items-center gap-1 rounded-lg border border-white/15 bg-slate-950/80 px-2.5 py-1 text-[11px] font-medium text-white opacity-90 backdrop-blur-xs transition hover:bg-teal-700"
                    >
                      <Eye className="h-3 w-3" />
                      {isStageActive ? '主舞台展示中' : '载入主舞台'}
                    </button>
                  </div>

                  {/* Distilled Card Body */}
                  <div className="flex flex-1 flex-col justify-between p-5">
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <h3 className="truncate text-base font-semibold text-slate-900">
                          {item.title}
                        </h3>
                        <span className="font-mono text-[11px] text-slate-400 tabular-nums">
                          #{item.sort_order}
                        </span>
                      </div>
                      <p className="mt-1.5 line-clamp-2 text-xs leading-relaxed text-slate-600">
                        {item.summary || item.description}
                      </p>
                    </div>

                    <div className="mt-4 flex items-center gap-2 border-t border-slate-100 pt-3">
                      <button
                        type="button"
                        onClick={() => setDetailItem(item)}
                        className="inline-flex items-center justify-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-100"
                      >
                        <Info className="h-3.5 w-3.5" />
                        详情指标
                      </button>
                      <button
                        type="button"
                        disabled={cloningId === item.showcase_id}
                        onClick={() => void handleCloneToStudio(item)}
                        className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white transition hover:bg-teal-800 disabled:opacity-50"
                      >
                        <CopyCheck className="h-3.5 w-3.5" />
                        {cloningId === item.showcase_id ? '克隆中…' : '导入工作台'}
                      </button>
                    </div>
                  </div>
                </article>
              )
            })}
          </div>
        )}
      </section>

      {/* Exhibit Detail Drawer */}
      <SlideOverDrawer
        open={Boolean(detailItem)}
        onClose={() => setDetailItem(null)}
        title={detailItem?.title ?? ''}
        subtitle={detailItem ? `${detailItem.showcase_id} · ${detailItem.category}` : undefined}
      >
        {detailItem ? (
          <div className="space-y-5 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <SourceBadge kind={detailItem.source_kind} />
              {detailItem.preview_sog_url ? (
                <span className="rounded-full border border-teal-200 bg-teal-50 px-2.5 py-0.5 font-mono text-[11px] text-teal-800">
                  含 SOG 3DGS 资产
                </span>
              ) : null}
              {detailItem.preview_glb_url ? (
                <span className="rounded-full border border-sky-200 bg-sky-50 px-2.5 py-0.5 font-mono text-[11px] text-sky-800">
                  含 GLB 点云资产
                </span>
              ) : null}
            </div>

            <div className="space-y-1.5">
              <h3 className="font-semibold text-slate-900">场景描述</h3>
              <p className="leading-relaxed text-slate-600">
                {detailItem.description || detailItem.summary || '暂无详细说明'}
              </p>
            </div>

            <div className="space-y-2">
              <h3 className="font-semibold text-slate-900">定量与资产摘要</h3>
              {Object.keys(detailItem.metrics_summary).length === 0 ? (
                <p className="rounded-xl border border-dashed border-slate-200 p-4 text-slate-400">
                  该公开样例暂未附带结构化指标摘要
                </p>
              ) : (
                <div className="divide-y divide-slate-100 rounded-xl border border-slate-200">
                  {Object.entries(detailItem.metrics_summary).map(([k, v]) => (
                    <div key={k} className="flex items-center justify-between px-3.5 py-2.5">
                      <span className="font-mono text-slate-500">{k}</span>
                      <span className="font-mono font-semibold text-slate-900 tabular-nums">
                        {String(v)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="flex items-center gap-2 border-t border-slate-100 pt-4">
              <button
                type="button"
                onClick={() => {
                  focusOnStage(detailItem)
                  setDetailItem(null)
                }}
                className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 py-2 font-medium text-slate-800 hover:bg-slate-50"
              >
                <Sparkles className="h-3.5 w-3.5 text-teal-700" />
                载入首屏 3D 主舞台
              </button>
              <button
                type="button"
                disabled={cloningId === detailItem.showcase_id}
                onClick={() => void handleCloneToStudio(detailItem)}
                className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-teal-700 px-4 py-2 font-medium text-white hover:bg-teal-800 disabled:opacity-50"
              >
                <CopyCheck className="h-3.5 w-3.5" />
                克隆至工作台
              </button>
            </div>
          </div>
        ) : null}
      </SlideOverDrawer>
    </div>
  )
}
