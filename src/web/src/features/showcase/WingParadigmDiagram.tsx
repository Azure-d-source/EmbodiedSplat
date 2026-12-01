import type { FrontierTrackId } from './catalog'

interface WingParadigmDiagramProps {
  track: FrontierTrackId
  isLight: boolean
  activeExhibitId: string | null
  onHoverExhibit: (id: string | null) => void
}

interface Palette {
  bg: string
  grid: string
  cardBg: string
  cardStroke: string
  cardActiveBg: string
  ink: string
  sub: string
  mute: string
  wire: string
  blue: string
  blueSoft: string
  amber: string
  amberSoft: string
  teal: string
  tealSoft: string
  violet: string
  violetSoft: string
}

function getPalette(isLight: boolean): Palette {
  if (isLight) {
    return {
      bg: '#f7fbff',
      grid: 'rgba(29, 86, 184, 0.08)',
      cardBg: '#ffffff',
      cardStroke: 'rgba(29, 86, 184, 0.22)',
      cardActiveBg: '#eef6ff',
      ink: '#0f1f38',
      sub: '#365278',
      mute: '#5b7699',
      wire: '#2563eb',
      blue: '#1d56b8',
      blueSoft: 'rgba(29, 86, 184, 0.10)',
      amber: '#c86819',
      amberSoft: 'rgba(200, 104, 25, 0.11)',
      teal: '#0d7f74',
      tealSoft: 'rgba(13, 127, 116, 0.11)',
      violet: '#6d3fd1',
      violetSoft: 'rgba(109, 63, 209, 0.10)',
    }
  }
  return {
    bg: '#16110d',
    grid: 'rgba(230, 184, 125, 0.08)',
    cardBg: '#1f1812',
    cardStroke: 'rgba(230, 184, 125, 0.24)',
    cardActiveBg: '#2b2117',
    ink: '#f3ede2',
    sub: '#c7baa5',
    mute: '#9a8c76',
    wire: '#e6b87d',
    blue: '#7cc4ff',
    blueSoft: 'rgba(124, 196, 255, 0.14)',
    amber: '#f4a261',
    amberSoft: 'rgba(244, 162, 97, 0.15)',
    teal: '#5eead4',
    tealSoft: 'rgba(94, 234, 212, 0.14)',
    violet: '#c4b5fd',
    violetSoft: 'rgba(196, 181, 253, 0.14)',
  }
}

const FIGURE_META: Record<
  FrontierTrackId,
  { figNo: string; title: string; subtitle: string; legend: string }
> = {
  radiance: {
    figNo: 'FIG. 4A',
    title: '高斯泼溅与辐射场 · 四阶段演进与渲染压缩统一范式',
    subtitle: '从显式各向异性泼溅、深度法向正则化、4D 时空形变到 SOG 纹理量化交付的端到端技术链路',
    legend: '显式辐射场演进 · 悬停或点击模块联动下方论文卡片',
  },
  foundation: {
    figNo: 'FIG. 4B',
    title: '三维视觉基础大模型 · 神经先验与经典多视几何融合范式',
    subtitle: '单/多视深度大模型（DA3）、前馈点图（DUSt3R/VGGT）与全局 SfM（COLMAP/GLOMAP）协同构筑无损外参底座',
    legend: '三路协同初始化 · 悬停或点击模块联动下方论文卡片',
  },
  geometry: {
    figNo: 'FIG. 4C',
    title: '点云、法向与网格几何 · 离散锚点到流形表面提取范式',
    subtitle: '串联深度梯度断层门控、RANSAC-Umeyama Sim3 配准与 SDF 等值面流形提取，贯通视觉重建与物理仿真',
    legend: '几何精炼管线 · 悬停或点击模块联动下方论文卡片',
  },
  embodied: {
    figNo: 'FIG. 4D',
    title: '具身主动视觉与世界模型 · 感知—规划—执行—演进闭环范式',
    subtitle: '以不确定性驱动双载体（STM32 平衡小车 + 6-DoF 机械臂）主动补盲，沉淀语义-物理统一的高斯世界底座',
    legend: '具身闭环范式 · 悬停或点击模块联动下方论文卡片',
  },
}

export function WingParadigmDiagram({
  track,
  isLight,
  activeExhibitId,
  onHoverExhibit,
}: WingParadigmDiagramProps) {
  const p = getPalette(isLight)
  const meta = FIGURE_META[track]

  const nodeProps = (id: string) => ({
    className: 'sh-fig-node',
    style: { cursor: 'pointer' },
    onMouseEnter: () => onHoverExhibit(id),
    onMouseLeave: () => onHoverExhibit(null),
    onClick: () => onHoverExhibit(activeExhibitId === id ? null : id),
  })

  const isHi = (id: string) => activeExhibitId === id

  return (
    <figure className="sh-paradigm-fig" aria-label={meta.title}>
      <div className="sh-paradigm-fig__head">
        <div>
          <div className="sh-paradigm-fig__eyebrow at-mono">
            <span>{meta.figNo}</span>
            <i>·</i>
            <span>ACADEMIC PARADIGM ARCHITECTURE</span>
          </div>
          <h3 className="sh-paradigm-fig__title">{meta.title}</h3>
          <p className="sh-paradigm-fig__sub">{meta.subtitle}</p>
        </div>
        <span className="sh-paradigm-fig__legend at-mono">{meta.legend}</span>
      </div>

      <div className="sh-paradigm-fig__canvas">
        <svg
          viewBox="0 0 1120 270"
          role="img"
          aria-label={meta.title}
          className="sh-paradigm-svg"
        >
          <defs>
            <pattern id={`fig-grid-${track}`} width="24" height="24" patternUnits="userSpaceOnUse">
              <path d="M 24 0 L 0 0 0 24" fill="none" stroke={p.grid} strokeWidth="1" />
            </pattern>
            <marker
              id={`arrow-${track}`}
              viewBox="0 0 10 10"
              refX="8.5"
              refY="5"
              markerWidth="6.5"
              markerHeight="6.5"
              orient="auto-start-reverse"
            >
              <path d="M 0 1.2 L 9 5 L 0 8.8 z" fill={p.wire} />
            </marker>
            <marker
              id={`arrow-teal-${track}`}
              viewBox="0 0 10 10"
              refX="8.5"
              refY="5"
              markerWidth="6.5"
              markerHeight="6.5"
              orient="auto-start-reverse"
            >
              <path d="M 0 1.2 L 9 5 L 0 8.8 z" fill={p.teal} />
            </marker>
          </defs>

          {/* Subtle millimeter engineering grid */}
          <rect x="0" y="0" width="1120" height="270" rx="12" fill={p.bg} />
          <rect x="0" y="0" width="1120" height="270" rx="12" fill={`url(#fig-grid-${track})`} />

          {/* ══════════════ WING A: RADIANCE / 3DGS ══════════════ */}
          {track === 'radiance' && (
            <g>
              {/* Input block */}
              <rect x="18" y="62" width="132" height="140" rx="10" fill={p.cardBg} stroke={p.cardStroke} strokeWidth="1.2" strokeDasharray="4 3" />
              <text x="84" y="88" textAnchor="middle" fill={p.mute} fontSize="10" fontFamily="var(--mono)">INPUTS</text>
              <text x="84" y="112" textAnchor="middle" fill={p.ink} fontSize="13" fontWeight="700">多视 RGB + 位姿</text>
              <text x="84" y="132" textAnchor="middle" fill={p.sub} fontSize="10.5" fontFamily="var(--mono)">{'{ I_k, K_k, T_k }'}</text>
              <rect x="34" y="148" width="100" height="36" rx="6" fill={p.blueSoft} />
              <text x="84" y="164" textAnchor="middle" fill={p.blue} fontSize="10" fontWeight="600">SfM / DA3</text>
              <text x="84" y="178" textAnchor="middle" fill={p.sub} fontSize="9.5" fontFamily="var(--mono)">初始三维锚点 P₀</text>

              {/* Connecting arrows */}
              <line x1="150" y1="132" x2="180" y2="132" stroke={p.wire} strokeWidth="1.8" markerEnd={`url(#arrow-${track})`} />
              <line x1="364" y1="132" x2="394" y2="132" stroke={p.wire} strokeWidth="1.8" markerEnd={`url(#arrow-${track})`} />
              <line x1="578" y1="132" x2="608" y2="132" stroke={p.wire} strokeWidth="1.8" markerEnd={`url(#arrow-${track})`} />
              <line x1="792" y1="132" x2="822" y2="132" stroke={p.wire} strokeWidth="1.8" markerEnd={`url(#arrow-${track})`} />

              {/* Node A1: 3DGS */}
              <g {...nodeProps('3dgs-2023')}>
                <rect
                  x="184" y="42" width="180" height="176" rx="12"
                  fill={isHi('3dgs-2023') ? p.cardActiveBg : p.cardBg}
                  stroke={isHi('3dgs-2023') ? p.amber : p.cardStroke}
                  strokeWidth={isHi('3dgs-2023') ? 2.2 : 1.3}
                />
                <rect x="196" y="54" width="60" height="18" rx="9" fill={p.amberSoft} />
                <text x="226" y="66" textAnchor="middle" fill={p.amber} fontSize="9.5" fontWeight="700" fontFamily="var(--mono)">A1 · 2023</text>
                <text x="274" y="92" textAnchor="middle" fill={p.ink} fontSize="13.5" fontWeight="700">3DGS 显式泼溅</text>
                <text x="274" y="109" textAnchor="middle" fill={p.sub} fontSize="10.5">各向异性椭球 · Tile 光栅化</text>
                {/* Mini ellipsoid schematic */}
                <g transform="translate(232,120)">
                  <ellipse cx="22" cy="18" rx="18" ry="8" transform="rotate(-18 22 18)" fill={p.amberSoft} stroke={p.amber} strokeWidth="1.3" />
                  <ellipse cx="52" cy="16" rx="15" ry="7" transform="rotate(22 52 16)" fill={p.blueSoft} stroke={p.blue} strokeWidth="1.3" />
                  <ellipse cx="68" cy="24" rx="12" ry="6" transform="rotate(-10 68 24)" fill={p.tealSoft} stroke={p.teal} strokeWidth="1.2" />
                </g>
                <rect x="196" y="162" width="156" height="22" rx="5" fill={p.bg} stroke={p.cardStroke} strokeWidth="0.8" />
                <text x="274" y="176" textAnchor="middle" fill={p.ink} fontSize="9.5" fontFamily="var(--mono)">C = Σ c_i α_i Π(1−α_j)</text>
                <text x="274" y="204" textAnchor="middle" fill={p.amber} fontSize="10" fontWeight="600" fontFamily="var(--mono)">100+ FPS 实时新视角渲染</text>
              </g>

              {/* Node A2: DN-Splatter & 2DGS */}
              <g {...nodeProps('dn-splatter-2dgs')}>
                <rect
                  x="398" y="42" width="180" height="176" rx="12"
                  fill={isHi('dn-splatter-2dgs') ? p.cardActiveBg : p.cardBg}
                  stroke={isHi('dn-splatter-2dgs') ? p.blue : p.cardStroke}
                  strokeWidth={isHi('dn-splatter-2dgs') ? 2.2 : 1.3}
                />
                <rect x="410" y="54" width="64" height="18" rx="9" fill={p.blueSoft} />
                <text x="442" y="66" textAnchor="middle" fill={p.blue} fontSize="9.5" fontWeight="700" fontFamily="var(--mono)">A2 · 2024</text>
                <text x="488" y="92" textAnchor="middle" fill={p.ink} fontSize="13.5" fontWeight="700">DN-Splatter &amp; 2DGS</text>
                <text x="488" y="109" textAnchor="middle" fill={p.sub} fontSize="10.5">深度/法向监督 · 2D Surfel</text>
                {/* Mini normal disc schematic */}
                <g transform="translate(446,118)">
                  <ellipse cx="42" cy="24" rx="28" ry="10" fill={p.blueSoft} stroke={p.blue} strokeWidth="1.4" />
                  <line x1="42" y1="24" x2="42" y2="3" stroke={p.amber} strokeWidth="1.8" />
                  <polygon points="42,0 38,7 46,7" fill={p.amber} />
                  <text x="54" y="13" fill={p.amber} fontSize="9" fontFamily="var(--mono)">n̂</text>
                </g>
                <rect x="410" y="162" width="156" height="22" rx="5" fill={p.bg} stroke={p.cardStroke} strokeWidth="0.8" />
                <text x="488" y="176" textAnchor="middle" fill={p.ink} fontSize="9.5" fontFamily="var(--mono)">L_rgb + λ_d L_d + λ_n L_n</text>
                <text x="488" y="204" textAnchor="middle" fill={p.blue} fontSize="10" fontWeight="600" fontFamily="var(--mono)">Z-MAE 4.57 cm（降误 3.68×）</text>
              </g>

              {/* Node A3: 4DGS */}
              <g {...nodeProps('4dgs-dynamic')}>
                <rect
                  x="612" y="42" width="180" height="176" rx="12"
                  fill={isHi('4dgs-dynamic') ? p.cardActiveBg : p.cardBg}
                  stroke={isHi('4dgs-dynamic') ? p.violet : p.cardStroke}
                  strokeWidth={isHi('4dgs-dynamic') ? 2.2 : 1.3}
                />
                <rect x="624" y="54" width="76" height="18" rx="9" fill={p.violetSoft} />
                <text x="662" y="66" textAnchor="middle" fill={p.violet} fontSize="9.5" fontWeight="700" fontFamily="var(--mono)">A3 · 2024-25</text>
                <text x="702" y="92" textAnchor="middle" fill={p.ink} fontSize="13.5" fontWeight="700">4DGS 动态形变</text>
                <text x="702" y="109" textAnchor="middle" fill={p.sub} fontSize="10.5">HexPlane 时空形变 · SE(3)</text>
                {/* Mini spacetime trajectory schematic */}
                <g transform="translate(652,122)">
                  <path d="M 4 24 C 24 4, 48 34, 92 10" fill="none" stroke={p.violet} strokeWidth="1.8" />
                  <circle cx="10" cy="21" r="4" fill={p.violetSoft} stroke={p.violet} strokeWidth="1.2" />
                  <circle cx="48" cy="20" r="4.5" fill={p.violetSoft} stroke={p.violet} strokeWidth="1.2" />
                  <circle cx="88" cy="12" r="5" fill={p.violet} />
                  <text x="8" y="36" fill={p.mute} fontSize="8.5" fontFamily="var(--mono)">t₀</text>
                  <text x="45" y="36" fill={p.mute} fontSize="8.5" fontFamily="var(--mono)">t₁</text>
                  <text x="84" y="36" fill={p.violet} fontSize="8.5" fontFamily="var(--mono)">t_k</text>
                </g>
                <rect x="624" y="162" width="156" height="22" rx="5" fill={p.bg} stroke={p.cardStroke} strokeWidth="0.8" />
                <text x="702" y="176" textAnchor="middle" fill={p.ink} fontSize="9.5" fontFamily="var(--mono)">G(x, t) = Def_θ(G₀, t)</text>
                <text x="702" y="204" textAnchor="middle" fill={p.violet} fontSize="10" fontWeight="600" fontFamily="var(--mono)">动态全息 · 时空连续光流</text>
              </g>

              {/* Node A4: SOG Compression */}
              <g {...nodeProps('sog-compression')}>
                <rect
                  x="826" y="42" width="180" height="176" rx="12"
                  fill={isHi('sog-compression') ? p.cardActiveBg : p.cardBg}
                  stroke={isHi('sog-compression') ? p.teal : p.cardStroke}
                  strokeWidth={isHi('sog-compression') ? 2.2 : 1.3}
                />
                <rect x="838" y="54" width="76" height="18" rx="9" fill={p.tealSoft} />
                <text x="876" y="66" textAnchor="middle" fill={p.teal} fontSize="9.5" fontWeight="700" fontFamily="var(--mono)">A4 · 2025-26</text>
                <text x="916" y="92" textAnchor="middle" fill={p.ink} fontSize="13.5" fontWeight="700">SOG 神经量化</text>
                <text x="916" y="109" textAnchor="middle" fill={p.sub} fontSize="10.5">码本聚类 · 莫顿纹理打包</text>
                {/* Mini compression funnel */}
                <g transform="translate(862,120)">
                  <rect x="2" y="4" width="32" height="28" rx="4" fill={p.blueSoft} stroke={p.blue} strokeWidth="1.1" />
                  <text x="18" y="21" textAnchor="middle" fill={p.blue} fontSize="8.5" fontFamily="var(--mono)">PLY</text>
                  <path d="M 38 18 L 62 18" stroke={p.teal} strokeWidth="1.6" markerEnd={`url(#arrow-teal-${track})`} />
                  <rect x="68" y="9" width="34" height="18" rx="4" fill={p.tealSoft} stroke={p.teal} strokeWidth="1.4" />
                  <text x="85" y="21" textAnchor="middle" fill={p.teal} fontSize="8.5" fontWeight="700" fontFamily="var(--mono)">.SOG</text>
                </g>
                <rect x="838" y="162" width="156" height="22" rx="5" fill={p.bg} stroke={p.cardStroke} strokeWidth="0.8" />
                <text x="916" y="176" textAnchor="middle" fill={p.ink} fontSize="9.5" fontFamily="var(--mono)">226.1 MB → 2.7 MB</text>
                <text x="916" y="204" textAnchor="middle" fill={p.teal} fontSize="10" fontWeight="600" fontFamily="var(--mono)">83.7× 压制 · WebGPU 秒开</text>
              </g>

              {/* Output pill */}
              <line x1="1006" y1="132" x2="1028" y2="132" stroke={p.teal} strokeWidth="1.8" markerEnd={`url(#arrow-teal-${track})`} />
              <rect x="1032" y="68" width="72" height="128" rx="10" fill={p.tealSoft} stroke={p.teal} strokeWidth="1.3" />
              <text x="1068" y="114" textAnchor="middle" fill={p.teal} fontSize="11" fontWeight="700">端侧</text>
              <text x="1068" y="132" textAnchor="middle" fill={p.teal} fontSize="11" fontWeight="700">零插件</text>
              <text x="1068" y="150" textAnchor="middle" fill={p.teal} fontSize="11" fontWeight="700">实时漫游</text>
              <text x="1068" y="174" textAnchor="middle" fill={p.sub} fontSize="9" fontFamily="var(--mono)">WebGL/GPU</text>

              {/* Feedback optimization loop along bottom */}
              <path
                d="M 488 218 L 488 242 L 274 242 L 274 222"
                fill="none"
                stroke={p.wire}
                strokeWidth="1.3"
                strokeDasharray="4 3"
                markerEnd={`url(#arrow-${track})`}
              />
              <text x="381" y="256" textAnchor="middle" fill={p.mute} fontSize="9.5" fontFamily="var(--mono)">
                自适应梯度密化（Clone / Split / Prune）+ 4× NVIDIA H200 30K 步收敛
              </text>
            </g>
          )}

          {/* ══════════════ WING B: 3D FOUNDATION MODELS ══════════════ */}
          {track === 'foundation' && (
            <g>
              {/* Input block */}
              <rect x="20" y="64" width="144" height="142" rx="10" fill={p.cardBg} stroke={p.cardStroke} strokeWidth="1.2" strokeDasharray="4 3" />
              <text x="92" y="92" textAnchor="middle" fill={p.mute} fontSize="10" fontFamily="var(--mono)">RAW OBSERVATION</text>
              <text x="92" y="118" textAnchor="middle" fill={p.ink} fontSize="13.5" fontWeight="700">无标定多视 RGB</text>
              <text x="92" y="138" textAnchor="middle" fill={p.sub} fontSize="10.5" fontFamily="var(--mono)">{'{ I₁, I₂, …, I_N }'}</text>
              <text x="92" y="164" textAnchor="middle" fill={p.mute} fontSize="10">低纹理 / 大视差 /</text>
              <text x="92" y="180" textAnchor="middle" fill={p.mute} fontSize="10">跨高度稀疏输入</text>

              {/* Branching paths */}
              <path d="M 164 135 C 194 135, 194 56, 224 56" fill="none" stroke={p.wire} strokeWidth="1.6" markerEnd={`url(#arrow-${track})`} />
              <line x1="164" y1="135" x2="224" y2="135" stroke={p.wire} strokeWidth="1.6" markerEnd={`url(#arrow-${track})`} />
              <path d="M 164 135 C 194 135, 194 214, 224 214" fill="none" stroke={p.wire} strokeWidth="1.6" markerEnd={`url(#arrow-${track})`} />

              {/* Track B1: DA3 */}
              <g {...nodeProps('da3-depth')}>
                <rect
                  x="228" y="20" width="430" height="72" rx="11"
                  fill={isHi('da3-depth') ? p.cardActiveBg : p.cardBg}
                  stroke={isHi('da3-depth') ? p.blue : p.cardStroke}
                  strokeWidth={isHi('da3-depth') ? 2.2 : 1.3}
                />
                <rect x="242" y="32" width="66" height="18" rx="9" fill={p.blueSoft} />
                <text x="275" y="44" textAnchor="middle" fill={p.blue} fontSize="9.5" fontWeight="700" fontFamily="var(--mono)">B1 · DA3</text>
                <text x="320" y="46" fill={p.ink} fontSize="13.5" fontWeight="700">Depth Anything V2 / DA3</text>
                <text x="242" y="72" fill={p.sub} fontSize="10.5">单/多视度量深度与置信度先验</text>
                <text x="530" y="46" fill={p.blue} fontSize="10" fontFamily="var(--mono)">D, C = DA3_Base(I)</text>
                <text x="530" y="72" fill={p.mute} fontSize="10" fontFamily="var(--mono)">0.16s 本地保边推理</text>
              </g>

              {/* Track B2: DUSt3R / VGGT */}
              <g {...nodeProps('dust3r-vggt')}>
                <rect
                  x="228" y="99" width="430" height="72" rx="11"
                  fill={isHi('dust3r-vggt') ? p.cardActiveBg : p.cardBg}
                  stroke={isHi('dust3r-vggt') ? p.amber : p.cardStroke}
                  strokeWidth={isHi('dust3r-vggt') ? 2.2 : 1.3}
                />
                <rect x="242" y="111" width="72" height="18" rx="9" fill={p.amberSoft} />
                <text x="278" y="123" textAnchor="middle" fill={p.amber} fontSize="9.5" fontWeight="700" fontFamily="var(--mono)">B2 · VGGT</text>
                <text x="326" y="125" fill={p.ink} fontSize="13.5" fontWeight="700">DUSt3R · MASt3R · VGGT</text>
                <text x="242" y="151" fill={p.sub} fontSize="10.5">无标定 Transformer 前馈点图回归</text>
                <text x="512" y="125" fill={p.amber} fontSize="10" fontFamily="var(--mono)">{'{P_i, T_i, K_i} = VGGT(I)'}</text>
                <text x="512" y="151" fill={p.mute} fontSize="10" fontFamily="var(--mono)">极稀疏冷启动强鲁棒</text>
              </g>

              {/* Track B3: COLMAP / GLOMAP */}
              <g {...nodeProps('colmap-glomap')}>
                <rect
                  x="228" y="178" width="430" height="72" rx="11"
                  fill={isHi('colmap-glomap') ? p.cardActiveBg : p.cardBg}
                  stroke={isHi('colmap-glomap') ? p.teal : p.cardStroke}
                  strokeWidth={isHi('colmap-glomap') ? 2.2 : 1.3}
                />
                <rect x="242" y="190" width="72" height="18" rx="9" fill={p.tealSoft} />
                <text x="278" y="202" textAnchor="middle" fill={p.teal} fontSize="9.5" fontWeight="700" fontFamily="var(--mono)">B3 · SfM</text>
                <text x="326" y="204" fill={p.ink} fontSize="13.5" fontWeight="700">COLMAP &amp; GLOMAP</text>
                <text x="242" y="230" fill={p.sub} fontSize="10.5">极线几何 + 全局光束法平差（BA）</text>
                <text x="502" y="204" fill={p.teal} fontSize="10" fontFamily="var(--mono)">min Σ ‖π(K,R,t,X)−x‖²</text>
                <text x="502" y="230" fill={p.mute} fontSize="10" fontFamily="var(--mono)">亚像素刚性外参骨架</text>
              </g>

              {/* Converging paths into Meridian Fusion */}
              <path d="M 658 56 C 692 56, 692 135, 724 135" fill="none" stroke={p.wire} strokeWidth="1.6" markerEnd={`url(#arrow-${track})`} />
              <line x1="658" y1="135" x2="724" y2="135" stroke={p.wire} strokeWidth="1.6" markerEnd={`url(#arrow-${track})`} />
              <path d="M 658 214 C 692 214, 692 135, 724 135" fill="none" stroke={p.wire} strokeWidth="1.6" markerEnd={`url(#arrow-${track})`} />

              {/* Fusion & Injection Hub */}
              <rect x="728" y="54" width="212" height="162" rx="12" fill={p.blueSoft} stroke={p.blue} strokeWidth="1.6" />
              <text x="834" y="80" textAnchor="middle" fill={p.blue} fontSize="10" fontWeight="700" fontFamily="var(--mono)">MERIDIAN FUSION BRIDGE</text>
              <text x="834" y="106" textAnchor="middle" fill={p.ink} fontSize="14" fontWeight="700">保边净化 + Sim3 无损注入</text>
              <rect x="746" y="122" width="176" height="24" rx="6" fill={p.cardBg} stroke={p.cardStroke} />
              <text x="834" y="138" textAnchor="middle" fill={p.ink} fontSize="10" fontFamily="var(--mono)">X_colmap ≈ s·R·X_da3 + t</text>
              <text x="834" y="168" textAnchor="middle" fill={p.sub} fontSize="10.5">外参零破坏写回 sparse/0</text>
              <text x="834" y="188" textAnchor="middle" fill={p.teal} fontSize="10" fontWeight="600" fontFamily="var(--mono)">91.95% 内点率 · 0.64% 误差</text>

              {/* Output */}
              <line x1="940" y1="135" x2="972" y2="135" stroke={p.teal} strokeWidth="1.8" markerEnd={`url(#arrow-teal-${track})`} />
              <rect x="976" y="72" width="124" height="126" rx="12" fill={p.tealSoft} stroke={p.teal} strokeWidth="1.4" />
              <text x="1038" y="108" textAnchor="middle" fill={p.teal} fontSize="10" fontFamily="var(--mono)">DOWNSTREAM</text>
              <text x="1038" y="132" textAnchor="middle" fill={p.ink} fontSize="13" fontWeight="700">高保真初始化</text>
              <text x="1038" y="154" textAnchor="middle" fill={p.sub} fontSize="10.5">直连 Brush / 4× H200</text>
              <text x="1038" y="172" textAnchor="middle" fill={p.sub} fontSize="10.5">3DGS &amp; 网格管线</text>
            </g>
          )}

          {/* ══════════════ WING C: POINT CLOUD, NORMAL & MESH GEOMETRY ══════════════ */}
          {track === 'geometry' && (
            <g>
              {/* Input */}
              <rect x="20" y="64" width="150" height="142" rx="10" fill={p.cardBg} stroke={p.cardStroke} strokeWidth="1.2" strokeDasharray="4 3" />
              <text x="95" y="92" textAnchor="middle" fill={p.mute} fontSize="10" fontFamily="var(--mono)">NOISY GEOMETRY</text>
              <text x="95" y="118" textAnchor="middle" fill={p.ink} fontSize="13" fontWeight="700">多视反投影点云</text>
              <text x="95" y="138" textAnchor="middle" fill={p.sub} fontSize="10.5">深度断层飞点 /</text>
              <text x="95" y="154" textAnchor="middle" fill={p.sub} fontSize="10.5">高斯不透明度场</text>
              <text x="95" y="182" textAnchor="middle" fill={p.amber} fontSize="10" fontFamily="var(--mono)">Raw 3D Primitives</text>

              <line x1="170" y1="135" x2="210" y2="135" stroke={p.wire} strokeWidth="1.8" markerEnd={`url(#arrow-${track})`} />

              {/* Stage C1: Point Cloud Purify */}
              <g {...nodeProps('point-cloud-purify')}>
                <rect
                  x="214" y="34" width="320" height="202" rx="12"
                  fill={isHi('point-cloud-purify') ? p.cardActiveBg : p.cardBg}
                  stroke={isHi('point-cloud-purify') ? p.blue : p.cardStroke}
                  strokeWidth={isHi('point-cloud-purify') ? 2.2 : 1.4}
                />
                <rect x="230" y="48" width="94" height="20" rx="10" fill={p.blueSoft} />
                <text x="277" y="61" textAnchor="middle" fill={p.blue} fontSize="9.5" fontWeight="700" fontFamily="var(--mono)">C1 · POINT CLOUD</text>
                <text x="374" y="92" textAnchor="middle" fill={p.ink} fontSize="14.5" fontWeight="700">点云表征与保边几何净化</text>
                <text x="374" y="112" textAnchor="middle" fill={p.sub} fontSize="11">PTv3 序列化特征 · 深度梯度断层门控 · RANSAC Sim3</text>

                <rect x="232" y="128" width="136" height="44" rx="8" fill={p.blueSoft} />
                <text x="300" y="146" textAnchor="middle" fill={p.blue} fontSize="10.5" fontWeight="700">Z-Order / Hilbert</text>
                <text x="300" y="162" textAnchor="middle" fill={p.sub} fontSize="9.5">百万点云高效序列化</text>

                <rect x="380" y="128" width="136" height="44" rx="8" fill={p.tealSoft} />
                <text x="448" y="146" textAnchor="middle" fill={p.teal} fontSize="10.5" fontWeight="700">深度断层剔除</text>
                <text x="448" y="162" textAnchor="middle" fill={p.sub} fontSize="9.5">消除薄边浮尘伪影</text>

                <rect x="232" y="186" width="284" height="26" rx="6" fill={p.bg} stroke={p.cardStroke} />
                <text x="374" y="203" textAnchor="middle" fill={p.ink} fontSize="10" fontFamily="var(--mono)">RANSAC-Umeyama · 24,813 锚点 (.GLB)</text>
              </g>

              <line x1="534" y1="135" x2="574" y2="135" stroke={p.wire} strokeWidth="1.8" markerEnd={`url(#arrow-${track})`} />

              {/* Stage C2: SuGaR / GOF / TSDF Mesh */}
              <g {...nodeProps('sugar-tsdf-mesh')}>
                <rect
                  x="578" y="34" width="320" height="202" rx="12"
                  fill={isHi('sugar-tsdf-mesh') ? p.cardActiveBg : p.cardBg}
                  stroke={isHi('sugar-tsdf-mesh') ? p.amber : p.cardStroke}
                  strokeWidth={isHi('sugar-tsdf-mesh') ? 2.2 : 1.4}
                />
                <rect x="594" y="48" width="96" height="20" rx="10" fill={p.amberSoft} />
                <text x="642" y="61" textAnchor="middle" fill={p.amber} fontSize="9.5" fontWeight="700" fontFamily="var(--mono)">C2 · SURFACE MESH</text>
                <text x="738" y="92" textAnchor="middle" fill={p.ink} fontSize="14.5" fontWeight="700">SuGaR · GOF · TSDF 表面提取</text>
                <text x="738" y="112" textAnchor="middle" fill={p.sub} fontSize="11">高斯不透明度场 ↔ 有符号距离场（SDF）解析桥接</text>

                <rect x="596" y="128" width="136" height="44" rx="8" fill={p.amberSoft} />
                <text x="664" y="146" textAnchor="middle" fill={p.amber} fontSize="10.5" fontWeight="700">SDF 等值面提取</text>
                <text x="664" y="162" textAnchor="middle" fill={p.sub} fontSize="9.5">Marching Cubes / Poisson</text>

                <rect x="744" y="128" width="136" height="44" rx="8" fill={p.violetSoft} />
                <text x="812" y="146" textAnchor="middle" fill={p.violet} fontSize="10.5" fontWeight="700">流形三角网格</text>
                <text x="812" y="162" textAnchor="middle" fill={p.sub} fontSize="9.5">UV 纹理烘焙 · 法向对齐</text>

                <rect x="596" y="186" width="284" height="26" rx="6" fill={p.bg} stroke={p.cardStroke} />
                <text x="738" y="203" textAnchor="middle" fill={p.ink} fontSize="10" fontFamily="var(--mono)">{'Ω = { x ∈ ℝ³ | SDF(x) = 0 } → OBJ/GLB'}</text>
              </g>

              {/* Output */}
              <line x1="898" y1="135" x2="936" y2="135" stroke={p.teal} strokeWidth="1.8" markerEnd={`url(#arrow-teal-${track})`} />
              <rect x="940" y="64" width="160" height="142" rx="12" fill={p.tealSoft} stroke={p.teal} strokeWidth="1.4" />
              <text x="1020" y="96" textAnchor="middle" fill={p.teal} fontSize="10" fontFamily="var(--mono)">ENGINEERING READY</text>
              <text x="1020" y="122" textAnchor="middle" fill={p.ink} fontSize="13.5" fontWeight="700">Sim2Real 物理底座</text>
              <text x="1020" y="146" textAnchor="middle" fill={p.sub} fontSize="10.5">• 碰撞检测与避障导航</text>
              <text x="1020" y="166" textAnchor="middle" fill={p.sub} fontSize="10.5">• CAD 尺寸量测验收</text>
              <text x="1020" y="186" textAnchor="middle" fill={p.sub} fontSize="10.5">• 刚体/柔体仿真导入</text>
            </g>
          )}

          {/* ══════════════ WING D: EMBODIED ACTIVE VISION & WORLD MODELS ══════════════ */}
          {track === 'embodied' && (
            <g>
              {/* Left: Dual-Carrier Physical Platform */}
              <rect x="20" y="48" width="196" height="174" rx="12" fill={p.cardBg} stroke={p.cardStroke} strokeWidth="1.3" />
              <rect x="34" y="60" width="96" height="18" rx="9" fill={p.blueSoft} />
              <text x="82" y="72" textAnchor="middle" fill={p.blue} fontSize="9.5" fontWeight="700" fontFamily="var(--mono)">DUAL CARRIER</text>
              <text x="118" y="102" textAnchor="middle" fill={p.ink} fontSize="13.5" fontWeight="700">具身双载体执行层</text>
              <rect x="34" y="116" width="168" height="38" rx="7" fill={p.amberSoft} />
              <text x="118" y="133" textAnchor="middle" fill={p.amber} fontSize="11" fontWeight="700">STM32 平衡小车</text>
              <text x="118" y="148" textAnchor="middle" fill={p.sub} fontSize="9.5">低姿 28cm ↔ 高桅 71cm 巡航</text>
              <rect x="34" y="164" width="168" height="38" rx="7" fill={p.blueSoft} />
              <text x="118" y="181" textAnchor="middle" fill={p.blue} fontSize="11" fontWeight="700">6-DoF 协作机械臂</text>
              <text x="118" y="196" textAnchor="middle" fill={p.sub} fontSize="9.5">解析逆解 · 全向俯拍补盲</text>

              {/* Top Loop Arrow: Carrier -> Embodied-NBV */}
              <path d="M 216 96 L 268 96" stroke={p.wire} strokeWidth="1.8" markerEnd={`url(#arrow-${track})`} />

              {/* Node D1: Embodied-NBV */}
              <g {...nodeProps('embodied-nbv')}>
                <rect
                  x="272" y="24" width="386" height="106" rx="12"
                  fill={isHi('embodied-nbv') ? p.cardActiveBg : p.cardBg}
                  stroke={isHi('embodied-nbv') ? p.amber : p.cardStroke}
                  strokeWidth={isHi('embodied-nbv') ? 2.2 : 1.4}
                />
                <rect x="286" y="36" width="104" height="18" rx="9" fill={p.amberSoft} />
                <text x="338" y="48" textAnchor="middle" fill={p.amber} fontSize="9.5" fontWeight="700" fontFamily="var(--mono)">D1 · ACTIVE NBV</text>
                <text x="404" y="50" fill={p.ink} fontSize="14" fontWeight="700">Embodied-NBV &amp; Active 3DGS</text>
                <text x="286" y="75" fill={p.sub} fontSize="10.5">Fisher 信息增益 + 36 扇区盲区诊断 + 机器人运动学代价约束</text>
                <rect x="286" y="88" width="358" height="26" rx="6" fill={p.bg} stroke={p.cardStroke} />
                <text x="465" y="105" textAnchor="middle" fill={p.ink} fontSize="10" fontFamily="var(--mono)">v* = argmax [ I(v) + E(v) − λ · Cost_kin(q, v) ]  →  +17.19 dB</text>
              </g>

              {/* Down Arrow: Active 3DGS -> Gaussian World Model */}
              <line x1="465" y1="130" x2="465" y2="150" stroke={p.teal} strokeWidth="1.8" markerEnd={`url(#arrow-teal-${track})`} />

              {/* Node D2: Gaussian World Model */}
              <g {...nodeProps('gaussian-world-model')}>
                <rect
                  x="272" y="154" width="386" height="96" rx="12"
                  fill={isHi('gaussian-world-model') ? p.cardActiveBg : p.cardBg}
                  stroke={isHi('gaussian-world-model') ? p.teal : p.cardStroke}
                  strokeWidth={isHi('gaussian-world-model') ? 2.2 : 1.4}
                />
                <rect x="286" y="166" width="118" height="18" rx="9" fill={p.tealSoft} />
                <text x="345" y="178" textAnchor="middle" fill={p.teal} fontSize="9.5" fontWeight="700" fontFamily="var(--mono)">D2 · WORLD MODEL</text>
                <text x="418" y="180" fill={p.ink} fontSize="14" fontWeight="700">3D Gaussian World Models</text>
                <text x="286" y="203" fill={p.sub} fontSize="10.5">显式高斯绑定语义（CLIP/DINOv2）与物理粒子（MPM）统一表征</text>
                <rect x="286" y="214" width="358" height="24" rx="6" fill={p.bg} stroke={p.cardStroke} />
                <text x="465" y="230" textAnchor="middle" fill={p.ink} fontSize="10" fontFamily="var(--mono)">g_i = (μ_i, Σ_i, α_i, c_i, f_sem, p_phys)</text>
              </g>

              {/* Right: Closed-loop Intelligence Panel */}
              <path d="M 658 78 L 716 78" stroke={p.wire} strokeWidth="1.8" markerEnd={`url(#arrow-${track})`} />
              <path d="M 658 202 L 716 202" stroke={p.teal} strokeWidth="1.8" markerEnd={`url(#arrow-teal-${track})`} />

              <rect x="720" y="34" width="380" height="206" rx="12" fill={p.tealSoft} stroke={p.teal} strokeWidth="1.4" />
              <text x="910" y="60" textAnchor="middle" fill={p.teal} fontSize="10" fontWeight="700" fontFamily="var(--mono)">CLOSED-LOOP EMBODIED INTELLIGENCE</text>
              <text x="910" y="86" textAnchor="middle" fill={p.ink} fontSize="14.5" fontWeight="700">主动感知 ↔ 物理世界模型协同演进</text>

              <rect x="740" y="102" width="164" height="56" rx="8" fill={p.cardBg} stroke={p.cardStroke} />
              <text x="822" y="122" textAnchor="middle" fill={p.amber} fontSize="11" fontWeight="700">在线补盲闭环</text>
              <text x="822" y="140" textAnchor="middle" fill={p.sub} fontSize="10">边看边算 · 消除背面遮挡</text>

              <rect x="916" y="102" width="164" height="56" rx="8" fill={p.cardBg} stroke={p.cardStroke} />
              <text x="998" y="122" textAnchor="middle" fill={p.teal} fontSize="11" fontWeight="700">具身操作与规划</text>
              <text x="998" y="140" textAnchor="middle" fill={p.sub} fontSize="10">可交互预测 · Sim2Real 迁移</text>

              <rect x="740" y="170" width="340" height="52" rx="8" fill={p.cardBg} stroke={p.cardStroke} />
              <text x="910" y="191" textAnchor="middle" fill={p.ink} fontSize="11" fontWeight="700">行视棱境全栈定位</text>
              <text x="910" y="209" textAnchor="middle" fill={p.sub} fontSize="10">
                双载体主动采集 + 4× H200 几何重建 → 高保真具身空间数字底座
              </text>

              {/* Feedback loop arrow back to Dual Carrier */}
              <path
                d="M 272 202 L 242 202 L 242 174 L 220 174"
                fill="none"
                stroke={p.teal}
                strokeWidth="1.5"
                strokeDasharray="4 3"
                markerEnd={`url(#arrow-teal-${track})`}
              />
            </g>
          )}
        </svg>
      </div>
    </figure>
  )
}
