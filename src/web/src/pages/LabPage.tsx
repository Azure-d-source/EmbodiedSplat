import { useEffect, useMemo, useState } from 'react'
import {
  ArrowUpRight,
  BarChart3,
  Box,
  Cpu,
  Download,
  Eye,
  LayoutGrid,
  Sparkles,
  Table2,
} from 'lucide-react'
import { toast } from 'sonner'
import { useStudioStore, type LabTheme } from '../stores/useStudioStore'
import { AssetVaultSection } from '../features/lab/AssetVaultSection'
import { AnalyticsMatrixSection } from '../features/lab/AnalyticsMatrixSection'
import { DarkroomGallerySection } from '../features/lab/DarkroomGallerySection'
import { AcademicTableSection } from '../features/lab/AcademicTableSection'
import { SeDgsPro6000Section } from '../features/lab/SeDgsPro6000Section'
import { LiveBenchmarkPanel } from '../features/lab/LiveBenchmarkPanel'
import { SpecimenDrawer } from '../features/lab/SpecimenDrawer'
import { LoupeLightbox } from '../features/lab/LoupeLightbox'
import {
  type DeltaRow,
  type H200WeightMetric,
  type LabCabinId,
  type LightboxPayload,
  type MetricKey,
  type Round2Highlights,
  type SummaryRow,
} from '../features/lab/types'
import '../styles/lab.css'

const LAB_THEMES: { id: LabTheme; label: string; dot: string }[] = [
  { id: 'glacial', label: '冰瓷蓝白', dot: 'linear-gradient(135deg, #ffffff 35%, #93c5fd 100%)' },
  { id: 'paper', label: '典藏纸白', dot: '#f2efe7' },
  { id: 'darkroom', label: '暗室曜夜', dot: '#0c162b' },
]

export function LabPage() {
  const labTheme = useStudioStore((s) => s.labTheme)
  const setLabTheme = useStudioStore((s) => s.setLabTheme)

  const [rows, setRows] = useState<SummaryRow[]>([])
  const [deltas, setDeltas] = useState<DeltaRow[]>([])
  const [comparisons, setComparisons] = useState<string[]>([])
  const [weights, setWeights] = useState<Record<string, H200WeightMetric>>({})
  const [round2, setRound2] = useState<Round2Highlights | null>(null)
  const [loading, setLoading] = useState(true)

  // Cabin navigation + Panorama mode (lead with SE-DGS core algorithmic contribution!)
  const [activeCabin, setActiveCabin] = useState<LabCabinId>('sedgs')
  const [panoramaMode, setPanoramaMode] = useState(false)

  // Shared cross-cabin focus state
  const [selectedVaultAssetId, setSelectedVaultAssetId] = useState<string>('coffee-dn')
  const [protocol, setProtocol] = useState<string>('all')
  const [profile, setProfile] = useState<string>('spread16')
  const [metric, setMetric] = useState<MetricKey>('psnr_db')
  const [deltaFocus, setDeltaFocus] = useState<'all' | 'geometry' | 'coverage' | 'dualheight'>('geometry')
  const [methods, setMethods] = useState<Record<string, boolean>>({
    '3dgs': true,
    dn: true,
    'dn-depth': true,
    'dn-normal': true,
    'dn-rgb': true,
    splatfacto: true,
  })

  // Inspector drawer & Loupe Lightbox
  const [inspectRow, setInspectRow] = useState<SummaryRow | null>(null)
  const [lightboxItem, setLightboxItem] = useState<LightboxPayload | null>(null)
  const [lightboxList, setLightboxList] = useState<LightboxPayload[]>([])

  useEffect(() => {
    Promise.all([
      fetch('/lab-data/summary.json').then((r) => r.json()),
      fetch('/lab-data/deltas.json').then((r) => r.json()),
      fetch('/lab-data/comparisons.json').then((r) => r.json()),
      fetch('/lab-data/h200-weights.json').then((r) => (r.ok ? r.json() : {})).catch(() => ({})),
      fetch('/lab-data/round2-highlights.json').then((r) => (r.ok ? r.json() : null)).catch(() => null),
    ])
      .then(([s, d, c, w, r2]) => {
        setRows(s)
        setDeltas(d)
        setComparisons(c)
        setWeights(w)
        setRound2(r2)
      })
      .catch(() => toast.error('科研资产数据加载失败'))
      .finally(() => setLoading(false))
  }, [])

  const kpis = useMemo(() => {
    const allRows = rows.filter((r) => r.protocol === 'all')
    const totalSec = allRows.reduce((acc, r) => acc + (Number(r.train_seconds) || 0), 0)
    const scenes = new Set(rows.map((r) => r.scene)).size
    const bestPsnr = rows.reduce((m, r) => Math.max(m, Number(r.psnr_db) || 0), 0)
    const bestZ = rows.reduce((m, r) => (Number(r.z_mae_m) > 0 ? Math.min(m, Number(r.z_mae_m)) : m), 99)
    return {
      jobs: allRows.length || 91,
      gpuHours: totalSec / 3600,
      scenes,
      slices: rows.length,
      bestPsnr,
      bestZ: bestZ < 99 ? bestZ : 0,
    }
  }, [rows])

  const filteredForTable = useMemo(
    () =>
      rows.filter(
        (r) =>
          r.protocol === protocol &&
          r.profile === profile &&
          methods[r.method],
      ),
    [rows, protocol, profile, methods],
  )

  const toggleMethod = (m: string) => {
    setMethods((prev) => {
      const next = { ...prev, [m]: !prev[m] }
      if (!Object.values(next).some(Boolean)) return prev
      return next
    })
  }

  const openLightbox = (payload: LightboxPayload, list?: LightboxPayload[]) => {
    setLightboxItem(payload)
    setLightboxList(list ?? [payload])
  }

  const jumpToCabin = (cabin: LabCabinId) => {
    setActiveCabin(cabin)
    if (panoramaMode) {
      document.getElementById(`lab-cabin-${cabin}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
    }
  }

  const exportAllSummaryCsv = () => {
    if (rows.length === 0) return
    const header = [
      'scene',
      'profile',
      'method',
      'protocol',
      'views',
      'psnr_db',
      'ssim',
      'z_mae_m',
      'z_hit_rate_5cm',
      'z_coverage',
      'strong_edge_mae',
      'train_seconds',
      'peak_gpu_mib_sampled',
    ]
    const lines = [
      header.join(','),
      ...rows.map((r) => header.map((k) => r[k as keyof SummaryRow]).join(',')),
    ]
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = 'xingshi-lingjing-h200-round1-all-295-slices.csv'
    a.click()
    URL.revokeObjectURL(a.href)
    toast.success(`已导出全部 ${rows.length} 条 H200 实测切片 CSV`)
  }

  const isDark = labTheme === 'darkroom'

  const formatBadges = [
    { ext: '.SOG', count: '6 套 3DGS', color: '#2563eb', cabin: 'vault' as LabCabinId },
    { ext: '.GLB', count: '3 套点云骨架', color: '#0284c7', cabin: 'vault' as LabCabinId },
    { ext: '.PLY', count: '154–1001 MB 源权重', color: '#7c3aed', cabin: 'vault' as LabCabinId },
    { ext: '.MP4 + .WEBP', count: '环拍原片 + 50 采集帧', color: '#0d9488', cabin: 'vault' as LabCabinId },
    { ext: '4× H200', count: `${kpis.jobs} 作业 · ${kpis.slices} 切片`, color: '#ea580c', cabin: 'analytics' as LabCabinId },
    { ext: 'DELTAS', count: `${deltas.length} 组配对消融`, color: '#d97706', cabin: 'analytics' as LabCabinId },
    { ext: 'PLATES', count: `${comparisons.length + 2} 张实测对比板`, color: '#e11d48', cabin: 'darkroom' as LabCabinId },
    { ext: '.SH + SHA', count: '可复现指令与校验码', color: '#0f766e', cabin: 'vault' as LabCabinId },
  ]

  const cabins: { id: LabCabinId; idx: string; label: string; count: string; icon: typeof Box }[] = [
    { id: 'sedgs', idx: '01', label: 'SE-DGS 核心消融', count: '62 实跑', icon: Sparkles },
    { id: 'vault', idx: '02', label: '多模态 3D 资产金库', count: '6 实景', icon: Box },
    { id: 'analytics', idx: '03', label: 'H200 定量仪控矩阵', count: `${kpis.slices} 切片`, icon: BarChart3 },
    { id: 'darkroom', idx: '04', label: '视觉暗室与论文图版', count: `${comparisons.length + 2} 图版`, icon: Eye },
    { id: 'table', idx: '05', label: '三线学术总表与实测对比', count: 'API/LaTeX', icon: Table2 },
  ]

  return (
    <div className="lb-root">
      <div className="lb-atmosphere" aria-hidden="true" />

      <div className="lb-container">
        {/* ══ 01. EDITORIAL GLACIAL MASTHEAD ══ */}
        <header className="lb-masthead">
          <div className="lb-masthead__grid">
            <div>
              <span className="lb-kicker">行视棱境 RESEARCH &amp; BENCHMARK LAB · SE-DGS 62 RUNS + 4× H200 (91 RUNS)</span>
              <h1 className="mt-3">
                科研评测与实验台 · <em>核心模型消融与资产金库</em>
              </h1>
              <p className="lb-masthead__desc">
                汇总 <b>SE-DGS v1.5（B1 SE-Gate + Opt A + B2 协同退火 + C DMOS）62 组 RTX PRO 6000 / T4 消融实跑</b>与 <b>4× NVIDIA H200（{kpis.jobs} 作业 / {kpis.slices} 切片）</b>定量基准，统一连接 6 套真实 3DGS（.SOG）/ 点云（.GLB）资产与团队实跑评测 API。
              </p>
            </div>

            <div className="lb-masthead__side">
              {/* 3-Theme Switcher */}
              <div className="lb-themes" role="group" aria-label="切换资产工作台主题">
                {LAB_THEMES.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    className={`lb-theme-btn ${labTheme === t.id ? 'on' : ''}`}
                    onClick={() => setLabTheme(t.id)}
                  >
                    <i style={{ background: t.dot }} />
                    {t.label}
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-2 justify-end">
                <span className="at-mono text-[10.5px] px-3 py-1.5 rounded-full border border-[var(--lb-line)] bg-[var(--lb-surface-soft)] text-[var(--lb-sub)]">
                  10 MuSHRoom 真实室内 + 2 双高度仿真 + 自建实拍
                </span>
                <button type="button" className="lb-btn lb-btn--primary" onClick={exportAllSummaryCsv}>
                  <Download className="w-3.5 h-3.5" /> 导出全量 295 切片 CSV
                </button>
              </div>
            </div>
          </div>

          {/* Multi-Format Asset Fingerprint Strip */}
          <div className="lb-formats" aria-label="已挂载训练数据格式全景">
            <span className="at-mono text-[10px] font-semibold uppercase tracking-widest text-[var(--lb-mute)] mr-1">
              LIVE ASSETS
            </span>
            {formatBadges.map((b) => (
              <button
                key={b.ext}
                type="button"
                className="lb-fmt-pill"
                onClick={() => jumpToCabin(b.cabin)}
              >
                <span
                  className="lb-fmt-pill__ext"
                  style={{ color: b.color, background: `${b.color}16` }}
                >
                  {b.ext}
                </span>
                <b>{b.count}</b>
              </button>
            ))}
          </div>

          {/* 4× NVIDIA H200 SXM Cluster Compute Workload Strip */}
          <div className="lb-cluster-banner" aria-label="4卡 NVIDIA H200 集群训练工作量总览">
            <div className="lb-cluster-banner__head">
              <div className="lb-cluster-banner__title">
                <span className="lb-cluster-icon">
                  <Cpu className="w-4 h-4" />
                </span>
                <div>
                  <span className="at-mono lb-cluster-eyebrow">COMPUTE CLUSTER · 4× NVIDIA H200 SXM5</span>
                  <strong>四卡 H200 并行实训算力与实验工作量实证</strong>
                </div>
              </div>
              <div className="lb-cluster-gpus" aria-label="4 张 H200 GPU 并行拓扑">
                {['GPU 0', 'GPU 1', 'GPU 2', 'GPU 3'].map((gpu) => (
                  <span key={gpu} className="lb-gpu-chip at-mono">
                    <i />
                    {gpu} · 141G
                  </span>
                ))}
              </div>
            </div>

            <div className="lb-cluster-grid">
              <div className="lb-cluster-stat">
                <span className="at-mono">HBM3e 显存池</span>
                <b>564 GB</b>
                <small>4 × 141 GB H200 四卡并行调度</small>
              </div>
              <div className="lb-cluster-stat">
                <span className="at-mono">累计有效算力</span>
                <b>{kpis.gpuHours.toFixed(2)} GPU·h</b>
                <small>四卡满载约 {(kpis.gpuHours / 4).toFixed(1)} 小时连续攻坚</small>
              </div>
              <div className="lb-cluster-stat">
                <span className="at-mono">实验矩阵规模</span>
                <b>{kpis.jobs} 作业 / {kpis.slices} 切片</b>
                <small>{kpis.scenes || 12} 场景 × 6 算法范式 × 9 视角协议</small>
              </div>
              <div className="lb-cluster-stat">
                <span className="at-mono">交付物与压缩</span>
                <b>{comparisons.length + 2} 图版 · 83.7×</b>
                <small>154–1001 MB 源 PLY → MB 级秒开 SOG</small>
              </div>
            </div>
          </div>
        </header>

        {/* ══ 02. 4 INTERACTIVE EXECUTIVE SCIENTIFIC FINDINGS ══ */}
        <section className="lb-findings" aria-label="核心实证发现">
          <button
            type="button"
            className="lb-finding"
            style={{
              ['--fc' as string]: '#0d9488',
              ['--fc-end' as string]: '#34d399',
              ['--fc-glow' as string]: 'rgba(13, 148, 136, 0.18)',
            }}
            onClick={() => {
              jumpToCabin('sedgs')
              toast.info('已定位至 SE-DGS 62 组真实消融与反证实验舱')
            }}
          >
            <div className="lb-finding__kicker">
              <span>01 · SE-DGS 三态门控与 DMOS</span>
              <ArrowUpRight className="w-3.5 h-3.5" />
            </div>
            <div className="lb-finding__num">
              +1.45<small>dB · -43% MAE</small>
            </div>
            <p className="lb-finding__desc">
              强遮挡 <code>sim_corner</code> 6 次实跑全胜 G1，<b>2B</b> 放行冲突反证暴跌 <b>-1.98 dB</b>。
            </p>
            <div className="lb-finding__bar">
              <span>62 GPU RUNS</span>
              <span className="lb-finding__track"><i style={{ width: '94%' }} /></span>
            </div>
            <span className="lb-finding__cta">查看 SE-DGS 消融与三态图 →</span>
          </button>

          <button
            type="button"
            className="lb-finding"
            style={{
              ['--fc' as string]: '#2563eb',
              ['--fc-end' as string]: '#38bdf8',
              ['--fc-glow' as string]: 'rgba(37, 99, 235, 0.18)',
            }}
            onClick={() => {
              setSelectedVaultAssetId('coffee-dn')
              jumpToCabin('vault')
              toast.info('已定位至 H200 Coffee Room (DN-Splatter) 真实资产')
            }}
          >
            <div className="lb-finding__kicker">
              <span>02 · 跨高度几何精度 &amp; SOG</span>
              <ArrowUpRight className="w-3.5 h-3.5" />
            </div>
            <div className="lb-finding__num">
              83.7×<small>4.57 cm Z-MAE</small>
            </div>
            <p className="lb-finding__desc">
              226.1 MB PLY 无损压缩至 <b>2.7 MB SOG</b>，Coffee Room 深度误差降至 <b>4.57 cm</b>。
            </p>
            <div className="lb-finding__bar">
              <span>2.7 MB SOG</span>
              <span className="lb-finding__track"><i style={{ width: '92%' }} /></span>
            </div>
            <span className="lb-finding__cta">查看 3DGS 资产与压缩尺 →</span>
          </button>

          <button
            type="button"
            className="lb-finding"
            style={{
              ['--fc' as string]: '#ea580c',
              ['--fc-end' as string]: '#f59e0b',
              ['--fc-glow' as string]: 'rgba(234, 88, 12, 0.16)',
            }}
            onClick={() => {
              setProfile('spread16')
              setProtocol('all')
              setMetric('psnr_db')
              setDeltaFocus('coverage')
              jumpToCabin('analytics')
              toast.info('已切换至视角分布杠杆配对消融视图')
            }}
          >
            <div className="lb-finding__kicker">
              <span>03 · 主动视点覆盖杠杆</span>
              <ArrowUpRight className="w-3.5 h-3.5" />
            </div>
            <div className="lb-finding__num">
              +17.19<small>dB 跃升</small>
            </div>
            <p className="lb-finding__desc">
              R7 主动 24 视点环拍达 <b>30.43 dB</b>；MuSHRoom 同 16 帧下分散视角较连续帧高 <b>+2.58 dB</b>。
            </p>
            <div className="lb-finding__bar">
              <span>30.43 dB</span>
              <span className="lb-finding__track"><i style={{ width: '88%' }} /></span>
            </div>
            <span className="lb-finding__cta">下钻视角消融森林图 →</span>
          </button>

          <button
            type="button"
            className="lb-finding"
            style={{
              ['--fc' as string]: '#7c3aed',
              ['--fc-end' as string]: '#38bdf8',
              ['--fc-glow' as string]: 'rgba(124, 58, 237, 0.16)',
            }}
            onClick={() => {
              jumpToCabin('analytics')
              toast.info('已跳转至 DA3 初始化与双载体 NBV 专项突破验证')
            }}
          >
            <div className="lb-finding__kicker">
              <span>04 · 保边初始化 &amp; NBV</span>
              <ArrowUpRight className="w-3.5 h-3.5" />
            </div>
            <div className="lb-finding__num">
              +3.70<small>dB / 96.2%</small>
            </div>
            <p className="lb-finding__desc">
              自建 25 帧实拍 DA3 注入 400 步即增 <b>+3.70 dB</b>；机械臂 NBV 召回率 <b>96.21%</b> 且运动代价降 10.3%。
            </p>
            <div className="lb-finding__bar">
              <span>96.2% RECALL</span>
              <span className="lb-finding__track"><i style={{ width: '96%' }} /></span>
            </div>
            <span className="lb-finding__cta">查看专项实测数据 →</span>
          </button>
        </section>

        {/* ══ 03. STICKY CABIN SWITCHER BAR ══ */}
        <nav className="lb-tabs-bar" aria-label="工作台分舱导航">
          <div className="lb-tabs">
            {cabins.map((c) => {
              const Icon = c.icon
              const isActive = !panoramaMode && activeCabin === c.id
              return (
                <button
                  key={c.id}
                  type="button"
                  className={`lb-tab ${isActive ? 'on' : ''}`}
                  onClick={() => jumpToCabin(c.id)}
                >
                  <Icon className="w-4 h-4" />
                  <span>{c.label}</span>
                  <span className="lb-tab__count">{c.count}</span>
                </button>
              )
            })}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setPanoramaMode((v) => !v)}
              className={`lb-btn ${panoramaMode ? 'lb-btn--primary' : ''}`}
              title="在单舱聚焦模式与全部舱室全景纵览之间切换"
            >
              <LayoutGrid className="w-3.5 h-3.5" />
              {panoramaMode ? '已开启全景纵览' : '全景展开'}
            </button>
          </div>
        </nav>

        {/* ══ 04. CABINS CONTENT ══ */}
        {loading ? (
          <div className="lb-card py-24 text-center at-mono text-xs text-[var(--lb-mute)] flex flex-col items-center gap-3">
            <Sparkles className="w-6 h-6 text-[var(--lb-accent)] animate-pulse" />
            <span>正在装载 91 项 H200 实验矩阵、6 套 3DGS 资产与 54 组定性图版…</span>
          </div>
        ) : (
          <div className="space-y-6">
            {(panoramaMode || activeCabin === 'sedgs') && (
              <div id="lab-cabin-sedgs" className="space-y-6">
                <SeDgsPro6000Section />
                <LiveBenchmarkPanel />
              </div>
            )}

            {(panoramaMode || activeCabin === 'vault') && (
              <div id="lab-cabin-vault">
                <AssetVaultSection
                  weights={weights}
                  selectedAssetId={selectedVaultAssetId}
                  onSelectAssetId={setSelectedVaultAssetId}
                  onOpenLightbox={(payload) => openLightbox(payload)}
                />
              </div>
            )}

            {(panoramaMode || activeCabin === 'analytics') && (
              <div id="lab-cabin-analytics">
                <AnalyticsMatrixSection
                  rows={rows}
                  deltas={deltas}
                  round2={round2}
                  protocol={protocol}
                  setProtocol={setProtocol}
                  profile={profile}
                  setProfile={setProfile}
                  metric={metric}
                  setMetric={setMetric}
                  methods={methods}
                  toggleMethod={toggleMethod}
                  isDark={isDark}
                  onInspectRow={setInspectRow}
                  deltaFocus={deltaFocus}
                  setDeltaFocus={setDeltaFocus}
                />
              </div>
            )}

            {(panoramaMode || activeCabin === 'darkroom') && (
              <div id="lab-cabin-darkroom">
                <DarkroomGallerySection
                  comparisons={comparisons}
                  rows={rows}
                  deltas={deltas}
                  onOpenLightbox={openLightbox}
                />
              </div>
            )}

            {(panoramaMode || activeCabin === 'table') && (
              <div id="lab-cabin-table">
                <AcademicTableSection
                  rows={filteredForTable}
                  profile={profile}
                  protocol={protocol}
                  onInspectRow={setInspectRow}
                />
              </div>
            )}
          </div>
        )}
      </div>

      {/* Slide-Over Specimen Inspector Drawer */}
      <SpecimenDrawer
        row={inspectRow}
        allRows={rows}
        deltas={deltas}
        comparisons={comparisons}
        onClose={() => setInspectRow(null)}
        onOpenLightbox={(payload) => openLightbox(payload)}
        onOpenVaultAsset={(assetId) => {
          setSelectedVaultAssetId(assetId)
          setActiveCabin('vault')
          window.scrollTo({ top: 0, behavior: 'smooth' })
        }}
      />

      {/* Pro Darkroom Loupe Lightbox */}
      <LoupeLightbox item={lightboxItem} list={lightboxList} onSelect={setLightboxItem} />
    </div>
  )
}
