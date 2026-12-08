import { useMemo, useState } from 'react'
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { Eye, Layers, ShieldCheck, Sparkles } from 'lucide-react'

interface SeDgsRow {
  mode: string
  label: string
  psnr: number
  ssim: number
  lpips: number
  depthMae: number | null
  edgeMae: number | null
  gaussians: number
  seconds: number
  highlight?: boolean
}

interface SeDgsSceneData {
  id: 'sim_corner' | 'sim_r7' | 'coffee_room' | 'selfcap_dual_height_28'
  title: string
  viewsLabel: string
  hasDepthGt: boolean
  finding: string
  rows: SeDgsRow[]
}

const SE_DGS_SCENES: SeDgsSceneData[] = [
  {
    id: 'sim_corner',
    title: 'sim_corner (强遮挡与穿模冲突 · 8 视)',
    viewsLabel: '8 训练 / 12 留出 · 仿真真值深度',
    hasDepthGt: true,
    finding:
      '首轮配置对照中，G5（表面权重 0.01）达到 23.66 dB，较 G1 高 1.45 dB，深度 MAE 从 0.1091 m 降至 0.0620 m。同掩码比较中，默认 G5 的 PSNR 比 G5_grad 高 1.00 dB。',
    rows: [
      { mode: 'G0_rgb', label: 'G0 · 仅 RGB 3DGS', psnr: 22.359, ssim: 0.7929, lpips: 0.2714, depthMae: 0.13277, edgeMae: 0.24201, gaussians: 25925, seconds: 29.3 },
      { mode: 'G1_uniform', label: 'G1 · 均匀 DA3 深度', psnr: 22.204, ssim: 0.7737, lpips: 0.2507, depthMae: 0.10911, edgeMae: 0.22131, gaussians: 26393, seconds: 32.9 },
      { mode: 'G2_conf', label: 'G2 · DA3 原生置信度', psnr: 21.965, ssim: 0.7702, lpips: 0.3006, depthMae: 0.14346, edgeMae: 0.25657, gaussians: 27139, seconds: 32.9 },
      { mode: 'G3_v1_signed', label: 'G3 · 旧版等权有符号', psnr: 22.454, ssim: 0.7960, lpips: 0.2273, depthMae: 0.09819, edgeMae: 0.20593, gaussians: 25627, seconds: 32.7 },
      { mode: 'G4_se_gate', label: 'G4 · 仅 SE-Gate (B1+B2)', psnr: 22.123, ssim: 0.7912, lpips: 0.2528, depthMae: 0.12856, edgeMae: 0.24067, gaussians: 26336, seconds: 33.5 },
      { mode: 'G5_grad', label: 'G5-grad · 同区域相对梯度', psnr: 22.616, ssim: 0.7878, lpips: 0.2428, depthMae: 0.06935, edgeMae: 0.17385, gaussians: 27292, seconds: 47.6 },
      { mode: 'G5_se_dgs', label: 'G5 · SE-DGS 默认 (surf=0.02)', psnr: 23.613, ssim: 0.7976, lpips: 0.2272, depthMae: 0.06155, edgeMae: 0.16308, gaussians: 27362, seconds: 49.2, highlight: true },
      { mode: 'G5_surf001', label: 'G5 · SE-DGS 轻量表面 (0.01)', psnr: 23.658, ssim: 0.8103, lpips: 0.2157, depthMae: 0.06199, edgeMae: 0.17164, gaussians: 27254, seconds: 48.9, highlight: true },
      { mode: 'T4_optA', label: 'T4 · Opt A 可见性归一化', psnr: 23.390, ssim: 0.7937, lpips: 0.2251, depthMae: 0.07199, edgeMae: 0.18313, gaussians: 27139, seconds: 169.1 },
      { mode: 'T4_optAB_falsified', label: 'T4 · 反证 Opt B (α≥0.90 雾化)', psnr: 22.312, ssim: 0.7787, lpips: 0.2483, depthMae: 0.13615, edgeMae: 0.23684, gaussians: 28010, seconds: 169.6 },
    ],
  },
  {
    id: 'sim_r7',
    title: 'sim_r7 (低姿稀疏环拍 · 8 视)',
    viewsLabel: '8 训练 / 12 留出 · 仿真真值深度',
    hasDepthGt: true,
    finding:
      'G5 默认深度 MAE 达全组最低 0.00806 m（误差仅 8 mm，比 G1 低 23.2%），但 surface=0.02 在俯视未观测顶盖产生拉丝使 PSNR 相对 G1 下降 0.313 dB（SSIM 0.8931→0.8517）；将 surface 调整为 0.01 后 PSNR 升至 25.511 dB（高于 G1 25.397）且深度保持 0.00826 m (-21.3%)。',
    rows: [
      { mode: 'G0_rgb', label: 'G0 · 仅 RGB 3DGS', psnr: 25.304, ssim: 0.8960, lpips: 0.1302, depthMae: 0.01604, edgeMae: 0.04268, gaussians: 27774, seconds: 30.5 },
      { mode: 'G1_uniform', label: 'G1 · 均匀 DA3 深度', psnr: 25.397, ssim: 0.8931, lpips: 0.1334, depthMae: 0.01049, edgeMae: 0.04059, gaussians: 27219, seconds: 32.4 },
      { mode: 'G2_conf', label: 'G2 · DA3 原生置信度', psnr: 25.547, ssim: 0.8912, lpips: 0.1315, depthMae: 0.01069, edgeMae: 0.03962, gaussians: 27460, seconds: 32.4 },
      { mode: 'G3_v1_signed', label: 'G3 · 旧版等权有符号', psnr: 25.229, ssim: 0.8931, lpips: 0.1298, depthMae: 0.01064, edgeMae: 0.04064, gaussians: 26906, seconds: 32.7 },
      { mode: 'G4_se_gate', label: 'G4 · 仅 SE-Gate (B1+B2)', psnr: 25.505, ssim: 0.8968, lpips: 0.1281, depthMae: 0.01115, edgeMae: 0.04017, gaussians: 27266, seconds: 33.5 },
      { mode: 'G5_grad', label: 'G5-grad · 同区域相对梯度', psnr: 25.235, ssim: 0.8598, lpips: 0.1526, depthMae: 0.00828, edgeMae: 0.04166, gaussians: 28955, seconds: 47.4 },
      { mode: 'G5_se_dgs', label: 'G5 · SE-DGS 默认 (surf=0.02)', psnr: 25.084, ssim: 0.8517, lpips: 0.1532, depthMae: 0.00806, edgeMae: 0.04309, gaussians: 29054, seconds: 48.9, highlight: true },
      { mode: 'G5_surf001', label: 'G5 · SE-DGS 轻量表面 (0.01)', psnr: 25.511, ssim: 0.8649, lpips: 0.1471, depthMae: 0.00826, edgeMae: 0.04102, gaussians: 28680, seconds: 48.5, highlight: true },
      { mode: 'T4_optB', label: 'T4 · Opt B (α≥0.90)', psnr: 25.388, ssim: 0.8620, lpips: 0.1457, depthMae: 0.00856, edgeMae: 0.04021, gaussians: 29010, seconds: 168.0 },
    ],
  },
  {
    id: 'coffee_room',
    title: 'Coffee Room (真实室内稀疏 · 16 视)',
    viewsLabel: '16 训练 / 35 留出 · iPhone 传感器参考深度',
    hasDepthGt: true,
    finding:
      'Pro 6000 首轮 G5 取得最高 PSNR 17.743 dB 与 SSIM 0.6836，但关闭 B2 (2C_no_B2) 深度误差更低 (0.16369 m)，提示大室内稀疏场景应慎重设定 B2 退火阈值。Colab T4 独立候选实跑中，Opt A 将证实率由 16.7% 升至 34.2%（Depth MAE 0.1734 m，不作跨机因果混比；参考深度来自 iPhone 传感器代理）。',
    rows: [
      { mode: 'G0_rgb', label: 'G0 · 仅 RGB 3DGS', psnr: 17.452, ssim: 0.6664, lpips: 0.3786, depthMae: 0.22357, edgeMae: 0.36247, gaussians: 1097661, seconds: 72.5 },
      { mode: 'G1_uniform', label: 'G1 · 均匀 DA3 深度', psnr: 17.616, ssim: 0.6703, lpips: 0.3649, depthMae: 0.17116, edgeMae: 0.33355, gaussians: 1088397, seconds: 75.5 },
      { mode: 'G2_conf', label: 'G2 · DA3 原生置信度', psnr: 17.544, ssim: 0.6702, lpips: 0.3660, depthMae: 0.17699, edgeMae: 0.34417, gaussians: 1096845, seconds: 76.0 },
      { mode: 'G3_v1_signed', label: 'G3 · 旧版等权有符号', psnr: 17.568, ssim: 0.6730, lpips: 0.3727, depthMae: 0.20833, edgeMae: 0.36388, gaussians: 1086492, seconds: 76.1 },
      { mode: 'G4_se_gate', label: 'G4 · 仅 SE-Gate (B1+B2)', psnr: 17.499, ssim: 0.6701, lpips: 0.3782, depthMae: 0.21916, edgeMae: 0.35911, gaussians: 1094123, seconds: 76.6 },
      { mode: 'G5_grad', label: 'G5-grad · 同区域相对梯度', psnr: 17.582, ssim: 0.6771, lpips: 0.3701, depthMae: 0.18642, edgeMae: 0.34438, gaussians: 1109054, seconds: 89.7 },
      { mode: 'G5_se_dgs', label: 'G5 · SE-DGS 默认 (eta=0.7)', psnr: 17.743, ssim: 0.6836, lpips: 0.3675, depthMae: 0.19478, edgeMae: 0.34980, gaussians: 1102885, seconds: 90.9, highlight: true },
      { mode: 'T4_optA', label: 'T4 · v1.5 Opt A (Corr 34.2%)', psnr: 17.608, ssim: 0.6770, lpips: 0.3646, depthMae: 0.17343, edgeMae: 0.32771, gaussians: 1105770, seconds: 613.9, highlight: true },
      { mode: 'T4_optAB', label: 'T4 · v1.5 Opt AB (Corr 34.2%)', psnr: 17.712, ssim: 0.6800, lpips: 0.3664, depthMae: 0.16723, edgeMae: 0.33153, gaussians: 1093062, seconds: 611.8, highlight: true },
      { mode: 'G5_no_b2', label: 'G5 · 2C 关闭 B2 (eta=0.0)', psnr: 17.648, ssim: 0.6768, lpips: 0.3642, depthMae: 0.16369, edgeMae: 0.32639, gaussians: 1102885, seconds: 89.7 },
    ],
  },
  {
    id: 'selfcap_dual_height_28',
    title: '自采双高度实景 (音箱+透明水瓶 · 28 视)',
    viewsLabel: '28 训练 / 7 独立留出 · 52/52 统一 COLMAP 注册',
    hasDepthGt: false,
    finding:
      'G5 相对纯 RGB (G0) 提升 +0.79 dB，相对 G5_grad 领先 +0.47 dB；但在较密 28 视环拍下 G1_uniform 的纯 RGB 指标仍高 0.33 dB（诚实适用边界）。关键反证：强行放行 B1 屏蔽的 59 万反光/透明冲突像素 (2B) 会使 PSNR 暴跌 -1.98 dB（21.05→19.07），关闭 B2 (2C) 降 0.64 dB。',
    rows: [
      { mode: 'G0_rgb', label: 'G0 · 仅 RGB 3DGS', psnr: 20.261, ssim: 0.8374, lpips: 0.3030, depthMae: null, edgeMae: null, gaussians: 537966, seconds: 94.3 },
      { mode: 'G1_uniform', label: 'G1 · 均匀 DA3 深度', psnr: 21.382, ssim: 0.8460, lpips: 0.2821, depthMae: null, edgeMae: null, gaussians: 560147, seconds: 99.1 },
      { mode: 'G2_conf', label: 'G2 · DA3 原生置信度', psnr: 21.096, ssim: 0.8453, lpips: 0.2872, depthMae: null, edgeMae: null, gaussians: 555857, seconds: 99.3 },
      { mode: 'G3_v1_signed', label: 'G3 · 旧版等权有符号', psnr: 21.225, ssim: 0.8452, lpips: 0.2891, depthMae: null, edgeMae: null, gaussians: 549545, seconds: 99.1 },
      { mode: 'G4_se_gate', label: 'G4 · 仅 SE-Gate (B1+B2)', psnr: 20.936, ssim: 0.8431, lpips: 0.2893, depthMae: null, edgeMae: null, gaussians: 546125, seconds: 100.5 },
      { mode: 'G5_grad', label: 'G5-grad · 同区域相对梯度', psnr: 20.579, ssim: 0.8393, lpips: 0.3034, depthMae: null, edgeMae: null, gaussians: 553678, seconds: 111.4 },
      { mode: 'G5_se_dgs', label: 'G5 · SE-DGS 默认', psnr: 21.050, ssim: 0.8448, lpips: 0.3010, depthMae: null, edgeMae: null, gaussians: 551148, seconds: 112.3, highlight: true },
      { mode: '2B_unreject', label: '反证 2B · 放行 59 万冲突像素', psnr: 19.067, ssim: 0.8302, lpips: 0.3175, depthMae: null, edgeMae: null, gaussians: 573416, seconds: 113.7 },
    ],
  },
]

const VISUAL_EVIDENCE = {
  tier2: {
    title: '层级 2 · Colab T4 (6 Runs) Opt A 修复与 Opt B 证伪对比 (300-DPI)',
    src: '/lab-data/se-dgs/tier2_t4_optA_vs_optB.png',
    caption:
      '(A) Opt A 将 Coffee Room 证实率翻倍至 34.2% 并把 Depth MAE 降至 0.1734 m (Opt AB 达 0.1672 m 超过 G1)；(B-C) sim_corner 上 Opt B (α≥0.90) 引起前景半透明雾导致 -1.08 dB 崩盘被正式证伪；(D) sim_r7 顶部不透明拉丝证实 α≥0.90 无效。模型已收敛为低重叠自适应 Opt A (vis_norm_mode="auto")。',
  },
  synthesis: {
    title: '56 组 RTX PRO 6000 全量消融四联归因总览 (300-DPI)',
    src: '/lab-data/se-dgs/se_dgs_pro6000_full_synthesis.png',
    caption:
      '(A) sim_corner 中，默认 G5 的深度 MAE 降低 43.6%，表面权重 0.01 的 G5 降低 43.2%，且 PSNR 较 G1 高 1.45 dB。(B) G5 与同掩码相对梯度对照。(C) 三场景相对纯 RGB 的深度误差。(D) 单因素对照。',
  },
  tristate: [
    {
      id: 'selfcap',
      label: '自采双高度实景（音箱+水瓶）',
      src: '/lab-data/se-dgs/se_gate_selfcap_speaker.png',
      caption:
        '左→右：原图 | DA3 深度 | 原生置信度 | SE-Gate 三态图。音箱主体与不透明握环标绿锚定；透明瓶顶、瓷砖高光倒影与远墙自动标红屏蔽，放行将导致 -1.98 dB 崩塌。',
    },
    {
      id: 'coffee',
      label: 'Coffee Room 真实室内',
      src: '/lab-data/se-dgs/se_gate_coffee_room.png',
      caption:
        'DA3 原生置信度将前景红沙发背标成最亮高置信，SE-Gate 通过有符号跨视重投影与光度核验精准标红隔离冲突，标绿锁定白板/窗帘，标黄路由茶几至序数通道。',
    },
    {
      id: 'corner',
      label: 'sim_corner 具身仿真',
      src: '/lab-data/se-dgs/se_gate_sim_corner.png',
      caption:
        '零真值训练下将 sim_corner 灾难级深度误差降低 60%，贴墙穿模假一致像素自动清除 64.9%，未确认区序数准确率达 97.6%–99.6%。',
    },
    {
      id: 'sim_r7',
      label: 'sim_r7 精细零件 (8v)',
      src: '/lab-data/se-dgs/se_gate_sim_r7.png',
      caption:
        '低姿稀疏环拍下，G5 (surf=0.01) 将 Depth MAE 降至 0.00826 m（-21.3% vs G1）并取得 25.511 dB PSNR 反超均匀监督。',
    },
    {
      id: 'koivu',
      label: 'Koivu 户外复杂树冠',
      src: '/lab-data/se-dgs/se_gate_koivu.png',
      caption:
        '户外大场景下对远景天空、细碎树冠与近景地面自动分流，避免单目远景深度尺度漂移污染近景几何。',
    },
    {
      id: 'cheese25',
      label: 'Cheese25 桌面实拍',
      src: '/lab-data/se-dgs/se_gate_cheese25.png',
      caption:
        '25 帧桌面多视角实拍：高纹理包装表面标绿锚定度量监督，边缘遮挡与光滑桌面交界区路由至序数通道。',
    },
    {
      id: 'selfcap45',
      label: '自采双高度 45 视全量',
      src: '/lab-data/se-dgs/se_gate_selfcap45.png',
      caption:
        '自采双高度 45 视全视角集验证：高光瓷砖与透明瓶体稳定触发红区硬否决，保护前景主体重建锐度。',
    },
  ],
  montage: [
    {
      id: 'sim_r7',
      label: 'sim_r7 8 视留出对比 (GT | G0 | G1 | G3 | G5)',
      src: '/lab-data/se-dgs/montage_sim_r7.jpg',
      caption:
        '第 1 行正视 (+1.54 dB vs G1) 与第 3 行背视 (+1.47 dB vs G1) G5 显著更锐利；第 2 行俯视未观测顶盖直观揭示了 surface=0.02 过强时的拉丝来源，降为 0.01 后画质反超 G1。',
    },
    {
      id: 'selfcap28',
      label: '自采 28 视双高度留出对比 (GT | G0 | G1 | G3 | G5)',
      src: '/lab-data/se-dgs/montage_selfcap28.jpg',
      caption:
        '相比 G0_rgb 的严重地面白雾漂浮（19.07 dB），G5（21.05 dB）清晰还原了音箱细节与透明水瓶轮廓，同时在反光地面诚实记录了与均匀监督 G1 的细微权衡。',
    },
  ],
}

export function SeDgsPro6000Section() {
  const [activeSceneId, setActiveSceneId] = useState<SeDgsSceneData['id']>('sim_corner')
  const [visualTab, setVisualTab] = useState<'synthesis' | 'tier2' | 'tristate' | 'montage'>('synthesis')
  const [subTriId, setSubTriId] = useState<string>('selfcap')
  const [subMonId, setSubMonId] = useState<'sim_r7' | 'selfcap28'>('sim_r7')
  const [tableScope, setTableScope] = useState<'main' | 'single'>('main')

  const scene = useMemo(
    () => SE_DGS_SCENES.find((s) => s.id === activeSceneId) ?? SE_DGS_SCENES[0],
    [activeSceneId],
  )

  const bestPsnr = useMemo(() => Math.max(...scene.rows.map((r) => r.psnr)), [scene])
  const bestSsim = useMemo(() => Math.max(...scene.rows.map((r) => r.ssim)), [scene])
  const bestDepth = useMemo(() => {
    const vals = scene.rows.map((r) => r.depthMae).filter((v): v is number => v !== null)
    return vals.length > 0 ? Math.min(...vals) : null
  }, [scene])

  const chartRows = useMemo(
    () =>
      scene.rows.map((r) => ({
        name: r.mode.replace('_se_dgs', ' (Ours)').replace('_surf001', ' (s=0.01)'),
        PSNR: Number(r.psnr.toFixed(2)),
        DepthMAE_cm: r.depthMae !== null ? Number((r.depthMae * 100).toFixed(2)) : null,
      })),
    [scene],
  )

  const activeTri = VISUAL_EVIDENCE.tristate.find((t) => t.id === subTriId) ?? VISUAL_EVIDENCE.tristate[0]
  const activeMon = VISUAL_EVIDENCE.montage.find((m) => m.id === subMonId) ?? VISUAL_EVIDENCE.montage[0]

  return (
    <section
      aria-label="SE-DGS 自研视觉算法 RTX PRO 6000 实测消融模块"
      className="space-y-6 rounded-2xl border border-teal-200/80 bg-gradient-to-b from-teal-50/40 via-white to-white p-5 shadow-xs"
    >
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3 border-b border-slate-200 pb-4">
        <div className="space-y-1.5">
          <div className="inline-flex items-center gap-2 font-mono text-[11px] font-semibold tracking-wider text-teal-800">
            <Sparkles className="h-3.5 w-3.5" />
            SE-Gate · DMOS
          </div>
          <h2 className="text-xl font-bold tracking-tight text-slate-950 sm:text-2xl">
            SE-DGS 消融评测
          </h2>
          <p className="text-sm leading-relaxed text-slate-600">
            冻结 DA3-BASE 深度先验，比较不同门控策略和双粒度监督对重建质量的影响。
          </p>
        </div>
        <p className="flex flex-wrap gap-x-3 gap-y-1 text-xs font-medium text-slate-600">
          <span>RTX PRO 6000 · 56 组</span>
          <span>T4 · 6 组</span>
        </p>
      </div>

      <dl className="grid divide-y divide-slate-200 rounded-xl bg-slate-50/80 px-4 md:grid-cols-3 md:divide-x md:divide-y-0 md:px-0">
        <div className="py-3 md:px-4">
          <dt className="text-xs font-semibold text-teal-800">序数监督与相对梯度</dt>
          <dd className="mt-1 text-sm leading-relaxed text-slate-700">
            同掩码下，G5 在 4 个场景中的 3 个取得更高 PSNR。
          </dd>
        </div>
        <div className="py-3 md:px-4">
          <dt className="text-xs font-semibold text-teal-800">冲突像素放行</dt>
          <dd className="mt-1 text-sm leading-relaxed text-slate-700">
            自采 28 视场景放行冲突像素后，PSNR 比默认 G5 低 1.98 dB。
          </dd>
        </div>
        <div className="py-3 md:px-4">
          <dt className="text-xs font-semibold text-teal-800">默认配置的适用边界</dt>
          <dd className="mt-1 text-sm leading-relaxed text-slate-700">
            相对 G1，默认 G5 在自采 28 视和 R7 首轮分别低 0.33 和 0.31 dB。
          </dd>
        </div>
      </dl>

      {/* Interactive Scene Switcher + Table + Chart */}
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-3">
            <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-950">
              <Layers className="h-3.5 w-3.5 text-teal-700" />
              实验数据
            </h3>
            <div className="inline-flex rounded-lg border border-slate-200 bg-slate-100/80 p-0.5 text-[11px] font-medium">
              <button
                type="button"
                onClick={() => setTableScope('main')}
                aria-pressed={tableScope === 'main'}
                className={`rounded-md px-2.5 py-1 transition ${
                  tableScope === 'main'
                    ? 'bg-white text-slate-950 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                主消融
              </button>
              <button
                type="button"
                onClick={() => setTableScope('single')}
                aria-pressed={tableScope === 'single'}
                className={`rounded-md px-2.5 py-1 transition ${
                  tableScope === 'single'
                    ? 'bg-white text-slate-950 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                单因素对照
              </button>
            </div>
          </div>
          {tableScope === 'main' && <div className="flex flex-wrap gap-1.5 text-xs">
            {SE_DGS_SCENES.map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => setActiveSceneId(s.id)}
                aria-pressed={activeSceneId === s.id}
                className={`rounded-lg border px-2.5 py-1 font-medium transition ${
                  activeSceneId === s.id
                    ? 'border-teal-700 bg-teal-800 text-white'
                    : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:text-slate-900'
                }`}
              >
                {s.id === 'selfcap_dual_height_28' ? '自采双高度 28v' : s.id}
              </button>
            ))}
          </div>}
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h4 className="text-sm font-bold text-slate-950">
                {tableScope === 'main' ? scene.title : '单因素对照明细'}
              </h4>
              <p className="mt-1 text-xs text-slate-600">
                {tableScope === 'main'
                  ? `${scene.viewsLabel} · 每组 7,000 步`
                  : '表中列出 21 条明细，完整 28 组见实验总览。'}
              </p>
            </div>
          </div>

          {tableScope === 'main' ? (
            <div className="grid gap-5 xl:grid-cols-5">
            {/* Academic Table */}
            <div className="overflow-x-auto xl:col-span-3">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-y-2 border-slate-900 bg-slate-50/80 font-mono text-[11px] text-slate-700">
                    <th className="px-2.5 py-2">消融配置</th>
                    <th className="px-2 py-2 text-right">PSNR ↑</th>
                    <th className="px-2 py-2 text-right">SSIM ↑</th>
                    <th className="px-2 py-2 text-right">LPIPS ↓</th>
                    <th className="px-2 py-2 text-right">Depth MAE ↓</th>
                    <th className="px-2 py-2 text-right">Edge MAE ↓</th>
                    <th className="px-2 py-2 text-right">耗时</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 font-mono text-[11px] tabular-nums">
                  {scene.rows.map((r) => (
                    <tr
                      key={r.mode}
                      className={r.highlight ? 'bg-teal-50/60 font-semibold text-slate-950' : 'text-slate-700'}
                    >
                      <td className="px-2.5 py-2 font-sans text-xs">{r.label}</td>
                      <td
                        className={`px-2 py-2 text-right ${
                          r.psnr === bestPsnr ? 'font-bold text-teal-800' : ''
                        }`}
                      >
                        {r.psnr.toFixed(3)}
                      </td>
                      <td
                        className={`px-2 py-2 text-right ${
                          r.ssim === bestSsim ? 'font-bold text-teal-800' : ''
                        }`}
                      >
                        {r.ssim.toFixed(4)}
                      </td>
                      <td className="px-2 py-2 text-right">{r.lpips.toFixed(4)}</td>
                      <td
                        className={`px-2 py-2 text-right ${
                          bestDepth !== null && r.depthMae === bestDepth ? 'font-bold text-teal-800' : ''
                        }`}
                      >
                        {r.depthMae !== null ? `${r.depthMae.toFixed(4)}m` : '—'}
                      </td>
                      <td className="px-2 py-2 text-right">
                        {r.edgeMae !== null ? `${r.edgeMae.toFixed(4)}m` : '—'}
                      </td>
                      <td className="px-2 py-2 text-right text-slate-500">{r.seconds.toFixed(1)}s</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Scene Bar Chart */}
            <div className="flex flex-col justify-between xl:col-span-2">
              <div className="h-[250px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={chartRows} layout="vertical" margin={{ top: 4, right: 16, left: 6, bottom: 4 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" horizontal={false} />
                    <XAxis type="number" domain={['dataMin - 1', 'dataMax + 0.5']} tick={{ fontSize: 10 }} />
                    <YAxis type="category" dataKey="name" width={118} interval={0} tick={{ fontSize: 10 }} />
                    <Tooltip />
                    <Bar dataKey="PSNR" name="PSNR (dB) ↑" fill="#0f766e" radius={[0, 3, 3, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
              <div className="mt-2 rounded-lg border border-slate-200 bg-slate-50 p-2.5 text-[11px] leading-relaxed text-slate-700">
                <span className="mr-1.5 inline-flex items-center gap-1 font-semibold text-teal-800">
                  <ShieldCheck className="h-3.5 w-3.5" />
                  科学归因：
                </span>
                {scene.finding}
              </div>
            </div>
          </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-y-2 border-slate-900 bg-slate-50/80 font-mono text-[11px] text-slate-700">
                    <th className="px-2.5 py-2">场景</th>
                    <th className="px-2.5 py-2">受控单因素变体</th>
                    <th className="px-2 py-2 text-right">PSNR (dB) ↑</th>
                    <th className="px-2 py-2 text-right">SSIM ↑</th>
                    <th className="px-2 py-2 text-right">LPIPS ↓</th>
                    <th className="px-2 py-2 text-right">Depth MAE ↓</th>
                    <th className="px-2 py-2 text-right">Edge MAE ↓</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 font-mono text-[11px] tabular-nums">
                  {[
                    ['sim_corner', 'metric_half (0.10)', '22.784', '0.7818', '0.2372', '0.09133m', '0.19695m', false],
                    ['sim_corner', 'ordinal_half (0.025)', '23.348', '0.7925', '0.2397', '0.10175m', '0.21392m', false],
                    ['sim_corner', 'surface_half (0.01 · 推荐定版)', '23.658', '0.8103', '0.2157', '0.06199m', '0.17164m', true],
                    ['sim_corner', 'surface_anneal (65% 后衰减)', '23.662', '0.8020', '0.2247', '0.06802m', '0.16670m', false],
                    ['sim_corner', '2A_ratio_weight', '23.924', '0.7923', '0.2215', '0.06984m', '0.16777m', false],
                    ['sim_corner', '2B_ratio_noweight', '23.220', '0.7851', '0.2491', '0.09815m', '0.20427m', false],
                    ['sim_corner', '2C_no_B2 (eta=0)', '23.399', '0.7993', '0.2379', '0.08362m', '0.18945m', false],
                    ['sim_r7', 'surface_half (0.01 · 推荐定版)', '25.511', '0.8649', '0.1471', '0.00826m', '0.04102m', true],
                    ['sim_r7', '2A_ratio_weight', '24.910', '0.8404', '0.1613', '0.00791m', '0.04274m', false],
                    ['sim_r7', '2C_no_B2 (eta=0)', '24.983', '0.8429', '0.1601', '0.00792m', '0.04237m', false],
                    ['coffee_room', 'surface_half (0.01)', '17.613', '0.6779', '0.3700', '0.18501m', '0.33493m', false],
                    ['coffee_room', 'surface_anneal (65% 后衰减)', '17.626', '0.6760', '0.3647', '0.16889m', '0.32985m', false],
                    ['coffee_room', '2C_no_B2 (eta=0)', '17.648', '0.6768', '0.3642', '0.16369m', '0.32639m', false],
                    ['selfcap_28', 'surface_half (0.01)', '20.730', '0.8439', '0.2954', '—', '—', false],
                    ['selfcap_28', '2A_ratio_weight (Rej 32.2%)', '20.609', '0.8406', '0.3002', '—', '—', false],
                    ['selfcap_28', '2B_ratio_noweight (反证暴跌)', '19.067', '0.8302', '0.3175', '—', '—', false],
                    ['selfcap_28', '2C_no_B2 (eta=0)', '20.413', '0.8457', '0.2949', '—', '—', false],
                  ].map(([sc, variant, psnr, ssim, lpips, dmae, emae, hi], idx) => (
                    <tr
                      key={`${sc}-${idx}`}
                      className={hi ? 'bg-teal-50/60 font-semibold text-slate-950' : 'text-slate-700'}
                    >
                      <td className="px-2.5 py-1.5 text-slate-500">{String(sc)}</td>
                      <td className="px-2.5 py-1.5 font-sans text-xs">{String(variant)}</td>
                      <td className="px-2 py-1.5 text-right">{String(psnr)}</td>
                      <td className="px-2 py-1.5 text-right">{String(ssim)}</td>
                      <td className="px-2 py-1.5 text-right">{String(lpips)}</td>
                      <td className="px-2 py-1.5 text-right">{String(dmae)}</td>
                      <td className="px-2 py-1.5 text-right">{String(emae)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {/* Real Visual Evidence Gallery */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-950">
            <Eye className="h-3.5 w-3.5 text-teal-700" />
            定性图版
          </h3>
          <div className="flex flex-wrap rounded-lg border border-slate-200 bg-slate-100/80 p-0.5 text-xs font-medium">
            {(
              [
                ['synthesis', '消融总览'],
                ['tier2', 'T4 候选对照'],
                ['tristate', '三态门控'],
                ['montage', '留出渲染'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setVisualTab(key)}
                aria-pressed={visualTab === key}
                className={`rounded-md px-3 py-1 transition ${
                  visualTab === key
                    ? 'bg-white text-slate-950 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4">
          {visualTab === 'tier2' && (
            <figure className="space-y-2.5">
              <div className="text-xs font-semibold text-slate-900">{VISUAL_EVIDENCE.tier2.title}</div>
              <img
                src={VISUAL_EVIDENCE.tier2.src}
                alt={VISUAL_EVIDENCE.tier2.title}
                className="w-full rounded-lg border border-slate-200 object-contain"
                loading="lazy"
              />
              <figcaption className="text-xs leading-relaxed text-slate-700">{VISUAL_EVIDENCE.tier2.caption}</figcaption>
            </figure>
          )}

          {visualTab === 'synthesis' && (
            <figure className="space-y-2.5">
              <div className="text-xs font-semibold text-slate-900">{VISUAL_EVIDENCE.synthesis.title}</div>
              <img
                src={VISUAL_EVIDENCE.synthesis.src}
                alt={VISUAL_EVIDENCE.synthesis.title}
                className="w-full rounded-lg border border-slate-200 object-contain"
                loading="lazy"
              />
              <figcaption className="text-xs leading-relaxed text-slate-700">{VISUAL_EVIDENCE.synthesis.caption}</figcaption>
            </figure>
          )}

          {visualTab === 'tristate' && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap gap-1.5 text-xs">
                  {VISUAL_EVIDENCE.tristate.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setSubTriId(item.id)}
                      aria-pressed={subTriId === item.id}
                      className={`rounded-md border px-2.5 py-1 transition ${
                        subTriId === item.id
                          ? 'border-teal-700 bg-teal-50 font-semibold text-teal-900'
                          : 'border-slate-200 text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-700">
                  <span className="inline-flex items-center gap-1">
                    <span className="h-2 w-2 rounded-full bg-emerald-500" /> 证实 · 度量
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <span className="h-2 w-2 rounded-full bg-amber-400" /> 未确认 · 序数
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <span className="h-2 w-2 rounded-full bg-rose-500" /> 拒绝 · 排除
                  </span>
                </div>
              </div>
              <figure className="space-y-2">
                <img
                  src={activeTri.src}
                  alt={activeTri.label}
                  className="w-full rounded-lg border border-slate-200 object-contain"
                  loading="lazy"
                />
                <figcaption className="text-xs leading-relaxed text-slate-700">{activeTri.caption}</figcaption>
              </figure>
            </div>
          )}

          {visualTab === 'montage' && (
            <div className="space-y-3">
              <div className="flex flex-wrap gap-1.5 text-xs">
                {VISUAL_EVIDENCE.montage.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setSubMonId(item.id as 'sim_r7' | 'selfcap28')}
                    aria-pressed={subMonId === item.id}
                    className={`rounded-md border px-2.5 py-1 transition ${
                      subMonId === item.id
                        ? 'border-teal-700 bg-teal-50 font-semibold text-teal-900'
                        : 'border-slate-200 text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
              <figure className="space-y-2">
                <img
                  src={activeMon.src}
                  alt={activeMon.label}
                  className="w-full rounded-lg border border-slate-200 object-contain"
                  loading="lazy"
                />
                <figcaption className="text-xs leading-relaxed text-slate-700">{activeMon.caption}</figcaption>
              </figure>
            </div>
          )}
        </div>
      </div>
    </section>
  )
}
