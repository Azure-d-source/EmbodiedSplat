import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import {
  AlertTriangle,
  ArrowUpRight,
  Box,
  Check,
  Film,
  Images,
  Pause,
  Play,
  RotateCcw,
  Sparkles,
  UploadCloud,
  X,
} from 'lucide-react'
import { toast } from 'sonner'
import { R7_POINT_CLOUD_URL, R7_POSTER_URL, R7_SPLAT_URL } from '../features/showcase/media'
import { RobotArmScene, type ArmTelemetry } from '../visual/RobotArmScene'
import { RoverScene, type RoverTelemetry } from '../visual/RoverScene'
import { MultiCamScene, RIG_COLORS } from '../visual/MultiCamScene'
import SuperSplatFrame from '../engine3d/SuperSplatFrame'
import { useStudioStore, type PlatformTheme } from '../stores/useStudioStore'
import {
  CompareCurtainModule,
  H200GalleryModule,
  NbvDecisionModule,
  VisualRibbonStrip,
} from '../features/platform/PlatformVisualModules'

const PointCloudViewer = lazy(() => import('../engine3d/PointCloudViewer'))

type StationId = 'arm' | 'rover' | 'multicam' | 'reconstruct' | 'compare' | 'nbv' | 'gallery'
type ExhibitId = 'cad' | 'r7' | 'dl3dv' | 'self'
type ReconAssetId = 'self' | 'dl3dv' | 'coffee' | 'r7'
type ReconSource = ReconAssetId | 'custom'

const JOINT_LABELS = [
  'J1 底座回转',
  'J2 肩部俯仰',
  'J3 肘部折展',
  'J4 前臂滚转',
  'J5 腕部俯仰',
  'J6 法兰自转',
]

const EXHIBITS: { id: ExhibitId; short: string; cloudUrl: string; reconPreset: ReconAssetId }[] = [
  { id: 'cad', short: '精雕涡轮 CAD', cloudUrl: '__cad_turbine__', reconPreset: 'dl3dv' },
  { id: 'r7', short: 'R7 标定样件', cloudUrl: R7_POINT_CLOUD_URL, reconPreset: 'r7' },
  { id: 'dl3dv', short: 'DL3DV 室内', cloudUrl: '/showcase-media/dl3dv/points.glb', reconPreset: 'dl3dv' },
  { id: 'self', short: '自建实拍物', cloudUrl: '/self-capture/points.glb', reconPreset: 'self' },
]

interface AssetSpec {
  id: ReconAssetId
  label: string
  short: string
  pointCloudUrl: string
  splatUrl: string
  posterUrl?: string
  summary: string
  stages: { id: string; name: string; detail: string; duration: number; log: string }[]
}

const ASSETS: Record<ReconAssetId, AssetSpec> = {
  self: {
    id: 'self',
    label: '自建实拍物（25 帧 + 环拍视频）',
    short: '自建实拍物',
    pointCloudUrl: '/self-capture/points.glb',
    splatUrl: '/self-capture/scene.sog',
    summary: '33,019 高斯 · 440.7 KB SOG · PSNR 22.30 dB · SSIM 0.9195',
    stages: [
      { id: 'extract', name: '影像质检与模糊帧剔除', detail: 'Laplacian 清晰度门控', duration: 600, log: '26 帧中自动剔除 1 帧运动模糊，保留 25/25 有效实拍帧' },
      { id: 'da3', name: 'DA3-BASE 保边几何推理', detail: '深度断层剔除 + 置信度过滤', duration: 750, log: 'DA3-BASE 生成 25,997 个保边三维锚点（含 24,813 增补点）' },
      { id: 'sim3', name: 'RANSAC Sim3 外参无损注入', detail: 'PyCOLMAP 4.2.1 · 25/25 注册', duration: 700, log: 'Sim3 内点率 91.95%（中位相对误差 0.64%），写入 sparse/0' },
      { id: 'gs', name: 'Brush v0.3.0 高斯场训练', detail: '2,000 steps · 3 SH bands', duration: 900, log: '收敛至 33,019 个高斯原语 · 留出 PSNR 22.30 dB / SSIM 0.9195' },
      { id: 'sog', name: 'PlayCanvas SOG 轻量化封装', detail: 'SplatTransform 3.12.0', duration: 600, log: '7.6 MiB PLY → 440.7 KB SOG 封装完成，装载真实自建 3DGS' },
    ],
  },
  dl3dv: {
    id: 'dl3dv',
    label: 'DL3DV 公开真实室内场景',
    short: 'DL3DV 室内',
    pointCloudUrl: '/showcase-media/dl3dv/points.glb',
    splatUrl: '/showcase-media/dl3dv/scene.sog',
    summary: '141,300 高斯 · 2.56 MiB SOG · 32/32 视角注册',
    stages: [
      { id: 'extract', name: '公开多视角序列校验', detail: 'DL3DV-32 真实室内 RGB', duration: 550, log: '32/32 视角全部通过清晰度与重投影校验' },
      { id: 'da3', name: 'DA3-BASE 稠密几何先验', detail: '多视一致性净化 + 标定对齐', duration: 700, log: '生成 200,000 点级保边室内结构点云（raw-calibrated）' },
      { id: 'sim3', name: 'RANSAC Sim3 注入 COLMAP', detail: '无损保持原始相机外参', duration: 650, log: '稀疏特征与 DA3 稠密几何完成 Sim3 融合注入' },
      { id: 'gs', name: 'Brush 8,000 步高清训练', detail: '全场景 141,300 高斯原语', duration: 900, log: '8,000 步高清收敛：货架细节与边界纹理完整保留' },
      { id: 'sog', name: 'SOG 极限压缩封装', detail: '31.8 MiB PLY → 2.56 MiB SOG', duration: 600, log: 'SOG v3 打包完成，准备装载 141K 高斯实时室内漫游' },
    ],
  },
  coffee: {
    id: 'coffee',
    label: 'H200 MuSHRoom Coffee Room 真实室内',
    short: 'H200 咖啡室',
    pointCloudUrl: '/showcase-media/dl3dv/points.glb',
    splatUrl: '/showcase-media/coffee-room/scene.sog',
    summary: '654,000 高斯 · 10.97 MB SOG（自 154.6 MB H200 PLY）',
    stages: [
      { id: 'extract', name: 'MuSHRoom 全视角序列载入', detail: 'iPhone + Kinect 双高度序列', duration: 550, log: '载入全量室内多高度标定序列（169 留出评测视角）' },
      { id: 'da3', name: '几何先验与法向约束初始化', detail: 'H200 Round-1 标准协议', duration: 700, log: '完成室内几何先验校验与深度边界掩膜生成' },
      { id: 'sim3', name: '相机位姿与尺度标定校验', detail: 'COLMAP 基准外参锁定', duration: 650, log: '跨高度视角重投影误差收敛至亚像素级' },
      { id: 'gs', name: 'H200 Splatfacto 30K 步实训', detail: '654,000 高斯原语 · 3 SH bands', duration: 900, log: 'H200 实训导出 154.6 MB 原始 PLY 权重' },
      { id: 'sog', name: 'SplatTransform SOG 压缩交付', detail: '154.6 MB → 10.97 MB（14× 压缩）', duration: 600, log: '压缩完成，正在装载 654K 高斯真实室内房间漫游' },
    ],
  },
  r7: {
    id: 'r7',
    label: 'R7 仿真标定环拍样件',
    short: 'R7 标定件',
    pointCloudUrl: R7_POINT_CLOUD_URL,
    splatUrl: R7_SPLAT_URL,
    posterUrl: R7_POSTER_URL,
    summary: '17,534 高斯 · 256 KB SOG · 前景 PSNR 30.43 dB',
    stages: [
      { id: 'extract', name: '24 机位环拍序列载入', detail: '15° 等角间隔 RGB-D 基准', duration: 500, log: '24 视角环拍序列完成载入与外参校验' },
      { id: 'da3', name: '体素融合与保边滤波', detail: '6 mm 体素网格净化', duration: 650, log: '融合生成 14,799 个高精度标定几何锚点' },
      { id: 'sim3', name: 'Sim3 基准对齐', detail: '仿真真值坐标系锁定', duration: 600, log: '坐标系对齐完成，准备启动高斯场重建' },
      { id: 'gs', name: 'Brush 2,400 步高斯重建', detail: '17,534 高斯原语', duration: 800, log: '24 视点环拍前景 PSNR 达 30.43 dB（较 9 视点 +17.19 dB）' },
      { id: 'sog', name: 'SOG 轻量化封装', detail: '256 KB 极速首帧资产', duration: 500, log: 'SOG 资产就绪，装载同源 3DGS 漫游器' },
    ],
  },
}

const STATIONS: { id: StationId; n: string; title: string; sub: string; badge?: string }[] = [
  { id: 'arm', n: '01', title: '机械臂主动观测', sub: '6-DOF 钛银逆解 · NBV 扫描' },
  { id: 'rover', n: '02', title: '平衡小车全景环拍', sub: 'STM32 底盘 + 拇指全景相机' },
  { id: 'multicam', n: '03', title: '多机位标定点云', sub: '三路相机收敛融合 · 贡献溯源' },
  { id: 'reconstruct', n: '04', title: '影像输入 · 3DGS 重现', sub: '自建 / DL3DV / H200 / 本地上传' },
  { id: 'compare', n: '05', title: '消融对比 · 卷帘精比', sub: '9 视点 vs 24 视点 · 多方法图版', badge: 'NEW' },
  { id: 'nbv', n: '06', title: '主动视点 · NBV 决策场', sub: '球面热力矩阵 · 权重实时调参', badge: 'NEW' },
  { id: 'gallery', n: '07', title: 'H200 实景 3DGS 展廊', sub: '654K / 141K / 33K 真机 SOG 漫游', badge: 'NEW' },
]

const THEME_OPTIONS: { id: PlatformTheme; label: string; dot: string }[] = [
  { id: 'ceramic', label: '瓷白', dot: '#f4f2ec' },
  { id: 'mist', label: '雾蓝', dot: '#dbe8f6' },
  { id: 'obsidian', label: '曜夜', dot: '#101727' },
]

interface SelfManifest {
  frames: string[]
  video: boolean
}

interface QueuedMedia {
  name: string
  url: string
  kind: 'image' | 'video'
  localObjectUrl?: boolean
}

function ExhibitSwitcher({ exhibitId, onSelect }: { exhibitId: ExhibitId; onSelect: (id: ExhibitId) => void }) {
  return (
    <div className="inline-flex items-center gap-1 rounded-full border border-white/15 bg-[#0b101d]/85 px-2 py-1 backdrop-blur-md">
      <span className="at-mono px-2 text-[10px] tracking-wider text-slate-400">扫描物体</span>
      {EXHIBITS.map((ex) => (
        <button
          key={ex.id}
          type="button"
          onClick={() => {
            onSelect(ex.id)
            toast.success(`3D 展件已实时切换为：${ex.short}`)
          }}
          className={`rounded-full px-2.5 py-1 text-[11.5px] transition cursor-pointer ${
            exhibitId === ex.id
              ? 'bg-[#e6b87d] text-[#07080a] font-semibold'
              : 'text-slate-300 hover:text-white'
          }`}
        >
          {ex.short}
        </button>
      ))}
    </div>
  )
}

export function PlatformPage() {
  const [params, setParams] = useSearchParams()
  const rawStation = params.get('station') as StationId | null
  const station: StationId = STATIONS.some((s) => s.id === rawStation) ? (rawStation as StationId) : 'arm'

  const platformTheme = useStudioStore((s) => s.platformTheme)
  const setPlatformTheme = useStudioStore((s) => s.setPlatformTheme)

  const setStation = (id: StationId) => {
    setParams({ station: id }, { replace: true })
  }

  // Selectable real 3D exhibit across Stations 01 / 02 / 03 (default: razor-sharp precision CAD turbine!)
  const [exhibitId, setExhibitId] = useState<ExhibitId>('cad')
  const activeExhibit = EXHIBITS.find((e) => e.id === exhibitId) ?? EXHIBITS[0]

  // Station 1: Arm
  const [armPaused, setArmPaused] = useState(false)
  const [armTele, setArmTele] = useState<ArmTelemetry>({
    joints: [14.2, 32.6, 61.5, -15.8, 40.4, 8.1],
    view: 1,
    total: 9,
    coverage: 0.28,
  })

  // Station 2: Rover + self-capture gallery
  const [roverTele, setRoverTele] = useState<RoverTelemetry>({
    station: 1,
    total: 8,
    heading: 90,
    speed: 0.42,
    coverage: 0.25,
  })
  const [selfData, setSelfData] = useState<SelfManifest | null>(null)
  const [lightbox, setLightbox] = useState<{ src: string; caption: string } | null>(null)

  useEffect(() => {
    if (!lightbox) return
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setLightbox(null) }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [lightbox])

  useEffect(() => {
    fetch('/self-capture/manifest.json')
      .then((r) => (r.ok ? r.json() : null))
      .then((d: SelfManifest | null) => { if (d) setSelfData(d) })
      .catch(() => {})
  }, [])

  // Station 3: Multi-cam
  const [activeCams, setActiveCams] = useState<boolean[]>([true, true, true])
  const [fused, setFused] = useState(true)

  const toggleCam = (idx: number) => {
    setActiveCams((prev) => {
      const next = prev.map((v, i) => (i === idx ? !v : v))
      if (!next.some(Boolean)) {
        toast.info('至少保留 1 个有效观测机位')
        return prev
      }
      toast.success(`机位 0${idx + 1} 已${next[idx] ? '接入点云融合' : '暂时屏蔽'}`)
      return next
    })
  }

  // Station 4: Ingest & Real 3DGS Reconstruction
  const fileInputRef = useRef<HTMLInputElement>(null)
  const [dragging, setDragging] = useState(false)
  const [reconSource, setReconSource] = useState<ReconSource>('self')
  const [queued, setQueued] = useState<QueuedMedia[]>([])
  const [running, setRunning] = useState(false)
  const [stageIdx, setStageIdx] = useState(-1)
  const [stagePct, setStagePct] = useState(0)
  const [backendBlocked, setBackendBlocked] = useState(false)
  const [logs, setLogs] = useState<{ text: string; tone?: 'ok' | 'hl' }[]>([
    { text: '[SYSTEM] 3DGS 重现管线待命。支持一键加载「自建实拍」「DL3DV 室内」「H200 咖啡室」「R7 样件」真实 3DGS，或上传新素材提交 GPU Worker。' },
  ])
  const [reconReady, setReconReady] = useState(false)
  const [resultView, setResultView] = useState<'splat' | 'pointcloud'>('splat')

  const queuedRef = useRef(queued)
  queuedRef.current = queued
  useEffect(() => () => {
    queuedRef.current.forEach((f) => { if (f.localObjectUrl) URL.revokeObjectURL(f.url) })
  }, [])

  const activeAsset: AssetSpec = reconSource === 'custom' ? ASSETS.self : ASSETS[reconSource]

  const addFiles = (files: FileList | null) => {
    if (!files || files.length === 0) return
    const added: QueuedMedia[] = []
    Array.from(files).forEach((f) => {
      if (f.type.startsWith('image/')) {
        added.push({ name: f.name, url: URL.createObjectURL(f), kind: 'image', localObjectUrl: true })
      } else if (f.type.startsWith('video/')) {
        added.push({ name: f.name, url: URL.createObjectURL(f), kind: 'video', localObjectUrl: true })
      }
    })
    if (added.length === 0) {
      toast.error('请上传图片（JPG/PNG/WEBP）或视频（MP4/MOV）文件')
      return
    }
    setReconSource('custom')
    setBackendBlocked(false)
    setQueued(added)
    setReconReady(false)
    setStageIdx(-1)
    setLogs([
      { text: `[CUSTOM UPLOAD] 已载入 ${added.length} 份全新本地素材（需连接本地 RTX 4060 / 云端 H200 后端算力训练）`, tone: 'hl' },
    ])
    toast.success(`已载入 ${added.length} 份全新本地素材`)
  }

  const loadPreset = (id: ReconAssetId) => {
    setReconSource(id)
    setBackendBlocked(false)
    setReconReady(false)
    setStageIdx(-1)
    setStagePct(0)
    if (id === 'self') {
      const frames = selfData?.frames ?? []
      const items: QueuedMedia[] = frames.slice(0, 18).map((f) => ({
        name: f,
        url: `/self-capture/${f}`,
        kind: 'image',
      }))
      if (selfData?.video) {
        items.unshift({ name: 'capture.mp4', url: '/self-capture/capture.mp4', kind: 'video' })
      }
      setQueued(items)
    } else {
      setQueued([])
    }
    setLogs([
      { text: `[DATASET] 已挂载真实数据：${ASSETS[id].label}`, tone: 'hl' },
      { text: `[ASSET] 关联真实训练产物：${ASSETS[id].summary}` },
    ])
    toast.success(`已切换重建数据源：${ASSETS[id].short}`)
  }

  const runPipeline = async () => {
    if (running) return
    setBackendBlocked(false)

    if (reconSource === 'custom') {
      setRunning(true)
      setLogs((prev) => [...prev, { text: '[CHECK] 正在探测本地/云端 3DGS GPU 算力后端 (/api/v1/health/ready)…', tone: 'hl' }])
      try {
        const res = await fetch('/api/v1/health/ready')
        if (!res.ok) throw new Error(`HTTP ${res.status}`)
        setRunning(false)
        setBackendBlocked(true)
        toast.success('已检测到后端算力在线，请前往「空间工作台」创建真实训练任务')
        setLogs((prev) => [...prev, { text: '  ✓ 后端 API 在线！请前往 /studio 提交真实 GPU 训练任务。', tone: 'ok' }])
      } catch {
        setRunning(false)
        setBackendBlocked(true)
        setLogs((prev) => [
          ...prev,
          { text: '[BLOCKED] 当前未连接 8000 端口后端与 Brush/H200 GPU Worker。', tone: 'hl' },
          { text: '  说明：浏览器 WebGL 无法对全新照片从零训练 3DGS，也不会用其他模型冒充结果。' },
        ])
        toast.warning('未检测到后端 GPU Worker，请先启动本地后端或体验已训练好的真实 3DGS 资产')
      }
      return
    }

    const spec = ASSETS[reconSource]
    setRunning(true)
    setReconReady(false)
    setLogs([{ text: `[START] 启动真实重建资产回放与校验：${spec.label}`, tone: 'hl' }])
    for (let i = 0; i < spec.stages.length; i++) {
      const st = spec.stages[i]
      setStageIdx(i)
      setStagePct(0)
      setLogs((prev) => [...prev, { text: `[0${i + 1}/05] ${st.name} — ${st.detail}` }])
      const ticks = 12
      for (let t = 1; t <= ticks; t++) {
        await new Promise((r) => setTimeout(r, st.duration / ticks))
        setStagePct(Math.round((t / ticks) * 100))
      }
      setLogs((prev) => [...prev, { text: `  ✓ ${st.log}`, tone: 'ok' }])
    }
    setStageIdx(spec.stages.length)
    setRunning(false)
    setReconReady(true)
    toast.success(`${spec.short} 真实 3DGS 资产装载完成！可拖拽 360° 自由漫游`)
  }

  const resetPipeline = () => {
    setReconReady(false)
    setStageIdx(-1)
    setStagePct(0)
  }

  return (
    <div className="plat">
      {/* ── LEFT INSTRUMENT RAIL (7 Visual Modules + 3 Color Themes) ── */}
      <aside className="plat-rail">
        <div className="plat-rail__title">
          <span className="at-kicker"><b>SYSTEM</b> PLATFORM</span>
          <h1>视觉载体与<br />重现系统平台</h1>
          <div className="plat-themes" role="group" aria-label="切换平台配色方案">
            {THEME_OPTIONS.map((t) => (
              <button
                key={t.id}
                type="button"
                className={`plat-theme-btn ${platformTheme === t.id ? 'on' : ''}`}
                onClick={() => setPlatformTheme(t.id)}
              >
                <i style={{ background: t.dot }} />
                {t.label}
              </button>
            ))}
          </div>
        </div>

        {STATIONS.map((s) => (
          <button
            key={s.id}
            type="button"
            className={`plat-station ${station === s.id ? 'active' : ''}`}
            onClick={() => setStation(s.id)}
          >
            <span className="n">{s.n}</span>
            <span className="t">
              {s.title}
              {s.badge && <span className="plat-station__badge">{s.badge}</span>}
            </span>
            <span className="s">{s.sub}</span>
          </button>
        ))}

        <div className="plat-rail__foot">
          <div>3D ENGINE · THREE.JS ORBIT + SUPERSPLAT</div>
          <div>
            真实 GPU 训练队列？<Link to="/studio">空间工作台 →</Link>
          </div>
          <div>
            91 项 H200 报表？<Link to="/lab">资产工作台 →</Link>
          </div>
        </div>
      </aside>

      {/* ── MAIN STAGE ── */}
      <main className="plat-main">
        {/* ══ STATION 01: ROBOT ARM ══ */}
        {station === 'arm' && (
          <>
            <section className="plat-stage">
              <RobotArmScene key={exhibitId} cloudUrl={activeExhibit.cloudUrl} onTelemetry={setArmTele} paused={armPaused} />
              <div className="plat-stage__head">
                <div>
                  <span className="at-kicker"><b>STATION 01</b> 6-DOF COLLABORATIVE ARM · SATIN TITANIUM</span>
                  <h2>六轴协作机械臂 · 主动视点扫描</h2>
                  <p>
                    基于球腕解析逆解与 Embodied-NBV 视点规划，机械臂末端携拇指相机沿最优弧线巡航，实时触发点云真彩增量显影。支持底部一键切换 4 种高精度三维展件，左键拖拽 360° 自由观察。
                  </p>
                </div>
              </div>
              <div className="plat-dock">
                <ExhibitSwitcher exhibitId={exhibitId} onSelect={setExhibitId} />
                <button
                  type="button"
                  className="plat-chip on"
                  style={{ ['--c' as string]: armPaused ? '#8fd3ff' : '#e6b87d' }}
                  onClick={() => {
                    setArmPaused((p) => {
                      toast(p ? '机械臂轨迹已恢复运行' : '机械臂已暂停在当前 NBV 视点')
                      return !p
                    })
                  }}
                >
                  <i />
                  {armPaused ? <Play className="w-3.5 h-3.5" /> : <Pause className="w-3.5 h-3.5" />}
                  {armPaused ? '恢复轨迹' : '暂停视点'}
                </button>
                <button
                  type="button"
                  className="plat-chip on"
                  style={{ ['--c' as string]: '#c8f169' }}
                  onClick={() => {
                    loadPreset(activeExhibit.reconPreset)
                    setStation('reconstruct')
                  }}
                >
                  <i />
                  进入 3DGS 重现 <ArrowUpRight className="w-3.5 h-3.5" />
                </button>
              </div>
              <div className="plat-side">
                <div className="tele at-frame">
                  <span className="at-corner" aria-hidden="true" />
                  <div className="tele__head">
                    <span className="live">机械臂运动学遥测</span>
                    <span>停位 {armTele.view}/{armTele.total}</span>
                  </div>
                  <div className="mb-2 text-[10.5px] leading-relaxed text-[#9e9a92]">
                    各轴实时转角（自动解算 6 轴逆运动学，保持镜头始终锁焦展件中心）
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
                      <span>点云增量覆盖率（NBV）</span>
                      <span className="text-[#ece7dc]">{Math.round(armTele.coverage * 100)}%</span>
                    </div>
                    <div className="track"><i style={{ width: `${Math.round(armTele.coverage * 100)}%` }} /></div>
                    <div className="mt-2 text-[10px] text-[#7d7a73]">
                      交互提示：左键拖拽旋转视角 · 滚轮缩放检视细节
                    </div>
                  </div>
                </div>
              </div>
            </section>
            <VisualRibbonStrip onJump={(s) => setStation(s as StationId)} />
          </>
        )}

        {/* ══ STATION 02: BALANCING ROVER + SELF-BUILT CAPTURE GALLERY ══ */}
        {station === 'rover' && (
          <>
            <section className="plat-stage">
              <RoverScene key={exhibitId} cloudUrl={activeExhibit.cloudUrl} onTelemetry={setRoverTele} />
              <div className="plat-stage__head">
                <div>
                  <span className="at-kicker"><b>STATION 02</b> STM32 ROVER + PANORAMIC THUMB CAM</span>
                  <h2>自平衡小车 · 全景环拍采集</h2>
                  <p>
                    双轮自平衡 STM32 载具顶部搭载高置式 SJCAM C100+ 拇指全景相机，按 8 个可达停位自动停驻并释放全景球采样脉冲。支持底部切换三维物体并拖拽 360° 观察。
                  </p>
                </div>
              </div>
              <div className="plat-dock">
                <ExhibitSwitcher exhibitId={exhibitId} onSelect={setExhibitId} />
              </div>
              <div className="plat-side">
                <div className="tele at-frame">
                  <span className="at-corner" aria-hidden="true" />
                  <div className="tele__head">
                    <span className="live">平衡小车姿态遥测</span>
                    <span>停位 {roverTele.station}/{roverTele.total}</span>
                  </div>
                  <div className="mb-2 text-[10.5px] text-[#9e9a92]">
                    STM32 闭环直立控制 · 到达可达停位自动触发全景拍摄
                  </div>
                  <div className="tele__joint">
                    <span>当前航向角</span>
                    <span className="bar"><i style={{ left: `${(roverTele.heading / 360) * 100}%` }} /></span>
                    <span className="v">{roverTele.heading.toFixed(0)}°</span>
                  </div>
                  <div className="tele__joint">
                    <span>巡航线速度</span>
                    <span className="bar"><i style={{ left: `${Math.min(roverTele.speed * 100, 96)}%` }} /></span>
                    <span className="v">{roverTele.speed.toFixed(2)} m/s</span>
                  </div>
                  <div className="tele__cov">
                    <div className="flex justify-between">
                      <span>360° 环拍覆盖进度</span>
                      <span className="text-[#ece7dc]">{Math.round(roverTele.coverage * 100)}%</span>
                    </div>
                    <div className="track"><i style={{ width: `${Math.round(roverTele.coverage * 100)}%` }} /></div>
                    <div className="tele__stations">
                      {Array.from({ length: roverTele.total }, (_, i) => (
                        <i key={i} className={i < roverTele.station ? 'on' : ''} />
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            </section>

            {/* Real self-built capture dataset */}
            <section className="plat-section">
              <div className="flex flex-wrap items-end justify-between gap-6">
                <div>
                  <span className="at-kicker"><b>REAL FIELD DATA</b> SELF-BUILT CAPTURE SET</span>
                  <h3 className="at-display mt-2 text-2xl">
                    团队自建实拍素材库（{selfData?.frames.length ?? 26} 视角原图 + 环拍视频）
                  </h3>
                </div>
                <button
                  type="button"
                  className="inline-flex items-center gap-2 rounded-full bg-[var(--pl-accent)] px-4 py-2 text-xs font-medium text-white hover:opacity-90 transition cursor-pointer"
                  onClick={() => {
                    loadPreset('self')
                    setStation('reconstruct')
                  }}
                >
                  查看该自建素材真实 3DGS 重建 <ArrowUpRight className="w-4 h-4" />
                </button>
              </div>

              {selfData?.video && (
                <div className="mt-6 grid gap-6 lg:grid-cols-[1.2fr_1fr] items-center rounded-xl border border-[var(--pl-line)] bg-[var(--pl-bg)] p-4">
                  <video
                    src="/self-capture/capture.mp4"
                    controls
                    muted
                    playsInline
                    className="w-full max-h-[340px] rounded-lg bg-black object-contain"
                  />
                  <div className="space-y-3">
                    <span className="at-kicker"><b>VIDEO STREAM</b> CONTINUOUS ORBIT</span>
                    <h4 className="at-display text-xl">实机环绕采集原片</h4>
                    <p className="text-sm leading-relaxed text-[var(--pl-sub)]">
                      真实环境下连续环绕拍摄的原始视频流，供系统按清晰度与视差阈值自动抽帧，与静态多角度原图共同输入 DA3-BASE 与 Brush 3DGS 重建（已产出 33,019 高斯实景资产，SSIM 0.9195）。
                    </p>
                    <div className="at-mono text-xs text-[var(--pl-mute)] space-y-1">
                      <div>SOURCE: /self-capture/capture.mp4</div>
                      <div>3DGS ASSET: /self-capture/scene.sog (440.7 KB)</div>
                    </div>
                  </div>
                </div>
              )}

              <div className="plat-grid">
                {(selfData?.frames ?? []).map((fname, idx) => (
                  <button
                    key={fname}
                    type="button"
                    className="plat-thumb text-left"
                    onClick={() => setLightbox({ src: `/self-capture/${fname}`, caption: `自建实拍视角 #${String(idx + 1).padStart(2, '0')} · ${fname}` })}
                  >
                    <img src={`/self-capture/${fname}`} alt={`自建实拍视角 ${idx + 1}`} loading="lazy" />
                    <span>VIEW {String(idx + 1).padStart(2, '0')}</span>
                  </button>
                ))}
              </div>
            </section>
          </>
        )}

        {/* ══ STATION 03: MULTI-CAM RIG ══ */}
        {station === 'multicam' && (
          <>
            <section className="plat-stage">
              <MultiCamScene key={exhibitId} cloudUrl={activeExhibit.cloudUrl} active={activeCams} fused={fused} />
              <div className="plat-stage__head">
                <div>
                  <span className="at-kicker"><b>STATION 03</b> CALIBRATED MULTI-VIEW CLOUD</span>
                  <h2>多机位收敛标定 · 视角贡献溯源</h2>
                  <p>
                    三路标定机位协同凝视目标，实时开关任意机位即可观察点云覆盖缺口与互补增益，支持一键切换三维展件及拖拽 360° 检视。
                  </p>
                </div>
              </div>
              <div className="plat-dock">
                <ExhibitSwitcher exhibitId={exhibitId} onSelect={setExhibitId} />
                {[0, 1, 2].map((i) => (
                  <button
                    key={i}
                    type="button"
                    className={`plat-chip ${activeCams[i] ? 'on' : ''}`}
                    style={{ ['--c' as string]: RIG_COLORS[i] }}
                    onClick={() => toggleCam(i)}
                  >
                    <i />
                    机位 0{i + 1} {activeCams[i] ? '开' : '关'}
                  </button>
                ))}
                <button
                  type="button"
                  className={`plat-chip ${fused ? 'on' : ''}`}
                  style={{ ['--c' as string]: '#ece7dc' }}
                  onClick={() => {
                    setFused((f) => {
                      toast.success(!f ? '已切换至真彩融合点云模式' : '已切换至机位贡献着色模式')
                      return !f
                    })
                  }}
                >
                  <i />
                  {fused ? '真彩融合' : '按机位着色'}
                </button>
              </div>
              <div className="plat-side">
                <div className="tele at-frame">
                  <span className="at-corner" aria-hidden="true" />
                  <div className="tele__head">
                    <span className="live">多机位融合遥测</span>
                    <span>{activeCams.filter(Boolean).length} / 3 在线</span>
                  </div>
                  <div className="space-y-2 text-[#bdb8ad]">
                    <div className="flex justify-between">
                      <span>当前展件</span>
                      <span className="text-[#ece7dc]">{activeExhibit.short}</span>
                    </div>
                    <div className="flex justify-between">
                      <span>有效视角占比</span>
                      <span className="text-[#ece7dc]">{Math.round((activeCams.filter(Boolean).length / 3) * 100)}%</span>
                    </div>
                    <div className="flex justify-between">
                      <span>着色模式</span>
                      <span className="text-[#ece7dc]">{fused ? '真彩融合 RGB' : '按机位来源着色'}</span>
                    </div>
                    <div className="flex justify-between">
                      <span>Sim3 对齐误差</span>
                      <span className="text-[#c8f169]">0.64%</span>
                    </div>
                  </div>
                </div>
              </div>
            </section>
            <VisualRibbonStrip onJump={(s) => setStation(s as StationId)} />
          </>
        )}

        {/* ══ STATION 04: REAL 3DGS RECONSTRUCTION ══ */}
        {station === 'reconstruct' && (
          <>
            <section className="plat-stage">
              <div className="plat-stage__head">
                <div>
                  <span className="at-kicker"><b>STATION 04</b> DA3-BASE → SIM3 → BRUSH 3DGS → SOG</span>
                  <h2>真实 3DGS 重建与资产检视</h2>
                  <p>
                    直接挂载团队自建实拍物（33K 高斯）、DL3DV 室内大场景（141K 高斯）、H200 MuSHRoom 咖啡室（654K 高斯）与 R7 标定样件的真实 SOG 资产；上传全新素材则自动检测后端算力。
                  </p>
                </div>
                {reconReady && (
                  <div className="pointer-events-auto flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      className={`plat-chip ${resultView === 'splat' ? 'on' : ''}`}
                      style={{ ['--c' as string]: '#e6b87d' }}
                      onClick={() => setResultView('splat')}
                    >
                      <i /> 3DGS 高斯漫游（{activeAsset.short}）
                    </button>
                    <button
                      type="button"
                      className={`plat-chip ${resultView === 'pointcloud' ? 'on' : ''}`}
                      style={{ ['--c' as string]: '#8fd3ff' }}
                      onClick={() => setResultView('pointcloud')}
                    >
                      <i /> DA3 融合点云
                    </button>
                    <button
                      type="button"
                      className="plat-chip on"
                      style={{ ['--c' as string]: '#ece7dc' }}
                      onClick={resetPipeline}
                    >
                      <RotateCcw className="w-3.5 h-3.5" /> 返回素材台
                    </button>
                  </div>
                )}
              </div>

              {reconReady ? (
                <div className="pipe-result pt-28">
                  {resultView === 'splat' ? (
                    <SuperSplatFrame key={activeAsset.splatUrl} urls={[activeAsset.splatUrl]} posterUrl={activeAsset.posterUrl} />
                  ) : (
                    <Suspense fallback={<div className="grid h-full place-items-center at-mono text-xs text-[#7d7a73]">LOADING POINT CLOUD…</div>}>
                      <PointCloudViewer key={activeAsset.pointCloudUrl} url={activeAsset.pointCloudUrl} />
                    </Suspense>
                  )}
                </div>
              ) : (
                <div className="ingest">
                  <div
                    className={`ingest__drop ${dragging ? 'drag' : ''}`}
                    onDragOver={(e) => { e.preventDefault(); setDragging(true) }}
                    onDragLeave={() => setDragging(false)}
                    onDrop={(e) => { e.preventDefault(); setDragging(false); addFiles(e.dataTransfer.files) }}
                  >
                    <input
                      ref={fileInputRef}
                      type="file"
                      multiple
                      accept="image/*,video/*"
                      className="hidden"
                      onChange={(e) => addFiles(e.target.files)}
                    />
                    <div className="icon"><UploadCloud className="w-6 h-6 text-[#e6b87d]" /></div>
                    <div className="big">选择已训练真实 3DGS 资产，或上传新素材</div>
                    <div className="at-mono text-xs text-[#9d9a92]">
                      {reconSource === 'custom'
                        ? `已选择 ${queued.length} 份全新本地文件（需 GPU 后端算力从零训练）`
                        : `当前选中：${activeAsset.label} · ${activeAsset.summary}`}
                    </div>

                    <div className="flex flex-wrap justify-center gap-2 mt-2">
                      <button type="button" className={`at-btn ${reconSource === 'self' ? 'at-btn--ember' : ''}`} onClick={() => loadPreset('self')}>
                        <Film className="w-3.5 h-3.5" /> 自建实拍（33K）
                      </button>
                      <button type="button" className={`at-btn ${reconSource === 'dl3dv' ? 'at-btn--ember' : ''}`} onClick={() => loadPreset('dl3dv')}>
                        <Box className="w-3.5 h-3.5" /> DL3DV 室内（141K）
                      </button>
                      <button type="button" className={`at-btn ${reconSource === 'coffee' ? 'at-btn--ember' : ''}`} onClick={() => loadPreset('coffee')}>
                        H200 咖啡室（654K）
                      </button>
                      <button type="button" className={`at-btn ${reconSource === 'r7' ? 'at-btn--ember' : ''}`} onClick={() => loadPreset('r7')}>
                        R7 标定件（17K）
                      </button>
                      <button type="button" className="at-btn" onClick={() => fileInputRef.current?.click()}>
                        <Images className="w-3.5 h-3.5" /> 上传新照片/视频
                      </button>
                    </div>

                    {queued.length > 0 && (
                      <div className="ingest__files">
                        {queued.map((item, i) =>
                          item.kind === 'video' ? (
                            <video key={i} src={item.url} muted playsInline />
                          ) : (
                            <img key={i} src={item.url} alt={item.name} />
                          ),
                        )}
                      </div>
                    )}
                  </div>

                  <div className="ingest__run">
                    <div className="flex items-center justify-between mb-3">
                      <span className="at-kicker"><b>PIPELINE</b> {reconSource === 'custom' ? 'GPU WORKER DISPATCH' : activeAsset.short}</span>
                      <button
                        type="button"
                        disabled={running}
                        className="at-btn at-btn--ember"
                        onClick={() => void runPipeline()}
                      >
                        <Sparkles className="w-4 h-4" />
                        {running ? '执行中…' : reconSource === 'custom' ? '检测算力并提交' : '启动 3DGS 重现'}
                      </button>
                    </div>

                    {backendBlocked && (
                      <div className="mb-3 rounded-lg border border-amber-400/40 bg-amber-500/10 p-3 text-xs leading-relaxed text-amber-100">
                        <div className="flex items-center gap-2 font-medium text-amber-300">
                          <AlertTriangle className="h-4 w-4 shrink-0" />
                          全新素材需要本地 RTX 4060 / 云端 H200 后端算力训练
                        </div>
                        <p className="mt-1.5 text-amber-100/80">
                          当前处于纯前端静态预览模式，不会用无关模型冒充你的上传结果。可运行 <code className="rounded bg-black/40 px-1">scripts/start-local.ps1</code> 启动后端并在 <Link to="/studio" className="underline text-[#8fd3ff]">空间工作台 (/studio)</Link> 提交真实训练。
                        </p>
                      </div>
                    )}

                    <div>
                      {activeAsset.stages.map((st, idx) => {
                        const done = stageIdx > idx
                        const active = stageIdx === idx && running
                        return (
                          <div key={st.id} className={`pipe-step ${done ? 'done' : active ? 'run' : ''}`}>
                            <span className="st">{done ? <Check className="w-3 h-3" /> : `0${idx + 1}`}</span>
                            <div>
                              <div>{st.name}</div>
                              <div className="at-mono text-[10.5px] text-[#7d7a73]">{st.detail}</div>
                            </div>
                            <span className="meta">
                              {done ? 'DONE' : active ? `${stagePct}%` : 'WAIT'}
                            </span>
                            {(active || done) && (
                              <div className="bar"><i style={{ width: done ? '100%' : `${stagePct}%` }} /></div>
                            )}
                          </div>
                        )
                      })}
                    </div>

                    <div className="pipe-log" role="log" aria-live="polite">
                      {logs.map((l, i) => (
                        <div key={i} className={l.tone}>{l.text}</div>
                      ))}
                    </div>
                  </div>
                </div>
              )}
            </section>
            <VisualRibbonStrip onJump={(s) => setStation(s as StationId)} />
          </>
        )}

        {/* ══ STATION 05: SPLIT-CURTAIN ABLATION COMPARATOR ══ */}
        {station === 'compare' && (
          <CompareCurtainModule onZoom={(src, caption) => setLightbox({ src, caption })} />
        )}

        {/* ══ STATION 06: INTERACTIVE NBV HEATMAP & CURVE ══ */}
        {station === 'nbv' && <NbvDecisionModule />}

        {/* ══ STATION 07: H200 & LOCAL 3DGS SPLAT GALLERY ══ */}
        {station === 'gallery' && <H200GalleryModule />}
      </main>

      {/* Lightbox */}
      {lightbox && (
        <div className="at-lightbox" onClick={() => setLightbox(null)} role="dialog" aria-modal="true">
          <figure onClick={(e) => e.stopPropagation()} className="relative">
            <button
              type="button"
              onClick={() => setLightbox(null)}
              className="absolute -top-10 right-0 text-white/80 hover:text-white inline-flex items-center gap-1 at-mono text-xs cursor-pointer"
            >
              <X className="w-4 h-4" /> ESC / 关闭
            </button>
            <img src={lightbox.src} alt={lightbox.caption} />
            <figcaption>{lightbox.caption}</figcaption>
          </figure>
        </div>
      )}
    </div>
  )
}
