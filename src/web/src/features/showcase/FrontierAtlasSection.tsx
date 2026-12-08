import { useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowUpRight, Cpu, Layers, ShieldCheck, Sparkles } from 'lucide-react'
import {
  PolarAngleAxis,
  PolarGrid,
  PolarRadiusAxis,
  Radar,
  RadarChart,
  ResponsiveContainer,
  Tooltip,
} from 'recharts'
import { PARADIGM_SCORES } from './catalog'
import { SeDgsArchitectureDiagram } from './SeDgsArchitectureDiagram'

const RADAR_DIMS: { key: keyof (typeof PARADIGM_SCORES)[number]; label: string }[] = [
  { key: 'fps', label: '实时帧率' },
  { key: 'geometry', label: '几何精度' },
  { key: 'texture', label: '光影纹理' },
  { key: 'sparse', label: '稀疏鲁棒' },
  { key: 'compact', label: '资产轻量' },
  { key: 'embodied', label: '具身闭环' },
]

const SE_DGS_PILLARS = [
  {
    code: 'MODULE B1 · SE-GATE',
    tag: 'TRAINING-FREE · ZERO WEIGHTS',
    title: '有符号多视几何-光度三态门控',
    metric: '清除 64.9% 假一致 · 避免 -1.98 dB 崩塌',
    desc: '对冻结深度先验执行 12°–75° 视差带通与光度一致性重投影投票，自动将每像素解耦为度量证实（绿）、序数未证实（黄）与自由空间冲突否决（红）。',
    proof: 'src/workers/da3_support_maps.py · build_se_evidence_maps',
    icon: ShieldCheck,
  },
  {
    code: 'TIER-2 · OPT A AUTO',
    tag: 'ADAPTIVE VISIBILITY NORM',
    title: '低重叠自适应可见性归一化',
    metric: 'Coffee Room 证实率 16.7% → 34.2% (2.05×)',
    desc: '当真实大室内稀疏视角共视覆盖偏低时，自动触发可见视角归一化门控，将有效度量锚定覆盖翻倍并把深度误差压降至 0.1734 m，同时坦诚证伪 Opt B 雾化方案。',
    proof: 'NVIDIA T4 独立消融验证 · vis_norm_mode="auto"',
    icon: Sparkles,
  },
  {
    code: 'MODULE B2 + C · DMOS',
    tag: 'DECOUPLED GEOMETRY LOSS',
    title: '在线协同退火与 DMOS 三路几何正则',
    metric: 'sim_corner +1.45 dB · sim_r7 8.06 mm',
    desc: '训练后期随多视 RGB 收敛平滑退火（η_t: 0→0.70）释放模糊先验；同步联合度量 Huber（0.20）、多步长 (4,8,16) 序数铰链（0.05）与保边法向一致（0.01）。',
    proof: 'src/workers/da3_geometry_losses.py · se_dgs_geometry_loss',
    icon: Layers,
  },
  {
    code: '4-TIER GPU CLOSED-LOOP',
    tag: 'PRO 6000 · H200 · T4 · RTX 4060',
    title: '四级 NVIDIA GPU 实训与本机端到端闭环',
    metric: '本机 RTX 4060 实跑 23.41 dB / SSIM 0.916',
    desc: '云端 56 组 NVIDIA RTX PRO 6000 主消融 + 91 作业 4× NVIDIA H200 系统基线 + 6 组 NVIDIA T4 反证；本地 PyTorch CUDA Tile-Culled EWA 3DGS + PlayCanvas SOG 实时可复现。',
    proof: 'src/workers/se_dgs_torch_engine.py · is_mock = false',
    icon: Cpu,
  },
] as const

export function FrontierAtlasSection({ isLight = true }: { isLight?: boolean }) {
  const sectionRef = useRef<HTMLElement>(null)
  const [selectedParadigms, setSelectedParadigms] = useState<string[]>([
    'se-dgs',
    '3dgs',
    'dn-splatter',
  ])

  useEffect(() => {
    if (window.location.hash !== '#pavilion-frontier') return
    // The lazy showcase route mounts after the browser's initial fragment lookup.
    const frame = window.requestAnimationFrame(() => sectionRef.current?.scrollIntoView())
    return () => window.cancelAnimationFrame(frame)
  }, [])

  const toggleParadigm = (id: string) => {
    setSelectedParadigms((prev) => {
      if (prev.includes(id)) {
        return prev.length > 1 ? prev.filter((x) => x !== id) : prev
      }
      if (prev.length >= 3) return [...prev.slice(1), id]
      return [...prev, id]
    })
  }

  const radarData = useMemo(
    () =>
      RADAR_DIMS.map((dim) => {
        const row: Record<string, string | number> = { dim: dim.label }
        for (const p of PARADIGM_SCORES) {
          if (selectedParadigms.includes(p.id)) {
            row[p.id] = p[dim.key] as number
          }
        }
        return row
      }),
    [selectedParadigms],
  )

  return (
    <section ref={sectionRef} id="pavilion-frontier" className="sh-section space-y-8" aria-labelledby="pavilion-sedgs-arch-title">
      <div className="sh-section__head">
        <div>
          <span className="at-kicker">
            <b>PAVILION 04</b> EMBODIEDSPLAT CORE ARCHITECTURE · ORIGINAL INNOVATION
          </span>
          <h2 id="pavilion-sedgs-arch-title" className="at-display mt-3">
            核心方法：<em>Embodied-NBV 与 SE-DGS v1.5</em>
          </h2>
          <p className="sh-lede mt-3">
            SE-DGS 按多视角证据为深度分配监督，再优化三维高斯场景。Embodied-NBV 在仿真中评估下一处取景位置。
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link to="/lab" className="at-btn at-btn--ember inline-flex items-center gap-1.5">
            查看消融与评测 <ArrowUpRight className="h-4 w-4" />
          </Link>
        </div>
      </div>

      <SeDgsArchitectureDiagram />

      {/* 2. Four Real SE-DGS Technical Pillar Cards (100% Our Project Data) */}
      <div className="grid gap-4 md:grid-cols-2">
        {SE_DGS_PILLARS.map((item) => {
          const Icon = item.icon
          return (
            <article
              key={item.code}
              className="flex flex-col justify-between rounded-2xl border border-[var(--sh-line)] bg-[var(--sh-surface)] p-5 shadow-[var(--sh-shadow)] backdrop-blur-xl transition hover:border-[var(--sh-gold)]"
            >
              <div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 font-mono text-[10.5px] font-bold text-[var(--sh-gold)]">
                    <Icon className="h-3.5 w-3.5" /> {item.code}
                  </span>
                  <span className="rounded-full bg-[var(--sh-gold-soft)] px-2.5 py-0.5 font-mono text-[9.5px] font-semibold text-[var(--sh-gold)]">
                    {item.tag}
                  </span>
                </div>
                <h3 className="mt-2.5 text-base font-bold text-[var(--sh-ink)]">{item.title}</h3>
                <div className="mt-1.5 font-mono text-xs font-bold text-emerald-600 dark:text-emerald-300">
                  {item.metric}
                </div>
                <p className="mt-2 text-xs leading-relaxed text-[var(--sh-sub)]">{item.desc}</p>
              </div>
              <div className="mt-4 border-t border-[var(--sh-line)] pt-2.5 font-mono text-[10px] text-[var(--sh-mute)]">
                实证源码 / 算力来源：{item.proof}
              </div>
            </article>
          )
        })}
      </div>

      {/* 3. Six-Axis Paradigm Radar Matrix (Leading with 行视棱境 · SE-DGS v1.5!) */}
      <div className="grid items-center gap-6 rounded-3xl border border-[var(--sh-line)] bg-[var(--sh-surface)] p-6 shadow-[var(--sh-shadow)] backdrop-blur-xl lg:grid-cols-[1.15fr_1fr]">
        <div className="space-y-4">
          <div>
            <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.18em] text-[var(--sh-gold)]">
              PARADIGM MATRIX · SE-DGS v1.5 VS BASELINES
            </span>
            <h3 className="mt-1 text-xl font-bold text-[var(--sh-ink)]">
              六大三维视觉范式能力雷达对照
            </h3>
            <p className="mt-1 text-xs text-[var(--sh-sub)]">
              点击下方任意 1–3 种视觉表征范式，在 6 项工程与科研核心维度上直接对比 <strong>SE-DGS v1.5</strong> 与传统基线的综合边界。
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            {PARADIGM_SCORES.map((p) => {
              const on = selectedParadigms.includes(p.id)
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => toggleParadigm(p.id)}
                  className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition ${
                    on
                      ? 'border-[var(--sh-gold)] bg-[var(--sh-gold-soft)] text-[var(--sh-ink)] font-semibold'
                      : 'border-[var(--sh-line)] bg-[var(--sh-card)] text-[var(--sh-sub)] hover:text-[var(--sh-ink)]'
                  }`}
                >
                  <span className="h-2 w-2 rounded-full" style={{ background: p.color }} />
                  {p.name}
                </button>
              )
            })}
          </div>

          <div className="space-y-2.5">
            {PARADIGM_SCORES.filter((p) => selectedParadigms.includes(p.id)).map((p) => (
              <div
                key={p.id}
                className="rounded-xl border border-[var(--sh-line)] bg-[var(--sh-card)] p-3.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-2 text-xs font-bold text-[var(--sh-ink)]">
                    <span className="h-2.5 w-2.5 rounded-full" style={{ background: p.color }} />
                    {p.name}
                  </span>
                  <span className="font-mono text-[10.5px] text-[var(--sh-sub)]">
                    几何 {p.geometry} · 稀疏 {p.sparse} · 具身 {p.embodied}
                  </span>
                </div>
                <p className="mt-1.5 text-xs leading-relaxed text-[var(--sh-sub)]">{p.summary}</p>
              </div>
            ))}
          </div>
        </div>

        <div className="flex flex-col items-center justify-center rounded-2xl border border-[var(--sh-line)] bg-[var(--sh-card)] p-4">
          <div className="mb-1 self-start font-mono text-[10px] uppercase tracking-wider text-[var(--sh-mute)]">
            SIX-AXIS VISUAL PARADIGM PROFILE (0–100)
          </div>
          <div className="h-[310px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <RadarChart data={radarData} outerRadius="74%">
                <PolarGrid stroke={isLight ? 'rgba(24,68,134,0.16)' : 'rgba(230,184,125,0.18)'} />
                <PolarAngleAxis
                  dataKey="dim"
                  tick={{ fill: isLight ? '#1e3a5f' : '#e5dccb', fontSize: 12, fontWeight: 600 }}
                />
                <PolarRadiusAxis domain={[0, 100]} tick={false} axisLine={false} />
                <Tooltip
                  contentStyle={{
                    background: isLight ? '#ffffff' : '#1b140f',
                    border: '1px solid rgba(29,86,184,0.2)',
                    borderRadius: 12,
                    fontSize: 12,
                  }}
                />
                {PARADIGM_SCORES.filter((p) => selectedParadigms.includes(p.id)).map((p) => (
                  <Radar
                    key={p.id}
                    name={p.name}
                    dataKey={p.id}
                    stroke={p.color}
                    fill={p.color}
                    fillOpacity={p.id === 'se-dgs' ? 0.28 : 0.14}
                    strokeWidth={p.id === 'se-dgs' ? 2.6 : 1.8}
                  />
                ))}
              </RadarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>
    </section>
  )
}
