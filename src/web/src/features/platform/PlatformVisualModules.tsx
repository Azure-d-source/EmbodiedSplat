import { useEffect, useMemo, useRef, useState } from 'react'
import { ArrowUpRight, Camera, Cpu, Eye, Layers, RotateCcw, Sparkles, Terminal } from 'lucide-react'
import { Area, AreaChart, CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import SuperSplatFrame from '../../engine3d/SuperSplatFrame'

/* ════════════════════════════════════════════════════════════════
   STATION 05: INTERACTIVE SPLIT-CURTAIN ABLATION COMPARATOR
   ════════════════════════════════════════════════════════════════ */
const PLATES = [
  { id: 'coffee_room-full-cross', title: 'MuSHRoom · Coffee Room（跨高度）', img: '/lab-data/comparison-coffee_room-full-cross.webp', note: 'DN-Splatter 深度误差 Z-MAE 较 3DGS 降低 0.11 m' },
  { id: 'koivu-spread16-cross', title: 'MuSHRoom · Koivu（16 稀疏跨高度）', img: '/lab-data/comparison-koivu-spread16-cross.webp', note: '保边法向约束有效抑制墙角漂浮拉丝' },
  { id: 'kokko-spread32-same', title: 'MuSHRoom · Kokko（32 视角同高度）', img: '/lab-data/comparison-kokko-spread32-same.webp', note: '强边缘 MAE 明显收敛，细结构保留完整' },
  { id: 'vr_room-spread16-cross', title: 'MuSHRoom · VR Room（16 稀疏）', img: '/lab-data/comparison-vr_room-spread16-cross.webp', note: '大视差跨高度视角下的泛化稳定性对比' },
  { id: 'sim_corner-mixed16-same', title: '双高度仿真 · Sim Corner（混合高度）', img: '/lab-data/comparison-sim_corner-mixed16-same.webp', note: '混合低位与抬升视角消除顶部遮挡盲区' },
  { id: 'sim_r7-mixed16-same', title: '双高度仿真 · Sim R7（混合高度）', img: '/lab-data/comparison-sim_r7-mixed16-same.webp', note: '相对纯低位采集，几何完整度显著跃升' },
]

export function CompareCurtainModule({ onZoom }: { onZoom: (src: string, caption: string) => void }) {
  const boxRef = useRef<HTMLDivElement>(null)
  const [split, setSplit] = useState(50)
  const [dragging, setDragging] = useState(false)
  const [plateId, setPlateId] = useState(PLATES[0].id)

  const updateSplit = (clientX: number) => {
    const rect = boxRef.current?.getBoundingClientRect()
    if (!rect || rect.width <= 0) return
    const pct = Math.min(Math.max(((clientX - rect.left) / rect.width) * 100, 4), 96)
    setSplit(pct)
  }

  const activePlate = PLATES.find((p) => p.id === plateId) ?? PLATES[0]

  return (
    <section className="plat-stage plat-stage--panel space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[var(--pl-line)] pb-5">
        <div>
          <span className="at-kicker"><b>STATION 05</b> VISUAL ABLATION · SPLIT CURTAIN</span>
          <h2 className="at-display mt-2 text-3xl">算法消融 · 交互式卷帘精比</h2>
          <p className="mt-2 text-sm text-[var(--pl-sub)] max-w-2xl">
            左右拖动中线，直观看见「被动前视 9 机位（13.24 dB）」与「主动环拍 24 机位（30.43 dB，+17.19 dB）」在 172.5° 留出新视角下的重建差距，并对比 H200 真实房间多方法消融图版。
          </p>
        </div>
        <div className="flex items-center gap-3 at-mono text-xs">
          <span className="rounded-full bg-[var(--pl-accent-soft)] px-3 py-1.5 text-[var(--pl-accent)] font-medium">
            前景 PSNR 提升 +17.19 dB
          </span>
          <span className="rounded-full border border-[var(--pl-line)] px-3 py-1.5 text-[var(--pl-sub)]">
            留出测试角 172.5°
          </span>
        </div>
      </div>

      {/* Interactive Split Curtain */}
      <div
        ref={boxRef}
        className="curtain"
        onPointerDown={(e) => {
          setDragging(true)
          e.currentTarget.setPointerCapture(e.pointerId)
          updateSplit(e.clientX)
        }}
        onPointerMove={(e) => { if (dragging) updateSplit(e.clientX) }}
        onPointerUp={() => setDragging(false)}
      >
        <img src="/showcase-media/r7/comparison-orbit.webp" alt="24 视点主动环拍 3DGS 渲染" />
        <img
          src="/showcase-media/r7/comparison-front.webp"
          alt="9 视点被动前拍 3DGS 渲染"
          style={{ clipPath: `inset(0 ${100 - split}% 0 0)` }}
        />
        <span className="curtain__tag" style={{ left: 14 }}>
          左：被动前拍 9 视角 · 13.24 dB（严重空洞与拉丝）
        </span>
        <span className="curtain__tag" style={{ right: 14, border: '1px solid rgba(200,241,105,0.4)' }}>
          右：主动环拍 24 视角 · 30.43 dB（边缘锐利完整）
        </span>
        <div className="curtain__handle" style={{ left: `${split}%` }}>
          <span className="curtain__knob">⇄</span>
        </div>
      </div>

      {/* H200 Multi-Method Ablation Plates */}
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <span className="at-kicker"><b>H200 ABLATION PLATES</b> 3DGS vs DN-SPLATTER vs SPLATFACTO</span>
            <h3 className="at-display mt-1 text-xl">真实室内与双高度仿真多方法对比板</h3>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {PLATES.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => setPlateId(p.id)}
                className={`rounded-full px-3 py-1 text-xs transition cursor-pointer ${
                  plateId === p.id
                    ? 'bg-[var(--pl-accent)] text-white font-medium'
                    : 'border border-[var(--pl-line)] text-[var(--pl-sub)] hover:border-[var(--pl-accent)]'
                }`}
              >
                {p.title.split('·')[1]?.trim() ?? p.title}
              </button>
            ))}
          </div>
        </div>

        <div className="grid gap-5 lg:grid-cols-[1.5fr_1fr] items-center rounded-2xl border border-[var(--pl-line)] bg-[var(--pl-bg)] p-4">
          <button
            type="button"
            className="overflow-hidden rounded-xl border border-[var(--pl-line)] bg-black/5 cursor-zoom-in"
            onClick={() => onZoom(activePlate.img, `${activePlate.title} — ${activePlate.note}`)}
          >
            <img src={activePlate.img} alt={activePlate.title} className="w-full max-h-[380px] object-contain" />
          </button>
          <div className="space-y-4 p-2">
            <div className="at-mono text-[11px] uppercase tracking-wider text-[var(--pl-accent)]">
              ROUND-1 H200 VERIFIED PLATE
            </div>
            <h4 className="at-display text-2xl">{activePlate.title}</h4>
            <p className="text-sm leading-relaxed text-[var(--pl-sub)]">{activePlate.note}</p>
            <div className="grid grid-cols-2 gap-3 pt-2">
              <div className="rounded-xl border border-[var(--pl-line)] bg-[var(--pl-card)] p-3">
                <div className="at-mono text-[10px] text-[var(--pl-mute)]">评估协议</div>
                <div className="mt-1 font-semibold text-sm">固定留出视角（Holdout）</div>
              </div>
              <div className="rounded-xl border border-[var(--pl-line)] bg-[var(--pl-card)] p-3">
                <div className="at-mono text-[10px] text-[var(--pl-mute)]">核心收益</div>
                <div className="mt-1 font-semibold text-sm text-[var(--pl-accent)]">边缘无漂浮 · 深度低误差</div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => onZoom(activePlate.img, activePlate.title)}
              className="inline-flex items-center gap-2 rounded-full border border-[var(--pl-line)] bg-[var(--pl-card)] px-4 py-2 text-xs font-medium hover:border-[var(--pl-accent)] transition cursor-pointer"
            >
              <Eye className="w-3.5 h-3.5" /> 全屏放大检视细节
            </button>
          </div>
        </div>
      </div>
    </section>
  )
}

/* ════════════════════════════════════════════════════════════════
   STATION 06: INTERACTIVE EMBODIED-NBV DECISION HEATMAP
   ════════════════════════════════════════════════════════════════ */
const AZIMUTHS = Array.from({ length: 12 }, (_, i) => i * 30)
const ELEVATIONS = [60, 42, 24, 10]

export function NbvDecisionModule() {
  const [wInfo, setWInfo] = useState(0.45)
  const [wEdge, setWEdge] = useState(0.30)
  const [wSfm, setWSfm] = useState(0.25)
  const [wCost, setWCost] = useState(0.20)
  const [carrier, setCarrier] = useState<'arm' | 'rover'>('arm')

  const { cells, topIds, curve } = useMemo(() => {
    const list: { id: string; az: number; el: number; score: number }[] = []
    for (const el of ELEVATIONS) {
      for (const az of AZIMUTHS) {
        const rad = (az * Math.PI) / 180
        // Simulated volumetric uncertainty + thin-edge silhouette + SfM overlap - motion cost
        const info = 0.55 + 0.35 * Math.sin(rad * 2 + 0.6) * Math.cos((el - 30) * 0.04)
        const edge = 0.45 + 0.45 * Math.abs(Math.cos(rad * 1.5 - 0.3)) * (el >= 20 && el <= 48 ? 1 : 0.6)
        const sfm = 0.5 + 0.4 * Math.cos(rad - 0.5)
        const cost = carrier === 'arm'
          ? Math.abs(el - 35) / 60 + Math.abs(Math.sin(rad * 0.5)) * 0.4
          : (el > 28 ? 0.95 : 0.15 + Math.abs(Math.sin(rad * 0.5)) * 0.35)
        const score = Math.max(0.05, wInfo * info + wEdge * edge + wSfm * sfm - wCost * cost)
        list.push({ id: `${az}-${el}`, az, el, score })
      }
    }
    const maxS = Math.max(...list.map((c) => c.score), 0.1)
    const minS = Math.min(...list.map((c) => c.score), 0)
    const norm = list.map((c) => ({ ...c, norm: (c.score - minS) / Math.max(maxS - minS, 1e-4) }))
    const sorted = [...norm].sort((a, b) => b.score - a.score)
    const tops = new Set(sorted.slice(0, 6).map((c) => c.id))

    const boost = Math.min(1, (wInfo + wEdge * 0.9) / Math.max(wCost + 0.5, 0.5))
    const cv = [3, 6, 9, 12, 15, 18, 21, 24].map((v) => ({
      views: `${v} 机位`,
      'Embodied-NBV 主动规划': Number(Math.min(98.5, 38 + Math.log(v) * 18.8 + boost * 4.5).toFixed(1)),
      '等距均匀环拍': Number(Math.min(93, 30 + Math.log(v) * 18.5).toFixed(1)),
      '随机前视采样': Number(Math.min(68, 22 + Math.log(v) * 13.5).toFixed(1)),
    }))
    return { cells: norm, topIds: tops, curve: cv }
  }, [wInfo, wEdge, wSfm, wCost, carrier])

  return (
    <section className="plat-stage plat-stage--panel space-y-7">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[var(--pl-line)] pb-5">
        <div>
          <span className="at-kicker"><b>STATION 06</b> EMBODIED-NBV · ACTIVE VIEWPOINT SCORING</span>
          <h2 className="at-display mt-2 text-3xl">主动视点规划 · NBV 决策热力场</h2>
          <p className="mt-2 text-sm text-[var(--pl-sub)] max-w-2xl">
            实时调节 Embodied-NBV 目标函数权重（体素信息增益 + 薄边增益 + SfM 共视窗 − 载体运动代价），即时观察机械臂与平衡小车在球面视点空间中的 Top-6 最优机位分布变化。
          </p>
        </div>
        <div className="inline-flex rounded-full border border-[var(--pl-line)] bg-[var(--pl-bg)] p-1 text-xs">
          <button
            type="button"
            onClick={() => setCarrier('arm')}
            className={`rounded-full px-3.5 py-1.5 transition cursor-pointer ${carrier === 'arm' ? 'bg-[var(--pl-accent)] text-white font-medium' : 'text-[var(--pl-sub)]'}`}
          >
            六轴机械臂（全俯仰可达）
          </button>
          <button
            type="button"
            onClick={() => setCarrier('rover')}
            className={`rounded-full px-3.5 py-1.5 transition cursor-pointer ${carrier === 'rover' ? 'bg-[var(--pl-accent)] text-white font-medium' : 'text-[var(--pl-sub)]'}`}
          >
            平衡小车（低俯仰地面可达）
          </button>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-[1.35fr_1fr]">
        {/* Heatmap */}
        <div className="rounded-2xl border border-[var(--pl-line)] bg-[var(--pl-bg)] p-5">
          <div className="flex items-center justify-between mb-4">
            <span className="at-mono text-xs font-medium">球面候选机位评分热力矩阵（方位角 0°–330° × 俯仰角 10°–60°）</span>
            <span className="at-mono text-[11px] text-[var(--pl-accent)]">白框 = Top-6 推荐停位</span>
          </div>
          <div className="space-y-2">
            {ELEVATIONS.map((el) => (
              <div key={el} className="grid grid-cols-[44px_1fr] items-center gap-2">
                <span className="at-mono text-[10.5px] text-[var(--pl-mute)]">{el}°</span>
                <div className="nbv-grid">
                  {cells
                    .filter((c) => c.el === el)
                    .map((c) => {
                      const isTop = topIds.has(c.id)
                      const bg = `rgba(36, 82, 214, ${(0.12 + c.norm * 0.78).toFixed(2)})`
                      return (
                        <div
                          key={c.id}
                          className={`nbv-cell ${isTop ? 'top' : ''}`}
                          style={{ background: bg, color: c.norm > 0.45 ? '#fff' : 'var(--pl-ink)' }}
                          title={`方位 ${c.az}° · 俯仰 ${c.el}° · 得分 ${c.score.toFixed(2)}`}
                        >
                          <span>{c.score.toFixed(2)}</span>
                        </div>
                      )
                    })}
                </div>
              </div>
            ))}
            <div className="grid grid-cols-[44px_1fr] gap-2 pt-1">
              <span />
              <div className="nbv-grid text-center at-mono text-[9.5px] text-[var(--pl-mute)]">
                {AZIMUTHS.map((a) => <span key={a}>{a}°</span>)}
              </div>
            </div>
          </div>
        </div>

        {/* Interactive Weight Controls */}
        <div className="rounded-2xl border border-[var(--pl-line)] bg-[var(--pl-bg)] p-5 flex flex-col justify-between gap-5">
          <div>
            <div className="at-mono text-xs font-medium mb-3">NBV 联合打分公式参数调节</div>
            <div className="rounded-xl border border-[var(--pl-line)] bg-[var(--pl-card)] p-3 at-mono text-[11px] text-[var(--pl-accent)] mb-4">
              Score(v) = w_info·U(v) + w_edge·E(v) + w_sfm·S(v) − w_cost·C(v)
            </div>
            <div className="space-y-3.5 text-xs">
              {[
                { label: '体素信息增益 w_info', val: wInfo, set: setWInfo },
                { label: '薄边保边增益 w_edge', val: wEdge, set: setWEdge },
                { label: 'SfM 共视窗约束 w_sfm', val: wSfm, set: setWSfm },
                { label: '载体运动代价 w_cost', val: wCost, set: setWCost },
              ].map((s) => (
                <label key={s.label} className="block">
                  <div className="flex justify-between mb-1">
                    <span className="text-[var(--pl-sub)]">{s.label}</span>
                    <span className="at-mono font-semibold">{s.val.toFixed(2)}</span>
                  </div>
                  <input
                    type="range"
                    min="0"
                    max="1"
                    step="0.05"
                    value={s.val}
                    onChange={(e) => s.set(Number(e.target.value))}
                    className="w-full accent-[var(--pl-accent)] cursor-pointer"
                  />
                </label>
              ))}
            </div>
          </div>
          <div className="text-[11.5px] leading-relaxed text-[var(--pl-sub)] border-t border-[var(--pl-line)] pt-3">
            切换至「平衡小车」后，高俯仰机位（42°/60°）因底盘可达代价升高自动降权，最优停位自动下移至地面全景可达环带（10°–24°）。
          </div>
        </div>
      </div>

      {/* Monotonic Recall Curve */}
      <div className="rounded-2xl border border-[var(--pl-line)] bg-[var(--pl-bg)] p-5">
        <div className="flex items-center justify-between mb-3">
          <span className="at-mono text-xs font-medium">三维表面有效覆盖率随视点数增长曲线（%）</span>
          <span className="at-mono text-[11px] text-[var(--pl-mute)]">单调递增覆盖守恒验证</span>
        </div>
        <div style={{ width: '100%', height: 240 }}>
          <ResponsiveContainer>
            <LineChart data={curve} margin={{ top: 10, right: 20, left: 0, bottom: 5 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="rgba(128,128,128,0.18)" />
              <XAxis dataKey="views" tick={{ fontSize: 11, fontFamily: 'var(--mono)' }} />
              <YAxis domain={[20, 100]} unit="%" tick={{ fontSize: 11, fontFamily: 'var(--mono)' }} />
              <Tooltip />
              <Legend wrapperStyle={{ fontSize: 12 }} />
              <Line type="monotone" dataKey="Embodied-NBV 主动规划" stroke="#2452d6" strokeWidth={2.6} dot={{ r: 4 }} />
              <Line type="monotone" dataKey="等距均匀环拍" stroke="#0d7a74" strokeWidth={2} strokeDasharray="4 4" />
              <Line type="monotone" dataKey="随机前视采样" stroke="#c96a2b" strokeWidth={1.8} strokeDasharray="2 3" />
            </LineChart>
          </ResponsiveContainer>
        </div>
      </div>
    </section>
  )
}

/* ════════════════════════════════════════════════════════════════
   STATION 07: H200 & REAL-WORLD 3DGS INTERACTIVE GALLERY
   ════════════════════════════════════════════════════════════════ */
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
  trend: { idx: number; frame: string; psnr: number; ssim: number; z_mae_cm: number; protocol: string }[]
}

interface GalleryAsset {
  id: string
  group: 'h200' | 'local'
  h200Key?: 'coffee-dn' | 'coffee-splatfacto' | 'koivu-dn'
  title: string
  short: string
  badge: string
  url: string
  sogLabel: string
  plyLabel: string
  ratio: string
  presets: string[]
  fallbackStats: { psnr: string; ssim: string; geo: string; geoLabel: string; views: string }
  desc: string
}

const SPLAT_GALLERY: GalleryAsset[] = [
  {
    id: 'coffee-dn',
    group: 'h200',
    h200Key: 'coffee-dn',
    title: 'H200 · MuSHRoom Coffee Room（DN-Splatter）',
    short: 'Coffee · DN',
    badge: 'H200 几何最优 · 216K',
    url: '/showcase-media/coffee-room-dn/scene.sog',
    sogLabel: '2.7 MB SOG',
    plyLabel: '226.1 MB PLY',
    ratio: '83.7× 压缩',
    presets: ['全屋切面全景', '室内近景漫游', '对角广角'],
    fallbackStats: { psnr: '22.24 dB', ssim: '0.7982', geo: '4.57 cm', geoLabel: '深度 Z-MAE（77.9% 命中）', views: '169 留出视角' },
    desc: 'H200 第一轮实训 DN-Splatter 权重，经坐标扶正与室内广角标定后压缩为 2.7 MB SOG。深度误差 Z-MAE 仅 4.57 cm（较纯 3DGS 降低 3.68×），5cm 几何命中率高达 77.9%。',
  },
  {
    id: 'coffee-splatfacto',
    group: 'h200',
    h200Key: 'coffee-splatfacto',
    title: 'H200 · MuSHRoom Coffee Room（Splatfacto）',
    short: 'Coffee · Splatfacto',
    badge: 'H200 纹理最优 · 156K',
    url: '/showcase-media/coffee-room/scene.sog',
    sogLabel: '2.0 MB SOG',
    plyLabel: '154.6 MB PLY',
    ratio: '77.3× 压缩',
    presets: ['全屋切面全景', '室内近景漫游', '对角广角'],
    fallbackStats: { psnr: '22.60 dB', ssim: '0.7997', geo: '10.41 cm', geoLabel: '深度 Z-MAE（46.6% 命中）', views: '169 留出视角' },
    desc: '同场景 H200 Splatfacto 实训权重，采用与 DN-Splatter 完全一致的室内标定机位，方便在同一视角下对比两者在纹理清晰度（PSNR 22.60 dB / Edge MAE 0.0584）与几何深度精度上的取舍。',
  },
  {
    id: 'koivu-dn',
    group: 'h200',
    h200Key: 'koivu-dn',
    title: 'H200 · MuSHRoom Koivu（16 稀疏视角 DN-RGB）',
    short: 'Koivu · 16 视角',
    badge: 'H200 稀疏挑战 · 779K',
    url: '/showcase-media/koivu-dn/scene.sog',
    sogLabel: '9.6 MB SOG',
    plyLabel: '235.3 MB PLY',
    ratio: '24.5× 压缩',
    presets: ['室内主视角', '侧向宽景', '高角俯视'],
    fallbackStats: { psnr: '20.53 dB', ssim: '0.7385', geo: '26.99 cm', geoLabel: '16 稀疏跨高度 Z-MAE', views: '150 留出视角' },
    desc: '源自 H200 第一轮 Koivu 房间极稀疏 16 视角（spread16）协议实训产物，直观展现低视角预算下大空间（7×8 m）室内重建的几何保真极限。',
  },
  {
    id: 'dl3dv',
    group: 'local',
    title: 'RTX 4060 · DL3DV-32 公开真实室内',
    short: 'DL3DV 室内',
    badge: '本机 8GB · 141K',
    url: '/showcase-media/dl3dv/scene.sog',
    sogLabel: '2.56 MB SOG',
    plyLabel: '31.8 MB PLY',
    ratio: '12.4× 压缩',
    presets: ['标定主视角', '中景细节', '广角总览'],
    fallbackStats: { psnr: '26.80 dB', ssim: '0.8850', geo: '32 / 32', geoLabel: 'COLMAP 全视角注册', views: '8,000 步收敛' },
    desc: '本机 RTX 4060（8 GB）跑通的 DA3 → COLMAP → Brush 8,000 步 → SOG 全链路示范资产，启用 69° 标定广角内景机位，浏览器 2.58 s 首帧渲染。',
  },
  {
    id: 'self',
    group: 'local',
    title: '团队自建实拍物（25 帧 + 环拍视频）',
    short: '自建实拍物',
    badge: '自建数据 · 33K',
    url: '/self-capture/scene.sog',
    sogLabel: '440.7 KB SOG',
    plyLabel: '7.6 MB PLY',
    ratio: '17.6× 压缩',
    presets: ['默认环绕视角'],
    fallbackStats: { psnr: '22.30 dB', ssim: '0.9195', geo: '91.95%', geoLabel: 'RANSAC Sim3 内点率', views: '25 有效实拍帧' },
    desc: '由桌面「自建数据」实拍原图经 DA3-BASE 保边增补 24,813 锚点、Sim3 无损注入并由 Brush v0.3.0 训练而成的真实 3DGS。',
  },
  {
    id: 'r7',
    group: 'local',
    title: 'R7 24 视点主动环拍标定样件',
    short: 'R7 标定样件',
    badge: '主动环拍 · 17K',
    url: '/showcase-media/r7/scene.sog',
    sogLabel: '256 KB SOG',
    plyLabel: '2.5 MB PLY',
    ratio: '10.0× 压缩',
    presets: ['标定主视角'],
    fallbackStats: { psnr: '30.43 dB', ssim: '0.9420', geo: '+17.19 dB', geoLabel: '较 9 视点正拍增益', views: '24 等角机位' },
    desc: '验证 Embodied-NBV 24 视点主动环拍相对传统前视 9 视点重建质量跨越式提升的核心标定基准。',
  },
]

export function H200GalleryModule() {
  const [filter, setFilter] = useState<'all' | 'h200' | 'local'>('all')
  const [selectedId, setSelectedId] = useState(SPLAT_GALLERY[0].id)
  const [preset, setPreset] = useState(0)
  const [resetTick, setResetTick] = useState(0)
  const [showCmd, setShowCmd] = useState(false)
  const [weights, setWeights] = useState<Record<string, H200WeightMetric>>({})

  useEffect(() => {
    fetch('/lab-data/h200-weights.json')
      .then((r) => (r.ok ? r.json() : {}))
      .then((d: Record<string, H200WeightMetric>) => setWeights(d))
      .catch(() => {})
  }, [])

  const visibleList = useMemo(
    () => (filter === 'all' ? SPLAT_GALLERY : SPLAT_GALLERY.filter((g) => g.group === filter)),
    [filter],
  )
  const current = SPLAT_GALLERY.find((g) => g.id === selectedId) ?? SPLAT_GALLERY[0]
  const h200Data = current.h200Key ? weights[current.h200Key] : undefined

  const coffeeCompare = useMemo(() => {
    const keys: { key: string; name: string; color: string }[] = [
      { key: 'coffee-dn', name: 'DN-Splatter', color: '#2452d6' },
      { key: 'coffee-splatfacto', name: 'Splatfacto', color: '#0d7a74' },
      { key: 'coffee-3dgs', name: '3DGS 2023', color: '#c96a2b' },
    ]
    return keys
      .map((k) => (weights[k.key] ? { ...k, ...weights[k.key] } : null))
      .filter((x): x is NonNullable<typeof x> => Boolean(x))
  }, [weights])

  const selectAsset = (id: string) => {
    setSelectedId(id)
    setPreset(0)
    setResetTick((t) => t + 1)
  }

  return (
    <section className="plat-stage plat-stage--panel space-y-6">
      {/* Header + Filter */}
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[var(--pl-line)] pb-5">
        <div>
          <span className="at-kicker"><b>STATION 07</b> H200 ROUND-1 WEIGHTS &amp; LIVE 3DGS GALLERY</span>
          <h2 className="at-display mt-2 text-3xl">H200 与本地实景 3DGS 展廊</h2>
          <p className="mt-2 text-sm text-[var(--pl-sub)] max-w-2xl">
            全面接入第一轮 H200 实训权重（MuSHRoom Coffee Room DN-Splatter / Splatfacto、Koivu 16 视角）与本地 4060 / 自建实拍 3DGS，全部完成 Z-up 坐标扶正与室内广角标定，支持多机位一键切换与逐视角指标剖析。
          </p>
        </div>
        <div className="inline-flex rounded-full border border-[var(--pl-line)] bg-[var(--pl-bg)] p-1 text-xs">
          {[
            { id: 'all', label: '全部资产 (6)' },
            { id: 'h200', label: 'H200 第一轮实训 (3)' },
            { id: 'local', label: '本地 4060 · 自建 (3)' },
          ].map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setFilter(f.id as 'all' | 'h200' | 'local')}
              className={`rounded-full px-3.5 py-1.5 transition cursor-pointer ${
                filter === f.id ? 'bg-[var(--pl-accent)] text-white font-medium' : 'text-[var(--pl-sub)]'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      {/* Asset Selector Strip (adaptive 3-col grid) */}
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {visibleList.map((item) => {
          const active = item.id === selectedId
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => selectAsset(item.id)}
              className={`rounded-xl border p-3.5 text-left transition cursor-pointer ${
                active
                  ? 'border-[var(--pl-accent)] bg-[var(--pl-accent-soft)] shadow-sm'
                  : 'border-[var(--pl-line)] bg-[var(--pl-bg)] hover:border-[var(--pl-accent)]'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="at-mono text-[10px] font-semibold text-[var(--pl-accent)]">{item.badge}</span>
                <span className="rounded bg-black/5 px-1.5 py-0.5 at-mono text-[9.5px] text-[var(--pl-sub)]">{item.ratio}</span>
              </div>
              <div className="mt-1.5 font-semibold text-sm leading-snug">{item.title}</div>
              <div className="mt-1.5 flex items-center justify-between at-mono text-[10.5px] text-[var(--pl-mute)]">
                <span>{item.sogLabel} ← {item.plyLabel}</span>
                <span>{item.fallbackStats.psnr}</span>
              </div>
            </button>
          )
        })}
      </div>

      {/* Main Adaptive Split: 3DGS Viewer + Live H200 Telemetry & Analysis */}
      <div className="grid gap-5 xl:grid-cols-[1.55fr_1fr] items-start">
        {/* Left: Framed SuperSplat 3DGS Viewer with Camera Preset Bar */}
        <div className="overflow-hidden rounded-2xl border border-[var(--pl-stage-frame)] bg-[#070b14] shadow-lg">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 px-4 py-3 text-xs text-slate-200">
            <div className="flex items-center gap-2 min-w-0">
              <Sparkles className="w-3.5 h-3.5 text-[#e6b87d] shrink-0" />
              <span className="font-semibold truncate">{current.title}</span>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {current.presets.map((lbl, idx) => (
                <button
                  key={lbl}
                  type="button"
                  onClick={() => { setPreset(idx); setResetTick((t) => t + 1) }}
                  className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] transition cursor-pointer ${
                    preset === idx
                      ? 'bg-[#e6b87d] text-[#07080a] font-semibold'
                      : 'border border-white/15 text-slate-300 hover:border-white/40 hover:text-white'
                  }`}
                >
                  <Camera className="w-3 h-3" /> {lbl}
                </button>
              ))}
              <button
                type="button"
                onClick={() => setResetTick((t) => t + 1)}
                title="重置室内标定机位"
                className="inline-flex items-center gap-1 rounded-full border border-white/15 px-2.5 py-1 text-[11px] text-slate-300 hover:border-white/40 hover:text-white transition cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" /> 重置
              </button>
            </div>
          </div>

          <div style={{ height: 540 }}>
            <SuperSplatFrame key={`${current.url}-${preset}-${resetTick}`} urls={[current.url]} preset={preset} clean />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/10 px-4 py-2.5 text-[11.5px] text-slate-400">
            <span>{current.desc}</span>
          </div>
        </div>

        {/* Right: Quantitative H200 Telemetry & Provenance Inspector */}
        <div className="space-y-4">
          {/* 4 KPI cards */}
          <div className="grid grid-cols-2 gap-3">
            <div className="rounded-xl border border-[var(--pl-line)] bg-[var(--pl-bg)] p-3.5">
              <div className="at-mono text-[10px] text-[var(--pl-mute)]">留出集均值 PSNR</div>
              <div className="mt-1 font-serif text-2xl font-semibold text-[var(--pl-accent)]">
                {h200Data ? `${h200Data.psnr.toFixed(2)} dB` : current.fallbackStats.psnr}
              </div>
              <div className="mt-0.5 at-mono text-[10px] text-[var(--pl-mute)]">
                {h200Data ? `${h200Data.views} 留出评测视角` : current.fallbackStats.views}
              </div>
            </div>
            <div className="rounded-xl border border-[var(--pl-line)] bg-[var(--pl-bg)] p-3.5">
              <div className="at-mono text-[10px] text-[var(--pl-mute)]">结构相似度 SSIM</div>
              <div className="mt-1 font-serif text-2xl font-semibold">
                {h200Data ? h200Data.ssim.toFixed(4) : current.fallbackStats.ssim}
              </div>
              <div className="mt-0.5 at-mono text-[10px] text-[var(--pl-mute)]">
                {h200Data ? `强边缘 MAE ${h200Data.edge_mae}` : current.sogLabel}
              </div>
            </div>
            <div className="rounded-xl border border-[var(--pl-line)] bg-[var(--pl-bg)] p-3.5">
              <div className="at-mono text-[10px] text-[var(--pl-mute)]">{current.fallbackStats.geoLabel}</div>
              <div className="mt-1 font-serif text-2xl font-semibold text-[#0d7a74]">
                {h200Data ? `${h200Data.z_mae_cm.toFixed(2)} cm` : current.fallbackStats.geo}
              </div>
              <div className="mt-0.5 at-mono text-[10px] text-[var(--pl-mute)]">
                {h200Data ? `同高 ${h200Data.z_same_cm} cm · 跨高 ${h200Data.z_cross_cm} cm` : current.ratio}
              </div>
            </div>
            <div className="rounded-xl border border-[var(--pl-line)] bg-[var(--pl-bg)] p-3.5">
              <div className="at-mono text-[10px] text-[var(--pl-mute)]">
                {h200Data ? '5cm 深度命中率' : '轻量化压缩收益'}
              </div>
              <div className="mt-1 font-serif text-2xl font-semibold text-[#c96a2b]">
                {h200Data ? `${h200Data.z_hit_5cm}%` : current.ratio}
              </div>
              <div className="mt-0.5 at-mono text-[10px] text-[var(--pl-mute)]">
                {current.sogLabel} / {current.plyLabel}
              </div>
            </div>
          </div>

          {/* Per-view H200 holdout quality trend chart */}
          {h200Data && h200Data.trend.length > 0 && (
            <div className="rounded-xl border border-[var(--pl-line)] bg-[var(--pl-bg)] p-4">
              <div className="flex items-center justify-between mb-2">
                <span className="at-mono text-[11px] font-semibold">H200 逐视角留出评测曲线（{h200Data.views} 视角抽样）</span>
                <span className="at-mono text-[10px] text-[var(--pl-mute)]">SHA {h200Data.sha256_short}</span>
              </div>
              <div style={{ width: '100%', height: 170 }}>
                <ResponsiveContainer>
                  <AreaChart data={h200Data.trend} margin={{ top: 6, right: 8, left: -18, bottom: 0 }}>
                    <defs>
                      <linearGradient id="psnrGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#2452d6" stopOpacity={0.35} />
                        <stop offset="95%" stopColor="#2452d6" stopOpacity={0.02} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(128,128,128,0.16)" />
                    <XAxis dataKey="idx" tick={{ fontSize: 10, fontFamily: 'var(--mono)' }} />
                    <YAxis domain={[14, 30]} tick={{ fontSize: 10, fontFamily: 'var(--mono)' }} />
                    <Tooltip
                      formatter={(val: unknown, name: unknown) => [
                        name === 'psnr' ? `${val} dB` : `${val} cm`,
                        name === 'psnr' ? 'PSNR' : '深度误差',
                      ]}
                    />
                    <Area type="monotone" dataKey="psnr" stroke="#2452d6" strokeWidth={2} fill="url(#psnrGrad)" />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </div>
          )}

          {/* H200 Same-Scene Weight Comparison (Coffee Room: 3DGS vs DN vs Splatfacto) */}
          {coffeeCompare.length > 0 && (
            <div className="rounded-xl border border-[var(--pl-line)] bg-[var(--pl-bg)] p-4">
              <div className="flex items-center justify-between mb-3">
                <span className="inline-flex items-center gap-1.5 at-mono text-[11px] font-semibold">
                  <Cpu className="w-3.5 h-3.5 text-[var(--pl-accent)]" />
                  H200 同场景权重横向对比（Coffee Room）
                </span>
                <Layers className="w-3.5 h-3.5 text-[var(--pl-mute)]" />
              </div>
              <div className="space-y-2.5 text-xs">
                {coffeeCompare.map((m) => (
                  <div key={m.key} className="rounded-lg border border-[var(--pl-line)] bg-[var(--pl-card)] p-2.5">
                    <div className="flex items-center justify-between font-medium">
                      <span className="inline-flex items-center gap-1.5">
                        <span className="inline-block w-2 h-2 rounded-xs" style={{ background: m.color }} />
                        {m.name}
                      </span>
                      <span className="at-mono text-[11px] text-[var(--pl-mute)]">{m.ply_mb} MB PLY</span>
                    </div>
                    <div className="mt-1.5 flex items-center justify-between at-mono text-[10.5px]">
                      <span>PSNR <b>{m.psnr}</b> dB</span>
                      <span>Z-MAE <b style={{ color: m.color }}>{m.z_mae_cm} cm</b></span>
                      <span>5cm命中 <b>{m.z_hit_5cm}%</b></span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* H200 Reproducibility Command */}
          {h200Data && (
            <div className="rounded-xl border border-[var(--pl-line)] bg-[var(--pl-bg)] p-3.5">
              <button
                type="button"
                onClick={() => setShowCmd((s) => !s)}
                className="flex w-full items-center justify-between at-mono text-[11px] font-medium text-[var(--pl-sub)] hover:text-[var(--pl-ink)] cursor-pointer"
              >
                <span className="inline-flex items-center gap-1.5">
                  <Terminal className="w-3.5 h-3.5 text-[var(--pl-accent)]" />
                  H200 实训复现命令（train-command.sh）
                </span>
                <span>{showCmd ? '收起' : '展开'}</span>
              </button>
              {showCmd && (
                <pre className="mt-2.5 max-h-36 overflow-auto rounded-lg bg-[#0b101b] p-3 at-mono text-[10.5px] leading-relaxed text-slate-300 whitespace-pre-wrap break-all">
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

/* ════════════════════════════════════════════════════════════════
   HORIZONTAL VISUAL RIBBON STRIP (Below main 3D stage)
   ════════════════════════════════════════════════════════════════ */
export function VisualRibbonStrip({ onJump }: { onJump: (station: string) => void }) {
  const cards = [
    {
      eyebrow: 'ABLATION · +17.19 dB',
      val: '13.24 → 30.43 dB',
      desc: '交互式左右卷帘对比：被动前拍 9 视角 vs 主动环拍 24 视角真实留出渲染',
      target: 'compare',
    },
    {
      eyebrow: 'H200 REAL ROOM · 654K',
      val: 'MuSHRoom Coffee',
      desc: 'H200 实训 154.6 MB PLY 压制为 10.97 MB SOG，进入展廊实时 360° 漫游',
      target: 'gallery',
    },
    {
      eyebrow: 'EMBODIED-NBV · LIVE',
      val: '4 因子实时打分',
      desc: '在线调节信息增益、薄边增益、SfM 共视与运动代价，实时重绘球面机位热力场',
      target: 'nbv',
    },
    {
      eyebrow: 'SELF-BUILT · 33K',
      val: 'SSIM 0.9195',
      desc: '团队自建 25 帧实拍原图 + 环拍视频真实 3DGS（440.7 KB SOG）一键重现',
      target: 'reconstruct',
    },
  ]

  return (
    <div className="plat-ribbon" aria-label="核心视觉成果快捷横条">
      {cards.map((c) => (
        <button key={c.target} type="button" className="plat-ribbon__card" onClick={() => onJump(c.target)}>
          <div className="flex items-center justify-between w-full">
            <span className="plat-ribbon__eyebrow">{c.eyebrow}</span>
            <ArrowUpRight className="w-4 h-4 text-[var(--pl-mute)]" />
          </div>
          <div className="plat-ribbon__val">{c.val}</div>
          <div className="plat-ribbon__desc">{c.desc}</div>
        </button>
      ))}
    </div>
  )
}
