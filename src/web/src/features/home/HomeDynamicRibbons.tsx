import { Link } from 'react-router-dom'

interface MetricPill {
  val: string
  lbl: string
  tag: string
  dot: string
  to: string
}

interface AssetCard {
  title: string
  meta: string
  img: string
  to: string
}

const METRIC_PILLS_TOP: MetricPill[] = [
  { val: 'SE-DGS v1.5', lbl: 'B1 有符号三态证据门控 + Opt A', tag: '自研模型', dot: '#1d56b8', to: '/lab' },
  { val: '+1.454 dB', lbl: 'sim_corner 8v 相对均匀 DA3 净增益', tag: 'Depth -43.2%', dot: '#0284c7', to: '/lab' },
  { val: '-1.98 dB', lbl: '2B 放行冲突像素反证暴跌', tag: '必要性证实', dot: '#e11d48', to: '/lab' },
  { val: '56 + 6', lbl: 'NVIDIA RTX PRO 6000 & NVIDIA T4 实跑消融', tag: '7,000 Steps', dot: '#d97706', to: '/lab' },
  { val: '18.75 s', lbl: '本机 NVIDIA RTX 4060 实跑 8 帧自采直出 SOG', tag: '真机闭环', dot: '#059669', to: '/studio' },
  { val: '91 / 91', lbl: 'NVIDIA H200 第一轮系统实验 · 295 评测切片', tag: '10 房 + 2 仿真', dot: '#7c3aed', to: '/lab' },
  { val: '4.57 cm', lbl: 'Coffee Room 跨高度深度 Z-MAE', tag: '3.68× 降误差', dot: '#0d9488', to: '/showcase?exhibit=coffee-room' },
  { val: '+17.19 dB', lbl: 'R7 24 视点主动补盲背面留出增益', tag: '30.43 dB', dot: '#ea580c', to: '/showcase?exhibit=r7' },
]

const ASSET_RIBBON_TOP: AssetCard[] = [
  {
    title: '自采 26 帧实拍',
    meta: '440.7 KB SOG · 手持环拍',
    img: '/self-capture/view-01.webp',
    to: '/showcase?exhibit=self',
  },
  {
    title: 'R7 主动环拍样件',
    meta: '256.2 KB SOG · 24 视点 NBV',
    img: '/showcase-media/r7/poster.webp',
    to: '/showcase?exhibit=r7',
  },
  {
    title: 'Coffee Room · DN-Splatter',
    meta: '2.65 MB SOG (83.7×) · Z-MAE 4.57 cm',
    img: '/lab-data/comparison-coffee_room-full-cross.webp',
    to: '/showcase?exhibit=coffee-room',
  },
  {
    title: 'SE-Gate · 音箱与透明水瓶',
    meta: '32.2% 冲突硬否决 · B1 实景',
    img: '/lab-data/se-dgs/se_gate_selfcap_speaker.png',
    to: '/lab',
  },
  {
    title: 'Computer 真实机房',
    meta: 'NVIDIA H200 跨高度消融 · MuSHRoom',
    img: '/showcase-media/ablation/computer-full.webp',
    to: '/lab',
  },
  {
    title: 'Koivu 真实会议室',
    meta: 'NVIDIA H200 全视角 · 弱纹理墙面净化',
    img: '/showcase-media/ablation/koivu-full.webp',
    to: '/lab',
  },
  {
    title: 'SE-Gate · sim_corner 8v',
    meta: '+1.454 dB · Depth MAE 0.062 m',
    img: '/lab-data/se-dgs/se_gate_sim_corner.png',
    to: '/lab',
  },
  {
    title: 'Kokko 真实廊道',
    meta: 'NVIDIA H200 跨高度实测 · MuSHRoom',
    img: '/showcase-media/ablation/kokko-full.webp',
    to: '/lab',
  },
]

const PIPELINE_PILLS_MID: MetricPill[] = [
  { val: 'PyCOLMAP 4.2', lbl: '亚像素 SfM 位姿标定与稀疏支撑', tag: 'Stage 01', dot: '#1d56b8', to: '/studio' },
  { val: 'DA3-BASE', lbl: '冻结上游单目深度先验 (516 MB)', tag: 'Frozen Prior', dot: '#0284c7', to: '/lab' },
  { val: 'B1 SE-Gate', lbl: '有向对数残差 × 视差带通 × 光度一致性', tag: '三态分流', dot: '#059669', to: '/lab' },
  { val: 'Opt A Auto', lbl: '低重叠自适应可见度归一化 (16.7%→34.2%)', tag: 'v1.5 收敛', dot: '#d97706', to: '/lab' },
  { val: 'B2 Anneal', lbl: '35%→70% 训练步在线协同退火', tag: 'η: 0→0.70', dot: '#7c3aed', to: '/lab' },
  { val: 'C DMOS Loss', lbl: '度量 Huber + 多步长 (4,8,16) 序数 + 边缘法向', tag: '双粒度几何', dot: '#ea580c', to: '/lab' },
  { val: 'PyTorch CUDA', lbl: '本地 8 GB 消费级显卡可微光栅化实跑', tag: 'NVIDIA RTX 4060', dot: '#0d9488', to: '/studio' },
  { val: 'SplatTransform', lbl: 'PlayCanvas SOG 聚类量化流式交付', tag: 'WebGL 60FPS', dot: '#2563eb', to: '/showcase' },
  { val: '5-Layer DDD', lbl: '9 套显存感知配方 · 112 项自动化门禁', tag: 'SQLite / PG', dot: '#4f46e5', to: '/studio' },
]

const TRAINING_FILMSTRIP_MID: AssetCard[] = [
  {
    title: 'Opt A 修复 vs Opt B 证伪',
    meta: 'NVIDIA T4 6 组消融 · 300-DPI 总图',
    img: '/lab-data/se-dgs/tier2_t4_optA_vs_optB.png',
    to: '/lab',
  },
  {
    title: 'Activity 活动室 · NVIDIA H200',
    meta: 'MuSHRoom spread16 真实室内对比',
    img: '/lab-data/comparison-activity-spread16-same.webp',
    to: '/lab',
  },
  {
    title: 'Classroom 教室 · NVIDIA H200',
    meta: 'MuSHRoom spread16 几何误差对比',
    img: '/lab-data/comparison-classroom-spread16-same.webp',
    to: '/lab',
  },
  {
    title: 'Honka 木质空间 · NVIDIA H200',
    meta: 'MuSHRoom 跨视角深度一致性',
    img: '/lab-data/comparison-honka-spread16-same.webp',
    to: '/lab',
  },
  {
    title: 'SE-Gate · sim_r7 8v',
    meta: 'Depth MAE 8.26 mm (-48.5%)',
    img: '/lab-data/se-dgs/se_gate_sim_r7.png',
    to: '/lab',
  },
  {
    title: 'Sim-Corner 混合高度',
    meta: '抬头留出 +12.59 dB · Z-MAE 6.2 cm',
    img: '/lab-data/comparison-sim_corner-mixed16-same.webp',
    to: '/lab',
  },
  {
    title: '自采原帧 · 视角 08',
    meta: 'NVIDIA RTX 4060 实跑注册 8/8 验证集',
    img: '/self-capture/view-08.webp',
    to: '/studio',
  },
  {
    title: '自采原帧 · 视角 16',
    meta: '多视角共视重叠 30%–60% 区间',
    img: '/self-capture/view-16.webp',
    to: '/showcase?exhibit=self',
  },
]

interface HomeDynamicRibbonsProps {
  variant: 'hero-bridge' | 'model-bridge'
}

export function HomeDynamicRibbons({ variant }: HomeDynamicRibbonsProps) {
  const pills = variant === 'hero-bridge' ? METRIC_PILLS_TOP : PIPELINE_PILLS_MID
  const cards = variant === 'hero-bridge' ? ASSET_RIBBON_TOP : TRAINING_FILMSTRIP_MID

  return (
    <div
      className="home-ribbon-wrap"
      aria-label={variant === 'hero-bridge' ? '核心模型指标与真实训练资产动态飘带' : '算法管线与多场景训练图鉴动态飘带'}
    >
      {/* Track 1: Smooth scrolling luminous metric/method pills */}
      <div className={`home-ribbon-track ${variant === 'hero-bridge' ? 'is-left' : 'is-right'}`}>
        {[...pills, ...pills].map((item, idx) => (
          <Link key={`${item.val}-${idx}`} to={item.to} className="home-ribbon-pill">
            <span
              className="home-ribbon-pill__dot"
              style={{ background: item.dot, boxShadow: `0 0 8px ${item.dot}` }}
            />
            <span className="home-ribbon-pill__val">{item.val}</span>
            <span className="home-ribbon-pill__lbl">{item.lbl}</span>
            <span className="home-ribbon-pill__tag">{item.tag}</span>
          </Link>
        ))}
      </div>

      {/* Track 2: Reverse scrolling real training asset thumbnail cards */}
      <div className={`home-ribbon-track is-slow ${variant === 'hero-bridge' ? 'is-right' : 'is-left'}`}>
        {[...cards, ...cards].map((card, idx) => (
          <Link key={`${card.title}-${idx}`} to={card.to} className="home-ribbon-card">
            <span className="home-ribbon-card__thumb">
              <img src={card.img} alt={card.title} loading="lazy" />
            </span>
            <span>
              <div className="home-ribbon-card__title">{card.title}</div>
              <div className="home-ribbon-card__meta">{card.meta}</div>
            </span>
          </Link>
        ))}
      </div>
    </div>
  )
}
