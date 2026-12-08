import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  ArrowUpRight,
  GitBranch,
  Layers,
  MoveHorizontal,
  ScanEye,
  ShieldAlert,
  Sparkles,
  ZoomIn,
} from 'lucide-react'

type MechanismTab = 'segate' | 'dmos' | 'nbv'

const SEGATE_SCENES = [
  {
    id: 'selfcap',
    label: '实拍音箱 + 透明水瓶',
    src: '/lab-data/se-dgs/se_gate_selfcap_speaker.png',
    caption: '高反光与透明区域触发 32.2% 冲突硬否决（红），2B 强行放行会导致 PSNR 骤降 -1.98 dB',
    stats: [
      { k: '核心作用', v: '拦截反光/透明冲突' },
      { k: '2B 反证实验', v: '放行即跌 -1.98 dB' },
      { k: '相对纯 RGB (G0)', v: '+0.79 dB (28v)' },
    ],
  },
  {
    id: 'sim_corner',
    label: 'sim_corner · 稀疏 8 视点',
    src: '/lab-data/se-dgs/se_gate_sim_corner.png',
    caption: '稀疏 8 视点下相对 G1 均匀 DA3 净胜 +1.454 dB，Depth MAE 由 0.1091 m 降至 0.0620 m (-43.2%)',
    stats: [
      { k: 'PSNR 净增益', v: '+1.454 dB vs G1' },
      { k: 'Depth MAE 降幅', v: '-43.2% (0.062 m)' },
      { k: '表面权重', v: 'surface = 0.01' },
    ],
  },
  {
    id: 'sim_r7',
    label: 'sim_r7 · 环拍 8 视点',
    src: '/lab-data/se-dgs/se_gate_sim_r7.png',
    caption: '轻量表面权重 (s=0.01) 下深度误差降至 8.26 mm（相对 G0 纯 RGB 降幅 48.5%）',
    stats: [
      { k: 'Depth MAE', v: '8.26 mm (-48.5%)' },
      { k: 'PSNR (s=0.01)', v: '25.511 dB' },
      { k: '适用边界', v: '需抑制过强 surface 权重' },
    ],
  },
] as const

const SPLIT_SCENES = [
  {
    id: 'r7',
    label: 'R7 背面遮挡补盲 (9v → 24v)',
    leftImg: '/showcase-media/r7/comparison-front.webp',
    rightImg: '/showcase-media/r7/comparison-orbit.webp',
    leftLabel: '前视 9 机位 · 13.24 dB',
    rightLabel: '主动 24 环拍 · 30.43 dB',
    delta: '+17.19 dB',
    note: '解析仿真对比：主动规划补拍背面盲区后，07 徽章与斜面棱角完整复原（归档 SOG 256.2 KB）。',
    to: '/showcase?exhibit=r7',
  },
  {
    id: 'computer',
    label: 'Computer 真实机房 (NVIDIA H200)',
    leftImg: '/showcase-media/ablation/computer-contiguous16.webp',
    rightImg: '/showcase-media/ablation/computer-full.webp',
    leftLabel: '局域连续 16 帧',
    rightLabel: '跨高度全视角 · DN-Splatter',
    delta: '消除悬空伪影',
    note: 'MuSHRoom 真实室内大空间：对比局域采集与全局跨高度覆盖的几何一致性。',
    to: '/lab',
  },
  {
    id: 'koivu',
    label: 'Koivu 真实会议室 (NVIDIA H200)',
    leftImg: '/showcase-media/ablation/koivu-contiguous16.webp',
    rightImg: '/showcase-media/ablation/koivu-full.webp',
    leftLabel: '局域连续 16 帧',
    rightLabel: '跨高度全视角 · DN-Splatter',
    delta: '弱纹理墙面净化',
    note: 'NVIDIA H200 第一轮 91 项系统消融实测：9/10 房 PSNR 胜出，10/10 房深度精度胜出。',
    to: '/lab',
  },
] as const

export function HomeSeDgsMechanism() {
  const [tab, setTab] = useState<MechanismTab>('segate')
  const [seIdx, setSeIdx] = useState(0)
  const [splitIdx, setSplitIdx] = useState(0)
  const [splitPct, setSplitPct] = useState(50)
  const [dragging, setDragging] = useState(false)
  const [autoSweep, setAutoSweep] = useState(true)
  const [zoomImg, setZoomImg] = useState<{ src: string; caption: string } | null>(null)
  const stageRef = useRef<HTMLDivElement>(null)

  const activeSe = SEGATE_SCENES[seIdx] ?? SEGATE_SCENES[0]
  const activeSplit = SPLIT_SCENES[splitIdx] ?? SPLIT_SCENES[0]

  useEffect(() => {
    if (tab !== 'nbv' || !autoSweep || dragging) return
    let raf = 0
    const start = performance.now()
    const tick = (now: number) => {
      const t = (now - start) * 0.0011
      setSplitPct(Math.round(50 + Math.sin(t) * 28))
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [tab, autoSweep, dragging])

  const updateFromClientX = (clientX: number) => {
    const el = stageRef.current
    if (!el) return
    const rect = el.getBoundingClientRect()
    if (rect.width <= 0) return
    const pct = Math.round(((clientX - rect.left) / rect.width) * 100)
    setSplitPct(Math.max(8, Math.min(92, pct)))
  }

  return (
    <div className="space-y-5">
      {/* 3-Pillar Visual Model Selector */}
      <div className="grid gap-3 md:grid-cols-3" role="tablist" aria-label="SE-DGS 视觉模型核心模块">
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'segate'}
          onClick={() => setTab('segate')}
          className={`flex items-start gap-3.5 rounded-2xl border p-4 text-left transition cursor-pointer ${
            tab === 'segate'
              ? 'border-[#1d56b8] bg-white shadow-[0_18px_40px_-24px_rgba(29,86,184,0.45)]'
              : 'border-slate-200/90 bg-white/70 hover:border-[#1d56b8]/45 hover:bg-white'
          }`}
        >
          <span
            className={`mt-0.5 inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
              tab === 'segate' ? 'bg-[#1d56b8] text-white' : 'bg-sky-50 text-[#1d56b8]'
            }`}
          >
            <ScanEye className="h-4 w-4" />
          </span>
          <div>
            <div className="font-mono text-[10px] font-semibold tracking-wider text-[#1d56b8]">
              MODULE 01 · B1 SE-GATE + OPT A
            </div>
            <div className="mt-0.5 text-sm font-bold text-slate-950">有符号三态证据分流</div>
            <p className="mt-1 text-xs leading-relaxed text-slate-600">
              将冻结 DA3 先验按多视一致性拆为证实 / 序数 / 冲突硬否决，拦截高光与透明误差。
            </p>
          </div>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={tab === 'dmos'}
          onClick={() => setTab('dmos')}
          className={`flex items-start gap-3.5 rounded-2xl border p-4 text-left transition cursor-pointer ${
            tab === 'dmos'
              ? 'border-[#1d56b8] bg-white shadow-[0_18px_40px_-24px_rgba(29,86,184,0.45)]'
              : 'border-slate-200/90 bg-white/70 hover:border-[#1d56b8]/45 hover:bg-white'
          }`}
        >
          <span
            className={`mt-0.5 inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
              tab === 'dmos' ? 'bg-[#1d56b8] text-white' : 'bg-amber-50 text-amber-700'
            }`}
          >
            <GitBranch className="h-4 w-4" />
          </span>
          <div>
            <div className="font-mono text-[10px] font-semibold tracking-wider text-amber-700">
              MODULE 02 · B2 ANNEAL + C DMOS
            </div>
            <div className="mt-0.5 text-sm font-bold text-slate-950">双粒度几何损失与消融证伪</div>
            <p className="mt-1 text-xs leading-relaxed text-slate-600">
              度量 Huber + 多步长 (4,8,16) 序数铰链 + 在线退火，经 56 项 NVIDIA RTX PRO 6000 + 6 项 NVIDIA T4 消融验证。
            </p>
          </div>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={tab === 'nbv'}
          onClick={() => setTab('nbv')}
          className={`flex items-start gap-3.5 rounded-2xl border p-4 text-left transition cursor-pointer ${
            tab === 'nbv'
              ? 'border-[#1d56b8] bg-white shadow-[0_18px_40px_-24px_rgba(29,86,184,0.45)]'
              : 'border-slate-200/90 bg-white/70 hover:border-[#1d56b8]/45 hover:bg-white'
          }`}
        >
          <span
            className={`mt-0.5 inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
              tab === 'nbv' ? 'bg-[#1d56b8] text-white' : 'bg-emerald-50 text-emerald-700'
            }`}
          >
            <Layers className="h-4 w-4" />
          </span>
          <div>
            <div className="font-mono text-[10px] font-semibold tracking-wider text-emerald-700">
              MODULE 03 · NBV + 跨高度对比
            </div>
            <div className="mt-0.5 text-sm font-bold text-slate-950">遮挡补盲与大场景实测滑杆</div>
            <p className="mt-1 text-xs leading-relaxed text-slate-600">
              拖动对比 R7 背面补盲 (+17.19 dB) 与 NVIDIA H200 真实室内机房/会议室几何净化效果。
            </p>
          </div>
        </button>
      </div>

      {/* Interactive Mechanism Stage — Zero Black Bars */}
      <div className="rounded-3xl border border-slate-200/85 bg-white/90 p-5 shadow-[0_24px_60px_-34px_rgba(15,40,80,0.22)] md:p-6">
        {tab === 'segate' && (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-1 font-mono text-[11px] font-semibold text-emerald-800">
                  <i className="h-2 w-2 rounded-full bg-emerald-500" /> 绿 · 度量证实 (Corroborated)
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-200 bg-amber-50 px-2.5 py-1 font-mono text-[11px] font-semibold text-amber-800">
                  <i className="h-2 w-2 rounded-full bg-amber-500" /> 黄 · 仅序数约束 (Unconfirmed)
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-full border border-rose-200 bg-rose-50 px-2.5 py-1 font-mono text-[11px] font-semibold text-rose-800">
                  <i className="h-2 w-2 rounded-full bg-rose-500" /> 红 · 冲突硬否决 (Rejected)
                </span>
              </div>

              <div className="flex flex-wrap gap-1.5" role="group" aria-label="切换 SE-Gate 实证场景">
                {SEGATE_SCENES.map((s, i) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => setSeIdx(i)}
                    className={`rounded-full border px-3 py-1 text-xs font-medium transition cursor-pointer ${
                      seIdx === i
                        ? 'border-slate-900 bg-slate-900 text-white'
                        : 'border-slate-200 bg-white text-slate-700 hover:border-slate-400'
                    }`}
                  >
                    {s.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Full-bleed wide 4-panel strip matching native aspect ratio (zero dead black borders) */}
            <button
              type="button"
              onClick={() => setZoomImg({ src: activeSe.src, caption: `${activeSe.label} — ${activeSe.caption}` })}
              className="group relative block w-full overflow-hidden rounded-2xl border border-slate-200 bg-slate-900 cursor-pointer"
              title="点击放大检视原始四联高分辨率诊断图"
            >
              <img
                src={activeSe.src}
                alt={activeSe.label}
                className="w-full h-auto block object-cover transition duration-300 group-hover:scale-[1.01]"
              />
              <span className="absolute right-3 top-3 inline-flex items-center gap-1.5 rounded-full bg-slate-950/75 px-3 py-1 font-mono text-[11px] text-white backdrop-blur-md">
                <ZoomIn className="h-3.5 w-3.5" /> 放大检视原图
              </span>
            </button>

            <div className="grid grid-cols-4 gap-2 text-center font-mono text-[11px] text-slate-600">
              <div className="rounded-lg bg-slate-50 py-1.5">① 输入原图 RGB</div>
              <div className="rounded-lg bg-slate-50 py-1.5">② 冻结 DA3 深度先验</div>
              <div className="rounded-lg bg-slate-50 py-1.5">③ DA3 原生置信度（误标高光）</div>
              <div className="rounded-lg bg-sky-50 py-1.5 font-semibold text-[#1d56b8]">
                ④ SE-Gate 三态路由输出
              </div>
            </div>

            <div className="grid gap-3 border-t border-slate-100 pt-4 lg:grid-cols-12 lg:items-center">
              <p className="text-xs leading-relaxed text-slate-600 lg:col-span-5">{activeSe.caption}</p>
              <div className="grid grid-cols-3 gap-2.5 lg:col-span-5">
                {activeSe.stats.map((st) => (
                  <div key={st.k} className="rounded-xl border border-slate-200/80 bg-slate-50 px-3 py-2">
                    <div className="font-mono text-[10px] text-slate-500">{st.k}</div>
                    <div className="mt-0.5 font-mono text-xs font-bold text-slate-900">{st.v}</div>
                  </div>
                ))}
              </div>
              <div className="flex lg:col-span-2 lg:justify-end">
                <Link
                  to="/lab"
                  className="inline-flex items-center gap-1 rounded-full bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-[#1d56b8]"
                >
                  消融明细 <ArrowUpRight className="h-3.5 w-3.5" />
                </Link>
              </div>
            </div>
          </div>
        )}

        {tab === 'dmos' && (
          <div className="grid gap-6 lg:grid-cols-12 lg:items-center">
            <div className="space-y-4 lg:col-span-5">
              <div className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 px-3 py-1 font-mono text-[10.5px] font-semibold text-amber-800">
                <Sparkles className="h-3.5 w-3.5" />
                56 项 NVIDIA RTX PRO 6000 + 6 项 NVIDIA T4 消融与证伪闭环
              </div>
              <h3 className="text-xl font-bold tracking-tight text-slate-950">
                不仅报告增益，也公开每一次反证与边界
              </h3>
              <p className="text-xs leading-relaxed text-slate-600">
                我们在冻结 DA3-BASE 基础上解耦出三路几何监督，并在 4 类真实与仿真场景完成单因素反证，明确什么有效、什么被证伪：
              </p>

              <div className="space-y-2.5 text-xs">
                <div className="rounded-xl border border-emerald-200/80 bg-emerald-50/50 p-3">
                  <div className="font-semibold text-emerald-950">
                    ✓ DMOS 双粒度损失（度量 Huber + 多步长 4/8/16 序数 + 边缘法向）
                  </div>
                  <div className="mt-1 text-emerald-900/80">
                    sim_corner 稀疏 8 视点相对均匀 DA3 (G1) 提升 <b>+1.454 dB</b>，Depth MAE 降低 <b>-43.2%</b>（0.1091 → 0.0620 m）。
                  </div>
                </div>

                <div className="rounded-xl border border-sky-200/80 bg-sky-50/50 p-3">
                  <div className="font-semibold text-sky-950">
                    ✓ Opt A 低重叠自适应可见度归一化（vis_norm_mode = &quot;auto&quot;）
                  </div>
                  <div className="mt-1 text-sky-900/80">
                    在低重叠大室内（Coffee Room 16v）将有效证实率由 <b>16.7% 提升至 34.2%</b>，不与 NVIDIA RTX PRO 6000 做跨机因果混比。
                  </div>
                </div>

                <div className="rounded-xl border border-rose-200/80 bg-rose-50/50 p-3">
                  <div className="flex items-center gap-1.5 font-semibold text-rose-950">
                    <ShieldAlert className="h-3.5 w-3.5 text-rose-600" />
                    ✗ 正式证伪：Opt B (α ≥ 0.90 门控) 与 2B 放行冲突像素
                  </div>
                  <div className="mt-1 text-rose-900/80">
                    Opt B 在 sim_corner 导致前景雾化掉点 <b>-1.08 dB</b> 被剔除；密集 28 视环拍下 G1 仍是强 RGB 基线（诚实边界）。
                  </div>
                </div>
              </div>

              <div className="pt-1">
                <Link
                  to="/lab"
                  className="inline-flex items-center gap-1.5 rounded-full bg-slate-900 px-4 py-2 text-xs font-semibold text-white transition hover:bg-[#1d56b8]"
                >
                  打开科研评测台查看完整消融表与 LaTeX 导出 <ArrowUpRight className="h-3.5 w-3.5" />
                </Link>
              </div>
            </div>

            <div className="lg:col-span-7">
              <button
                type="button"
                onClick={() =>
                  setZoomImg({
                    src: '/lab-data/se-dgs/tier2_t4_optA_vs_optB.png',
                    caption: 'SE-DGS 消融与证伪总图（Opt A 低重叠修复 vs Opt B 透明雾化证伪）',
                  })
                }
                className="group relative block w-full overflow-hidden rounded-2xl border border-slate-200 bg-white cursor-pointer"
                title="点击放大查看 300-DPI 消融与证伪总图"
              >
                <img
                  src="/lab-data/se-dgs/tier2_t4_optA_vs_optB.png"
                  alt="SE-DGS Opt A 与 Opt B 证伪对比图"
                  loading="lazy"
                  className="w-full h-auto block object-contain"
                />
                <span className="absolute right-3 top-3 inline-flex items-center gap-1.5 rounded-full bg-slate-900/80 px-3 py-1 font-mono text-[11px] text-white backdrop-blur-md">
                  <ZoomIn className="h-3.5 w-3.5" /> 放大检视原图
                </span>
              </button>
            </div>
          </div>
        )}

        {tab === 'nbv' && (
          <div className="grid gap-6 lg:grid-cols-12 lg:items-center">
            <div className="space-y-3 lg:col-span-7">
              <div
                ref={stageRef}
                className="home-split"
                style={{ aspectRatio: '16 / 10' }}
                onPointerEnter={() => setAutoSweep(false)}
                onPointerDown={(e) => {
                  setAutoSweep(false)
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
                  src={activeSplit.rightImg}
                  alt={activeSplit.rightLabel}
                  className="home-split__img"
                  draggable={false}
                />
                <div
                  className="home-split__left"
                  style={{ clipPath: `inset(0 ${100 - splitPct}% 0 0)` }}
                >
                  <img
                    src={activeSplit.leftImg}
                    alt={activeSplit.leftLabel}
                    className="home-split__img"
                    draggable={false}
                  />
                </div>
                <div className="home-split__line" style={{ left: `${splitPct}%` }}>
                  <span className="home-split__knob">
                    <MoveHorizontal className="h-3.5 w-3.5" />
                  </span>
                </div>
                <span className="home-split__badge is-left">{activeSplit.leftLabel}</span>
                <span className="home-split__badge is-right">{activeSplit.rightLabel}</span>
              </div>

              <div className="home-split__slider">
                <span>基线</span>
                <input
                  type="range"
                  min={8}
                  max={92}
                  value={splitPct}
                  onChange={(e) => {
                    setAutoSweep(false)
                    setSplitPct(Number(e.target.value))
                  }}
                  aria-label="左右拖动对比基线与主动补盲画质"
                />
                <span>本方案 ({splitPct}%)</span>
              </div>
            </div>

            <div className="flex flex-col justify-between gap-4 lg:col-span-5">
              <div className="space-y-3">
                <div className="inline-flex items-center rounded-full bg-emerald-50 px-3 py-1 font-mono text-xs font-bold text-emerald-800">
                  {activeSplit.delta}
                </div>
                <h3 className="text-xl font-bold text-slate-950">{activeSplit.label}</h3>
                <p className="text-xs leading-relaxed text-slate-600">{activeSplit.note}</p>

                <div className="space-y-1.5 pt-1" role="group" aria-label="切换滑杆对比场景">
                  <div className="font-mono text-[10px] uppercase tracking-wider text-slate-400">
                    切换对比场景（支持鼠标悬停接管拖动）
                  </div>
                  <div className="flex flex-col gap-1.5">
                    {SPLIT_SCENES.map((sc, i) => (
                      <button
                        key={sc.id}
                        type="button"
                        onClick={() => setSplitIdx(i)}
                        className={`flex items-center justify-between rounded-xl border px-3.5 py-2.5 text-left text-xs font-medium transition cursor-pointer ${
                          splitIdx === i
                            ? 'border-[#1d56b8] bg-sky-50/70 text-[#1d56b8]'
                            : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300'
                        }`}
                      >
                        <span>{sc.label}</span>
                        <span className="font-mono text-[10.5px] opacity-80">{sc.delta}</span>
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <Link
                to={activeSplit.to}
                className="inline-flex w-fit items-center gap-1.5 rounded-full bg-slate-900 px-4 py-2 text-xs font-semibold text-white transition hover:bg-[#1d56b8]"
              >
                查看对应完整资产与指标 <ArrowUpRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          </div>
        )}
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
