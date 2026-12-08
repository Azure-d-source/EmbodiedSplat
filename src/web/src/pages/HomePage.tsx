import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  ArrowUpRight,
  ChevronLeft,
  ChevronRight,
  Cpu,
  FlaskConical,
  Layers,
  Lock,
  Pause,
} from 'lucide-react'
import { R7_POINT_CLOUD_URL } from '../features/showcase/media'
import { HomeLiveTheater } from '../features/home/HomeLiveTheater'
import { HomeSeDgsMechanism } from '../features/home/HomeSeDgsMechanism'
import { HomeDynamicRibbons } from '../features/home/HomeDynamicRibbons'
import { ParticleField } from '../engine3d/ParticleField'
import { RobotArmScene } from '../engine3d/RobotArmScene'
import { RoverScene } from '../engine3d/RoverScene'
import { Reveal } from '../atelier/AtelierLayout'
import { useHealthReady } from '../services/api/hooks'
import { useStudioStore, type HomeTheme } from '../stores/useStudioStore'

type SimCarrierTab = 'rover' | 'arm'

const BACKDROPS: { id: HomeTheme; label: string; color: string }[] = [
  { id: 'mist', label: '淡蓝雾透', color: 'linear-gradient(135deg, #f3f9ff, #b4d4f7)' },
  { id: 'glacier', label: '晴空冰雾', color: 'linear-gradient(135deg, #ecfbff, #9adbf0)' },
  { id: 'observatory', label: '曜夜普鲁士蓝', color: 'linear-gradient(135deg, #1b3668, #060b18)' },
]

const DL3DV_CLOUD_URL = '/showcase-media/dl3dv/points.glb'

const HERO_MODES = [
  {
    idx: '01',
    short: '证据门控',
    en: 'SE-DGS v1.5 · Signed-Evidence Tri-State Routing',
    line1: '有符号证据',
    line2: '三态稳健重构',
    desc: '冻结 DA3-BASE 上游先验，以 B1 SE-Gate 三态路由（证实 / 序数 / 冲突硬否决）与 DMOS 双粒度损失抑制反光与遮挡伪影。',
    microBadge: 'LIVE SCAN · SE-GATE',
    microTitle: '反光与透明冲突硬否决实景',
    microSub: 'sim_corner 8v +1.45 dB · 2B 反证 -1.98 dB',
    scrollTarget: 'se-dgs-model',
  },
  {
    idx: '02',
    short: '实拍凝形',
    en: 'Local Studio · Real Video to PlayCanvas SOG',
    line1: '实拍环采直出',
    line2: '端云闭环重建',
    desc: '支持上传多图或 MP4 抽帧并冻结不可变批次，调用本机 NVIDIA RTX 4060 或云端算力实跑输出点云、SOG 与三态诊断图。',
    microBadge: 'REAL MP4 · 26 帧环拍',
    microTitle: '真实手持环拍原片 → 441 KB SOG',
    microSub: 'capture.mp4 自动循环 · 点击直达 3D 剧场',
    scrollTarget: 'live-theater',
  },
  {
    idx: '03',
    short: '主动补盲',
    en: 'Active Vision · Embodied-NBV Planning',
    line1: '受限机位规划',
    line2: '主动补盲视界',
    desc: '联合体素盲区增益、30%–60% SfM 共视安全窗与载体运动学约束，优先补拍背面遮挡区，显著提升稀疏视角几何完整度。',
    microBadge: 'LIVE WIPE · 9v → 24v',
    microTitle: 'R7 背面盲区补拍前后动态对照',
    microSub: '13.24 dB → 30.43 dB (+17.19 dB)',
    scrollTarget: 'se-dgs-model',
  },
] as const

export function HomePage() {
  const scrollRef = useRef(0)
  const [phase, setPhase] = useState(0)
  const [autoPlay, setAutoPlay] = useState(true)
  const backdrop = useStudioStore((s) => s.homeTheme)
  const setBackdrop = useStudioStore((s) => s.setHomeTheme)
  const isMist = backdrop !== 'observatory'
  const [simCarrier, setSimCarrier] = useState<SimCarrierTab>('rover')

  const { data: health, isError: healthErr } = useHealthReady()

  // Auto-cycle 3 WebGL particle formations every 7s unless locked by user
  useEffect(() => {
    if (!autoPlay) return
    const timer = window.setInterval(() => {
      setPhase((p) => (p + 1) % HERO_MODES.length)
    }, 7000)
    return () => window.clearInterval(timer)
  }, [autoPlay, phase])

  // Keyboard shortcuts 1 / 2 / 3 to morph particle formations directly
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return
      if (e.key === '1' || e.key === '2' || e.key === '3') {
        setPhase(Number(e.key) - 1)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  useEffect(() => {
    const onScroll = () => {
      const h = window.innerHeight || 1
      scrollRef.current = Math.min(Math.max(window.scrollY / (h * 0.9), 0), 1)
    }
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])

  const currentHero = HERO_MODES[phase] ?? HERO_MODES[0]
  const stepPhase = (delta: number) => {
    setPhase((p) => (p + delta + HERO_MODES.length) % HERO_MODES.length)
  }

  return (
    <div>
      {/* ══ SCREEN 1: HERO — Full-bleed 56K Particle Field + Dynamic Micro-Preview Console ══ */}
      <section className="home-hero" data-backdrop={backdrop} data-phase={phase}>
        <div className="home-hero__aura" aria-hidden="true" />
        <div className="home-hero__meridian" aria-hidden="true">
          <svg viewBox="0 0 1440 900" preserveAspectRatio="xMidYMid slice">
            <circle cx="720" cy="410" r="320" fill="none" stroke="currentColor" strokeOpacity="0.14" strokeDasharray="3 7" />
            <circle cx="720" cy="410" r="490" fill="none" stroke="currentColor" strokeOpacity="0.09" />
            <line x1="0" y1="410" x2="1440" y2="410" stroke="currentColor" strokeOpacity="0.07" />
            <line x1="720" y1="0" x2="720" y2="900" stroke="currentColor" strokeOpacity="0.07" />
          </svg>
        </div>

        {/* 56,000-particle interactive WebGL stage (real DL3DV point cloud) */}
        <ParticleField cloudUrl={DL3DV_CLOUD_URL} phase={phase} scrollRef={scrollRef} lightMode={isMist} />
        <div className="home-hero__vignette" aria-hidden="true" />

        {/* Minimal Top Corner HUD */}
        <div className="hero-hud">
          <div className="hero-hud__tl">
            <span className="hero-pill">
              <span className="hero-pill__dot" />
              <strong>行视棱境</strong>
              <span className="hero-pill__sep" />
              <span>EmbodiedSplat · SE-DGS v1.5</span>
            </span>
          </div>

          <div className="hero-hud__tr">
            <div className="hero-swatches" role="group" aria-label="切换首页幕布色调">
              <span className="hero-swatches__lbl">幕布</span>
              {BACKDROPS.map((b) => (
                <button
                  key={b.id}
                  type="button"
                  title={b.label}
                  aria-label={`切换背景幕布：${b.label}`}
                  className={`hero-swatch ${backdrop === b.id ? 'on' : ''}`}
                  style={{ background: b.color }}
                  onClick={() => setBackdrop(b.id)}
                />
              ))}
            </div>
          </div>
        </div>

        {/* Left-Upper Borderless Editorial Headline + Primary Pill CTAs (Releases Center Sculpture) */}
        <div className="hero-editorial" key={phase}>
          <div className="hero-editorial__kicker">{currentHero.en}</div>
          <h1 className="hero-editorial__title">
            <span>{currentHero.line1}</span>
            <span className="accent">{currentHero.line2}</span>
          </h1>
          <p className="hero-editorial__desc">{currentHero.desc}</p>
          <div className="hero-editorial__ctas">
            <Link to="/studio" className="hero-cta-primary">
              <span>开始现场演示</span>
              <ArrowUpRight className="h-4 w-4" />
            </Link>
            <Link to="/showcase" className="hero-cta-secondary">
              <span>浏览三维成果</span>
              <ArrowUpRight className="h-3.5 w-3.5 opacity-80" />
            </Link>
          </div>
        </div>

        {/* Right Floating Optical Viewfinder Monitor (Compact 16:9 Live Preview) */}
        <div className="hero-monitor">
          <div className="hero-monitor__head">
            <span>OPTICAL FEED · {currentHero.idx} / 03</span>
            <div className="hero-console__ctrl">
              <button
                type="button"
                className="hero-iconbtn"
                onClick={() => setAutoPlay((a) => !a)}
                title={autoPlay ? '点击锁定当前粒子形态' : '点击恢复自动轮播'}
              >
                {autoPlay ? <Pause /> : <Lock />}
                <span>{autoPlay ? '轮播' : '锁定'}</span>
              </button>
              <button
                type="button"
                className="hero-iconbtn is-sq"
                aria-label="上一粒子形态"
                onClick={() => stepPhase(-1)}
              >
                <ChevronLeft />
              </button>
              <button
                type="button"
                className="hero-iconbtn is-sq"
                aria-label="下一粒子形态"
                onClick={() => stepPhase(1)}
              >
                <ChevronRight />
              </button>
            </div>
          </div>

          <button
            type="button"
            className="hero-monitor__screen"
            onClick={() =>
              document.getElementById(currentHero.scrollTarget)?.scrollIntoView({ behavior: 'smooth' })
            }
            title="点击直达下方对应实证与三维交互剧场"
          >
            <span className="hero-monitor__corner tl" aria-hidden="true" />
            <span className="hero-monitor__corner tr" aria-hidden="true" />
            <span className="hero-monitor__corner bl" aria-hidden="true" />
            <span className="hero-monitor__corner br" aria-hidden="true" />

            {phase === 0 && (
              <>
                <img
                  src="/lab-data/se-dgs/se_gate_selfcap_speaker.png"
                  alt="SE-Gate 三态证据过滤实景"
                  className="hero-micro__media"
                />
                <span className="hero-micro__scan" aria-hidden="true" />
              </>
            )}
            {phase === 1 && (
              <video
                src="/self-capture/capture.mp4"
                autoPlay
                loop
                muted
                playsInline
                className="hero-micro__media"
              />
            )}
            {phase === 2 && (
              <>
                <img
                  src="/showcase-media/r7/comparison-orbit.webp"
                  alt="R7 24 视点主动环拍"
                  className="hero-micro__media"
                />
                <div className="hero-micro__wipe" aria-hidden="true">
                  <img
                    src="/showcase-media/r7/comparison-front.webp"
                    alt=""
                    className="hero-micro__media"
                  />
                </div>
                <span className="hero-micro__wipe-line" aria-hidden="true" />
              </>
            )}

            <div className="hero-micro__overlay">
              <div className="hero-micro__top">
                <span className="hero-micro__pill">
                  <span className="hero-micro__dot" />
                  {currentHero.microBadge}
                </span>
                <span>直达 ↓</span>
              </div>
              <div className="hero-micro__bot">
                <div>
                  <div className="hero-micro__title">{currentHero.microTitle}</div>
                  <div className="hero-micro__sub">{currentHero.microSub}</div>
                </div>
                <ArrowUpRight className="h-4 w-4 shrink-0 text-sky-300" />
              </div>
            </div>
          </button>
        </div>

        {/* Bottom Centered Floating Spatial Dock (3-State Switcher + Live Health Probe) */}
        <div className="hero-dock">
          <div className="hero-dock__tabs" role="tablist" aria-label="切换粒子与动态微景窗">
            {HERO_MODES.map((sc, i) => (
              <button
                key={sc.idx}
                type="button"
                role="tab"
                aria-selected={phase === i}
                className={`hero-dock__tab ${phase === i ? 'on' : ''} ${!autoPlay ? 'is-locked' : ''}`}
                onClick={() => setPhase(i)}
              >
                <span className="hero-dock__tab-idx">{sc.idx}</span>
                <span>{sc.short}</span>
                {phase === i && (
                  <span className="hero-dock__prog">
                    <i key={`${phase}-${autoPlay}`} />
                  </span>
                )}
              </button>
            ))}
          </div>

          <span className="hero-dock__sep" aria-hidden="true" />

          <span className="hero-dock__status" title="后端实时就绪状态 (/api/v1/health/ready)">
            <span
              className={`h-1.5 w-1.5 rounded-full ${
                healthErr ? 'bg-slate-400' : 'bg-emerald-500 shadow-[0_0_8px_#10b981]'
              }`}
            />
            {healthErr
              ? '静态展陈'
              : `${health?.profile ?? 'local-demo'} · ${health?.checks.engines_registered ?? 0} 引擎`}
          </span>

          <button
            type="button"
            className="hero-dock__scroll"
            onClick={() => document.getElementById('live-theater')?.scrollIntoView({ behavior: 'smooth' })}
          >
            实拍剧场 ↓
          </button>
        </div>
      </section>

      {/* ══ RIBBON BRIDGE 01: Luminous Dual-Track Reverse Marquee (Hero ↔ Live Theater) ══ */}
      <div className="pt-4">
        <HomeDynamicRibbons variant="hero-bridge" />
      </div>

      {/* ══ SCREEN 2: REAL INPUT → LIVE 3DGS THEATER ══ */}
      <section id="live-theater" className="home-section pt-10">
        <Reveal>
          <span className="at-kicker"><b>01</b> REAL INPUT → LIVE 3DGS THEATER · 真实影像到三维直出</span>
          <h2 className="at-display mt-4" style={{ fontSize: 'clamp(28px, 3.8vw, 48px)' }}>
            从<em>真实环拍视频</em>到浏览器实时旋转漫游
          </h2>
          <p className="at-lede mt-3">
            左侧循环播放团队真实手持采集原片（capture.mp4 及抽帧序列），右侧可按需原地激活 PlayCanvas SuperSplat 实时渲染对应 .sog 三维高斯场。
          </p>
        </Reveal>

        <Reveal delay={0.06} className="mt-8">
          <HomeLiveTheater />
        </Reveal>
      </section>

      {/* ══ RIBBON BRIDGE 02: Algorithm Pipeline & Multi-Scene Training Assets Filmstrip ══ */}
      <div className="py-2">
        <HomeDynamicRibbons variant="model-bridge" />
      </div>

      {/* ══ SCREEN 3: SE-DGS v1.5 CORE VISUAL MODEL INNOVATION & EMPIRICAL PROOF ══ */}
      <section id="se-dgs-model" className="home-section pt-8">
        <Reveal>
          <span className="at-kicker"><b>02</b> CORE VISUAL MODEL · SE-DGS v1.5 模型创新与消融证伪</span>
          <h2 className="at-display mt-4" style={{ fontSize: 'clamp(28px, 3.8vw, 48px)' }}>
            解耦单目深度先验：<em>三态门控、双粒度监督与补盲对比</em>
          </h2>
          <p className="at-lede mt-3">
            以视觉重建模型本身为核心：依次检视 B1 SE-Gate 三态路由、B2+C DMOS 消融与证伪结论，以及多场景动态滑杆对比。
          </p>
        </Reveal>

        <Reveal delay={0.06} className="mt-8">
          <HomeSeDgsMechanism />
        </Reveal>
      </section>

      {/* ══ SCREEN 4: LIGHT-FIELD SYSTEM ARCHITECTURE & VIEWPOINT COVERAGE BENTO ══ */}
      <section className="mx-auto max-w-[1340px] px-6 pb-16 pt-4">
        <Reveal>
          <div className="overflow-hidden rounded-[28px] border border-[#1d56b8]/15 bg-white/72 p-6 text-[#0f1f38] shadow-[0_28px_72px_-32px_rgba(19,54,110,0.24)] backdrop-blur-xl md:p-8">
            <div className="grid gap-6 lg:grid-cols-12">
              {/* Left 7 cols: Pure 3D Active Viewpoint Coverage Simulation (Dark Optical Screen inside Bright Glass Frame) */}
              <div className="relative min-h-[380px] overflow-hidden rounded-2xl border border-[#1d56b8]/20 bg-[#0b182e] shadow-[inset_0_1px_0_rgba(255,255,255,0.08)] lg:col-span-7">
                <div className="h-[380px] w-full">
                  {simCarrier === 'rover' ? (
                    <RoverScene key="rover" cloudUrl={R7_POINT_CLOUD_URL} />
                  ) : (
                    <RobotArmScene key="arm" cloudUrl={R7_POINT_CLOUD_URL} paused={false} />
                  )}
                </div>

                <div className="pointer-events-none absolute inset-x-0 top-0 flex flex-wrap items-center justify-between gap-2 bg-gradient-to-b from-[#0b182e]/90 to-transparent p-4">
                  <div>
                    <div className="font-mono text-[10px] tracking-[0.16em] text-sky-300">
                      03 · VIEWPOINT COVERAGE SIMULATION
                    </div>
                    <div className="mt-0.5 text-sm font-semibold text-white">
                      受限机位视点覆盖仿真示意
                    </div>
                  </div>
                  <div className="pointer-events-auto flex gap-1.5 rounded-full border border-white/15 bg-[#0b182e]/75 p-1 backdrop-blur-md">
                    <button
                      type="button"
                      onClick={() => setSimCarrier('rover')}
                      className={`cursor-pointer rounded-full px-3 py-1 font-mono text-[10.5px] transition ${
                        simCarrier === 'rover'
                          ? 'bg-sky-400 font-semibold text-slate-950'
                          : 'text-slate-300 hover:text-white'
                      }`}
                    >
                      移动底盘视点
                    </button>
                    <button
                      type="button"
                      onClick={() => setSimCarrier('arm')}
                      className={`cursor-pointer rounded-full px-3 py-1 font-mono text-[10.5px] transition ${
                        simCarrier === 'arm'
                          ? 'bg-sky-400 font-semibold text-slate-950'
                          : 'text-slate-300 hover:text-white'
                      }`}
                    >
                      六轴机械臂视点
                    </button>
                  </div>
                </div>

                <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-[#0b182e]/90 to-transparent px-4 py-3 font-mono text-[10.5px] text-slate-300">
                  注：离线浏览器运动学示意动画（非实体串口遥测），用于展示 Embodied-NBV 的视角覆盖与共视约束逻辑。
                </div>
              </div>

              {/* Right 5 cols: 4 Frosted Light-Field Portals */}
              <div className="flex flex-col justify-between gap-4 lg:col-span-5">
                <Link
                  to="/studio"
                  className="group flex flex-1 flex-col justify-between rounded-2xl border border-[#1d56b8]/12 bg-[#f5faff]/90 p-5 transition hover:border-[#1d56b8]/45 hover:bg-white hover:shadow-[0_14px_34px_-18px_rgba(29,86,184,0.28)]"
                >
                  <div className="flex items-center justify-between">
                    <span className="inline-flex items-center gap-1.5 font-mono text-[10.5px] font-semibold text-[#1d56b8]">
                      <Cpu className="h-3.5 w-3.5" /> LOCAL GPU RECONSTRUCTION
                    </span>
                    <ArrowUpRight className="h-4 w-4 text-[#5e789c] transition group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-[#1d56b8]" />
                  </div>
                  <div className="mt-3">
                    <h3 className="text-base font-bold text-[#0f1f38]">空间重建工作台 · 本地实跑闭环</h3>
                    <p className="mt-1 text-xs leading-relaxed text-[#425b7c]">
                      5 层 DDD 后端 + 9 套显存感知配方。已验证本机 NVIDIA RTX 4060 实跑 8 帧自采直出 .sog、.glb 与 se_gate_*.png 诊断图。
                    </p>
                  </div>
                </Link>

                <Link
                  to="/lab"
                  className="group flex flex-1 flex-col justify-between rounded-2xl border border-[#1d56b8]/12 bg-[#f5faff]/90 p-5 transition hover:border-amber-600/45 hover:bg-white hover:shadow-[0_14px_34px_-18px_rgba(180,83,9,0.22)]"
                >
                  <div className="flex items-center justify-between">
                    <span className="inline-flex items-center gap-1.5 font-mono text-[10.5px] font-semibold text-amber-700">
                      <FlaskConical className="h-3.5 w-3.5" /> ABLATION &amp; BENCHMARK VAULT
                    </span>
                    <ArrowUpRight className="h-4 w-4 text-[#5e789c] transition group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-amber-700" />
                  </div>
                  <div className="mt-3">
                    <h3 className="text-base font-bold text-[#0f1f38]">科研评测实验台 · 全量消融与边界</h3>
                    <p className="mt-1 text-xs leading-relaxed text-[#425b7c]">
                      统一检索 56 项 NVIDIA RTX PRO 6000 + 6 项 NVIDIA T4 SE-DGS 消融与 91 项 NVIDIA H200 基线切片，支持论文标准 LaTeX / CSV 导出。
                    </p>
                  </div>
                </Link>

                <div className="grid grid-cols-2 gap-3">
                  <Link
                    to="/showcase"
                    className="group rounded-2xl border border-[#1d56b8]/12 bg-[#f5faff]/90 p-4 transition hover:border-emerald-600/45 hover:bg-white"
                  >
                    <div className="flex items-center justify-between font-mono text-[10px] font-semibold text-emerald-700">
                      <span className="inline-flex items-center gap-1">
                        <Layers className="h-3 w-3" /> SHOWCASE
                      </span>
                      <ArrowUpRight className="h-3.5 w-3.5" />
                    </div>
                    <div className="mt-2 text-sm font-semibold text-[#0f1f38]">公开展厅</div>
                    <div className="mt-0.5 text-[11px] text-[#556f91]">全屏 SOG 漫游与架构</div>
                  </Link>

                  <Link
                    to="/applications"
                    className="group rounded-2xl border border-[#1d56b8]/12 bg-[#f5faff]/90 p-4 transition hover:border-[#1d56b8]/45 hover:bg-white"
                  >
                    <div className="flex items-center justify-between font-mono text-[10px] font-semibold text-[#0284c7]">
                      <span>APPLICATIONS</span>
                      <ArrowUpRight className="h-3.5 w-3.5" />
                    </div>
                    <div className="mt-2 text-sm font-semibold text-[#0f1f38]">行业与硬件详情</div>
                    <div className="mt-0.5 text-[11px] text-[#556f91]">落地场景与实体载体档案</div>
                  </Link>
                </div>
              </div>
            </div>
          </div>
        </Reveal>
      </section>
    </div>
  )
}
