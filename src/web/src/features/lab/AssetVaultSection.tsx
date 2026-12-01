import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react'
import {
  Box,
  Camera,
  Check,
  Copy,
  Cpu,
  Film,
  Fingerprint,
  Layers,
  RotateCcw,
  SlidersHorizontal,
  Sparkles,
  Terminal,
} from 'lucide-react'
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { toast } from 'sonner'
import SuperSplatFrame from '../../engine3d/SuperSplatFrame'
import { R7, R7_POINT_CLOUD_URL, R7_POSTER_URL, R7_SPLAT_URL, r7FrameUrl } from '../showcase/media'
import type { H200WeightMetric, LightboxPayload } from './types'

const PointCloudViewer = lazy(() => import('../../engine3d/PointCloudViewer'))

export interface VaultAsset {
  id: string
  group: 'h200' | 'local'
  h200Key?: 'coffee-dn' | 'coffee-splatfacto' | 'koivu-dn'
  sceneKey: string
  title: string
  short: string
  badge: string
  accent: string
  formats: { ext: string; tone: string }[]
  sogUrl: string
  glbUrl?: string
  posterUrl?: string
  hasRawMedia?: 'self' | 'r7'
  hasCurtain?: boolean
  sogMb: number
  plyMb: number
  sogLabel: string
  plyLabel: string
  ratio: string
  gaussians: string
  presets: string[]
  lineage: { step: string; name: string; val: string }[]
  fallbackStats: { psnr: string; ssim: string; geo: string; geoLabel: string; hitOrGain: string; hitLabel: string; views: string }
  desc: string
}

export const VAULT_ASSETS: VaultAsset[] = [
  {
    id: 'coffee-dn',
    group: 'h200',
    h200Key: 'coffee-dn',
    sceneKey: 'coffee_room',
    title: 'H200 · MuSHRoom Coffee Room（DN-Splatter）',
    short: 'Coffee · DN',
    badge: 'H200 几何最优 · 216K',
    accent: '#2563eb',
    formats: [
      { ext: '.SOG', tone: '#2563eb' },
      { ext: '.PLY', tone: '#0284c7' },
      { ext: '.JSON', tone: '#0d9488' },
      { ext: '.SH', tone: '#7c3aed' },
    ],
    sogUrl: '/showcase-media/coffee-room-dn/scene.sog',
    sogMb: 2.7,
    plyMb: 226.1,
    sogLabel: '2.7 MB SOG',
    plyLabel: '226.1 MB PLY',
    ratio: '83.7× 压缩',
    gaussians: '216K 高斯',
    presets: ['全屋切面全景', '室内近景漫游', '对角广角'],
    lineage: [
      { step: '01', name: '输入序列', val: 'MuSHRoom 双高' },
      { step: '02', name: '几何监督', val: 'Depth + Normal' },
      { step: '03', name: '留出协议', val: '169 固定视角' },
      { step: '04', name: 'H200 训练', val: '30K · 226 MB' },
      { step: '05', name: 'SOG 封装', val: '2.7 MB (83.7×)' },
    ],
    fallbackStats: {
      psnr: '22.24 dB',
      ssim: '0.7982',
      geo: '4.57 cm',
      geoLabel: '深度误差 Z-MAE',
      hitOrGain: '77.9%',
      hitLabel: '5cm 几何命中率',
      views: '169 留出视角',
    },
    desc: 'H200 第一轮实训 DN-Splatter 权重，经 Z-up 扶正与室内广角标定压缩至 2.7 MB SOG。深度 Z-MAE 仅 4.57 cm（较纯 3DGS 16.81 cm 降低 3.68×），5cm 命中率高达 77.9%。',
  },
  {
    id: 'coffee-splatfacto',
    group: 'h200',
    h200Key: 'coffee-splatfacto',
    sceneKey: 'coffee_room',
    title: 'H200 · MuSHRoom Coffee Room（Splatfacto）',
    short: 'Coffee · Splatfacto',
    badge: 'H200 纹理最优 · 156K',
    accent: '#ea580c',
    formats: [
      { ext: '.SOG', tone: '#2563eb' },
      { ext: '.PLY', tone: '#ea580c' },
      { ext: '.JSON', tone: '#0d9488' },
      { ext: '.SH', tone: '#7c3aed' },
    ],
    sogUrl: '/showcase-media/coffee-room/scene.sog',
    sogMb: 2.0,
    plyMb: 154.6,
    sogLabel: '2.0 MB SOG',
    plyLabel: '154.6 MB PLY',
    ratio: '77.3× 压缩',
    gaussians: '156K 高斯',
    presets: ['全屋切面全景', '室内近景漫游', '对角广角'],
    lineage: [
      { step: '01', name: '输入序列', val: 'MuSHRoom 双高' },
      { step: '02', name: '渲染底座', val: 'Nerfstudio 3DGS' },
      { step: '03', name: '留出协议', val: '169 固定视角' },
      { step: '04', name: 'H200 训练', val: '30K · 154.6 MB' },
      { step: '05', name: 'SOG 封装', val: '2.0 MB (77.3×)' },
    ],
    fallbackStats: {
      psnr: '22.60 dB',
      ssim: '0.7997',
      geo: '10.41 cm',
      geoLabel: '深度误差 Z-MAE',
      hitOrGain: '46.6%',
      hitLabel: '5cm 几何命中率',
      views: '169 留出视角',
    },
    desc: '同场景 H200 Splatfacto 权重，采用与 DN-Splatter 一致的室内标定机位，方便在同一视角下直观比较纹理保真（PSNR 22.60 dB / Edge MAE 0.0584）与几何精度的权衡。',
  },
  {
    id: 'koivu-dn',
    group: 'h200',
    h200Key: 'koivu-dn',
    sceneKey: 'koivu',
    title: 'H200 · MuSHRoom Koivu（16 稀疏视角 DN-RGB）',
    short: 'Koivu · 16 稀疏',
    badge: 'H200 稀疏挑战 · 779K',
    accent: '#7c3aed',
    formats: [
      { ext: '.SOG', tone: '#2563eb' },
      { ext: '.PLY', tone: '#7c3aed' },
      { ext: '.JSON', tone: '#0d9488' },
      { ext: '.SH', tone: '#7c3aed' },
    ],
    sogUrl: '/showcase-media/koivu-dn/scene.sog',
    sogMb: 9.6,
    plyMb: 235.3,
    sogLabel: '9.6 MB SOG',
    plyLabel: '235.3 MB PLY',
    ratio: '24.5× 压缩',
    gaussians: '779K 高斯',
    presets: ['室内主视角', '对角宽景', '高角俯视'],
    lineage: [
      { step: '01', name: '稀疏输入', val: '仅 16 帧分散' },
      { step: '02', name: '空间尺度', val: '7×8 m 大室内' },
      { step: '03', name: '留出协议', val: '150 留出视角' },
      { step: '04', name: 'H200 训练', val: '30K · 235.3 MB' },
      { step: '05', name: 'SOG 封装', val: '9.6 MB (24.5×)' },
    ],
    fallbackStats: {
      psnr: '20.53 dB',
      ssim: '0.7385',
      geo: '26.99 cm',
      geoLabel: '16 稀疏 Z-MAE',
      hitOrGain: '16.4%',
      hitLabel: '5cm 几何命中率',
      views: '150 留出视角',
    },
    desc: '源自 H200 第一轮 Koivu 房间极稀疏 16 视角（spread16）协议实训产物，完整保留 779K 高斯原语并压缩至 9.6 MB SOG，呈现稀疏预算下大空间的重建边界。',
  },
  {
    id: 'dl3dv',
    group: 'local',
    sceneKey: 'dl3dv',
    title: 'RTX 4060 · DL3DV-32 公开真实室内',
    short: 'DL3DV 室内',
    badge: '本地 8GB · 141K',
    accent: '#0284c7',
    formats: [
      { ext: '.SOG', tone: '#2563eb' },
      { ext: '.GLB', tone: '#0284c7' },
      { ext: '.PLY', tone: '#64748b' },
    ],
    sogUrl: '/showcase-media/dl3dv/scene.sog',
    glbUrl: '/showcase-media/dl3dv/points.glb',
    sogMb: 2.56,
    plyMb: 31.8,
    sogLabel: '2.56 MB SOG',
    plyLabel: '31.8 MB PLY',
    ratio: '12.4× 压缩',
    gaussians: '141K 高斯',
    presets: ['标定主视角', '中景细节', '广角总览'],
    lineage: [
      { step: '01', name: '公开序列', val: 'DL3DV 32 视角' },
      { step: '02', name: 'DA3 先验', val: '200K 保边点云' },
      { step: '03', name: 'Sim3 注入', val: '32/32 注册' },
      { step: '04', name: 'Brush 训练', val: '8K steps · 4060' },
      { step: '05', name: '双资产交付', val: 'SOG + GLB' },
    ],
    fallbackStats: {
      psnr: '26.80 dB',
      ssim: '0.8850',
      geo: '32 / 32',
      geoLabel: 'COLMAP 全视角注册',
      hitOrGain: '12.4×',
      hitLabel: 'PLY → SOG 压缩',
      views: '8,000 步收敛',
    },
    desc: '本地消费级 RTX 4060（8 GB）跑通的 DA3-BASE → RANSAC Sim3 → Brush 8,000 步 → SOG 全链路资产，同时提供高精度 `.glb` 点云骨架与 `.sog` 实景漫游切换。',
  },
  {
    id: 'self',
    group: 'local',
    sceneKey: 'cheese25',
    title: '团队自建实拍物（26 原图 + 环拍视频）',
    short: '自建实拍物',
    badge: '自建实拍 · 33K',
    accent: '#0d9488',
    formats: [
      { ext: '.SOG', tone: '#2563eb' },
      { ext: '.GLB', tone: '#0284c7' },
      { ext: '.MP4', tone: '#0d9488' },
      { ext: '.WEBP×26', tone: '#d97706' },
    ],
    sogUrl: '/self-capture/scene.sog',
    glbUrl: '/self-capture/points.glb',
    hasRawMedia: 'self',
    sogMb: 0.44,
    plyMb: 7.6,
    sogLabel: '440.7 KB SOG',
    plyLabel: '7.6 MB PLY',
    ratio: '17.6× 压缩',
    gaussians: '33K 高斯',
    presets: ['默认环绕视角'],
    lineage: [
      { step: '01', name: '实拍采集', val: 'MP4 + 26 原图' },
      { step: '02', name: '清晰度门控', val: '剔除模糊 → 25 帧' },
      { step: '03', name: 'DA3 增补', val: '+24,813 几何锚点' },
      { step: '04', name: 'Sim3 + Brush', val: '内点率 91.95%' },
      { step: '05', name: '多模态交付', val: '440.7 KB SOG' },
    ],
    fallbackStats: {
      psnr: '23.43 dB',
      ssim: '0.9207',
      geo: '91.95%',
      geoLabel: 'RANSAC Sim3 内点率',
      hitOrGain: '+3.70 dB',
      hitLabel: 'DA3 初始化增益',
      views: '25 有效实拍帧',
    },
    desc: '团队桌面自建实拍全链路资产：支持在同一舞台无缝检视 3DGS 高斯场、DA3 融合点云（.glb）、原始环拍视频（capture.mp4）及 26 帧多视角接触表。',
  },
  {
    id: 'r7',
    group: 'local',
    sceneKey: 'sim_r7',
    title: 'R7 24 视点主动环拍标定样件',
    short: 'R7 标定样件',
    badge: '主动环拍 · +17.19 dB',
    accent: '#d97706',
    formats: [
      { ext: '.SOG', tone: '#2563eb' },
      { ext: '.GLB', tone: '#0284c7' },
      { ext: '.WEBP×24', tone: '#d97706' },
      { ext: 'DIFF', tone: '#e11d48' },
    ],
    sogUrl: R7_SPLAT_URL,
    glbUrl: R7_POINT_CLOUD_URL,
    posterUrl: R7_POSTER_URL,
    hasRawMedia: 'r7',
    hasCurtain: true,
    sogMb: 0.256,
    plyMb: 2.5,
    sogLabel: '256 KB SOG',
    plyLabel: '2.5 MB PLY',
    ratio: '10.0× 压缩',
    gaussians: '17.5K 高斯',
    presets: ['标定主视角'],
    lineage: [
      { step: '01', name: '环拍采集', val: '24 机位 · 15° 步长' },
      { step: '02', name: '体素融合', val: '6mm · 14,799 点' },
      { step: '03', name: 'Brush 2.4K', val: '17,534 高斯' },
      { step: '04', name: '172.5° 留出', val: '13.24 → 30.43 dB' },
      { step: '05', name: '极速资产', val: '256 KB SOG' },
    ],
    fallbackStats: {
      psnr: '30.43 dB',
      ssim: '0.9420',
      geo: '+17.19 dB',
      geoLabel: '较 9 视点正拍跃升',
      hitOrGain: '256 KB',
      hitLabel: '极速首帧 SOG',
      views: '24 等角机位',
    },
    desc: '验证 Embodied-NBV 24 视点主动环拍相比 9 视点被动前拍跨越式质量提升（+17.19 dB）的标定基准，支持 3DGS、点云、24 帧环拍序列与卷帘精比四态切换。',
  },
]

interface SelfManifest {
  frames: string[]
  video: boolean
}

type StageMode = 'splat' | 'pointcloud' | 'media' | 'curtain'

interface AssetVaultSectionProps {
  weights: Record<string, H200WeightMetric>
  selectedAssetId: string
  onSelectAssetId: (id: string) => void
  onOpenLightbox: (payload: LightboxPayload) => void
  onJumpToAnalyticsScene?: (scene: string) => void
}

export function AssetVaultSection({
  weights,
  selectedAssetId,
  onSelectAssetId,
  onOpenLightbox,
}: AssetVaultSectionProps) {
  const [filter, setFilter] = useState<'all' | 'h200' | 'local'>('all')
  const [stageMode, setStageMode] = useState<StageMode>('splat')
  const [preset, setPreset] = useState(0)
  const [resetTick, setResetTick] = useState(0)
  const [trendMetric, setTrendMetric] = useState<'psnr' | 'z_mae_cm'>('psnr')
  const [showCmd, setShowCmd] = useState(false)
  const [copiedCmd, setCopiedCmd] = useState(false)
  const [selfData, setSelfData] = useState<SelfManifest | null>(null)

  // Split curtain state for R7
  const curtainRef = useRef<HTMLDivElement>(null)
  const [split, setSplit] = useState(52)
  const [draggingSplit, setDraggingSplit] = useState(false)

  useEffect(() => {
    fetch('/self-capture/manifest.json')
      .then((r) => (r.ok ? r.json() : null))
      .then((d: SelfManifest | null) => { if (d) setSelfData(d) })
      .catch(() => {})
  }, [])

  const visibleList = useMemo(
    () => (filter === 'all' ? VAULT_ASSETS : VAULT_ASSETS.filter((a) => a.group === filter)),
    [filter],
  )

  const current = VAULT_ASSETS.find((a) => a.id === selectedAssetId) ?? VAULT_ASSETS[0]
  const h200Data = current.h200Key ? weights[current.h200Key] : undefined

  // Reset stage mode if newly selected asset doesn't support current mode
  useEffect(() => {
    if (stageMode === 'pointcloud' && !current.glbUrl) setStageMode('splat')
    if (stageMode === 'media' && !current.hasRawMedia) setStageMode('splat')
    if (stageMode === 'curtain' && !current.hasCurtain) setStageMode('splat')
    setPreset(0)
    setResetTick((t) => t + 1)
  }, [current.id, current.glbUrl, current.hasRawMedia, current.hasCurtain, stageMode])

  const coffeeCompare = useMemo(() => {
    const keys = [
      { key: 'coffee-dn', name: 'DN-Splatter', color: '#2563eb' },
      { key: 'coffee-splatfacto', name: 'Splatfacto', color: '#ea580c' },
      { key: 'coffee-3dgs', name: '3DGS 2023', color: '#475569' },
    ]
    return keys
      .map((k) => (weights[k.key] ? { ...k, ...weights[k.key] } : null))
      .filter((x): x is NonNullable<typeof x> => Boolean(x))
  }, [weights])

  const handleCopyCmd = () => {
    if (!h200Data?.train_cmd) return
    navigator.clipboard
      .writeText(h200Data.train_cmd)
      .then(() => {
        setCopiedCmd(true)
        toast.success('已复制 H200 复现训练指令（train-command.sh）')
        setTimeout(() => setCopiedCmd(false), 1800)
      })
      .catch(() => toast.error('复制失败，请手动选中复制'))
  }

  const updateSplit = (clientX: number) => {
    const rect = curtainRef.current?.getBoundingClientRect()
    if (!rect || rect.width <= 0) return
    setSplit(Math.min(Math.max(((clientX - rect.left) / rect.width) * 100, 5), 95))
  }

  const maxBarMb = Math.max(current.plyMb, current.group === 'h200' ? 1001.9 : current.plyMb)

  return (
    <section className="lb-card space-y-5">
      <div className="lb-sec-head">
        <div>
          <span className="lb-kicker">CABIN 01 · MULTIMODAL 3D ASSET VAULT</span>
          <h2 className="mt-1.5">多模态 3D 资产金库 · 全格式同屏检视</h2>
          <p>
            汇集第一轮 H200 实训权重（.PLY → .SOG 最高 83.7× 压缩）与本地 RTX 4060 / 团队自建全格式产物：一键在同一舞台自由切换 3DGS 高斯漫游、DA3 点云骨架、环拍原片/多视角序列与留出卷帘精比。
          </p>
        </div>
        <div className="lb-seg" role="tablist" aria-label="资产来源筛选">
          {[
            { id: 'all', label: '全部资产 (6)' },
            { id: 'h200', label: 'H200 第一轮实训 (3)' },
            { id: 'local', label: '本地 4060 · 自建 (3)' },
          ].map((f) => (
            <button
              key={f.id}
              type="button"
              className={filter === f.id ? 'on' : ''}
              onClick={() => setFilter(f.id as 'all' | 'h200' | 'local')}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      {/* 6 Asset Selector Cards */}
      <div className="lb-vault-grid">
        {visibleList.map((item) => {
          const active = item.id === current.id
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectAssetId(item.id)}
              className={`lb-vault-item ${active ? 'on' : ''}`}
            >
              <div className="flex items-center justify-between gap-2 w-full">
                <span
                  className="at-mono text-[10px] font-semibold px-2 py-0.5 rounded-full"
                  style={{
                    color: item.accent,
                    background: `${item.accent}18`,
                  }}
                >
                  {item.badge}
                </span>
                <span className="at-mono text-[10px] font-semibold px-2 py-0.5 rounded-md bg-[var(--lb-teal-soft)] text-[var(--lb-teal)]">
                  {item.ratio}
                </span>
              </div>
              <div className="font-semibold text-[13.5px] leading-snug text-[var(--lb-ink)]">
                {item.title}
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {item.formats.map((fmt) => (
                  <span
                    key={fmt.ext}
                    className="at-mono text-[9.5px] font-semibold px-1.5 py-0.5 rounded"
                    style={{
                      color: fmt.tone,
                      background: `${fmt.tone}14`,
                      border: `1px solid ${fmt.tone}2e`,
                    }}
                  >
                    {fmt.ext}
                  </span>
                ))}
              </div>
              <div className="mt-auto pt-1.5 border-t border-[var(--lb-line)] flex items-center justify-between w-full at-mono text-[10.5px] text-[var(--lb-mute)]">
                <span>{item.sogLabel} ← {item.plyLabel}</span>
                <span className="font-semibold text-[var(--lb-ink)]">{item.fallbackStats.psnr}</span>
              </div>
            </button>
          )
        })}
      </div>

      {/* Main Split: 3D/Multi-Format Stage (Left) + Provenance & Telemetry (Right) */}
      <div className="grid gap-5 xl:grid-cols-[1.5fr_1fr] items-start">
        {/* LEFT STAGE */}
        <div className="lb-stage-shell">
          {/* Stage Top Bar: Mode Switcher + Camera Presets */}
          <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-white/10 bg-[#0b1529]/90 px-4 py-3 text-xs">
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setStageMode('splat')}
                className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 font-medium transition cursor-pointer ${
                  stageMode === 'splat'
                    ? 'bg-sky-500 text-slate-950 font-semibold shadow-sm'
                    : 'bg-white/5 text-slate-300 hover:bg-white/10 hover:text-white'
                }`}
              >
                <Sparkles className="w-3.5 h-3.5" /> 3DGS .SOG
              </button>
              {current.glbUrl && (
                <button
                  type="button"
                  onClick={() => setStageMode('pointcloud')}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 font-medium transition cursor-pointer ${
                    stageMode === 'pointcloud'
                      ? 'bg-teal-400 text-slate-950 font-semibold shadow-sm'
                      : 'bg-white/5 text-slate-300 hover:bg-white/10 hover:text-white'
                  }`}
                >
                  <Box className="w-3.5 h-3.5" /> DA3 点云 .GLB
                </button>
              )}
              {current.hasRawMedia && (
                <button
                  type="button"
                  onClick={() => setStageMode('media')}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 font-medium transition cursor-pointer ${
                    stageMode === 'media'
                      ? 'bg-amber-400 text-slate-950 font-semibold shadow-sm'
                      : 'bg-white/5 text-slate-300 hover:bg-white/10 hover:text-white'
                  }`}
                >
                  <Film className="w-3.5 h-3.5" /> 采集原片 / 接触表
                </button>
              )}
              {current.hasCurtain && (
                <button
                  type="button"
                  onClick={() => setStageMode('curtain')}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 font-medium transition cursor-pointer ${
                    stageMode === 'curtain'
                      ? 'bg-rose-400 text-slate-950 font-semibold shadow-sm'
                      : 'bg-white/5 text-slate-300 hover:bg-white/10 hover:text-white'
                  }`}
                >
                  <SlidersHorizontal className="w-3.5 h-3.5" /> 卷帘精比 (+17.19 dB)
                </button>
              )}
            </div>

            {stageMode === 'splat' && (
              <div className="flex flex-wrap items-center gap-1.5">
                {current.presets.map((lbl, idx) => (
                  <button
                    key={lbl}
                    type="button"
                    onClick={() => {
                      setPreset(idx)
                      setResetTick((t) => t + 1)
                    }}
                    className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] transition cursor-pointer ${
                      preset === idx
                        ? 'bg-white text-slate-950 font-semibold'
                        : 'border border-white/15 text-slate-300 hover:border-white/40 hover:text-white'
                    }`}
                  >
                    <Camera className="w-3 h-3" /> {lbl}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => setResetTick((t) => t + 1)}
                  className="inline-flex items-center gap-1 rounded-full border border-white/15 px-2.5 py-1 text-[11px] text-slate-300 hover:border-white/40 hover:text-white transition cursor-pointer"
                  title="重置标定机位"
                >
                  <RotateCcw className="w-3 h-3" /> 重置
                </button>
              </div>
            )}
          </div>

          {/* Stage Viewport */}
          <div style={{ height: 520 }} className="relative bg-[#060c18]">
            {stageMode === 'splat' && (
              <SuperSplatFrame
                key={`${current.sogUrl}-${preset}-${resetTick}`}
                urls={[current.sogUrl]}
                posterUrl={current.posterUrl}
                preset={preset}
                clean
              />
            )}

            {stageMode === 'pointcloud' && current.glbUrl && (
              <Suspense
                fallback={
                  <div className="grid h-full place-items-center at-mono text-xs text-sky-300/70">
                    正在装载高精度标定点云 (.GLB)…
                  </div>
                }
              >
                <PointCloudViewer key={current.glbUrl} url={current.glbUrl} />
              </Suspense>
            )}

            {stageMode === 'media' && current.hasRawMedia === 'self' && (
              <div className="h-full overflow-y-auto p-4 space-y-4">
                {selfData?.video && (
                  <div className="grid gap-4 md:grid-cols-[1.2fr_1fr] items-center rounded-xl border border-white/10 bg-white/[0.03] p-3">
                    <video
                      src="/self-capture/capture.mp4"
                      controls
                      muted
                      playsInline
                      className="w-full max-h-[240px] rounded-lg bg-black object-contain"
                    />
                    <div className="space-y-2 text-xs text-slate-300">
                      <div className="at-mono text-[10px] text-sky-400">RAW ORBIT VIDEO · MP4 (1.48 MB)</div>
                      <div className="font-serif text-lg text-white">实机环绕采集原片</div>
                      <p className="leading-relaxed text-slate-400">
                        连续环绕采集视频流与 26 张实拍静帧共同进入 Laplacian 模糊帧门控（保留 25/25 有效帧）与 DA3-BASE 几何推理。
                      </p>
                    </div>
                  </div>
                )}
                <div>
                  <div className="at-mono text-[10.5px] text-slate-400 mb-2">
                    MULTI-VIEW CONTACT SHEET · {selfData?.frames.length ?? 26} FRAMES（点击任意帧放大）
                  </div>
                  <div className="grid grid-cols-4 sm:grid-cols-6 gap-2">
                    {(selfData?.frames ?? []).map((fname, idx) => (
                      <button
                        key={fname}
                        type="button"
                        onClick={() =>
                          onOpenLightbox({
                            src: `/self-capture/${fname}`,
                            caption: `自建实拍原始视角 #${String(idx + 1).padStart(2, '0')} · ${fname}`,
                            subtitle: 'SELF-BUILT CAPTURE · INPUT TO DA3-BASE & BRUSH 3DGS',
                          })
                        }
                        className="group relative aspect-[3/4] overflow-hidden rounded-lg border border-white/10 bg-black cursor-zoom-in"
                      >
                        <img
                          src={`/self-capture/${fname}`}
                          alt={fname}
                          loading="lazy"
                          className="h-full w-full object-cover transition group-hover:scale-105"
                        />
                        <span className="absolute bottom-1 left-1 rounded bg-black/70 px-1 py-0.5 at-mono text-[9px] text-white">
                          V{String(idx + 1).padStart(2, '0')}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {stageMode === 'media' && current.hasRawMedia === 'r7' && (
              <div className="h-full overflow-y-auto p-4 space-y-3">
                <div className="flex items-center justify-between at-mono text-[11px] text-slate-300">
                  <span>R7 标定样件 · 24 机位等角环拍原图序列（15° 步长）</span>
                  <span className="text-sky-400">14,799 FUSED POINTS</span>
                </div>
                <div className="grid grid-cols-4 sm:grid-cols-6 gap-2">
                  {Array.from({ length: R7.frameCount }, (_, i) => {
                    const deg = R7.firstAngleDeg + i * R7.angleStepDeg
                    const src = r7FrameUrl(i)
                    return (
                      <button
                        key={i}
                        type="button"
                        onClick={() =>
                          onOpenLightbox({
                            src,
                            caption: `R7 环拍机位 #${String(i + 1).padStart(2, '0')}（方位 ${deg}°）`,
                            subtitle: '24-VIEW ACTIVE ORBIT · RGB-D GROUND TRUTH',
                          })
                        }
                        className="group relative aspect-[4/3] overflow-hidden rounded-lg border border-white/10 bg-black cursor-zoom-in"
                      >
                        <img src={src} alt={`R7 ${deg}°`} loading="lazy" className="h-full w-full object-cover transition group-hover:scale-105" />
                        <span className="absolute bottom-1 left-1 rounded bg-black/75 px-1.5 py-0.5 at-mono text-[9px] text-sky-200">
                          {deg}°
                        </span>
                      </button>
                    )
                  })}
                </div>
              </div>
            )}

            {stageMode === 'curtain' && current.hasCurtain && (
              <div className="h-full p-4 flex flex-col gap-3">
                <div
                  ref={curtainRef}
                  className="relative flex-1 rounded-xl overflow-hidden border border-white/15 bg-black select-none cursor-ew-resize"
                  onPointerDown={(e) => {
                    setDraggingSplit(true)
                    e.currentTarget.setPointerCapture(e.pointerId)
                    updateSplit(e.clientX)
                  }}
                  onPointerMove={(e) => { if (draggingSplit) updateSplit(e.clientX) }}
                  onPointerUp={() => setDraggingSplit(false)}
                >
                  <img
                    src="/showcase-media/r7/comparison-orbit.webp"
                    alt="24 视角主动环拍"
                    className="absolute inset-0 h-full w-full object-contain pointer-events-none"
                  />
                  <img
                    src="/showcase-media/r7/comparison-front.webp"
                    alt="9 视角被动前拍"
                    style={{ clipPath: `inset(0 ${100 - split}% 0 0)` }}
                    className="absolute inset-0 h-full w-full object-contain pointer-events-none"
                  />
                  <span className="absolute top-3 left-3 rounded-full bg-slate-950/85 border border-rose-400/40 px-3 py-1 at-mono text-[10.5px] text-rose-200 pointer-events-none">
                    左 · 被动前拍 9 视角 · 13.24 dB
                  </span>
                  <span className="absolute top-3 right-3 rounded-full bg-slate-950/85 border border-teal-400/50 px-3 py-1 at-mono text-[10.5px] text-teal-200 pointer-events-none">
                    右 · 主动环拍 24 视角 · 30.43 dB (+17.19 dB)
                  </span>
                  <div
                    className="absolute top-0 bottom-0 w-0.5 bg-white shadow-[0_0_16px_rgba(0,0,0,0.9)] pointer-events-none"
                    style={{ left: `${split}%` }}
                  >
                    <span className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 grid h-9 w-9 place-items-center rounded-full bg-white text-slate-950 font-mono text-xs font-bold shadow-lg">
                      ⇄
                    </span>
                  </div>
                </div>
                <div className="flex items-center justify-between text-[11px] text-slate-400 at-mono">
                  <span>左右拖动滑杆检视 172.5° 留出测试角：主动环拍彻底消除背面拉丝与空洞</span>
                  <button
                    type="button"
                    onClick={() =>
                      onOpenLightbox({
                        src: '/showcase-media/r7/comparison-reference.webp',
                        caption: 'R7 留出视角 172.5° 真值参考图 (Ground Truth)',
                        subtitle: 'HOLDOUT REFERENCE VIEW · FOREGROUND MASKED EVALUATION',
                      })
                    }
                    className="text-sky-400 hover:underline cursor-pointer"
                  >
                    查看真值参考图 →
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Stage Footer: Description */}
          <div className="border-t border-white/10 bg-[#081224] px-4 py-3 text-xs leading-relaxed text-slate-300 flex flex-wrap items-center justify-between gap-2">
            <span>{current.desc}</span>
          </div>
        </div>

        {/* RIGHT PROVENANCE & TELEMETRY PANEL */}
        <div className="space-y-4">
          {/* 5-Stage Asset Lineage */}
          <div className="rounded-2xl border border-[var(--lb-line)] bg-[var(--lb-bg)] p-3.5">
            <div className="flex items-center justify-between mb-2.5">
              <span className="at-mono text-[10.5px] font-semibold text-[var(--lb-accent)]">
                ASSET LINEAGE · 全链路资产血缘
              </span>
              <span className="at-mono text-[10px] text-[var(--lb-mute)]">{current.gaussians}</span>
            </div>
            <div className="lb-lineage">
              {current.lineage.map((st) => (
                <div key={st.step} className="lb-lineage-step">
                  <div className="lb-lineage-step__idx">{st.step}</div>
                  <div className="lb-lineage-step__name">{st.name}</div>
                  <div className="lb-lineage-step__val" title={st.val}>{st.val}</div>
                </div>
              ))}
            </div>
          </div>

          {/* 4 KPI Mini Cards */}
          <div className="grid grid-cols-2 gap-3">
            <div className="rounded-2xl border border-[var(--lb-line)] bg-[var(--lb-surface)] p-3.5">
              <div className="at-mono text-[10px] text-[var(--lb-mute)]">留出集均值 PSNR</div>
              <div className="mt-1 font-serif text-2xl font-bold text-[var(--lb-accent)]">
                {h200Data ? `${h200Data.psnr.toFixed(2)} dB` : current.fallbackStats.psnr}
              </div>
              <div className="mt-0.5 at-mono text-[10px] text-[var(--lb-mute)]">
                {h200Data ? `${h200Data.views} 留出评测视角` : current.fallbackStats.views}
              </div>
            </div>
            <div className="rounded-2xl border border-[var(--lb-line)] bg-[var(--lb-surface)] p-3.5">
              <div className="at-mono text-[10px] text-[var(--lb-mute)]">结构相似度 SSIM</div>
              <div className="mt-1 font-serif text-2xl font-bold text-[var(--lb-ink)]">
                {h200Data ? h200Data.ssim.toFixed(4) : current.fallbackStats.ssim}
              </div>
              <div className="mt-0.5 at-mono text-[10px] text-[var(--lb-mute)]">
                {h200Data ? `强边缘 MAE ${h200Data.edge_mae}` : current.sogLabel}
              </div>
            </div>
            <div className="rounded-2xl border border-[var(--lb-line)] bg-[var(--lb-surface)] p-3.5">
              <div className="at-mono text-[10px] text-[var(--lb-mute)]">{current.fallbackStats.geoLabel}</div>
              <div className="mt-1 font-serif text-2xl font-bold text-[var(--lb-teal)]">
                {h200Data ? `${h200Data.z_mae_cm.toFixed(2)} cm` : current.fallbackStats.geo}
              </div>
              <div className="mt-0.5 at-mono text-[10px] text-[var(--lb-mute)]">
                {h200Data ? `同高 ${h200Data.z_same_cm} · 跨高 ${h200Data.z_cross_cm} cm` : current.ratio}
              </div>
            </div>
            <div className="rounded-2xl border border-[var(--lb-line)] bg-[var(--lb-surface)] p-3.5">
              <div className="at-mono text-[10px] text-[var(--lb-mute)]">
                {h200Data ? '5cm 几何命中率' : current.fallbackStats.hitLabel}
              </div>
              <div className="mt-1 font-serif text-2xl font-bold text-[var(--lb-coral)]">
                {h200Data ? `${h200Data.z_hit_5cm}%` : current.fallbackStats.hitOrGain}
              </div>
              <div className="mt-0.5 at-mono text-[10px] text-[var(--lb-mute)]">
                {current.sogLabel} / {current.plyLabel}
              </div>
            </div>
          </div>

          {/* PLY → SOG Compression Footprint Ruler */}
          <div className="rounded-2xl border border-[var(--lb-line)] bg-[var(--lb-surface)] p-3.5 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="at-mono text-[10.5px] font-semibold text-[var(--lb-ink)]">
                存储体量压缩比尺（PLY → SOG）
              </span>
              <span className="at-mono text-[11px] font-bold text-[var(--lb-teal)]">{current.ratio}</span>
            </div>
            {current.group === 'h200' && (
              <div className="space-y-1">
                <div className="flex justify-between at-mono text-[10px] text-[var(--lb-mute)]">
                  <span>对照基线 · 原始 3DGS PLY</span>
                  <span>1,001.9 MB</span>
                </div>
                <div className="h-2 rounded-full bg-[var(--lb-bg-2)] overflow-hidden">
                  <div className="h-full w-full rounded-full bg-slate-400/60" />
                </div>
              </div>
            )}
            <div className="space-y-1">
              <div className="flex justify-between at-mono text-[10px] text-[var(--lb-sub)]">
                <span>当前方法原始权重 (.PLY)</span>
                <span>{current.plyLabel}</span>
              </div>
              <div className="h-2 rounded-full bg-[var(--lb-bg-2)] overflow-hidden">
                <div
                  className="h-full rounded-full"
                  style={{
                    width: `${Math.max((current.plyMb / maxBarMb) * 100, 6)}%`,
                    background: 'linear-gradient(90deg, #60a5fa, #2563eb)',
                  }}
                />
              </div>
            </div>
            <div className="space-y-1">
              <div className="flex justify-between at-mono text-[10px] font-semibold text-[var(--lb-teal)]">
                <span>PlayCanvas SOG 交付包</span>
                <span>{current.sogLabel}</span>
              </div>
              <div className="h-2 rounded-full bg-[var(--lb-bg-2)] overflow-hidden">
                <div
                  className="h-full rounded-full"
                  style={{
                    width: `${Math.max((current.sogMb / maxBarMb) * 100, 2.5)}%`,
                    background: 'linear-gradient(90deg, #14b8a6, #0d9488)',
                  }}
                />
              </div>
            </div>
          </div>

          {/* H200 Per-View Holdout ECG Curve */}
          {h200Data && h200Data.trend.length > 0 && (
            <div className="rounded-2xl border border-[var(--lb-line)] bg-[var(--lb-surface)] p-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
                <span className="at-mono text-[10.5px] font-semibold text-[var(--lb-ink)]">
                  H200 逐视角留出质量心电图（{h200Data.views} 视角抽样）
                </span>
                <div className="lb-seg">
                  <button
                    type="button"
                    className={trendMetric === 'psnr' ? 'on' : ''}
                    onClick={() => setTrendMetric('psnr')}
                  >
                    PSNR
                  </button>
                  <button
                    type="button"
                    className={trendMetric === 'z_mae_cm' ? 'on' : ''}
                    onClick={() => setTrendMetric('z_mae_cm')}
                  >
                    Z-MAE
                  </button>
                </div>
              </div>
              <div style={{ width: '100%', height: 155 }}>
                <ResponsiveContainer>
                  <AreaChart data={h200Data.trend} margin={{ top: 6, right: 8, left: -18, bottom: 0 }}>
                    <defs>
                      <linearGradient id="lbTrendGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop
                          offset="5%"
                          stopColor={trendMetric === 'psnr' ? '#2563eb' : '#0d9488'}
                          stopOpacity={0.34}
                        />
                        <stop
                          offset="95%"
                          stopColor={trendMetric === 'psnr' ? '#2563eb' : '#0d9488'}
                          stopOpacity={0.02}
                        />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--lb-line)" />
                    <XAxis dataKey="idx" tick={{ fontSize: 10, fontFamily: 'var(--mono)', fill: 'var(--lb-mute)' }} />
                    <YAxis tick={{ fontSize: 10, fontFamily: 'var(--mono)', fill: 'var(--lb-mute)' }} />
                    <Tooltip
                      content={({ active, payload }) => {
                        const pt = payload?.[0]?.payload as { frame: string; psnr: number; ssim: number; z_mae_cm: number; protocol: string } | undefined
                        if (!active || !pt) return null
                        return (
                          <div className="lb-tip">
                            <div className="text-sky-300 font-semibold">{pt.frame} ({pt.protocol})</div>
                            <div>PSNR: {pt.psnr} dB · SSIM: {pt.ssim}</div>
                            <div>Z-MAE: {pt.z_mae_cm} cm</div>
                          </div>
                        )
                      }}
                    />
                    <Area
                      type="monotone"
                      dataKey={trendMetric}
                      stroke={trendMetric === 'psnr' ? '#2563eb' : '#0d9488'}
                      strokeWidth={2.2}
                      fill="url(#lbTrendGrad)"
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </div>
          )}

          {/* H200 Same-Scene 3-Way Comparison (Coffee Room) */}
          {coffeeCompare.length > 0 && current.sceneKey === 'coffee_room' && (
            <div className="rounded-2xl border border-[var(--lb-line)] bg-[var(--lb-surface)] p-3.5">
              <div className="flex items-center justify-between mb-2.5">
                <span className="inline-flex items-center gap-1.5 at-mono text-[10.5px] font-semibold text-[var(--lb-ink)]">
                  <Cpu className="w-3.5 h-3.5 text-[var(--lb-accent)]" />
                  Coffee Room 同场景三方法实训对照
                </span>
                <Layers className="w-3.5 h-3.5 text-[var(--lb-mute)]" />
              </div>
              <div className="space-y-2 text-xs">
                {coffeeCompare.map((m) => (
                  <div key={m.key} className="rounded-xl border border-[var(--lb-line)] bg-[var(--lb-bg)] px-3 py-2">
                    <div className="flex items-center justify-between font-semibold">
                      <span className="inline-flex items-center gap-1.5">
                        <span className="inline-block h-2.5 w-2.5 rounded-xs" style={{ background: m.color }} />
                        {m.name}
                      </span>
                      <span className="at-mono text-[10.5px] text-[var(--lb-mute)]">{m.ply_mb} MB PLY</span>
                    </div>
                    <div className="mt-1 flex items-center justify-between at-mono text-[10.5px] text-[var(--lb-sub)]">
                      <span>PSNR <b className="text-[var(--lb-ink)]">{m.psnr}</b> dB</span>
                      <span>Z-MAE <b style={{ color: m.color }}>{m.z_mae_cm} cm</b></span>
                      <span>5cm命中 <b className="text-[var(--lb-ink)]">{m.z_hit_5cm}%</b></span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Trust & Reproducibility Fingerprint */}
          {h200Data && (
            <div className="rounded-2xl border border-[var(--lb-line)] bg-[var(--lb-surface)] p-3.5 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 at-mono text-[10.5px] text-[var(--lb-teal)] font-semibold">
                  <Fingerprint className="w-3.5 h-3.5" />
                  SHA-256 · {h200Data.sha256_short}
                </span>
                <div className="flex items-center gap-1.5">
                  <button type="button" onClick={handleCopyCmd} className="lb-btn !h-7 !px-2.5 !text-[11px]">
                    {copiedCmd ? <Check className="w-3 h-3 text-[var(--lb-teal)]" /> : <Copy className="w-3 h-3" />}
                    {copiedCmd ? '已复制' : '复制命令'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowCmd((s) => !s)}
                    className="lb-btn !h-7 !px-2.5 !text-[11px]"
                  >
                    <Terminal className="w-3 h-3" />
                    {showCmd ? '收起' : 'train-command.sh'}
                  </button>
                </div>
              </div>
              {showCmd && (
                <pre className="max-h-36 overflow-auto rounded-xl bg-[#070f1f] p-3 at-mono text-[10px] leading-relaxed text-sky-100 whitespace-pre-wrap break-all border border-sky-400/20">
                  {h200Data.train_cmd}
                </pre>
              )}
            </div>
          )}
        </div>
      </div>
    </section>
  )
}
