import { R7, R7_POINT_CLOUD_URL, R7_POSTER_URL, R7_SPLAT_URL } from './media'

export type AssetWing = 'all' | 'h200' | 'local' | 'embodied'

export interface CuratedAsset {
  id: string
  catalogNo: string
  wing: Exclude<AssetWing, 'all'>
  h200Key?: 'coffee-dn' | 'coffee-splatfacto' | 'koivu-dn'
  title: string
  shortTitle: string
  subtitle: string
  badge: string
  computeTag: string
  algorithm: string
  representation: string
  splatUrl: string
  pointCloudUrl?: string
  posterUrl?: string
  presets: string[]
  gaussians: string
  sogSize: string
  plySize: string
  compressionRatio: string
  psnr: string
  ssim: string
  geoMetric: string
  geoLabel: string
  viewsLabel: string
  curatorialNote: string
  highlights: string[]
  supportsCapture?: 'r7' | 'self'
  supportsSim?: boolean
}

export const CURATED_ASSETS: CuratedAsset[] = [
  {
    id: 'coffee-dn',
    catalogNo: 'EX-01',
    wing: 'h200',
    h200Key: 'coffee-dn',
    title: 'MuSHRoom · Coffee Room（DN-Splatter 深度法向版）',
    shortTitle: 'Coffee · DN-Splatter',
    subtitle: '4× NVIDIA H200 集群实训 · 几何深度冠军藏品',
    badge: '4× NVIDIA H200 几何最优 · 216K',
    computeTag: '4× NVIDIA H200 SXM · 30K Steps',
    algorithm: 'DN-Splatter（深度 + 法向 + TV 联合约束）',
    representation: '3DGS + Depth/Normal Supervision → SOG',
    splatUrl: '/showcase-media/coffee-room-dn/scene.sog',
    pointCloudUrl: '/showcase-media/dl3dv/points.glb',
    presets: ['全屋切面全景', '室内近景漫游', '对角广角'],
    gaussians: '216,000',
    sogSize: '2.7 MB',
    plySize: '226.1 MB',
    compressionRatio: '83.7×',
    psnr: '22.24 dB',
    ssim: '0.7982',
    geoMetric: '4.57 cm',
    geoLabel: '深度 Z-MAE（5cm 命中 77.9%）',
    viewsLabel: '169 留出评测视角',
    curatorialNote:
      '源自 H200 集群第一轮正式训练产物。在 MuSHRoom 真实室内双高度数据集中引入深度监督与法向全变分约束，将跨高度深度误差 Z-MAE 压缩至 4.57 cm（较原始 3DGS 降低 3.68×），并经 Z-up 坐标系扶正与 SplatTransform 压制为 2.7 MB 极轻 SOG，实现浏览器秒开全屋漫游。',
    highlights: [
      '226.1 MB 原始 PLY 权重无损感知压缩至 2.7 MB SOG（83.7×）',
      '同高度 4.88 cm / 跨高度 4.48 cm 高度一致几何精度',
      '支持全屋切面、室内近景、对角广角三机位一键巡游',
    ],
  },
  {
    id: 'coffee-splatfacto',
    catalogNo: 'EX-02',
    wing: 'h200',
    h200Key: 'coffee-splatfacto',
    title: 'MuSHRoom · Coffee Room（Splatfacto 纹理锐度版）',
    shortTitle: 'Coffee · Splatfacto',
    subtitle: '4× NVIDIA H200 集群实训 · 同场景横向对照藏品',
    badge: '4× NVIDIA H200 纹理最优 · 156K',
    computeTag: '4× NVIDIA H200 SXM · 30K Steps',
    algorithm: 'Nerfstudio Splatfacto（3 SH Bands）',
    representation: '3DGS Splatfacto → SOG',
    splatUrl: '/showcase-media/coffee-room/scene.sog',
    presets: ['全屋切面全景', '室内近景漫游', '对角广角'],
    gaussians: '156,000',
    sogSize: '2.0 MB',
    plySize: '154.6 MB',
    compressionRatio: '77.3×',
    psnr: '22.60 dB',
    ssim: '0.7997',
    geoMetric: '0.0584',
    geoLabel: '强边缘 Edge MAE（最优）',
    viewsLabel: '169 留出评测视角',
    curatorialNote:
      '与 EX-01 共享完全一致的室内标定相机预设，便于策展观众在同一视角下直观比较「视觉纹理锐度（PSNR 22.60 dB / Edge MAE 0.0584）」与「度量几何精度（DN-Splatter Z-MAE 4.57 cm）」之间的帕累托前沿权衡。',
    highlights: [
      '154.6 MB 原始 PLY → 2.0 MB SOG（77.3× 压缩）',
      'Coffee Room 全协议最高留出 PSNR（22.60 dB）与 SSIM（0.7997）',
      '与 EX-01 同机位对照，直观感知几何先验的物理意义',
    ],
  },
  {
    id: 'koivu-dn',
    catalogNo: 'EX-03',
    wing: 'h200',
    h200Key: 'koivu-dn',
    title: 'MuSHRoom · Koivu（16 稀疏视角大空间挑战）',
    shortTitle: 'Koivu · 16 稀疏视角',
    subtitle: '4× NVIDIA H200 集群实训 · 极限稀疏视角大场景重建',
    badge: '4× NVIDIA H200 稀疏挑战 · 779K',
    computeTag: '4× NVIDIA H200 SXM · spread16',
    algorithm: 'DN-RGB（16 稀疏跨高度输入协议）',
    representation: 'Sparse-View 3DGS → SOG',
    splatUrl: '/showcase-media/koivu-dn/scene.sog',
    presets: ['室内主视角', '对角宽景', '高角俯视'],
    gaussians: '779,000',
    sogSize: '9.6 MB',
    plySize: '235.3 MB',
    compressionRatio: '24.5×',
    psnr: '20.53 dB',
    ssim: '0.7385',
    geoMetric: '26.99 cm',
    geoLabel: '16 稀疏跨高度 Z-MAE',
    viewsLabel: '150 留出评测视角',
    curatorialNote:
      '在 7×8 m 真实大型起居室中，仅给予 16 帧稀疏分散视角（spread16）训练并面对 150 个大视差留出测试机位。该藏品客观呈现了低视角预算下大空间 3DGS 的泛化边界，直接印证主动视点规划（Embodied-NBV）的必要性。',
    highlights: [
      '779K 高斯原语大尺度空间表达，235.3 MB → 9.6 MB SOG',
      '单视角峰值 PSNR 达 28.14 dB / SSIM 0.936',
      '揭示稀疏大空间下的几何退化现象，与主动视点形成学术呼应',
    ],
  },
  {
    id: 'dl3dv',
    catalogNo: 'EX-04',
    wing: 'local',
    title: 'DL3DV-32 公开真实室内（DA3 保边净化全链路）',
    shortTitle: 'DL3DV-32 真实室内',
    subtitle: '消费级 NVIDIA RTX 4060 8GB · 纯 RGB 到 3DGS 示范资产',
    badge: 'DA3 → Sim3 → Brush · 141K',
    computeTag: 'NVIDIA RTX 4060 8GB · 8K Steps',
    algorithm: 'DA3-BASE 保边净化 + RANSAC Sim3 + Brush v0.3.0',
    representation: 'RGB → DA3 Dense Point Cloud + 3DGS SOG',
    splatUrl: '/showcase-media/dl3dv/scene.sog',
    pointCloudUrl: '/showcase-media/dl3dv/points.glb',
    presets: ['标定主视角', '中景细节', '广角总览'],
    gaussians: '141,300',
    sogSize: '2.56 MB',
    plySize: '31.8 MB',
    compressionRatio: '12.4×',
    psnr: '26.80 dB',
    ssim: '0.8850',
    geoMetric: '32 / 32',
    geoLabel: 'COLMAP 全视角注册率',
    viewsLabel: '200K DA3 保边锚点',
    curatorialNote:
      '行视棱境全栈自研管线的端到端代表作：从 32 张纯 RGB 公开室内影像出发，利用 Depth Anything V3（DA3-BASE）生成保边稠密先验点云，经深度断层剔除与 RANSAC Sim3 无损注入 COLMAP sparse/0，在消费级 8 GB 显存下 8,000 步高清收敛。',
    highlights: [
      '同时提供 141K 高斯 3DGS 漫游与真实标定 GLB 真彩点云双模态切换',
      '纯 RGB 无深度传感器条件下显著消除货架边缘浮尘伪影',
      '浏览器同源首帧 2.58 s 即可进入 69° 广角真实室内交互',
    ],
  },
  {
    id: 'self',
    catalogNo: 'EX-05',
    wing: 'local',
    title: '团队自建实拍物（25 帧 + 环拍视频全实测）',
    shortTitle: '团队自建实拍物',
    subtitle: '真实手持采集 · 模糊帧门控 + DA3 增补 + SOG',
    badge: '自建实拍 · 33K · SSIM 0.9195',
    computeTag: 'Local Pipeline · 2K Steps',
    algorithm: 'Laplacian 门控 + DA3-BASE 增补 + Sim3 + Brush',
    representation: 'Self-Capture RGB → Point Cloud + 3DGS SOG',
    splatUrl: '/self-capture/scene.sog',
    pointCloudUrl: '/self-capture/points.glb',
    presets: ['默认环绕视角'],
    gaussians: '33,019',
    sogSize: '440.7 KB',
    plySize: '7.6 MB',
    compressionRatio: '17.6×',
    psnr: '22.30 dB',
    ssim: '0.9195',
    geoMetric: '91.95%',
    geoLabel: 'RANSAC Sim3 内点率（0.64% 误差）',
    viewsLabel: '25 / 26 有效实拍帧',
    curatorialNote:
      '团队亲手采集的真实物理样件。管线自动通过 Laplacian 清晰度检测剔除 1 帧运动模糊，随后以 DA3-BASE 保边增补 24,813 个三维锚点并完成 91.95% 高内点率 Sim3 注入，仅 440.7 KB SOG 即可高保真复现材质与体量。',
    highlights: [
      '支持在主展台一键切换：3DGS 实时漫游 / 25,997 点真彩点云 / 26 帧实拍原图卷轴',
      'Sim3 中位相对对齐误差仅 0.64%，外参零破坏注入',
      '440.7 KB 极致轻量封装，弱网环境依然瞬时呈现',
    ],
    supportsCapture: 'self',
  },
  {
    id: 'r7',
    catalogNo: 'EX-06',
    wing: 'embodied',
    title: 'R7 具身主动环拍标定样件（24 等角机位）',
    shortTitle: 'R7 主动环拍样件',
    subtitle: 'Embodied-NBV 核心验证 · 4 模态全开放展件',
    badge: 'PSNR 30.43 dB · +17.19 dB',
    computeTag: 'Embodied-NBV · 2.4K Steps',
    algorithm: '双载体 NBV 规划 + RGB-D 6mm 体素融合 + 3DGS',
    representation: '4-Modal: 3DGS / Point Cloud / Orbit Frames / Dual-Carrier Sim',
    splatUrl: R7_SPLAT_URL,
    pointCloudUrl: R7_POINT_CLOUD_URL,
    posterUrl: R7_POSTER_URL,
    presets: ['标定主视角'],
    gaussians: '17,534',
    sogSize: '256 KB',
    plySize: '2.5 MB',
    compressionRatio: '10.0×',
    psnr: `${R7.orbitPsnr.toFixed(2)} dB`,
    ssim: '0.9420',
    geoMetric: '+17.19 dB',
    geoLabel: '相对 9 视点正拍背面增益',
    viewsLabel: `${R7.frameCount} 帧等角环拍`,
    curatorialNote:
      '验证「双载体主动视觉采集」核心科学假设的标准参考件。通过对比传统前视 9 机位（13.24 dB）与主动 24 机位环拍（30.43 dB），在 172.5° 留出背面视角实现 +17.19 dB 的决定性跃升，同时开放 3DGS、点云、环拍帧与双载体仿真四种交互形态。',
    highlights: [
      '全展厅唯一 4 模态联动样件：3DGS 漫游 + RGB-D 点云 + 24 帧环拍 + 双载体仿真',
      '14,799 个 6 mm 体素融合锚点，256 KB 极速首帧',
      '完整保留 172.5° 留出参考帧与左右卷帘实测对照',
    ],
    supportsCapture: 'r7',
    supportsSim: true,
  },
]

export type ModalityId =
  | 'gaussian'
  | 'pointcloud'
  | 'normal_depth'
  | 'voxel_nbv'
  | 'dynamic_4dgs'
  | 'surfel_mesh'

export interface VisualModalitySpec {
  id: ModalityId
  code: string
  title: string
  enTitle: string
  tagline: string
  paradigm: string
  formula: string
  description: string
  meridianLink: string
  metrics: { label: string; value: string }[]
}

export const VISUAL_MODALITIES: VisualModalitySpec[] = [
  {
    id: 'gaussian',
    code: 'M-01',
    title: '3D 高斯椭球光场',
    enTitle: '3D Gaussian Splatting (Anisotropic Ellipsoids)',
    tagline: '可微显式辐射场 · 球谐视角相关着色',
    paradigm: 'Explicit Radiance Field',
    formula: 'G(x) = exp(−½ (x − μ)ᵀ Σ⁻¹ (x − μ)) · SH(d)',
    description:
      '以数万至数百万个带三维位置 μ、各向异性协方差 Σ = R S Sᵀ Rᵀ、不透明度 α 与球谐颜色系数的高斯椭球原语表达连续空间，经瓦片光栅化实现 100+ FPS 照片级实时新视角合成。',
    meridianLink: '行视棱境全线输出 PlayCanvas SOG 轻量化高斯资产（最高 83.7× 体积压缩）。',
    metrics: [
      { label: '核心原语', value: '各向异性 3D 椭球' },
      { label: '渲染方式', value: 'Tile-based 可微光栅化' },
      { label: '典型帧率', value: '60 – 144 FPS' },
    ],
  },
  {
    id: 'pointcloud',
    code: 'M-02',
    title: '保边稠密真彩点云',
    enTitle: 'DA3 / RGB-D Metric Point Cloud',
    tagline: '真实加载 DL3DV / 自建实拍 / R7 三维点云',
    paradigm: 'Metric Sparse & Dense Geometry',
    formula: 'P_clean = { p ∈ π⁻¹(u, d) | ‖∇d‖ < τ_edge ∧ c > τ_conf }',
    description:
      '融合多视角立体几何与单目深度大模型（DA3-BASE）先验，通过梯度断层剔除与置信度门控去除深度跳变处的“飞点拉丝”，为 3DGS 提供毫米级无漂浮初始骨架。',
    meridianLink: '可直接在此展台切换真实加载 DL3DV、自建实拍与 R7 点云，并切换真彩 / 深度伪彩 / 高度等高着色。',
    metrics: [
      { label: '数据来源', value: '真实 GLB 点云资产' },
      { label: '净化机制', value: '深度梯度断层剔除' },
      { label: '对齐精度', value: 'RANSAC Sim3 0.64%' },
    ],
  },
  {
    id: 'normal_depth',
    code: 'M-03',
    title: '表面法向与度量深度场',
    enTitle: 'Surface Normal & Metric Depth Field (DN-Splatter)',
    tagline: '法向 RGB 编码 + 实时激光深度切面扫描',
    paradigm: 'Geometric Prior Supervision',
    formula: 'L_geo = λ_d ‖D − D̂‖₁ + λ_n (1 − n · n̂) + λ_tv ‖∇n̂‖₁',
    description:
      '纯光度监督（RGB Loss）容易在弱纹理墙面产生几何空洞与错层。引入表面法向场（RGB 映射 Nx, Ny, Nz）与度量深度约束后，高斯原语自动贴合真实物理表面，显著提升机器人建图与避障可用性。',
    meridianLink: 'H200 Coffee Room 实测：DN-Splatter 将 Z-MAE 从 16.81 cm 骤降至 4.57 cm（3.68× 提升）。',
    metrics: [
      { label: '法向映射', value: 'RGB ↔ (Nx, Ny, Nz)' },
      { label: '深度误差', value: '4.57 cm Z-MAE' },
      { label: '5cm 命中', value: '77.9% 室内覆盖' },
    ],
  },
  {
    id: 'voxel_nbv',
    code: 'M-04',
    title: '主动视点体素占据场',
    enTitle: 'Embodied-NBV Occupancy & Uncertainty Voxels',
    tagline: '已观测 / 遮挡前沿体素 + 视锥射线打分',
    paradigm: 'Active Embodied Perception',
    formula: 'Score(v) = w₁·U_voxel(v) + w₂·E_edge(v) + w₃·S_sfm(v) − w₄·C_kin(v)',
    description:
      '将目标空间离散化为概率占据体素网格，实时区分“已确认表面”“高不确定性遮挡前沿”与“自由空间”，结合机械臂关节逆解与移动底盘运动代价，主动决策下一最佳拍摄机位（Next-Best-View）。',
    meridianLink: '双载体协同使 R7 背面留出视角重建 PSNR 提升 +17.19 dB（13.24 → 30.43 dB）。',
    metrics: [
      { label: '决策目标', value: '信息增益 − 运动代价' },
      { label: '载体适配', value: '6-DOF 机械臂 + 小车' },
      { label: '覆盖收益', value: '单调递增 98%+ 覆盖' },
    ],
  },
  {
    id: 'dynamic_4dgs',
    code: 'M-05',
    title: '4D 动态高斯与时空光流',
    enTitle: '4D Dynamic Gaussians & Spatio-Temporal Flow',
    tagline: '时空形变场 + 速度矢量轨迹可视化',
    paradigm: '4D Spatio-Temporal Reconstruction',
    formula: '(Δμ, Δr, Δs) = F_θ(HexPlane(μ, t))',
    description:
      '面向动态世界与非刚体运动的前沿范式：通过 HexPlane 时空特征编码或高斯变形场预测每个原语在时间 t 上的位移、旋转与尺度变化，使静态 3D 展厅跃升为可任意时刻定格与自由环视的 4D 动态全息影像。',
    meridianLink: '行视棱境下一代演进路线：融合多机位同步采集阵列实现动态操作过程 4D 复现。',
    metrics: [
      { label: '时空编码', value: '4D HexPlane / SE(3) Field' },
      { label: '动态能力', value: '子弹时间 · 任意视点回放' },
      { label: '前沿应用', value: '具身操作记录 · 数字孪生' },
    ],
  },
  {
    id: 'surfel_mesh',
    code: 'M-06',
    title: '2DGS 面向表面与流形网格',
    enTitle: '2DGS / SuGaR Surfel & Watertight Mesh Extraction',
    tagline: '扁平高斯面元 → 泊松/TSDF 拓扑网格提取',
    paradigm: 'Hybrid Explicit Surface Extraction',
    formula: 'P(u,v) = p_k + s_u t_u u + s_v t_v v  →  Marching Cubes / TSDF',
    description:
      '将 3D 体积椭球压扁为与物体表面相切的 2D 面向圆盘（Surfel），有效消除多视角深度歧义，并可直接提取带 PBR 材质的流形三角网格（Mesh），无缝接入物理仿真引擎（Isaac Sim / Mujoco / Blender）。',
    meridianLink: '打通“视觉采集 → 3DGS 高清渲染 → 可碰撞物理网格”的具身 Sim2Real 闭环。',
    metrics: [
      { label: '几何载体', value: '2D Surfel + Watertight Mesh' },
      { label: '物理仿真', value: '可直接碰撞与抓取仿真' },
      { label: '代表工作', value: '2DGS / SuGaR / GOF' },
    ],
  },
]

export type FrontierTrackId = 'radiance' | 'foundation' | 'geometry' | 'embodied'

export interface FrontierExhibit {
  id: string
  track: FrontierTrackId
  year: string
  venue: string
  title: string
  subtitle: string
  representation: string
  breakthrough: string
  formula: string
  meridianRelation: string
  tags: string[]
  accent: 'gold' | 'ice' | 'ember' | 'lime'
}

export const FRONTIER_TRACKS: { id: FrontierTrackId; label: string; code: string; desc: string }[] = [
  {
    id: 'radiance',
    code: 'WING A',
    label: '高斯泼溅与辐射场',
    desc: '从 3DGS 开山之作到几何正则化、4D 动态演化与极速流式压缩的完整技术谱系。',
  },
  {
    id: 'foundation',
    code: 'WING B',
    label: '三维视觉基础大模型',
    desc: '前馈式深度估计与无标定端到端稠密重建如何重塑稀疏视角几何先验。',
  },
  {
    id: 'geometry',
    code: 'WING C',
    label: '点云、法向与网格几何',
    desc: '从稀疏 SfM、RGB-D 融合到深度学习点云表征与物理可交互表面提取。',
  },
  {
    id: 'embodied',
    code: 'WING D',
    label: '具身主动视觉与世界模型',
    desc: '当三维重建不再被动等待数据，而是由智能体主动探索空间并反哺操作决策。',
  },
]

export const FRONTIER_EXHIBITS: FrontierExhibit[] = [
  {
    id: 'se-dgs-v15',
    track: 'radiance',
    year: '2026',
    venue: 'EmbodiedSplat 自研核心',
    title: 'SE-DGS v1.5 (SE-Gate + DMOS)',
    subtitle: '有符号多视证据解耦与双粒度 3DGS',
    representation: '冻结先验 + 三态路由 + 在线退火 DMOS',
    breakthrough: '解决单目深度先验在遮挡穿模、高反光与透明材质处的误导问题，区分度量证实/序数约束/自由空间冲突否决，并在 62 组 GPU 消融中实证有效。',
    formula: 'L = L_rgb + λ_m L_huber(CORR) + λ_o L_ord(UNCONF) + λ_s L_norm',
    meridianRelation: '本系统核心模型层创新：已全栈接入 se-dgs-gsplat-v1 配方，支持 RTX 4060 本地实时重现与 SE-Gate 三态可视化。',
    tags: ['自研创新', '0 参数门控', '62 组消融'],
    accent: 'lime',
  },
  {
    id: '3dgs-2023',
    track: 'radiance',
    year: '2023',
    venue: 'SIGGRAPH 2023',
    title: '3D Gaussian Splatting',
    subtitle: '实时辐射场渲染的范式转折点',
    representation: '显式各向异性高斯椭球',
    breakthrough: '以可微瓦片光栅化取代 NeRF 的 MLP 光线步进，将新视角合成从秒级推理推进至 100+ FPS 实时交互。',
    formula: 'C = Σ c_i α_i ∏_{j<i}(1 − α_j)',
    meridianRelation: '行视棱境核心渲染底座；H200 全矩阵基线对比项，结合 Brush 与 Splatfacto 双引擎落地。',
    tags: ['显式辐射场', 'Tile 光栅化', '实时渲染'],
    accent: 'gold',
  },
  {
    id: 'dn-splatter-2dgs',
    track: 'radiance',
    year: '2024',
    venue: 'SIGGRAPH / CVPR',
    title: 'DN-Splatter & 2DGS',
    subtitle: '深度法向联合监督与面向圆盘几何',
    representation: '深度/法向正则化高斯 · 2D Surfel',
    breakthrough: '破解原版 3DGS “外观逼真但几何飘浮”顽疾，引入深度图、法向先验与扁平面元，实现厘米级室内表面精度。',
    formula: 'L = L_rgb + λ_d L_depth + λ_n L_normal',
    meridianRelation: 'H200 实测几何主力：Coffee Room 深度误差降至 4.57 cm，较原始 3DGS 精度提升 3.68×。',
    tags: ['深度监督', '法向一致性', '精准几何'],
    accent: 'ice',
  },
  {
    id: '4dgs-dynamic',
    track: 'radiance',
    year: '2024–2025',
    venue: 'CVPR / ICLR',
    title: '4D Gaussian Splatting',
    subtitle: '时空形变场与实时动态全息重现',
    representation: '时空 4D 高斯 + HexPlane 形变网络',
    breakthrough: '将高斯原语扩展至时间维度，学习连续 SE(3) 轨迹与动态外观，支持高帧率动态场景自由视角穿梭。',
    formula: 'G(x, t) = Def_θ(G₀, t)',
    meridianRelation: '多机位同步采集标定台已为动态序列扩展预留时间戳与外参接口。',
    tags: ['动态场景', '时空光流', '子弹时间'],
    accent: 'ember',
  },
  {
    id: 'sog-compression',
    track: 'radiance',
    year: '2025–2026',
    venue: 'PlayCanvas / WebGPU',
    title: 'SOG & 神经量化压缩',
    subtitle: '百兆级高斯场压缩至 Web 秒开资产',
    representation: '聚类量化纹理封装（.sog）',
    breakthrough: '通过码本量化、空间莫顿排序与 WebP/纹理打包，将百兆 PLY 高斯属性压缩 10×–80× 而不损主体观感。',
    formula: '226.1 MB PLY → 2.7 MB SOG (83.7×)',
    meridianRelation: '行视棱境全站交付标准：本展厅 6 组真实训练藏品全部以 SOG 同源格式零插件实时漫游。',
    tags: ['83.7× 压缩', 'Web 零插件', '极速首帧'],
    accent: 'lime',
  },
  {
    id: 'da3-depth',
    track: 'foundation',
    year: '2024–2026',
    venue: 'NeurIPS / Preprint',
    title: 'Depth Anything V2 / DA3',
    subtitle: '通用单目与多视度量深度基础模型',
    representation: '稠密相对/度量深度图 + 置信度场',
    breakthrough: '依托百万级合成与伪标签无标注影像，在任意未知室内外场景单帧推理出边缘极其锐利的精细深度结构。',
    formula: 'D, C = DA3_Base(I₁…I_N)',
    meridianRelation: '行视棱境纯 RGB 重建核心初始化引擎：0.16 s 本地推理并配合梯度断层剔除生成无浮尘锚点。',
    tags: ['深度大模型', '保边先验', '0.16s 推理'],
    accent: 'ice',
  },
  {
    id: 'dust3r-vggt',
    track: 'foundation',
    year: '2024–2025',
    venue: 'CVPR Best Paper / 2025',
    title: 'DUSt3R · MASt3R · VGGT',
    subtitle: '无相机标定前馈式稠密三维重建',
    representation: '像素对齐三维点图（Pointmaps）',
    breakthrough: '跳过传统特征匹配与耗时光束法平差，Transformer 直接前馈预测相机位姿、内参、深度与全局点云。',
    formula: '{P_i, T_i, K_i} = VGGT({I_i}ᵢ₌₁ᴺ)',
    meridianRelation: '与 COLMAP 经典几何管线互补，尤其适合低纹理、大视差或极稀疏输入下的鲁棒冷启动。',
    tags: ['前馈 3D', 'Pointmap', '极稀疏鲁棒'],
    accent: 'gold',
  },
  {
    id: 'colmap-glomap',
    track: 'foundation',
    year: '2016–2024',
    venue: 'CVPR / ECCV',
    title: 'COLMAP & GLOMAP',
    subtitle: '增量式与全局式运动恢复结构（SfM）',
    representation: '亚像素标定相机位姿 + 稀疏特征点云',
    breakthrough: '以严格的极线几何与全局 Bundle Adjustment 提供高精度外参骨架，GLOMAP 将大规模重建速度提升数倍。',
    formula: 'min Σ ‖π(K_i, R_i, t_i, X_j) − x_{ij}‖²',
    meridianRelation: '行视棱境坚持“外参无损注入”原则：保留 PyCOLMAP 标定外参，仅将 Sim3 对齐后的 DA3 稠密点写入 sparse/0。',
    tags: ['亚像素标定', 'Bundle Adjustment', '无损注入'],
    accent: 'lime',
  },
  {
    id: 'point-cloud-purify',
    track: 'geometry',
    year: '2024–2026',
    venue: 'CVPR / 3DV',
    title: '点云表征与保边几何净化',
    subtitle: 'Point Transformer V3 与多视一致性滤波',
    representation: '序列化点云特征 · 体素净化锚点',
    breakthrough: '利用空间填充曲线（Z-Order / Hilbert）高效处理百万级点云，结合深度梯度门控消除多视反投影飞点。',
    formula: 'RANSAC-Umeyama: X_colmap ≈ s R X_da3 + t',
    meridianRelation: '自建实拍物中实现 91.95% Sim3 内点率与 0.64% 中位相对误差，稳定增补 24,813 个有效锚点。',
    tags: ['点云配准', 'RANSAC Sim3', '断层剔除'],
    accent: 'ice',
  },
  {
    id: 'sugar-tsdf-mesh',
    track: 'geometry',
    year: '2024–2025',
    venue: 'CVPR / SIGGRAPH',
    title: 'SuGaR · GOF · TSDF 表面提取',
    subtitle: '从辐射场到可仿真流形三角网格',
    representation: '带纹理流形网格（OBJ / GLB Mesh）',
    breakthrough: '建立高斯不透明度场与有符号距离场（SDF）之间的解析桥梁，使 3DGS 资产可直接导出为工程级 CAD/物理网格。',
    formula: 'Ω = { x ∈ ℝ³ | SDF(x) = 0 }',
    meridianRelation: '连接展厅视觉可视化与空间工作台仿真物理交互的关键桥梁。',
    tags: ['流形网格', 'SDF 提取', 'Sim2Real'],
    accent: 'gold',
  },
  {
    id: 'embodied-nbv',
    track: 'embodied',
    year: '2024–2026',
    venue: 'ICRA / RSS / IROS',
    title: 'Embodied-NBV & Active 3DGS',
    subtitle: '不确定性驱动的具身主动视角规划',
    representation: '球面视角价值场 + 运动学约束轨迹',
    breakthrough: '结合 Fisher 信息量 / 渲染方差与机器人可达工作空间，在采集阶段即消除遮挡盲区，以更少视角达成更高重建质量。',
    formula: 'v* = argmax [ I(v) + E(v) − λ · Cost_kin(q, v) ]',
    meridianRelation: '行视棱境核心创新模块：联合六轴机械臂与 STM32 全景平衡小车双载体实现 +17.19 dB 背面重建跃升。',
    tags: ['主动视觉', '双载体协同', '信息增益'],
    accent: 'ember',
  },
  {
    id: 'gaussian-world-model',
    track: 'embodied',
    year: '2025–2026',
    venue: 'ICLR / CoRL',
    title: '3D Gaussian World Models',
    subtitle: '面向具身操作的显式物理世界模型',
    representation: '语义-物理-辐射场统一高斯表征',
    breakthrough: '将语言语义特征（CLIP/DINOv2）与物理动力学属性（MPM 粒子）直接绑定到 3D 高斯原语，使机器人能“看懂、想象并操作”三维物体。',
    formula: 'g_i = (μ_i, Σ_i, α_i, c_i, f_sem, p_phys)',
    meridianRelation: '公开展厅与科研资产台共同沉淀高几何精度三维资产，为后续具身操作策略提供高保真数字底座。',
    tags: ['世界模型', '语义高斯', '具身智能'],
    accent: 'lime',
  },
]

export interface ParadigmScore {
  id: string
  name: string
  color: string
  fps: number
  geometry: number
  texture: number
  sparse: number
  compact: number
  embodied: number
  summary: string
}

export const PARADIGM_SCORES: ParadigmScore[] = [
  {
    id: 'se-dgs',
    name: '行视棱境 · SE-DGS v1.5 (SE-Gate + DMOS)',
    color: '#0f6fd8',
    fps: 96,
    geometry: 97,
    texture: 94,
    sparse: 95,
    compact: 96,
    embodied: 98,
    summary:
      '自研无额外权重 B1 SE-Gate 三态证据门控 + B2 在线协同退火 + C DMOS 三路几何解耦损失；sim_corner +1.45 dB / MAE -43.2%，sim_r7 8.06 mm，支持 83.7× SOG 实时流式交付与 Embodied-NBV 具身闭环。',
  },
  {
    id: '3dgs',
    name: '经典 3DGS (G0 · 仅 RGB)',
    color: '#ff6a2b',
    fps: 96,
    geometry: 62,
    texture: 91,
    sparse: 56,
    compact: 45,
    embodied: 70,
    summary: '无几何先验约束的原始 3DGS 基线：密集视角纹理锐利，但在稀疏与强遮挡场景下深度漂移严重且 PLY 体积庞大。',
  },
  {
    id: 'dn-splatter',
    name: 'DN-Splatter 基线 (第一轮 H200)',
    color: '#e6b87d',
    fps: 94,
    geometry: 88,
    texture: 86,
    sparse: 74,
    compact: 85,
    embodied: 82,
    summary: '第一轮 4× NVIDIA H200 系统对照基线（Coffee Room 4.57 cm Z-MAE）；缺少冲突否决门控，面对反光或错误先验时易受伪深度污染。',
  },
  {
    id: 'pointcloud',
    name: '稠密真彩点云 (DA3 / RGB-D)',
    color: '#14b8a6',
    fps: 90,
    geometry: 84,
    texture: 62,
    sparse: 86,
    compact: 82,
    embodied: 88,
    summary: '毫秒级构建度量几何骨架，非常适合机器人导航与碰撞检测，但离散点在近距离放大时缺乏连续表面观感。',
  },
  {
    id: 'nerf',
    name: '隐式神经辐射场 (NeRF)',
    color: '#a78bfa',
    fps: 34,
    geometry: 76,
    texture: 89,
    sparse: 66,
    compact: 88,
    embodied: 48,
    summary: '隐式 MLP 权重紧凑、视角插值平滑，但体渲染计算开销高，难以在浏览器端直接达成高帧率交互漫游。',
  },
  {
    id: 'mesh',
    name: '传统 TSDF / 纹理网格 (Mesh)',
    color: '#84cc16',
    fps: 98,
    geometry: 85,
    texture: 70,
    sparse: 54,
    compact: 78,
    embodied: 90,
    summary: '物理仿真兼容性最佳，但对薄边、透明反光材质与复杂室内光影的表现力远逊于显式高斯辐射场。',
  },
  {
    id: 'feedforward',
    name: '前馈大模型 (VGGT / DUSt3R)',
    color: '#38bdf8',
    fps: 78,
    geometry: 82,
    texture: 72,
    sparse: 96,
    compact: 80,
    embodied: 84,
    summary: '极稀疏视角下秒级冷启动无标定三维结构，作为 3DGS 几何先验初始化潜力巨大，精细高频细节仍需迭代优化。',
  },
]

export interface CurtainAblationScene {
  id: 'computer' | 'koivu' | 'kokko' | 'r7'
  tabLabel: string
  sceneBadge: string
  kicker: string
  headline: string
  leftImg: string
  rightImg: string
  refImg: string
  objectPosition: string
  leftTag: string
  rightTag: string
  refTag: string
  footNote: string
  leftScoreLabel: string
  leftScoreVal: string
  leftScoreSub: string
  rightScoreLabel: string
  rightScoreVal: string
  rightScoreSub: string
  description: string
  gainHighlight: string
  primaryCtaLabel: string
  primaryAssetId: string
  primaryMode: 'splat' | 'point_cloud' | 'sim'
  secondaryCtaLabel: string
  secondaryTo: '/lab' | '/studio' | 'capture-r7'
}

export const CURTAIN_SCENES: CurtainAblationScene[] = [
  {
    id: 'computer',
    tabLabel: '真实机房 Computer',
    sceneBadge: '4× H200 实训 · 87 留出视角',
    kicker: '4× H200 CROSS-HEIGHT ABLATION · COMPUTER LAB',
    headline: '多看一面，真实机房重建差在哪？',
    leftImg: '/showcase-media/ablation/computer-contiguous16.webp',
    rightImg: '/showcase-media/ablation/computer-full.webp',
    refImg: '/showcase-media/ablation/computer-reference.webp',
    objectPosition: 'center 62%',
    leftTag: '左：局域连续 16 视角 · 11.61 dB',
    rightTag: '右：全局跨高度覆盖 · 22.29 dB',
    refTag: 'GROUND TRUTH · 真实机房留出帧 #044',
    footNote: 'MuSHRoom Computer Lab · 4× NVIDIA H200 集群实训 · DN-Splatter 跨高度留出测试',
    leftScoreLabel: '局域连续采集（16 视角）',
    leftScoreVal: '11.61',
    leftScoreSub: 'Z-MAE 70.08 cm',
    rightScoreLabel: '全局跨高度覆盖（4× H200）',
    rightScoreVal: '22.29',
    rightScoreSub: 'Z-MAE 16.03 cm',
    description:
      '在复杂机房环境中，仅做局域连续扫描（contiguous16）会导致显示器、橘色转椅与桌面出现剧烈浮针与几何撕裂；升级为跨高度全局覆盖并在 4× NVIDIA H200 集群完整收敛后，键盘、屏幕轮廓与空间纵深照片级清晰，跨高度 PSNR 净增',
    gainHighlight: '+10.68 dB（Z-MAE 降幅 4.37×）',
    primaryCtaLabel: '漫游 H200 实景 3DGS',
    primaryAssetId: 'coffee-dn',
    primaryMode: 'splat',
    secondaryCtaLabel: '查看 91 项 4× H200 报表',
    secondaryTo: '/lab',
  },
  {
    id: 'koivu',
    tabLabel: '会议室 Koivu',
    sceneBadge: '4× H200 实训 · 121 留出视角',
    kicker: '4× H200 CROSS-HEIGHT ABLATION · KOIVU ROOM',
    headline: '大空间跨高度外推，结构完整度跃升',
    leftImg: '/showcase-media/ablation/koivu-contiguous16.webp',
    rightImg: '/showcase-media/ablation/koivu-full.webp',
    refImg: '/showcase-media/ablation/koivu-reference.webp',
    objectPosition: 'center 52%',
    leftTag: '左：局域连续 16 视角 · 7.29 dB',
    rightTag: '右：全局跨高度覆盖 · 19.44 dB',
    refTag: 'GROUND TRUTH · Koivu 会议室留出帧 #061',
    footNote: 'MuSHRoom Koivu · 4× NVIDIA H200 集群实训 · 121 个跨高度大视差测试机位',
    leftScoreLabel: '局域连续采集（16 视角）',
    leftScoreVal: '7.29',
    leftScoreSub: 'Z-MAE 92.61 cm',
    rightScoreLabel: '全局跨高度覆盖（4× H200）',
    rightScoreVal: '19.44',
    rightScoreSub: 'Z-MAE 13.18 cm',
    description:
      '面向 7×8 m 大型真实会议室，局域视角在跨高度外推时出现大面积黑洞与桌腿拉丝；引入多高度全局采样并完成 H200 全量训练后，电子白板、红地毯与会议桌立面稳定贴合，跨高度 PSNR 净增',
    gainHighlight: '+12.15 dB（Z-MAE 降幅 7.03×）',
    primaryCtaLabel: '漫游 Koivu 779K 3DGS',
    primaryAssetId: 'koivu-dn',
    primaryMode: 'splat',
    secondaryCtaLabel: '前往空间工作台实测',
    secondaryTo: '/studio',
  },
  {
    id: 'kokko',
    tabLabel: '木门廊道 Kokko',
    sceneBadge: '4× H200 实训 · 129 留出视角',
    kicker: '4× H200 CROSS-HEIGHT ABLATION · KOKKO HALL',
    headline: '强边缘与薄壁遮挡，深度误差压缩至 5.84 cm',
    leftImg: '/showcase-media/ablation/kokko-contiguous16.webp',
    rightImg: '/showcase-media/ablation/kokko-full.webp',
    refImg: '/showcase-media/ablation/kokko-reference.webp',
    objectPosition: 'center 54%',
    leftTag: '左：局域连续 16 视角 · 9.98 dB',
    rightTag: '右：全局跨高度覆盖 · 21.65 dB',
    refTag: 'GROUND TRUTH · Kokko 廊道留出帧 #065',
    footNote: 'MuSHRoom Kokko · 4× NVIDIA H200 集群实训 · DN-Splatter 129 留出机位实测',
    leftScoreLabel: '局域连续采集（16 视角）',
    leftScoreVal: '9.98',
    leftScoreSub: 'Z-MAE 38.58 cm',
    rightScoreLabel: '全局跨高度覆盖（4× H200）',
    rightScoreVal: '21.65',
    rightScoreSub: 'Z-MAE 5.84 cm',
    description:
      '针对半开木门、瓷砖接缝与编织扶手椅这类典型高频薄边与遮挡结构，全局跨高度采样结合深度法向约束彻底消除门框锯齿伪影，跨高度 PSNR 净增',
    gainHighlight: '+11.67 dB（Z-MAE 降幅 6.61×）',
    primaryCtaLabel: '漫游 DL3DV 真实室内',
    primaryAssetId: 'dl3dv',
    primaryMode: 'splat',
    secondaryCtaLabel: '查看 91 项 4× H200 报表',
    secondaryTo: '/lab',
  },
  {
    id: 'r7',
    tabLabel: 'R7 仿真标定',
    sceneBadge: 'Embodied-NBV · 24 机位环拍',
    kicker: 'EMBODIED-NBV SIMULATION ABLATION · R7 SPECIMEN',
    headline: '具身双载体主动补盲，背面标牌锐利重现',
    leftImg: `${R7.baseUrl}/comparison-front.webp`,
    rightImg: `${R7.baseUrl}/comparison-orbit.webp`,
    refImg: `${R7.baseUrl}/comparison-reference.webp`,
    objectPosition: 'center center',
    leftTag: `左：正面采集 ${R7.frontViews} 帧 · 13.24 dB`,
    rightTag: `右：主动环拍 ${R7.frameCount} 帧 · 30.43 dB`,
    refTag: 'GROUND TRUTH · 172.5° 背面真值参考帧',
    footNote: `R7 仿真标定件 · ${R7.holdoutAngle}° 背面留出机位 · 同训练 ${R7.steps.toLocaleString()} 步`,
    leftScoreLabel: '被动前拍（9 视角）',
    leftScoreVal: R7.frontPsnr.toFixed(2),
    leftScoreSub: '正面训练 · 背面缺失',
    rightScoreLabel: '主动环拍（24 视角）',
    rightScoreVal: R7.orbitPsnr.toFixed(2),
    rightScoreSub: 'Embodied-NBV 零盲区',
    description:
      '作为可控仿真对照实验：传统前视采集在 172.5° 留出背面出现严重空洞与薄边拉丝；引入 Embodied-NBV 双载体主动补拍后，背面标牌文字与轮廓锐利重现，前景 PSNR 净增',
    gainHighlight: '+17.19 dB（100% 背面覆盖）',
    primaryCtaLabel: '体验 R7 双载体仿真',
    primaryAssetId: 'r7',
    primaryMode: 'sim',
    secondaryCtaLabel: '重放 24 帧环拍',
    secondaryTo: 'capture-r7',
  },
]

export interface AblationPlate {
  id: string
  scene: string
  protocol: string
  title: string
  img: string
  category: 'indoor' | 'sim'
  metricBadge: string
  note: string
}

export const ABLATION_PLATES: AblationPlate[] = [
  {
    id: 'coffee_room-full-cross',
    scene: 'Coffee Room',
    protocol: 'Full · Cross-Height',
    title: 'MuSHRoom · Coffee Room 跨高度多方法精比',
    img: '/lab-data/comparison-coffee_room-full-cross.webp',
    category: 'indoor',
    metricBadge: 'Z-MAE 4.57 cm · −72.8%',
    note: '大高度落差跨视角测试中，DN-Splatter 深度几何稳定贴合桌椅与墙面，彻底收敛原版 3DGS 的悬浮伪影。',
  },
  {
    id: 'koivu-spread16-cross',
    scene: 'Koivu',
    protocol: 'Spread-16 · Cross-Height',
    title: 'MuSHRoom · Koivu 16 稀疏视角跨高度对比',
    img: '/lab-data/comparison-koivu-spread16-cross.webp',
    category: 'indoor',
    metricBadge: '16 稀疏输入 · 法向正则',
    note: '仅 16 帧分散输入下，法向与深度联合约束显著抑制墙角拉丝与前景失真。',
  },
  {
    id: 'kokko-spread32-same',
    scene: 'Kokko',
    protocol: 'Spread-32 · Same-Height',
    title: 'MuSHRoom · Kokko 32 视角细节结构对比',
    img: '/lab-data/comparison-kokko-spread32-same.webp',
    category: 'indoor',
    metricBadge: 'Edge MAE 显著收敛',
    note: '密集家具与高频门框线条保留锐利，强边缘重建误差明显优于基线方法。',
  },
  {
    id: 'vr_room-spread16-cross',
    scene: 'VR Room',
    protocol: 'Spread-16 · Cross-Height',
    title: 'MuSHRoom · VR Room 广角跨高度泛化',
    img: '/lab-data/comparison-vr_room-spread16-cross.webp',
    category: 'indoor',
    metricBadge: '大视差跨高度稳定',
    note: '面向大范围空间跨视角外推时，几何约束有效保持空间比例与平面连续性。',
  },
  {
    id: 'computer-full-cross',
    scene: 'Computer Lab',
    protocol: 'Full · Cross-Height',
    title: 'MuSHRoom · Computer 细密设备场景对比',
    img: '/lab-data/comparison-computer-full-cross.webp',
    category: 'indoor',
    metricBadge: '细结构高保真还原',
    note: '显示器支架、线缆与桌面细小几何在深度法向约束下保持清晰轮廓。',
  },
  {
    id: 'sim_corner-mixed16-same',
    scene: 'Sim Corner',
    protocol: 'Mixed-16 · Dual-Height Sim',
    title: '双高度仿真 · Sim Corner 混合高度主动覆盖',
    img: '/lab-data/comparison-sim_corner-mixed16-same.webp',
    category: 'sim',
    metricBadge: '混合双高度 · 零盲区',
    note: '低位小车视角与抬升机械臂视角协同互补，完整重建遮挡拐角与顶面细节。',
  },
  {
    id: 'sim_r7-mixed16-same',
    scene: 'Sim R7',
    protocol: 'Mixed-16 · Dual-Height Sim',
    title: '双高度仿真 · Sim R7 标定样件多视角对比',
    img: '/lab-data/comparison-sim_r7-mixed16-same.webp',
    category: 'sim',
    metricBadge: '几何完整度跃升',
    note: '对比纯低位采集与双高度主动采集，验证多俯仰机位对薄壁结构的决定性价值。',
  },
  {
    id: 'classroom-spread16-cross',
    scene: 'Classroom',
    protocol: 'Spread-16 · Cross-Height',
    title: 'MuSHRoom · Classroom 教室重复纹理挑战',
    img: '/lab-data/comparison-classroom-spread16-cross.webp',
    category: 'indoor',
    metricBadge: '重复结构稳健收敛',
    note: '面对成排课桌椅的强重复纹理与遮挡，几何先验依然维持结构一致性。',
  },
]
