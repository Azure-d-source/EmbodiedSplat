import { lazy, Suspense, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowUpRight, Layers, ScanLine, ShieldCheck, Sparkles, X, ZoomIn } from 'lucide-react'
import { R7_POINT_CLOUD_URL } from './media'

const PointCloudViewer = lazy(() => import('../../engine3d/PointCloudViewer'))

const SE_GATE_PANELS = [
  {
    id: 'selfcap',
    label: '自采双高度实景（音箱+水瓶）',
    src: '/lab-data/se-dgs/se_gate_selfcap_speaker.png',
    reconSrc: '/lab-data/se-dgs/montage_selfcap28.jpg',
    reconLabel: '自采双高度（音箱+水瓶）真实 3DGS 重建渲染对照（G0 / G1 / SE-DGS G5 / 2B 反证）',
    corr: '38.4%',
    rej: '47.2%',
    note: 'DA3 原生置信度把桌面反光与透明水瓶标高；SE-Gate 标红硬否决（REJECTED），2B 强行放行将导致 PSNR 暴跌 -1.98 dB。',
  },
  {
    id: 'coffee',
    label: 'Coffee Room 真实室内（低重叠）',
    src: '/lab-data/se-dgs/se_gate_coffee_room.png',
    reconSrc: '/lab-data/se-dgs/tier2_t4_optA_vs_optB.png',
    reconLabel: 'Coffee Room & Tier-2 Opt A vs Opt B 真实 3DGS 渲染与深度对照',
    corr: '34.2% (Opt A)',
    rej: '18.6%',
    note: '启用 Opt A 自适应归一化（vis_norm_mode="auto"）后，低重叠证实率由 16.67% 翻倍至 34.24%，Depth MAE 降至 0.1734 m。',
  },
  {
    id: 'corner',
    label: 'sim_corner 具身强遮挡仿真',
    src: '/lab-data/se-dgs/se_gate_sim_corner.png',
    reconSrc: '/lab-data/se-dgs/se_dgs_pro6000_full_synthesis.png',
    reconLabel: 'NVIDIA RTX PRO 6000 · SE-DGS v1.5 完整 3DGS 重建综合实测图',
    corr: '48.0%',
    rej: '19.4%',
    note: '清除贴墙穿模假一致像素 64.9%，G5 (surf=0.01) 相对均匀 DA3 基线取得 +1.45 dB PSNR 与 -43.2% Depth MAE 提升。',
  },
  {
    id: 'sim_r7',
    label: 'sim_r7 精细零件环扫 (8v)',
    src: '/lab-data/se-dgs/se_gate_sim_r7.png',
    reconSrc: '/lab-data/se-dgs/montage_sim_r7.jpg',
    reconLabel: 'sim_r7 (8 视稀疏环扫) 真实 3DGS 重建多方法对照图',
    corr: '42.3%',
    rej: '11.2%',
    note: '低姿稀疏环拍下，SE-DGS (surf=0.01) 取得 25.511 dB PSNR 反超 G1，Depth MAE 降至 8.26 mm（-21.3%）。',
  },
  {
    id: 'koivu',
    label: 'Koivu 户外复杂树冠',
    src: '/lab-data/se-dgs/se_gate_koivu.png',
    reconSrc: '/lab-data/comparison-koivu-spread16-cross.webp',
    reconLabel: 'Koivu 16 稀疏跨高度 · 4× NVIDIA H200 真实 3DGS 重建对比板',
    corr: '31.5%',
    rej: '26.8%',
    note: '户外远近景深剧烈变化场景：自动隔离天空与细碎树梢不稳定深度，保护近景地面与建筑几何一致。',
  },
  {
    id: 'cheese25',
    label: 'Cheese25 桌面实拍',
    src: '/lab-data/se-dgs/se_gate_cheese25.png',
    reconSrc: '/lab-data/se-dgs/se_dgs_pro6000_full_synthesis.png',
    reconLabel: 'SE-DGS v1.5 全场景 3DGS 重建实测渲染总览',
    corr: '51.4%',
    rej: '14.9%',
    note: '25 帧桌面实拍：高纹理表面锚定度量深度监督，物体轮廓边缘遮挡区自动路由至多步长序数排序通道。',
  },
] as const

const REAL_CLOUDS = [
  { id: 'dl3dv', label: 'DL3DV 室内骨架', url: '/showcase-media/dl3dv/points.glb', meta: '32/32 全配准 · DA3 保边稠密锚点' },
  { id: 'self', label: '自建实拍点云', url: '/self-capture/points.glb', meta: '25,997 点 · Sim3 误差 0.64%' },
  { id: 'r7', label: 'R7 标定体素云', url: R7_POINT_CLOUD_URL, meta: '14,799 点 · 6 mm 体素融合' },
] as const

export function SeDgsEvidencePavilion({ isLight = true }: { isLight?: boolean }) {
  const [tab, setTab] = useState<'segate' | 'cloud'>('segate')
  const [panelId, setPanelId] = useState<(typeof SE_GATE_PANELS)[number]['id']>('selfcap')
  const [cloudId, setCloudId] = useState<(typeof REAL_CLOUDS)[number]['id']>('dl3dv')
  const [zoomed, setZoomed] = useState<{ src: string; title: string } | null>(null)

  const activePanel = SE_GATE_PANELS.find((p) => p.id === panelId) ?? SE_GATE_PANELS[0]
  const activeCloud = REAL_CLOUDS.find((c) => c.id === cloudId) ?? REAL_CLOUDS[0]

  return (
    <section id="pavilion-modalities" className="sh-section" aria-labelledby="pavilion-sedgs-title">
      <div className="sh-section__head">
        <div>
          <span className="at-kicker"><b>PAVILION 02</b> SE-DGS v1.5 · CORE MODEL ARCHITECTURE</span>
          <h2 id="pavilion-sedgs-title" className="at-display mt-3">
            核心模型层解析：<em>SE-Gate 三态证据与真实点云</em>
          </h2>
          <p className="sh-lede mt-3">
            本展台仅展示<strong>真实推理产出与真实点云骨架</strong>（不采用几何占位动画）。直观检视 B1 SE-Gate 如何将冻结的 DA3-BASE 深度解耦为度量、序数与冲突否决三态，或直接交互加载三组真实 .GLB 点云。
          </p>
        </div>

        <div className="sh-filter-pills" role="tablist" aria-label="切换展台检视模式">
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'segate'}
            className={tab === 'segate' ? 'on' : ''}
            onClick={() => setTab('segate')}
          >
            <ShieldCheck className="w-3.5 h-3.5 inline mr-1" />
            SE-Gate 三态实图
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'cloud'}
            className={tab === 'cloud' ? 'on' : ''}
            onClick={() => setTab('cloud')}
          >
            <ScanLine className="w-3.5 h-3.5 inline mr-1" />
            真实 GLB 点云骨架
          </button>
        </div>
      </div>

      {tab === 'segate' ? (
        <div className="grid gap-6 lg:grid-cols-[1.55fr_1fr] items-stretch">
          <div className="flex flex-col justify-between space-y-4 rounded-2xl border border-[var(--sh-line)] bg-[var(--sh-surface)] p-5 shadow-[var(--sh-shadow)] backdrop-blur-xl">
            <div className="space-y-3">
              <div className="flex flex-wrap gap-2">
                {SE_GATE_PANELS.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => setPanelId(p.id)}
                    className={`rounded-full px-3 py-1 text-xs transition cursor-pointer ${
                      panelId === p.id
                        ? 'bg-[var(--sh-hud-active-bg)] text-[var(--sh-hud-active-ink)] font-semibold'
                        : 'border border-[var(--sh-line-2)] bg-[var(--sh-card)] text-[var(--sh-sub)] hover:text-[var(--sh-ink)]'
                    }`}
                  >
                    {p.label}
                  </button>
                ))}
              </div>
              <div className="overflow-hidden rounded-xl border border-[var(--sh-line)] bg-white">
                <img
                  src={activePanel.src}
                  alt={activePanel.label}
                  className="w-full max-h-[360px] object-contain"
                />
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs at-mono text-[var(--sh-sub)]">
                <span>左→右：RGB 原图 | DA3 深度 | 原生置信度 | SE-Gate 三态路由</span>
                <span>绿=CORROBORATED · 黄=UNCONFIRMED · 红=REJECTED</span>
              </div>

              {/* Paired Real 3DGS Reconstruction Render Montage (zero wasted space!) */}
              <div className="pt-1">
                <div className="mb-1.5 flex items-center justify-between gap-2">
                  <span className="font-mono text-[10.5px] font-bold uppercase tracking-wider text-[var(--sh-gold)]">
                    PAIRED 3DGS RECONSTRUCTION · 对应场景真实 3DGS 重建渲染成果
                  </span>
                  <span className="font-mono text-[10px] text-[var(--sh-mute)]">点击原图放大查验</span>
                </div>
                <button
                  type="button"
                  onClick={() => setZoomed({ src: activePanel.reconSrc, title: activePanel.reconLabel })}
                  className="group relative block w-full overflow-hidden rounded-xl border border-[var(--sh-line-2)] bg-white text-left transition hover:border-[var(--sh-gold)]"
                >
                  <img
                    src={activePanel.reconSrc}
                    alt={activePanel.reconLabel}
                    className="max-h-[240px] w-full object-contain transition duration-300 group-hover:scale-[1.015]"
                  />
                  <span className="absolute right-2.5 bottom-2.5 inline-flex items-center gap-1 rounded-full bg-black/70 px-2.5 py-1 font-mono text-[10px] font-medium text-white backdrop-blur">
                    <ZoomIn className="h-3 w-3" /> 放大检视
                  </span>
                </button>
                <div className="mt-1 text-[11px] text-[var(--sh-sub)]">{activePanel.reconLabel}</div>
              </div>
            </div>

            {/* Bottom balanced telemetry strip filling the left column cleanly */}
            <div className="space-y-3 border-t border-[var(--sh-line)] pt-4">
              {(() => {
                const corrNum = parseFloat(activePanel.corr) || 40
                const rejNum = parseFloat(activePanel.rej) || 20
                const unconfNum = Math.max(0, Number((100 - corrNum - rejNum).toFixed(1)))
                return (
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between font-mono text-[10.5px] text-[var(--sh-sub)]">
                      <span>当前场景三态逐像素路由占比</span>
                      <span>
                        <strong className="text-emerald-600">证实 {corrNum}%</strong> ·{' '}
                        <strong className="text-amber-600">序数 {unconfNum}%</strong> ·{' '}
                        <strong className="text-rose-600">否决 {rejNum}%</strong>
                      </span>
                    </div>
                    <div className="flex h-2.5 w-full overflow-hidden rounded-full border border-[var(--sh-line)]">
                      <div style={{ width: `${corrNum}%` }} className="bg-emerald-500" />
                      <div style={{ width: `${unconfNum}%` }} className="bg-amber-400" />
                      <div style={{ width: `${rejNum}%` }} className="bg-rose-500" />
                    </div>
                  </div>
                )
              })()}

              <div className="grid gap-2.5 sm:grid-cols-3">
                <div className="rounded-xl border border-[var(--sh-line)] bg-[var(--sh-card)] p-2.5 font-mono">
                  <div className="text-[9.5px] text-[var(--sh-mute)]">NVIDIA RTX PRO 6000</div>
                  <div className="mt-0.5 text-xs font-bold text-[var(--sh-ink)]">+1.45 dB · -43.2% MAE</div>
                  <div className="text-[10px] text-[var(--sh-sub)]">56 组主消融 · sim_corner</div>
                </div>
                <div className="rounded-xl border border-[var(--sh-line)] bg-[var(--sh-card)] p-2.5 font-mono">
                  <div className="text-[9.5px] text-[var(--sh-mute)]">NVIDIA T4 (Tier-2)</div>
                  <div className="mt-0.5 text-xs font-bold text-[var(--sh-ink)]">Opt A 证实率 2.05×</div>
                  <div className="text-[10px] text-[var(--sh-sub)]">Opt B 诚实证伪 (-1.08 dB)</div>
                </div>
                <div className="rounded-xl border border-emerald-500/35 bg-emerald-500/10 p-2.5 font-mono">
                  <div className="text-[9.5px] text-emerald-700 dark:text-emerald-300">NVIDIA RTX 4060 本地实跑</div>
                  <div className="mt-0.5 text-xs font-bold text-[var(--sh-ink)]">23.41 dB · SSIM 0.916</div>
                  <div className="text-[10px] text-[var(--sh-sub)]">is_mock = false · 6,000 GS</div>
                </div>
              </div>
            </div>
          </div>

          <div className="sh-inspector space-y-4">
            <div className="inline-flex items-center gap-1.5 rounded-full bg-teal-500/15 px-3 py-1 font-mono text-[11px] font-semibold text-teal-700">
              <Sparkles className="w-3.5 h-3.5" />
              TRAINING-FREE · ZERO EXTRA WEIGHTS
            </div>
            <h3 className="at-display text-2xl">{activePanel.label}</h3>
            <p className="sh-inspector__desc">{activePanel.note}</p>
            <div className="grid grid-cols-2 gap-3 font-mono text-xs">
              <div className="rounded-xl border border-black/10 p-3">
                <div className="opacity-60 text-[10px]">度量证实率 CORR</div>
                <div className="mt-1 text-base font-bold text-emerald-600">{activePanel.corr}</div>
              </div>
              <div className="rounded-xl border border-black/10 p-3">
                <div className="opacity-60 text-[10px]">自由空间否决 REJ</div>
                <div className="mt-1 text-base font-bold text-rose-600">{activePanel.rej}</div>
              </div>
            </div>
            <ul className="sh-inspector__list">
              <li>度量通道（绿）：对数深度 Huber 损失（λ_metric = 0.20）</li>
              <li>序数通道（黄）：多步长 (4,8,16) 序数铰链（λ_ordinal = 0.05）</li>
              <li>连续表面（C）：边缘感知深度法向一致（λ_surface = 0.01）</li>
            </ul>
            <div className="flex flex-wrap gap-2 pt-1">
              <Link to="/lab" className="at-btn at-btn--ember">
                查看 62 组完整消融 <ArrowUpRight />
              </Link>
              <Link to="/studio" className="at-btn sh-btn-outline">
                工作台实跑 SE-DGS
              </Link>
            </div>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap gap-2">
              {REAL_CLOUDS.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setCloudId(c.id)}
                  className={`rounded-full px-3.5 py-1.5 text-xs transition cursor-pointer ${
                    cloudId === c.id
                      ? 'bg-[#2452d6] text-white font-semibold'
                      : 'border border-black/15 bg-white/70 text-slate-700 hover:bg-white'
                  }`}
                >
                  <Layers className="w-3.5 h-3.5 inline mr-1" />
                  {c.label}
                </button>
              ))}
            </div>
            <span className="at-mono text-xs opacity-75">{activeCloud.meta}</span>
          </div>

          <div className="h-[460px] overflow-hidden rounded-2xl border border-black/10">
            <Suspense
              fallback={
                <div className="grid h-full place-items-center at-mono text-xs opacity-60">
                  LOADING GLB POINT CLOUD…
                </div>
              }
            >
              <PointCloudViewer key={activeCloud.url} url={activeCloud.url} defaultLightBg={isLight} />
            </Suspense>
          </div>
        </div>
      )}

      {/* Lightbox for full-res 3DGS render inspection */}
      {zoomed && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-6 backdrop-blur-sm"
          onClick={() => setZoomed(null)}
        >
          <div
            className="max-w-6xl space-y-2 rounded-2xl border border-white/15 bg-[#0b1324] p-3.5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-4 px-1 text-xs text-slate-200">
              <span className="font-medium">{zoomed.title}</span>
              <button
                type="button"
                onClick={() => setZoomed(null)}
                className="rounded-lg bg-white/10 p-1 text-white hover:bg-white/20"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <img
              src={zoomed.src}
              alt={zoomed.title}
              className="max-h-[82vh] w-full rounded-xl bg-white object-contain"
            />
          </div>
        </div>
      )}
    </section>
  )
}
