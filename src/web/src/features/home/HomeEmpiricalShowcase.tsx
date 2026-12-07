import { useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowUpRight, MoveHorizontal, Sparkles, ZoomIn } from 'lucide-react'

interface ProofMetricRow {
  label: string
  baseline: string
  ours: string
  oursPct: number
  basePct: number
  delta: string
}

interface ProofPreset {
  id: 'sedgs-gate' | 'r7-split' | 'coffee-triptych' | 'corner-triptych'
  tab: string
  tag: string
  mode: 'split' | 'triptych'
  title: string
  summary: string
  deltaBadge: string
  leftLabel?: string
  rightLabel?: string
  leftImage?: string
  rightImage?: string
  triptychImage?: string
  triptychLabels?: [string, string, string]
  metrics: ProofMetricRow[]
  ctaLabel: string
  ctaTo: string
}

const PROOF_PRESETS: ProofPreset[] = [
  {
    id: 'sedgs-gate',
    tab: '01 · SE-Gate 三态证据过滤',
    tag: 'SE-DGS v1.5 · B1 三态路由 + 2B/Opt B 实证消融 (62 GPU RUNS)',
    mode: 'triptych',
    title: '有符号多视证据分流：精准拦截高反光与透明冲突',
    summary: '左→右：原图 | DA3 深度 | 原生置信度 | SE-Gate 三态图。DA3 原生置信度会将反光地面与透明水瓶标高；SE-Gate 自动标红屏蔽（REJECTED），2B 强行放行会导致 PSNR 暴跌 -1.98 dB，sim_corner 8v 实跑净胜 +1.45 dB。',
    deltaBadge: '+1.45 dB / -43.2% MAE',
    triptychImage: '/lab-data/se-dgs/se_gate_selfcap_speaker.png',
    triptychLabels: ['原图 + DA3 深度', 'DA3 原生置信度（误标高光）', 'SE-Gate 三态图（绿度量/黄序数/红否决）'],
    metrics: [
      { label: 'sim_corner 8v PSNR', baseline: '22.20 dB (G1)', ours: '23.66 dB (G5)', basePct: 68, oursPct: 92, delta: '+1.45 dB' },
      { label: 'sim_corner 深度 MAE', baseline: '0.1091 m', ours: '0.0620 m', basePct: 88, oursPct: 50, delta: '-43.2%' },
      { label: '自采 2B 反证实验', baseline: '19.07 dB (放行)', ours: '21.05 dB (否决)', basePct: 55, oursPct: 86, delta: '避免 -1.98 dB' },
    ],
    ctaLabel: '进入科研评测台查看 62 组消融',
    ctaTo: '/lab',
  },
  {
    id: 'r7-split',
    tab: '02 · R7 主动环拍滑杆对比',
    tag: 'EMBODIED NBV · 172.5° 背面留出视角',
    mode: 'split',
    title: '9 视点前拍基线 vs 24 视点主动环拍',
    summary: '左右拖动中轴滑杆：人工仅拍正面的 9 视点基线在背面 R7 徽章处完全塌陷拉丝，而 24 视点主动环拍将留出 PSNR 提升 +17.19 dB，徽章与斜纹锐利复原。',
    deltaBadge: '+17.19 dB PSNR',
    leftLabel: '9 视点前拍基线 · 13.24 dB',
    rightLabel: '24 视点主动环拍 · 30.43 dB',
    leftImage: '/showcase-media/r7/comparison-front.webp',
    rightImage: '/showcase-media/r7/comparison-orbit.webp',
    metrics: [
      { label: '留出视角 PSNR', baseline: '13.24 dB', ours: '30.43 dB', basePct: 43, oursPct: 96, delta: '+17.19 dB' },
      { label: 'SOG 轻量化交付', baseline: '24.55 MiB', ours: '1.89 MiB', basePct: 100, oursPct: 8, delta: '-92.3%' },
      { label: '背面 07 徽章覆盖', baseline: '严重塌陷', ours: '17,534 GS', basePct: 18, oursPct: 98, delta: '锐利复原' },
    ],
    ctaLabel: '进入公开展厅 3D 漫游',
    ctaTo: '/showcase',
  },
  {
    id: 'coffee-triptych',
    tab: '03 · Coffee Room 真实室内',
    tag: 'H200 实测 · MUSHROOM 跨高度 169 留出视角',
    mode: 'triptych',
    title: '真实室内双高度：原始 3DGS vs DN-Splatter',
    summary: '在 MuSHRoom 真实咖啡室跨高度留出视角下，原始 3DGS 在光滑地板产生大片漂浮伪影（Z-MAE 16.81 cm）；引入深度与法向约束后，几何误差骤降至 4.57 cm（降低 3.68×）。',
    deltaBadge: 'Z-MAE 3.68× 降误差',
    triptychImage: '/lab-data/comparison-coffee_room-full-cross.webp',
    triptychLabels: ['真实参考视图 (Reference)', '原始 3DGS · Z-MAE 16.81 cm', 'DN-Splatter · Z-MAE 4.57 cm'],
    metrics: [
      { label: '深度 Z-MAE 误差', baseline: '16.81 cm', ours: '4.57 cm', basePct: 84, oursPct: 23, delta: '-72.8%' },
      { label: '5cm 深度命中率', baseline: '28.6%', ours: '77.9%', basePct: 29, oursPct: 78, delta: '+49.3 pp' },
      { label: '资产体积压缩', baseline: '226.1 MB', ours: '2.7 MB', basePct: 100, oursPct: 5, delta: '83.7× SOG' },
    ],
    ctaLabel: '查看 91 项 H200 消融报表',
    ctaTo: '/lab',
  },
  {
    id: 'corner-triptych',
    tab: '04 · Sim-Corner 双高度保边',
    tag: 'H200 实测 · MIXED-16 混合高度协议',
    mode: 'triptych',
    title: '16 稀疏视点下的强边缘几何保真',
    summary: '针对低矮平衡小车视角受限问题，引入混合高度采样与深度法向联合监督，在抬头留出视角下彻底消除 R7 金属边框拉丝与透底伪影，PSNR 提升 +12.59 dB。',
    deltaBadge: '+12.59 dB 抬头视角',
    triptychImage: '/lab-data/comparison-sim_corner-mixed16-same.webp',
    triptychLabels: ['真值渲染 (Ground Truth)', '原始 3DGS · 边框拉丝', 'DN-Splatter · 边缘锐利'],
    metrics: [
      { label: '抬头留出 PSNR', baseline: '15.90 dB', ours: '28.49 dB', basePct: 51, oursPct: 91, delta: '+12.59 dB' },
      { label: '强边缘几何 Z-MAE', baseline: '29.4 cm', ours: '6.2 cm', basePct: 92, oursPct: 20, delta: '4.74× 更准' },
      { label: '5cm 几何命中率', baseline: '50.3%', ours: '71.1%', basePct: 50, oursPct: 71, delta: '+20.8 pp' },
    ],
    ctaLabel: '进入空间工作台验证 NBV',
    ctaTo: '/studio',
  },
]

export function HomeEmpiricalShowcase() {
  const [presetId, setPresetId] = useState<ProofPreset['id']>('sedgs-gate')
  const [splitPct, setSplitPct] = useState(48)
  const [dragging, setDragging] = useState(false)
  const [zoomImg, setZoomImg] = useState<{ src: string; caption: string } | null>(null)
  const stageRef = useRef<HTMLDivElement>(null)

  const active = PROOF_PRESETS.find((p) => p.id === presetId) ?? PROOF_PRESETS[0]

  const updateFromClientX = (clientX: number) => {
    const el = stageRef.current
    if (!el) return
    const rect = el.getBoundingClientRect()
    if (rect.width <= 0) return
    const pct = Math.round(((clientX - rect.left) / rect.width) * 100)
    setSplitPct(Math.max(6, Math.min(94, pct)))
  }

  return (
    <div className="home-proof at-frame">
      <span className="at-corner" aria-hidden="true" />

      <div className="home-proof__head">
        <div>
          <span className="home-proof__kicker">
            <Sparkles className="h-3.5 w-3.5 text-[#ff6a2b]" />
            EMPIRICAL VISUAL PROOF · 实测效果一拉见真章
          </span>
          <p className="home-proof__sub">{active.tag}</p>
        </div>

        <div className="home-proof__tabs" role="tablist" aria-label="切换实测效果对比场景">
          {PROOF_PRESETS.map((preset) => (
            <button
              key={preset.id}
              type="button"
              role="tab"
              aria-selected={preset.id === active.id}
              className={`home-proof__tab ${preset.id === active.id ? 'on' : ''}`}
              onClick={() => setPresetId(preset.id)}
            >
              {preset.tab}
            </button>
          ))}
        </div>
      </div>

      <div className="home-proof__grid">
        {/* Left: Interactive visual comparator */}
        <div className="home-proof__media">
          {active.mode === 'split' && active.leftImage && active.rightImage ? (
            <>
              <div
                ref={stageRef}
                className="home-split"
                onPointerDown={(e) => {
                  setDragging(true)
                  e.currentTarget.setPointerCapture?.(e.pointerId)
                  updateFromClientX(e.clientX)
                }}
                onPointerMove={(e) => {
                  if (!dragging) return
                  updateFromClientX(e.clientX)
                }}
                onPointerUp={() => setDragging(false)}
                onPointerCancel={() => setDragging(false)}
              >
                <img
                  src={active.rightImage}
                  alt={active.rightLabel}
                  className="home-split__img"
                  draggable={false}
                />
                <div
                  className="home-split__left"
                  style={{ clipPath: `inset(0 ${100 - splitPct}% 0 0)` }}
                >
                  <img
                    src={active.leftImage}
                    alt={active.leftLabel}
                    className="home-split__img"
                    draggable={false}
                  />
                </div>

                <div className="home-split__line" style={{ left: `${splitPct}%` }}>
                  <span className="home-split__knob">
                    <MoveHorizontal className="h-3.5 w-3.5" />
                  </span>
                </div>

                <span className="home-split__badge is-left">{active.leftLabel}</span>
                <span className="home-split__badge is-right">{active.rightLabel}</span>
              </div>

              <div className="home-split__slider">
                <span>BASELINE · 9 视点</span>
                <input
                  type="range"
                  min={6}
                  max={94}
                  value={splitPct}
                  onChange={(e) => setSplitPct(Number(e.target.value))}
                  aria-label="左右拖动对比前拍基线与主动环拍画质"
                />
                <span>OURS · 24 视点 ({splitPct}%)</span>
              </div>
            </>
          ) : (
            <div className="home-triptych">
              <button
                type="button"
                className="home-triptych__btn"
                onClick={() =>
                  active.triptychImage &&
                  setZoomImg({ src: active.triptychImage, caption: `${active.title} — ${active.tag}` })
                }
                title="点击放大查看高清三联对比图"
              >
                <img
                  src={active.triptychImage}
                  alt={active.title}
                  className="home-triptych__img"
                  loading="lazy"
                />
                <span className="home-triptych__zoom">
                  <ZoomIn className="h-3.5 w-3.5" /> 点击放大检视原图
                </span>
              </button>
              {active.triptychLabels && (
                <div className="home-triptych__labels">
                  <span>{active.triptychLabels[0]}</span>
                  <span>{active.triptychLabels[1]}</span>
                  <span className="is-best">{active.triptychLabels[2]}</span>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Right: Structured quantitative proof readout */}
        <div className="home-proof__panel">
          <div className="home-proof__badge">{active.deltaBadge}</div>
          <h3>{active.title}</h3>
          <p>{active.summary}</p>

          <div className="home-proof__metrics">
            {active.metrics.map((m) => (
              <div key={m.label} className="home-proof__metric">
                <div className="home-proof__metric-top">
                  <span>{m.label}</span>
                  <b>{m.delta}</b>
                </div>
                <div className="home-proof__bars">
                  <div className="home-proof__bar-row">
                    <small>基线</small>
                    <span className="track"><i className="is-base" style={{ width: `${m.basePct}%` }} /></span>
                    <em>{m.baseline}</em>
                  </div>
                  <div className="home-proof__bar-row">
                    <small>本方案</small>
                    <span className="track"><i className="is-ours" style={{ width: `${m.oursPct}%` }} /></span>
                    <em className="is-ours">{m.ours}</em>
                  </div>
                </div>
              </div>
            ))}
          </div>

          <Link to={active.ctaTo} className="home-proof__cta">
            <span>{active.ctaLabel}</span>
            <ArrowUpRight className="h-4 w-4" />
          </Link>
        </div>
      </div>

      {zoomImg && (
        <div
          className="at-lightbox"
          role="dialog"
          aria-modal="true"
          onClick={() => setZoomImg(null)}
        >
          <figure onClick={(e) => e.stopPropagation()}>
            <img src={zoomImg.src} alt={zoomImg.caption} onClick={() => setZoomImg(null)} />
            <figcaption>{zoomImg.caption}（点击任意处关闭）</figcaption>
          </figure>
        </div>
      )}
    </div>
  )
}
