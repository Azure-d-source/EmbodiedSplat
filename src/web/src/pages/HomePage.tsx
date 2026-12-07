import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import {
  ArrowUpRight,
  ChevronLeft,
  ChevronRight,
  Code2,
  Compass,
  ExternalLink,
  Eye,
  Layers,
  Lock,
  MessageSquare,
  Pause,
  Play,
} from 'lucide-react'
import { R7_POINT_CLOUD_URL } from '../features/showcase/media'
import { HomeEmpiricalShowcase } from '../features/home/HomeEmpiricalShowcase'
import { ParticleField } from '../engine3d/ParticleField'
import { RobotArmScene, type ArmTelemetry } from '../engine3d/RobotArmScene'
import { RoverScene, type RoverTelemetry } from '../engine3d/RoverScene'
import { MultiCamScene, RIG_COLORS } from '../engine3d/MultiCamScene'
import { CountUp, Reveal } from '../atelier/AtelierLayout'
import { useStudioStore, type HomeTheme } from '../stores/useStudioStore'

type CarrierId = 'rover' | 'multicam' | 'arm'

const BACKDROPS: { id: HomeTheme; label: string; color: string }[] = [
  { id: 'mist', label: '淡蓝雾透', color: 'linear-gradient(135deg, #f3f9ff, #b4d4f7)' },
  { id: 'glacier', label: '晴空冰雾', color: 'linear-gradient(135deg, #ecfbff, #9adbf0)' },
  { id: 'observatory', label: '曜夜普鲁士蓝', color: 'linear-gradient(135deg, #1b3668, #060b18)' },
]

const DL3DV_CLOUD_URL = '/showcase-media/dl3dv/points.glb'

const JOINT_LABELS = ['J1 底座回转', 'J2 肩部俯仰', 'J3 肘部折展', 'J4 前臂滚转', 'J5 腕部俯仰', 'J6 法兰自转']

const HERO_SCENES = [
  {
    idx: '01',
    short: 'SE-Gate 门控',
    en: 'SE-DGS v1.5 · Signed-Evidence Tri-State Routing',
    line1: '有符号证据',
    line2: '三态解耦重构',
    desc: '冻结 DA3-BASE 先验，以有向对数残差、视差带通与光度一致性剔除自由空间冲突（REJECTED），再由 DMOS 度量/多步长序数/保边法向驱动 3DGS 稳健收敛。',
    metric: '62 PRO6000/T4 RUNS · +1.45 dB · -43.2% MAE',
  },
  {
    idx: '02',
    short: '实测凝形',
    en: 'DL3DV & Self-Capture · PlayCanvas SOG Delivery',
    line1: '实采实跑',
    line2: '端云闭环直出',
    desc: '支持上传实拍照片/MP4 在本机 RTX 4060 实时运行 PyCOLMAP + DA3 + SE-DGS 训练，产出三态证据图与 83.7× 压缩 SOG 同源秒开漫游。',
    metric: 'RTX 4060 LIVE · 83.7× SOG STREAMING',
  },
  {
    idx: '03',
    short: '主动环拍',
    en: 'Dual-Carrier · Embodied-NBV Planning',
    line1: '双载寻优',
    line2: '主动补盲视界',
    desc: 'STM32 全景平衡小车（¥688）与 6-DoF 机械臂协同规划，联合体素增益、30%–60% SfM 共视窗与运动代价消除背面遮挡盲区。',
    metric: '24 NBV STATIONS · +17.19 dB REAR GAIN',
  },
] as const

const TICKER = [
  { v: '62 / 62', l: 'Pro 6000 + T4 SE-DGS 实跑消融全完成' },
  { v: '+1.45 dB', l: 'sim_corner 8v 相对均匀 DA3 净增益 (-43.2% MAE)' },
  { v: '-1.98 dB', l: '2B 放行冲突像素反证实验证实 SE-Gate 必要性' },
  { v: '91 / 91', l: 'H200 第一轮系统实验矩阵 (295 评测切片)' },
  { v: '30.43 dB', l: 'R7 24 视点 Embodied-NBV 背面重构 PSNR' },
  { v: '83.7×', l: '226.1 MB PLY → 2.7 MB SOG 轻量化交付' },
]

const MODALITIES: {
  id: CarrierId
  idx: string
  title: string
  desc: string
  specs: string[]
  thumb: string
  thumbLabel: string
  thumbFit?: 'cover' | 'contain'
  glyph: React.ReactNode
}[] = [
  {
    id: 'rover',
    idx: '01 / BALANCING ROVER · 主力实装',
    title: '无刷平衡小车全景环拍',
    desc: 'STM32F103 + 万宝至零齿隙直驱无刷双轮自平衡底盘，搭载 40g SJCAM C100+ 4K 防抖拇指相机（整机 ¥688 起），按 NBV 可达停位实现非结构化室内低成本实景建档。',
    specs: ['STM32F103', '整机 ¥688', '4K 拇指相机'],
    thumb: '/self-capture/view-01.webp',
    thumbLabel: '自采 26 帧实拍',
    glyph: (
      <svg viewBox="0 0 280 120">
        <ellipse className="stroke" cx="140" cy="88" rx="96" ry="20" strokeDasharray="4 4" />
        <ellipse className="hot" cx="140" cy="88" rx="96" ry="20" />
        <circle className="stroke" cx="72" cy="86" r="14" />
        <line className="stroke" x1="72" y1="86" x2="72" y2="34" />
        <circle className="hot" cx="72" cy="34" r="18" strokeDasharray="2 3" />
        <rect className="stroke" x="128" y="64" width="24" height="24" />
      </svg>
    ),
  },
  {
    id: 'multicam',
    idx: '02 / SE-GATE + DMOS · 核心算法层',
    title: 'SE-DGS 有符号三态门控与双粒度监督',
    desc: '冻结上游 DA3-BASE，经重投影有向对数残差、视差带通与光度一致性划分三态（度量/序数/冲突否决），联合 B2 协同退火与边缘法向损失训练 3DGS。',
    specs: ['B1 SE-Gate 0 参数', 'DMOS 三路损失', 'Opt A 自适应'],
    thumb: '/lab-data/se-dgs/se_gate_selfcap_speaker.png',
    thumbLabel: 'SE-Gate 三态证据图',
    glyph: (
      <svg viewBox="0 0 280 120">
        <path className="stroke" d="M40 30 L140 82 M140 16 L140 82 M240 34 L140 82" />
        <path className="hot" d="M40 30 L140 82 M140 16 L140 82 M240 34 L140 82" />
        <rect className="stroke" x="28" y="20" width="20" height="14" rx="2" />
        <rect className="stroke" x="130" y="6" width="20" height="14" rx="2" />
        <rect className="stroke" x="230" y="24" width="20" height="14" rx="2" />
        <circle className="hot" cx="140" cy="82" r="18" />
        <circle className="stroke" cx="140" cy="82" r="28" strokeDasharray="3 4" />
      </svg>
    ),
  },
  {
    id: 'arm',
    idx: '03 / MANIPULATOR · 前瞻虚拟仿真',
    title: '六轴机械臂高保真仿真（拓展）',
    desc: '针对高造价工业机械臂场景，保留零硬件投入的纯视觉 6-DoF 球腕解析逆解数字孪生拓展位，复用同一 NBV 规划内核验证复杂遮挡包络。',
    specs: ['6-DoF 球腕逆解', '零硬件孪生', '96.2% 覆盖'],
    thumb: '/showcase-media/r7/poster.webp',
    thumbLabel: 'R7 30.43 dB',
    thumbFit: 'contain',
    glyph: (
      <svg viewBox="0 0 280 120">
        <path className="stroke" d="M36 104 L92 104 M64 104 L64 82 L106 42 L176 34 L212 62" />
        <path className="hot" d="M64 104 L64 82 L106 42 L176 34 L212 62" />
        <circle className="stroke" cx="64" cy="82" r="8" />
        <circle className="stroke" cx="106" cy="42" r="7" />
        <circle className="stroke" cx="176" cy="34" r="6" />
        <path className="hot" d="M212 62 L248 44 L248 80 Z" />
        <circle className="stroke" cx="242" cy="62" r="14" strokeDasharray="3 3" />
      </svg>
    ),
  },
]

const STAGE_COPY: Record<
  CarrierId,
  {
    short: string
    badge: string
    kicker: string
    titleA: string
    titleB: string
    accent: string
    desc: string
  }
> = {
  rover: {
    short: '平衡小车',
    badge: '主力实装',
    kicker: 'EMBODIED CARRIER · STM32 ROVER',
    titleA: '无刷双轮自平衡，',
    titleB: '环拍驱动',
    accent: '逐帧显影',
    desc: 'STM32F103 零齿隙直驱底盘搭载 4K 防抖拇指相机，沿 NBV 可达停位自主环绕展件，每次驻停触发全景脉冲并增量点亮实景三维点云。',
  },
  multicam: {
    short: '多机位阵列',
    badge: '几何融合',
    kicker: 'MULTI-VIEW RIG · DA3 + SIM3',
    titleA: '三机位共视标定，',
    titleB: '多视点云',
    accent: '无损融合',
    desc: '三组已知外参视锥汇聚同一目标，支持在右下角独立启停机位与切换「视角分色 / 真彩融合」，直观呈现 DA3 保边滤波与 Sim3 对齐机制。',
  },
  arm: {
    short: '六轴机械臂',
    badge: '仿真拓展',
    kicker: 'HIGH-FIDELITY KINEMATICS · 6-DOF',
    titleA: '精密关节逆解，',
    titleB: '视点驱动',
    accent: '逐帧显影',
    desc: '程序化精车圆角壳体、阳极氧化涂装、螺栓法兰与柔性随动线缆，经球腕解析逆解驱动末端拇指相机始终锁焦展件中心，逐站增量点亮对应点云区域。',
  },
}

const PIPELINE = [
  {
    n: '01',
    code: 'EMBODIED-NBV',
    title: '双载体主动采样',
    desc: '小车可达停位与机械臂逆解联合体素增益、30%–60% 共视安全窗与运动代价选视。',
    io: '16–24 视点 → 96.2% 覆盖',
  },
  {
    n: '02',
    code: 'B1 SE-GATE + OPT A',
    title: '有符号三态证据分流',
    desc: '冻结 DA3-BASE，以有向残差与光度一致性过滤自由空间冲突，自动补偿低重叠场景。',
    io: '证实 / 序数 / 冲突硬否决',
  },
  {
    n: '03',
    code: 'B2 ONLINE CO-EVO',
    title: '在线协同退火门控',
    desc: '训练中后期（35%→70% 步）当渲染 RGB 收敛且与先验分歧时，动态衰减静态错误先验。',
    io: 'η: 0 → 0.70 线性退火',
  },
  {
    n: '04',
    code: 'C DMOS 3DGS',
    title: '双粒度几何损失重建',
    desc: '度量 Huber + 多步长 (4,8,16) 序数铰链 + 边缘感知深度法向三路解耦优化。',
    io: '+1.45 dB · -43.2% Depth MAE',
  },
  {
    n: '05',
    code: 'PLAYCANVAS SOG',
    title: '轻量化交付与验收',
    desc: '导出标准 PLY / 83.7× 压缩 SOG 与 SE-Gate 三态诊断图，在工作台实时加载交互。',
    io: '226.1 MB → 2.7 MB SOG',
  },
]

const CURATED_PREVIEWS = [
  {
    code: 'EX-01',
    title: 'R7 主动环拍样件',
    sub: '24 视点环拍 · 背面 07 徽章复原',
    metric: '30.43 dB · 1.89 MiB',
    img: '/showcase-media/r7/poster.webp',
    fit: 'contain' as const,
    to: '/showcase',
  },
  {
    code: 'EX-02',
    title: 'STM32 小车 26 帧实拍',
    sub: '桌面实采闭环 · DA3 保边注入实证',
    metric: 'DA3 +3.70 dB',
    img: '/self-capture/view-01.webp',
    fit: 'cover' as const,
    to: '/showcase',
  },
  {
    code: 'EX-03',
    title: 'Coffee Room · DN-Splatter',
    sub: 'H200 跨高度 169 留出视角几何冠军',
    metric: 'Z-MAE 4.57 cm · 83.7×',
    img: '/lab-data/comparison-coffee_room-full-cross.webp',
    fit: 'cover' as const,
    to: '/showcase',
  },
  {
    code: 'EX-04',
    title: '91 项 H200 定量消融总表',
    sub: '10 真实室内 + 2 仿真双高度协议',
    metric: '88.25 GPU·h · 0 失败',
    img: '/lab-data/fig01_quantitative.webp',
    fit: 'cover' as const,
    to: '/lab',
  },
]

export function HomePage() {
  const navigate = useNavigate()
  const scrollRef = useRef(0)
  const [phase, setPhase] = useState(0)
  const [autoPlay, setAutoPlay] = useState(true)
  const backdrop = useStudioStore((s) => s.homeTheme)
  const setBackdrop = useStudioStore((s) => s.setHomeTheme)
  const isMist = backdrop !== 'observatory'
  const [stageCarrier, setStageCarrier] = useState<CarrierId>('rover')
  const [activeStep, setActiveStep] = useState(0)

  const [armPaused, setArmPaused] = useState(false)
  const [armTele, setArmTele] = useState<ArmTelemetry>({
    joints: [12.4, 34.8, 62.1, -18.5, 41.2, 9.2],
    view: 1,
    total: 9,
    coverage: 0.14,
  })
  const [roverTele, setRoverTele] = useState<RoverTelemetry>({
    station: 1,
    total: 8,
    heading: 90,
    speed: 0.36,
    coverage: 0.18,
  })
  const [rigActive, setRigActive] = useState<boolean[]>([true, true, true])
  const [rigFused, setRigFused] = useState(false)

  // Auto-cycle 3 particle scenes every 7s unless locked by user
  useEffect(() => {
    if (!autoPlay) return
    const timer = window.setInterval(() => {
      setPhase((p) => (p + 1) % HERO_SCENES.length)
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

  const currentScene = HERO_SCENES[phase] ?? HERO_SCENES[0]
  const currentStage = STAGE_COPY[stageCarrier]
  const stepPhase = (delta: number) => {
    setPhase((p) => (p + delta + HERO_SCENES.length) % HERO_SCENES.length)
  }

  const previewOnStage = (id: CarrierId) => {
    setStageCarrier(id)
    document.getElementById('stage-3d')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  const toggleRigCam = (idx: number) => {
    setRigActive((prev) => {
      const next = [...prev]
      const activeCount = prev.filter(Boolean).length
      if (prev[idx] && activeCount <= 1) return prev
      next[idx] = !prev[idx]
      return next
    })
  }

  return (
    <div>
      {/* ══ HERO: Full-bleed WebGL Spatial Instrument ══ */}
      <section className="home-hero" data-backdrop={backdrop} data-phase={phase}>
        {/* Layered artistic atmospheric aura */}
        <div className="home-hero__aura" aria-hidden="true" />

        {/* Subtle architectural meridian reticle */}
        <div className="home-hero__meridian" aria-hidden="true">
          <svg viewBox="0 0 1440 900" preserveAspectRatio="xMidYMid slice">
            <circle cx="720" cy="410" r="320" fill="none" stroke="currentColor" strokeOpacity="0.14" strokeDasharray="3 7" />
            <circle cx="720" cy="410" r="490" fill="none" stroke="currentColor" strokeOpacity="0.09" />
            <line x1="0" y1="410" x2="1440" y2="410" stroke="currentColor" strokeOpacity="0.07" />
            <line x1="720" y1="0" x2="720" y2="900" stroke="currentColor" strokeOpacity="0.07" />
          </svg>
        </div>

        {/* 56,000-particle interactive WebGL stage (public DL3DV indoor cloud) */}
        <ParticleField cloudUrl={DL3DV_CLOUD_URL} phase={phase} scrollRef={scrollRef} lightMode={isMist} />
        <div className="home-hero__vignette" aria-hidden="true" />

        {/* Refined 4-corner instrument HUD */}
        <div className="hero-hud">
          <div className="hero-hud__tl">
            <span className="hero-pill">
              <span className="hero-pill__dot" />
              <strong>行视棱境</strong>
              <span className="hero-pill__sep" />
              <span>DA3-BASE → SIM3 → 3DGS</span>
            </span>
          </div>

          <div className="hero-hud__tr">
            <span className="hero-pill hidden sm:inline-flex">
              <span>{currentScene.metric}</span>
            </span>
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

          <div className="hero-hud__bl">
            <span className="hero-pill">
              <span>CARRIERS · 6-DOF ARM + STM32 ROVER</span>
              <span className="hero-pill__sep" />
              <span>H200 91/91 VERIFIED</span>
            </span>
          </div>

          <div className="hero-hud__br">
            <button
              type="button"
              className="hero-scroll-btn"
              onClick={() => document.getElementById('manifesto')?.scrollIntoView({ behavior: 'smooth' })}
            >
              <span>向下探索 · EXPLORE</span>
              <span className="home-scroll" />
            </button>
          </div>
        </div>

        {/* Dynamic editorial headline — morphs with every particle formation */}
        <div className="hero-headline" key={phase}>
          <div className="hero-headline__en">{currentScene.en}</div>
          <h1 className="hero-headline__title">
            <span>{currentScene.line1}</span>
            <span className="accent">{currentScene.line2}</span>
          </h1>
          <p className="hero-headline__desc">{currentScene.desc}</p>
        </div>

        {/* Spatial Glass Console: interactive 3-scene switcher + architectural split dock */}
        <div className="hero-console">
          <div className="hero-console__bar">
            <span>PARTICLE MORPH · {currentScene.idx} / 03</span>
            <div className="hero-console__ctrl">
              <button
                type="button"
                className="hero-iconbtn"
                onClick={() => setAutoPlay((a) => !a)}
                title={autoPlay ? '点击锁定当前粒子画面' : '点击恢复自动轮播'}
              >
                {autoPlay ? <Pause /> : <Lock />}
                <span>{autoPlay ? '轮播中' : '已锁定'}</span>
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

          <div className="hero-scenes" role="tablist" aria-label="切换粒子视觉形态">
            {HERO_SCENES.map((sc, i) => (
              <button
                key={sc.idx}
                type="button"
                role="tab"
                aria-selected={phase === i}
                className={`hero-scene-tab ${phase === i ? 'on' : ''} ${!autoPlay ? 'is-locked' : ''}`}
                onClick={() => setPhase(i)}
              >
                <span className="hero-scene-tab__idx">{sc.idx}</span>
                <span className="hero-scene-tab__name">{sc.short}</span>
                <span className="hero-scene-tab__prog">
                  {phase === i && <i key={`${phase}-${autoPlay}`} />}
                </span>
              </button>
            ))}
          </div>

          <div className="hero-actions">
            <Link to="/studio" className="hero-action">
              <div className="hero-action__top">
                <span>01 · SPATIAL STUDIO</span>
                <ArrowUpRight />
              </div>
              <div>
                <div className="hero-action__title">进入空间工作台</div>
                <div className="hero-action__sub">真实 GPU 实跑 SE-DGS 闭环</div>
              </div>
            </Link>
            <Link to="/lab" className="hero-action hero-action--ice">
              <div className="hero-action__top">
                <span>02 · RESEARCH LAB</span>
                <ArrowUpRight />
              </div>
              <div>
                <div className="hero-action__title">科研评测实验台</div>
                <div className="hero-action__sub">62 组 SE-DGS + 91 项 H200</div>
              </div>
            </Link>
          </div>

          <div className="hero-console__foot">
            <a
              href="https://github.com/Azure-d-source/EmbodiedSplat"
              target="_blank"
              rel="noreferrer"
              className="hero-console__repo"
            >
              <Code2 className="h-3.5 w-3.5" />
              <span>GitHub: Azure-d-source/EmbodiedSplat</span>
              <ExternalLink className="h-3 w-3 opacity-70" />
            </a>
            <div className="hero-console__links">
              <Link to="/applications">小车落地场景</Link>
              <a href="#about-us" className="is-accent">关于我们 ↓</a>
            </div>
          </div>
        </div>
      </section>

      {/* ══ TICKER: Live empirical numbers ══ */}
      <div className="home-ticker" aria-label="核心实验指标">
        <div className="home-ticker__track">
          {[...TICKER, ...TICKER].map((item, idx) => (
            <span key={idx} className="home-ticker__item">
              <b>{item.v}</b>
              <span>{item.l}</span>
            </span>
          ))}
        </div>
      </div>

      {/* ══ MANIFESTO + THREE VISUAL MODALITIES ══ */}
      <section id="manifesto" className="home-section">
        <div className="home-manifesto">
          <Reveal>
            <span className="at-kicker"><b>01</b> EMBODIED CAPTURE ARCHITECTURE</span>
            <h2 className="at-display mt-5">
              不止于被动拍照，<br />以<em>双载体</em>重构视觉采集
            </h2>
          </Reveal>
          <Reveal delay={0.12}>
            <p className="at-lede">
              传统三维重建受限于人工随手拍摄造成的视角空洞与尺度漂移。我们构建了六轴协作机械臂、STM32 全景平衡小车与多机位标定阵列的统一视觉工作流，点击卡片直达系统平台，或在下方 3D 舞台实时切换预览。
            </p>
          </Reveal>
        </div>

        <div className="home-bodies">
          {MODALITIES.map((m, i) => (
            <Reveal key={m.id} delay={i * 0.1}>
              <div
                role="button"
                tabIndex={0}
                className={`home-body ${stageCarrier === m.id ? 'is-active' : ''}`}
                onClick={() => navigate(m.id === 'multicam' ? '/lab' : `/studio?carrier=${m.id}`)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    navigate(m.id === 'multicam' ? '/lab' : `/studio?carrier=${m.id}`)
                  }
                }}
              >
                <span className="home-body__idx">{m.idx}</span>
                <span className="home-body__go" aria-hidden="true"><ArrowUpRight /></span>
                <h3>{m.title}</h3>
                <p>{m.desc}</p>

                <div className="home-body__specs" aria-label="核心规格参数">
                  {m.specs.map((spec) => (
                    <span key={spec}>{spec}</span>
                  ))}
                </div>

                <div className="home-body__visual">
                  <div className="home-body__glyph">{m.glyph}</div>
                  <div className="home-body__thumb">
                    <img
                      src={m.thumb}
                      alt={m.thumbLabel}
                      className={m.thumbFit === 'contain' ? 'is-contain' : ''}
                      loading="lazy"
                    />
                    <span>{m.thumbLabel}</span>
                  </div>
                </div>

                <div className="home-body__foot">
                  <button
                    type="button"
                    className="home-body__preview-btn"
                    onClick={(e) => {
                      e.stopPropagation()
                      previewOnStage(m.id)
                    }}
                  >
                    <Eye className="h-3.5 w-3.5" />
                    <span>在下方 3D 舞台预览</span>
                  </button>
                  <span className="home-body__enter">{m.id === 'multicam' ? '查看消融 →' : '进入工作台 →'}</span>
                </div>
              </div>
            </Reveal>
          ))}
        </div>
      </section>

      {/* ══ INTERACTIVE 3-CARRIER 3D STAGE ══ */}
      <div className="home-arm-wrap">
        <section id="stage-3d" className="home-arm">
        {stageCarrier === 'rover' && (
          <RoverScene key="rover" cloudUrl={R7_POINT_CLOUD_URL} onTelemetry={setRoverTele} />
        )}
        {stageCarrier === 'multicam' && (
          <MultiCamScene key="multicam" cloudUrl={R7_POINT_CLOUD_URL} active={rigActive} fused={rigFused} />
        )}
        {stageCarrier === 'arm' && (
          <RobotArmScene key="arm" cloudUrl={R7_POINT_CLOUD_URL} onTelemetry={setArmTele} paused={armPaused} />
        )}

        <div className="home-arm__overlay">
          <div className="home-arm__copy">
            <span className="at-kicker"><b>02</b> {currentStage.kicker}</span>
            <h2 className="at-display mt-4">
              {currentStage.titleA}<br />{currentStage.titleB}<span className="ice">{currentStage.accent}</span>
            </h2>
            <p className="at-lede">{currentStage.desc}</p>

            {/* 3-Carrier Live Switcher */}
            <div className="home-stage-switch" role="tablist" aria-label="切换 3D 展示载体">
              {(['rover', 'multicam', 'arm'] as CarrierId[]).map((cid, idx) => {
                const info = STAGE_COPY[cid]
                const on = stageCarrier === cid
                return (
                  <button
                    key={cid}
                    type="button"
                    role="tab"
                    aria-selected={on}
                    className={`home-stage-pill ${on ? 'on' : ''}`}
                    onClick={() => setStageCarrier(cid)}
                  >
                    <span className="home-stage-pill__idx">0{idx + 1}</span>
                    <span>{info.short}</span>
                    <em>{info.badge}</em>
                  </button>
                )
              })}
            </div>
          </div>

          <div className="home-arm__tele">
            {stageCarrier === 'rover' && (
              <div className="tele at-frame">
                <span className="at-corner" aria-hidden="true" />
                <div className="tele__head">
                  <span className="live">平衡小车实时遥测 · STM32</span>
                  <span className="text-[#8fd3ff]">PID 自平衡</span>
                </div>
                <div className="tele__rover-grid">
                  <div>
                    <small>当前航向角</small>
                    <b>{roverTele.heading.toFixed(1)}°</b>
                  </div>
                  <div>
                    <small>线速度</small>
                    <b>{roverTele.speed.toFixed(2)} m/s</b>
                  </div>
                  <div>
                    <small>底盘构型</small>
                    <b>¥688 双轮直驱</b>
                  </div>
                  <div>
                    <small>机载视觉</small>
                    <b>4K 拇指相机</b>
                  </div>
                </div>
                <div className="tele__cov">
                  <div className="flex justify-between">
                    <span>NBV 环拍停位覆盖</span>
                    <span className="text-[#ece7dc]">
                      {Math.round(roverTele.coverage * 100)}% · 第 {roverTele.station}/{roverTele.total} 停位
                    </span>
                  </div>
                  <div className="track"><i style={{ width: `${Math.round(roverTele.coverage * 100)}%` }} /></div>
                  <div className="tele__stations">
                    {Array.from({ length: roverTele.total }, (_, i) => (
                      <i key={i} className={i < roverTele.station ? 'on' : ''} />
                    ))}
                  </div>
                </div>
              </div>
            )}

            {stageCarrier === 'multicam' && (
              <div className="tele at-frame">
                <span className="at-corner" aria-hidden="true" />
                <div className="tele__head">
                  <span className="live">多机位共视标定 · DA3+SIM3</span>
                  <button
                    type="button"
                    onClick={() => setRigFused((f) => !f)}
                    className="inline-flex items-center gap-1.5 text-[11px] text-[#ece7dc] hover:text-[#e6b87d] transition cursor-pointer"
                  >
                    <Layers className="w-3 h-3" />
                    {rigFused ? '真彩融合' : '视角分色'}
                  </button>
                </div>
                <div className="tele__cams">
                  {rigActive.map((on, idx) => (
                    <button
                      key={idx}
                      type="button"
                      className={`tele__cam ${on ? 'on' : ''}`}
                      onClick={() => toggleRigCam(idx)}
                    >
                      <span className="tele__cam-dot" style={{ background: RIG_COLORS[idx] }} />
                      <span>标定机位 CAM-0{idx + 1}</span>
                      <b>{on ? 'ACTIVE' : 'MUTED'}</b>
                    </button>
                  ))}
                </div>
                <div className="tele__cov">
                  <div className="flex justify-between">
                    <span>在线视锥融合度</span>
                    <span className="text-[#ece7dc]">
                      {rigActive.filter(Boolean).length} / 3 机位 · {rigFused ? '真彩纹理' : '来源着色'}
                    </span>
                  </div>
                  <div className="track">
                    <i style={{ width: `${Math.round((rigActive.filter(Boolean).length / 3) * 100)}%` }} />
                  </div>
                </div>
              </div>
            )}

            {stageCarrier === 'arm' && (
              <div className="tele at-frame">
                <span className="at-corner" aria-hidden="true" />
                <div className="tele__head">
                  <span className="live">机械臂运动学遥测 · 6-DOF IK</span>
                  <button
                    type="button"
                    onClick={() => setArmPaused((p) => !p)}
                    className="inline-flex items-center gap-1.5 text-[11px] text-[#ece7dc] hover:text-[#e6b87d] transition cursor-pointer"
                  >
                    {armPaused ? <Play className="w-3 h-3" /> : <Pause className="w-3 h-3" />}
                    {armPaused ? '继续' : '暂停'}
                  </button>
                </div>
                {armTele.joints.map((deg, idx) => {
                  const pct = Math.min(Math.max(((deg + 180) / 360) * 100, 2), 98)
                  return (
                    <div key={idx} className="tele__joint">
                      <span>{JOINT_LABELS[idx]}</span>
                      <span className="bar"><i style={{ left: `${pct}%` }} /></span>
                      <span className="v">{deg >= 0 ? `+${deg.toFixed(1)}` : deg.toFixed(1)}°</span>
                    </div>
                  )
                })}
                <div className="tele__cov">
                  <div className="flex justify-between">
                    <span>主动视点覆盖（NBV）</span>
                    <span className="text-[#ece7dc]">{Math.round(armTele.coverage * 100)}% · 第 {armTele.view}/{armTele.total} 机位</span>
                  </div>
                  <div className="track"><i style={{ width: `${Math.round(armTele.coverage * 100)}%` }} /></div>
                  <div className="tele__stations">
                    {Array.from({ length: armTele.total }, (_, i) => (
                      <i key={i} className={i < armTele.view ? 'on' : ''} />
                    ))}
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </section>
      </div>

      {/* ══ FIVE-STAGE WORKFLOW PIPELINE + EMPIRICAL PROOF + STATS ══ */}
      <section className="home-section">
        <Reveal>
          <span className="at-kicker"><b>03</b> END-TO-END VISUAL PIPELINE</span>
          <h2 className="at-display mt-5" style={{ fontSize: 'clamp(32px, 4.4vw, 62px)' }}>
            五段式闭环流水线，<em>从原始影像到轻量化 3DGS</em>
          </h2>
        </Reveal>

        <Reveal className="home-flow">
          <div className="home-flow__line" aria-hidden="true"><i /></div>
          {PIPELINE.map((step, idx) => (
            <div
              key={step.n}
              className={`home-step ${activeStep === idx ? 'is-focused' : ''}`}
              onMouseEnter={() => setActiveStep(idx)}
              onClick={() => setActiveStep(idx)}
            >
              <div className="home-step__dot">{step.n}</div>
              <h4>{step.title}</h4>
              <span className="at-mono">{step.code}</span>
              <p>{step.desc}</p>
              <div className="home-step__io">{step.io}</div>
            </div>
          ))}
        </Reveal>

        {/* Interactive Empirical Proof (Real R7 Slider + H200 Triptychs) */}
        <Reveal delay={0.08}>
          <HomeEmpiricalShowcase />
        </Reveal>

        {/* ══ REAL RESEARCH WORKLOAD NUMBERS WITH MICRO-VISUALIZATIONS ══ */}
        <div className="home-stats">
          <div className="home-stat">
            <b><CountUp value={91} /><sup>JOBS</sup></b>
            <span>H200 第一轮系统消融矩阵</span>
            <small>100% COMPLETE · 0 FAILED</small>
            <div className="home-stat__viz home-stat__ticks" aria-hidden="true">
              {Array.from({ length: 12 }, (_, i) => (
                <i key={i} className={i < 10 ? 'is-real' : 'is-sim'} />
              ))}
            </div>
            <div className="home-stat__legend">10 真实室内 + 2 仿真双高度全通过</div>
          </div>

          <div className="home-stat">
            <b><CountUp value={88.25} decimals={2} /><sup>GPU·H</sup></b>
            <span>累计正式训练算力投入</span>
            <small>317,700 SECONDS ON H200</small>
            <div className="home-stat__viz home-stat__split" aria-hidden="true">
              <i className="is-ember" style={{ width: '74%' }} />
              <i className="is-ice" style={{ width: '26%' }} />
            </div>
            <div className="home-stat__legend">DN-Splatter 74% · 3DGS / Splatfacto 26%</div>
          </div>

          <div className="home-stat">
            <b><CountUp value={30.43} decimals={2} /><sup>dB</sup></b>
            <span>24 视点环拍前景重建 PSNR</span>
            <small>+17.19 dB VS 9-VIEW FRONT</small>
            <div className="home-stat__viz home-stat__compare" aria-hidden="true">
              <span className="base" style={{ width: '44%' }} />
              <span className="gain" style={{ width: '100%' }} />
            </div>
            <div className="home-stat__legend">9 视点 13.24 dB → 24 视点 30.43 dB</div>
          </div>

          <div className="home-stat">
            <b><CountUp value={92.3} decimals={1} /><sup>%</sup></b>
            <span>SOG 轻量化资产体积压缩率</span>
            <small>24.55 MiB PLY → 1.89 MiB SOG</small>
            <div className="home-stat__viz home-stat__ratio" aria-hidden="true">
              <i style={{ width: '7.7%' }} />
            </div>
            <div className="home-stat__legend">仅占原体积 7.7% · 首帧 2.58 s 漫游</div>
          </div>
        </div>
      </section>

      {/* ══ CLOSING ORBITAL CTA + CURATED SPECIMEN STRIP ══ */}
      <section className="home-cta">
        <div className="home-cta__ring" aria-hidden="true" />
        <div className="home-cta__ring" aria-hidden="true" />
        <div className="home-cta__ring" aria-hidden="true" />
        <Reveal>
          <span className="at-kicker"><b>04</b> START EXPLORING</span>
          <h2 className="at-display mt-6">
            亲自检视每一帧<em>点云与数据</em>
          </h2>
          <p className="home-cta__sub">
            以下全部源自本团队实拍与 H200 实训产物，点击任意样件即可直达交互式 3DGS 展厅或 91 项消融报表
          </p>

          <div className="home-gallery">
            {CURATED_PREVIEWS.map((item) => (
              <Link key={item.code} to={item.to} className="home-gallery__card">
                <div className={`home-gallery__media ${item.fit === 'contain' ? 'is-contain' : ''}`}>
                  <img src={item.img} alt={item.title} loading="lazy" />
                  <span className="home-gallery__code">{item.code}</span>
                  <span className="home-gallery__metric">{item.metric}</span>
                </div>
                <div className="home-gallery__body">
                  <div>
                    <h4>{item.title}</h4>
                    <p>{item.sub}</p>
                  </div>
                  <ArrowUpRight className="h-4 w-4 shrink-0" />
                </div>
              </Link>
            ))}
          </div>

          <div className="home-cta__actions">
            <Link to="/applications" className="at-btn at-btn--ember at-btn--lg">
              探索小车行业落地与论文库 <ArrowUpRight />
            </Link>
            <Link to="/studio" className={`at-btn at-btn--lg ${isMist ? 'at-btn--ghost-paper' : ''}`}>
              工作台实跑 SE-DGS 重建 <ArrowUpRight />
            </Link>
            <Link to="/lab" className={`at-btn at-btn--lg ${isMist ? 'at-btn--ghost-paper' : ''}`}>
              查看 62+91 组消融报表 <ArrowUpRight />
            </Link>
          </div>
        </Reveal>
      </section>

      {/* ══ ABOUT US & OPEN-SOURCE REPOSITORY HUB (关于我们) ══ */}
      <section
        id="about-us"
        aria-label="关于我们与开源仓库"
        className="mx-auto max-w-[1340px] px-6 pb-20 pt-10"
      >
        <div className="home-about">
          <div className="grid gap-10 lg:grid-cols-12">
            {/* Brand & Open-Source Repo Column */}
            <div className="lg:col-span-5 space-y-4">
              <div className="home-about__kicker">
                <Compass className="h-3.5 w-3.5" />
                ABOUT US · 关于我们
              </div>
              <h3 className="home-about__title">
                行视棱境 · EmbodiedSplat 开源研发团队
              </h3>
              <p className="home-about__desc">
                我们致力于将前沿 3D Gaussian Splatting 与主动空间感知算法真正推向低成本具身移动载体。
                依托团队已落地并获国家级奖项的实体小车工程基础与第一轮 91 项 H200 系统消融实证，持续探索面向稀疏视角的 Active-Purified-GS 新范式。
              </p>
              <div className="flex flex-wrap items-center gap-3 pt-2">
                <a
                  href="https://github.com/Azure-d-source/EmbodiedSplat"
                  target="_blank"
                  rel="noreferrer"
                  className="at-btn at-btn--ember"
                >
                  <Code2 className="h-4 w-4" />
                  GitHub 开源仓库
                  <ExternalLink className="h-3.5 w-3.5" />
                </a>
                <a
                  href="https://github.com/Azure-d-source/EmbodiedSplat/issues"
                  target="_blank"
                  rel="noreferrer"
                  className={`at-btn ${isMist ? 'at-btn--ghost-paper' : ''}`}
                >
                  <MessageSquare className="h-4 w-4" />
                  Issues 交流与反馈
                  <ExternalLink className="h-3.5 w-3.5" />
                </a>
              </div>
              <div className="home-about__repo">
                REPO: github.com/Azure-d-source/EmbodiedSplat
              </div>
            </div>

            {/* Navigation & Communication Columns */}
            <div className="lg:col-span-7 grid gap-8 sm:grid-cols-3 text-sm">
              <div className="space-y-3">
                <div className="home-about__col-head">平台核心模块</div>
                <ul className="home-about__list">
                  <li><Link to="/studio">空间工作台 · NBV 与 SE-DGS 实跑</Link></li>
                  <li><Link to="/lab">科研评测台 · 62+91 组消融</Link></li>
                  <li><Link to="/showcase">公开展厅 · 真三维 SOG 漫游</Link></li>
                  <li><Link to="/applications">行业应用与小车 BOM</Link></li>
                </ul>
              </div>

              <div className="space-y-3">
                <div className="home-about__col-head">开源与技术资料</div>
                <ul className="home-about__list">
                  <li>
                    <a
                      href="https://github.com/Azure-d-source/EmbodiedSplat"
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1"
                    >
                      项目主仓库源码 <ExternalLink className="h-3 w-3" />
                    </a>
                  </li>
                  <li>
                    <a
                      href="/docs"
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1"
                    >
                      OpenAPI 3.1 接口文档 <ExternalLink className="h-3 w-3" />
                    </a>
                  </li>
                  <li><Link to="/applications">14 篇顶会核心论文库</Link></li>
                  <li><Link to="/applications">Round-2 训练与云端路线</Link></li>
                </ul>
              </div>

              <div className="space-y-3">
                <div className="home-about__col-head">沟通与开放协作</div>
                <p className="home-about__note">
                  欢迎通过 GitHub Issues 与 Pull Requests 与我们交流实体平衡小车复刻、DA3 几何净化调优、SOG 压缩交付或行业场景落地合作。
                </p>
                <div className="home-about__status">
                  Track A 本地闭环已就绪<br />
                  Track B 云端域名部署推进中
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>
    </div>
  )
}
