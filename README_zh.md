<div align="center">

<img src="docs/assets/hero-banner-zh.svg" alt="行视棱境 (EmbodiedSplat) — 面向具身智能体的主动视角规划与有符号证据三维高斯重构系统" width="100%" />

<br />
<br />

<p>
  <strong>🌐 语言切换 (Language):</strong>&nbsp;
  <a href="README.md">English</a>
  &nbsp;·&nbsp;
  <a href="README_zh.md"><strong>简体中文</strong></a>
</p>

[![技术论文](https://img.shields.io/badge/技术报告-13页_arXiv_PDF-b91c1c?style=flat-square&logo=adobeacrobatreader&logoColor=white)](docs/research/embodiedsplat-preprint/main.pdf)
[![核心模型](https://img.shields.io/badge/核心模型-SE--DGS_v1.5_(零参数路由)-1d4ed8?style=flat-square)](docs/SE-DGS_对外演示与模型参数总览.md)
[![实验规模](https://img.shields.io/badge/消融矩阵-74组_SE--DGS_%2B_91组_H200-b45309?style=flat-square)](docs/experiments/se-dgs-pro6000-ablation.md)
[![双载体](https://img.shields.io/badge/具身载体-6轴机械臂_%7C_STM32平衡小车-7c3aed?style=flat-square)](docs/research/spatial-vision-research.md)
[![技术栈](https://img.shields.io/badge/工程技术栈-Python_3.12_%C2%B7_FastAPI_%C2%B7_React_19_%C2%B7_Three.js-334155?style=flat-square)](docs/architecture/README.md)
[![质量门禁](https://img.shields.io/badge/CI_门禁-Vitest_%C2%B7_Ruff_%C2%B7_Mypy_%C2%B7_Pytest-15803d?style=flat-square&logo=githubactions&logoColor=white)](.github/workflows/ci.yml)
[![开源协议](https://img.shields.io/badge/License-MIT-0284c7?style=flat-square)](LICENSE)

<h4>
  <a href="#-项目精华速览">精华速览</a> ·
  <a href="#-核心方法与技术创新">核心方法</a> ·
  <a href="#-视觉实证展廊">视觉实证</a> ·
  <a href="#-系统定量消融与实测基准">基准实验</a> ·
  <a href="#-全栈协同平台架构">平台架构</a> ·
  <a href="#-具身硬件与低成本落地">硬件落地</a> ·
  <a href="#-快速开始">快速开始</a> ·
  <a href="#-引用与文档导航">引用与文档</a>
</h4>

</div>

---

> [!IMPORTANT]
> **行视棱境**（代码仓库：`EmbodiedSplat`）是一套面向**具身智能体的全链路主动空间感知与有符号证据三维高斯（`SE-DGS v1.5`）重建平台**。针对稀疏视角三维重建中长期存在的**“遮挡盲区坍塌、单目先验边缘撕裂与反光/透明冲突、弱纹理浮尘伪影、大体积 `.ply` 难以端侧流式交付”**四大工程痛点，本项目打通 **「双载体运动学采集 → Embodied-NBV 主动视角规划 → 冻结 `DA3-BASE` 保边净化与零参数 `SE-Gate` 三态证据路由 + 共演化 DMOS 约束 → 83.7× PlayCanvas `.sog` 浏览器零插件实时漫游」** 完整闭环（全栈代码 **72.1K+ LOC**）。

> [!TIP]
> **最新版本动态（`v2.1` · 2026 年 12 月）：** 正式发布 13 页双栏技术预印本（[`main.pdf`](docs/research/embodiedsplat-preprint/main.pdf)）与 7 组出版级科研图件，完成 **74 项完整 7,000 步 SE-DGS GPU 消融与多随机种子复验**（56 Pro 6000 + 6 T4 + 12 多种子配对）及 **91 项第一轮 NVIDIA H200 基准作业**，并上线 `/replay` 可复现回放中心与实体小车实时采集链路。

---

## ✨ 项目精华速览

| 能力维度 | 核心突破 | 实测定量证据 |
| :--- | :--- | :--- |
| **🎯 主动视点补盲** | **Embodied-NBV** 不确定性体素决策器（融合盲区增益 + 擦边增益 + 25%–70% SfM 共视安全窗 − 载体运动代价） | 背面留出视角 PSNR 跃升 **+17.19 dB**（`13.24 → 30.43 dB`）；16 视点 6-DoF 机械臂表面召回达 **96.21%**、背面标贴召回 **99.81%**、运动代价反降 **10.3%** |
| **🔬 零参数 `SE-DGS v1.5`** | **B1 `SE-Gate`** 三态有符号证据路由（`Corroborated` / `Unconfirmed` / `Rejected` + 低重叠自适应 `Opt A`）+ **B2** 在线共演化退火 + **C DMOS** 损失 | **74 项 GPU 训练验证**（56 Pro 6000 + 6 T4 + 12 多种子）；`sim_corner` 相对均匀 DA3 净胜 **+1.45 dB**、深度 MAE 骤降 **−43.2%**；反证关闭冲突否决暴跌 **−1.98 dB** |
| **💎 保边几何净化与 Sim3** | 冻结 **`DA3-BASE`** 深度断层腐蚀 + **RANSAC Umeyama Sim3** 外参无损注入 `COLMAP sparse/0` + **DN-Splatter** 几何对照 | 自建实拍 25 帧 400 步即获 **+3.70 dB**（`19.73 → 23.43 dB`，Sim3 内点率 **91.95%**）；H200 10 房 **9/10 房 PSNR 胜出**、Coffee Room Z-MAE **4.57 cm** |
| **⚡ 83.7× WebGL 流式交付** | **PlayCanvas `SplatTransform`** 聚类量化封装 `.sog` + 同源 **SuperSplat** 零插件 WebGL 查看器 | `226.1 MB` PLY 压制至 **`2.7 MB` SOG**（最高 **83.7×**）；DL3DV-32 场景在 `10 Mb/s` 限速弱网下首帧仅 **`2.58 s`** |
| **🤖 极低成本具身硬件** | 自研 **STM32F103C8T6** 双轮无刷直驱平衡小车 + 独立相机载荷，协同 6-DoF 眼在手机械臂高保真仿真 | 实体采集底盘硬件 BOM 仅 **¥688（~$95）起**（对比传统 ¥180,000 激光测绘方案成本降低 **99.62%**） |
| **🏗️ 双模全栈工程底座** | **后端五层 DDD**（19 张 ORM 表，SQLite/PostgreSQL 双模）+ **显存感知引擎注册表**（9 套配方）+ **React 19 / Three.js** 六大收敛视图 | 零前端 Mock；全栈具备 **Vitest**、**Vite Three.js 懒加载守卫**、**Ruff**、**Mypy**、**Pytest** 与算法 **Unittest** 完整 CI 质量门禁 |

---

## 🧠 核心方法与技术创新

<div align="center">
  <img src="docs/research/embodiedsplat-preprint/figures/fig1_framework_overview.png" alt="行视棱境与 SE-DGS v1.5 端到端算法框架全景图" width="100%" />
  <br />
  <sub><b>图 1 · 算法框架全景：</b>(a) 双载体运动学约束下的 Embodied-NBV 主动视角规划与 SfM 重叠安全窗；(b) 零参数 B1 SE-Gate 多视角有符号对数深度残差三态路由；(c) B2 在线共演化退火与 C DMOS 三路损失驱动 <code>gsplat</code> RGB+ED 优化并输出 WebGL <code>.sog</code> 资产。</sub>
</div>

<br />

### 1. SE-DGS v1.5：零参数有符号多视证据路由与共演化 DMOS

单目/多目基础深度大模型（`DA3-BASE`，ICLR 2026）虽具备优秀全局结构先验，但在**高反光瓷砖、透明玻璃瓶、强遮挡边界**处极易给出高置信度的错误深度。我们在 [`src/workers/da3_support_maps.py`](src/workers/da3_support_maps.py) 与 [`src/workers/da3_geometry_losses.py`](src/workers/da3_geometry_losses.py) 中构建了一套 **Training-Free（0 可训练参数）** 的几何-光度联合验证与双粒度调度机制：

1. **B1 `SE-Gate` 三态证据路由 + 自适应 `Opt A` 归一化**：
   将源视角像素反投影至三维空间并重投影至其余训练视角，计算有符号对数深度残差 $r = \log z_{\text{proj}} - \log D_v$，结合 **$12^\circ\text{–}75^\circ$ 饱和视差带通门控** 与 **RGB 重投影光度一致性** $\exp(-\|I_s - I_v\|_1 / \sigma_p)$ 抑制共线假一致与穿墙误匹配：
   - **`CORROBORATED`（绿 · 多视角共证）**：满足 $|r| \le 0.03$ 且无自由空间冲突 → 路由至连续加权的 **Metric Huber 绝对深度损失**（$\lambda_{\text{metric}} = 0.20$）；在低重叠大房间（基础证实率 $< 25\%$）自动激活 **`Opt A`** 可见基线归一化（`vis_norm_mode="auto"`）。
   - **`UNCONFIRMED`（黄 · 遮挡/待证实）**：位于表面后方遮挡（$r > +0.06$）或观测不足但无冲突 → 路由至 **多步长序数排序损失（Multi-Stride Ordinal，步长 `4, 8, 16`，$\lambda_{\text{ordinal}} = 0.05$）**，仅监督相对前后关系而不强锁绝对尺度。
   - **`REJECTED`（红 · 自由空间冲突）**：预测表面悬空于邻居观测表面前方（$r < -0.06$） → **硬否决屏蔽（$w = 0$）**，同时阻断绝对与相对损失，精准拦截反光与透明体伪影。
2. **B2 在线共演化退火（Online Co-Evolution Annealing）**：
   在训练步数 `35% → 70%` 区间将 $\eta(t)$ 由 `0` 线性退火至 `0.70`：凡多视角 RGB 已高度收敛却仍与冻结先验存在分歧的边缘像素，自动压低先验权重（最高抑制 `95%`），防止早期单目模糊边缘锁死后期精细辐射场。
3. **C DMOS 边缘感知表面约束**：
   联合度量 Huber、多步长序数排序与 **RGB 梯度/深度跳变门控的法向平滑项**（$\lambda_{\text{surface}} = 0.01$），消除表面浮尘台阶感而不模糊物体轮廓。

<div align="center">
  <img src="docs/research/embodiedsplat-preprint/figures/fig2_se_gate_diagnostics.png" alt="跨域真实 B1 SE-Gate 三态诊断图谱与数学核函数" width="100%" />
  <br />
  <sub><b>图 2 · 跨域 B1 SE-Gate 真实诊断图谱：</b>在 <code>Sim Corner</code>（强遮挡）、<code>Coffee Room</code>（低重叠真实室内）与 <code>Self-Cap 28v</code>（反光瓷砖+透明水瓶）上的真实四联图（原图 / 深度 / 原生置信度 / 三态路由图），右侧为有符号残差判别区间 (d) 与 12°–75° 视差-光度核曲线 (e)。</sub>
</div>

---

### 2. Embodied-NBV：面向具身约束的下一最优视角决策器

[`src/workers/embodied_nbv.py`](src/workers/embodied_nbv.py) 构建了联合三维体素占据场、擦边入射角不确定性、SfM 共视安全窗与载体运动学代价的效用函数：

$$\text{Score}(v) = w_1 \cdot U_{\text{voxel}}(v) + w_2 \cdot E_{\text{edge}}(v) + w_3 \cdot S_{\text{sfm}}(v) - w_4 \cdot C_{\text{kin}}(q, v)$$

- **双载体运动学解耦**：分别支持 **6-DoF 眼在手机械臂**（低/中/俯拍三环解析逆运动学 `0.18 / 0.36 / 0.56 m`）与 **双高度平衡小车**（`0.18 m` 环绕行驶 + `0.36 m` 原地抬升）；
- **SfM 共视安全窗**：将帧间重叠度约束在 **`25%–70%`** 安全带内，防止大跨度切视角引发 COLMAP 注册断裂。

<div align="center">
  <img src="docs/research/embodiedsplat-preprint/figures/fig6_embodied_nbv.png" alt="双载体 Embodied-NBV 轨迹与召回-代价帕累托前沿" width="96%" />
  <br />
  <sub><b>图 3 · 双载体 Embodied-NBV 轨迹与帕累托前沿：</b>6 轴机械臂 16 视点分层轨迹 (a)、表面覆盖率增长曲线 (b)、SfM 重叠安全带调控 (c) 与召回率–运动代价帕累托前沿 (d)。</sub>
</div>

| 实验布景 | 采集载体与策略（同为 16 视点） | 表面召回率 ↑ | 背面标贴召回 ↑ | 顶面覆盖率 ↑ | 运动总代价 ↓ |
| :--- | :--- | :---: | :---: | :---: | :---: |
| `sim_corner` | 6-DoF 机械臂 · 等距基线 (`arm_fixed16`) | 92.95% | 94.33% | 82.33% | 10.04 |
| `sim_corner` | **6-DoF 机械臂 · Embodied-NBV (`arm_nbv16`)** | **96.21%** | **99.81%** | **93.37%** | **9.01 (−10.3%)** |
| `sim_corner` | 移动小车 · 纯低姿基线 (`rover_low16`) | 70.66% | 90.36% | 14.83% | 12.17 |
| `sim_corner` | **移动小车 · Embodied-NBV (`rover_nbv16`)** | **82.17%** | **94.14%** | **48.91%** | **10.57 (−13.1%)** |
| `sim_r7` | 6-DoF 机械臂 · 等距基线 (`arm_fixed16`) | 92.97% | 94.33% | 82.42% | 10.04 |
| `sim_r7` | **6-DoF 机械臂 · Embodied-NBV (`arm_nbv16`)** | **95.77%** | **98.30%** | **91.77%** | **8.77 (−12.6%)** |

---

### 3. 保边型 DA3 几何净化与 RANSAC Sim3 外参无损注入

[`src/workers/da3_to_colmap_init.py`](src/workers/da3_to_colmap_init.py) 实现三阶段几何净化：**① 对数深度梯度断层腐蚀与置信度门控**剔除边界拉丝飞点；**② 确定性 Cell-First 体素采样**均衡结构与强边密度；**③ 外参无损 RANSAC Umeyama Sim3 注入**严格保留 PyCOLMAP 亚像素外参并稠密增补 `sparse/0/points3D.bin`。

| 消融方案（自建实拍 `Cheese-25` · Brush 400 步） | 留出 PSNR ↑ | 留出 SSIM ↑ | 强边缘 MAE ↓ | 关键实证结论 |
| :--- | :---: | :---: | :---: | :--- |
| `A0` · 纯 COLMAP 稀疏初始化 | 19.73 dB | 0.8904 | 0.0434 | 稀疏锚点起步慢，强对比边界易毛刺 |
| **`A1` · DA3-BASE 稠密几何 Sim3 注入** | **23.43 dB (+3.70)** | **0.9207** | **0.0355 (−18.2%)** | 同训练步数下画质与边缘锐度显著跃升 |
| `A2` · DA3 保边滤波净化（高洁净版） | 22.23 dB (+2.50) | 0.9146 | 0.0372 (−14.3%) | Sim3 内点率 **91.95%**（误差 **0.64%**），稳定增补 24,813 锚点 |

---

## 🖼️ 视觉实证展廊

### 1. 主动视角补盲（Embodied-NBV）：从背面坍塌到 +17.19 dB 高清还原

<table>
  <tr>
    <th width="50%">传统前视 9 机位采集（PSNR 13.24 dB · 背面严重坍塌）</th>
    <th width="50%">行视棱境 Embodied-NBV 24 机位主动环拍（PSNR 30.43 dB · +17.19 dB）</th>
  </tr>
  <tr>
    <td align="center">
      <img src="src/web/public/showcase-media/r7/comparison-front.webp" alt="前视 9 机位背面坍塌" width="100%" />
    </td>
    <td align="center">
      <img src="src/web/public/showcase-media/r7/comparison-orbit.webp" alt="Embodied-NBV 主动环拍还原" width="100%" />
    </td>
  </tr>
  <tr>
    <td colspan="2" align="center">
      <sub><b>左：</b>缺乏主动规划的前视采样在 172.5° 留出背面视角完全融化失真；<b>右：</b>Embodied-NBV 在共视安全窗约束下自动引导补拍，背面 <code>R7</code> 标贴与几何棱角清晰还原（<code>256 KB</code> WebGL <code>.sog</code> 实时交互）。</sub>
    </td>
  </tr>
</table>

### 2. SE-DGS 定性渲染与第一轮 H200 几何正则化对比

<table>
  <tr>
    <td align="center">
      <img src="docs/research/embodiedsplat-preprint/figures/fig5_qualitative_renders.png" alt="同机位留出视角渲染、ROI 局部放大与校准 L1 残差热力图" width="100%" />
      <br />
      <sub><b>SE-DGS v1.5 (<code>G5</code>) vs. 均匀 DA3 (<code>G1</code>) 同机位 ROI 放大与校准 L1 残差图：</b>在 <code>Sim R7</code> 同层观测视角取得全项领先（<code>31.01 dB / 5.0 mm</code> vs. <code>29.57 dB / 8.2 mm</code>），并客观揭示高俯角未观测区效应与真实 <code>Coffee Room</code> 结构细节对比。</sub>
    </td>
  </tr>
  <tr>
    <td align="center">
      <img src="src/web/public/lab-data/comparison-sim_corner-mixed16-same.webp" alt="sim_corner 双高度 16 帧 Reference vs 3DGS vs DN-Splatter" width="100%" />
      <br />
      <sub><b>第一轮 H200 双高度具身协同（<code>sim_corner · mixed16</code>）：</b>经典 <code>3DGS (2023)</code> 在 R7 标识边缘出现明显拉丝涂抹；引入深度/法向监督后边缘锐利，抬头视角 PSNR 跃升 <b>+12.59 dB</b>、深度 MAE 骤降 <b>−79%</b>。</sub>
    </td>
  </tr>
  <tr>
    <td align="center">
      <img src="src/web/public/lab-data/comparison-coffee_room-full-same.webp" alt="MuSHRoom Coffee Room Reference vs 3DGS vs DN-Splatter" width="100%" />
      <br />
      <sub><b>第一轮 H200 真实室内大空间（<code>MuSHRoom · Coffee Room</code>）：</b>对比电视左侧百叶窗与弱纹理墙面，<code>DN-Splatter</code> 显著消除原版 3DGS 浮尘鬼影，实测度量深度误差 Z-MAE 仅 <b>4.57 cm</b>（5 cm 命中率 <b>77.9%</b>）。</sub>
    </td>
  </tr>
</table>

### 3. 真实手持扫描、本机 RTX 4060 实跑与 `.sog` 轻量化体积对照

<div align="center">
  <img src="docs/research/embodiedsplat-preprint/figures/fig7_real_capture_and_platform.png" alt="真实手持扫描、DA3 初始化消融、本机 RTX 4060 端到端实跑与 SOG 体积对比" width="98%" />
  <br />
  <sub><b>图 4 · 实拍重建与跨终端交付实证：</b>真实手持 <code>Cheese-25</code> 原图与留出渲染对照 (a–b)、本机 RTX 4060 非 Mock 端到端实跑（<code>37.7 s</code>，c）、DA3 Sim3 初始化消融 (+3.70 dB，d) 与 6 组真实 WebGL <code>.sog</code> 压缩体积分布（<code>0.09–10.12 MB</code>，e）。</sub>
</div>

---

## 📊 系统定量消融与实测基准

### 1. SE-DGS v1.5 消融与反证实验矩阵（74 组完整 7,000 步 GPU 训练）

依托 **56 组 NVIDIA RTX PRO 6000 Blackwell**、**6 组 Colab T4 层级 2 证伪** 与 **12 组多种子配对（`42, 123, 2026`）** 完整验证（详见 [完整消融分析报告](docs/experiments/se-dgs-pro6000-ablation.md)）：

<div align="center">
  <img src="docs/research/embodiedsplat-preprint/figures/fig3_pro6000_ablation.png" alt="74 组 SE-DGS 消融阶梯、归一化深度误差、反证实验与 Opt A/B 证伪" width="98%" />
  <br />
  <sub><b>图 5 · SE-DGS v1.5 全景消融与反证检验：</b>(a) <code>Sim Corner</code> 8 视点架构递进阶梯（<code>23.66 dB / 61.6 mm</code>）；(b) 三场景归一化深度 MAE；(c) 单因素反证（放行 59 万反光/透明冲突像素导致 <b>−1.98 dB</b> 骤降）；(d) 层级 2 <code>Opt A</code> 有效收敛（<code>Coffee Room</code> 深度误差降 <code>−11.0%</code>）与 <code>Opt B</code> 实证证伪淘汰。</sub>
</div>

| 场景（训练 / 留出） | 方法变体 | PSNR (dB) ↑ | SSIM ↑ | Depth MAE (m) ↓ | 关键实证结论 |
| :--- | :--- | :---: | :---: | :---: | :--- |
| `sim_corner` (8 / 12) | `G0_rgb`（纯 RGB 3DGS） | 22.359 | 0.7929 | 0.1328 | 稀疏强遮挡基线 |
| `sim_corner` (8 / 12) | `G1_uniform`（均匀 DA3） | 22.204 | 0.7737 | 0.1091 | 未过滤先验冲突导致 PSNR 下降 |
| `sim_corner` (8 / 12) | **`G5_se_dgs` (`surf=0.01`)** | **23.658 (+1.45)** | **0.8103** | **0.0620 (−43.2%)** | 全部 6 次 G5 运行稳定优于 G1（`23.22–23.92 dB`） |
| `sim_r7` (8 / 12 · 3 种子) | `G1_uniform`（均值 ± SD） | 25.534 ± 0.234 | 0.8908 | 0.01036 | 配对多种子均匀先验基线 |
| `sim_r7` (8 / 12 · 3 种子) | **`G5_se_dgs` v1.5（均值 ± SD）** | 25.362 ± 0.314 | 0.8645 | **0.00846 (−18.4%)** | 同层视角全项胜出，高俯角未观测区权衡已定位 |
| `coffee_room` (16 / 35) | `G5_base` → **`v1.5 Opt A`** | 17.743 → 17.608 | 0.6836 / 0.6770 | 0.1948 → **0.1734 (−11.0%)** | 自适应 `Opt A` 将证实率由 `16.7%` 翻倍至 `34.2%` |
| `selfcap_28` (28 / 7) | `G5` vs. `2B_noweight`（放行红区） | **21.050** vs. 19.067 | **0.8448** vs. 0.8302 | — | 放行 59 万瓷砖高光/透明水瓶冲突直接暴跌 **−1.98 dB** |

<details>
<summary><b>📈 展开查看多种子 95% Student-t 配对区间、观测高度分层发现与 B2 动态曲线（Fig. 4）</b></summary>

<br />
<div align="center">
  <img src="docs/research/embodiedsplat-preprint/figures/fig4_multiseed_and_dynamics.png" alt="多种子配对区间、高度分层发现与 B2 在线退火动态曲线" width="96%" />
  <br />
  <sub><code>Sim R7</code> (a) 与 <code>Coffee Room</code> (b) 三随机种子配对 95% Student-<i>t</i> 置信区间、<code>Sim R7</code> 观测高度分层分析 (c) 与真实 <code>train_log.csv</code> B2 在线有效度量覆盖率动态 (d)。</sub>
</div>

</details>

> [!NOTE]
> **适用范围与客观边界披露：** 在视角较密且无真值深度的自采场景（`selfcap_28`）或带传感器代理噪声的低重叠大房间（`coffee_room` 多种子配对区间跨零）上，`SE-DGS v1.5` 并不宣称在所有指标上无条件超越均匀深度监督（`G1`），其核心优势集中在**稀疏视角、强遮挡、高反光/透明体冲突与高精度几何重建**场景。同时，当前 `Embodied-NBV` 已在确定性解析运动学仿真中完成验证，实体小车采用离线分段驻停采集——将 `SE-Gate` 未证实边界在线反馈至真机底盘运动控制是下一阶段的核心研究方向。

---

### 2. NVIDIA H200 第一轮系统实验矩阵（91/91 作业 · 295 切片）与公开展厅藏品

在 **10 个 MuSHRoom 真实室内房间** 与 **2 个双高度仿真布景** 上完成 91 项独立正式作业，确立四项核心工程规律：
1. **视角覆盖杠杆（2.9× > 更换算法）**：同等 16 帧预算下，分散帧 `spread16` 相比连续帧 `contiguous16` 带来 **+2.57 ~ +2.58 dB** PSNR 与 **+23.9–27.3 pp** 深度覆盖提升；
2. **双高度具身协同**：`sim_corner` 从全低姿 `low16` 切换至双高度交替 `mixed16` 后，抬头测试集跃升 **+12.59 dB**、深度 MAE 骤降 **−79%**；
3. **跨房间稀疏泛化**：10 房实测中 `DN-Splatter` 在 **9/10 房 PSNR 胜出**（`+0.94 ± 0.68 dB`）、**10/10 房 SSIM 与深度误差双胜**；
4. **位姿敏感性**：关闭位姿精修时，`0.8° / 8 mm` 扰动即可导致画质暴跌 **−4.6 ~ −8.6 dB**，印证 SfM 共视安全窗的必要性。

| 编号 | 真实资产名称 | 算力与算法管线 | 高斯数 | PLY → SOG 体积（压缩比） | 留出 PSNR / SSIM | 核心几何指标 |
| :---: | :--- | :--- | :---: | :---: | :---: | :--- |
| **EX-01** | MuSHRoom · Coffee Room | H200 · DN-Splatter (30K) | 216,000 | `226.1 MB` → **`2.7 MB` (83.7×)** | 22.24 dB / 0.7982 | Z-MAE **4.57 cm**（5cm 命中 77.9%） |
| **EX-02** | MuSHRoom · Coffee Room | H200 · Splatfacto (30K) | 156,000 | `154.6 MB` → **`2.0 MB` (77.3×)** | **22.60 dB** / 0.7997 | 强边缘 MAE **0.0584** |
| **EX-03** | MuSHRoom · Koivu | H200 · DN-RGB (`spread16`) | 779,000 | `235.3 MB` → **`9.6 MB` (24.5×)** | 20.53 dB / 0.7385 | 16 稀疏大空间跨高度泛化基准 |
| **EX-04** | DL3DV-32 公开真实室内 | RTX 4060 · DA3-Sim3-Brush (8K) | 141,300 | `31.8 MB` → **`2.56 MB` (12.4×)** | **26.80 dB** / 0.8850 | COLMAP **32/32** · 首帧 **2.58 s** |
| **EX-05** | 自建手持 `Cheese-25` | RTX 4060 · 模糊门控+DA3+Brush | 33,019 | `7.6 MB` → **`440.7 KB` (17.6×)** | 22.30 dB / **0.9195** | Sim3 内点率 **91.95%**（误差 0.64%） |
| **EX-06** | R7 具身主动环拍样件 | Embodied-NBV + RGB-D + 3DGS | 17,534 | `2.5 MB` → **`256 KB` (10.0×)** | **30.43 dB / 0.9420** | 背面主动补盲增益 **+17.19 dB** |

<details>
<summary><b>⚡ 展开查看消费级本机 RTX 4060 Laptop (8 GB) 推理与端到端实测耗时</b></summary>

- **DA3-BASE 多视角点云推理导出 `.glb`**：1 图 **`0.16 s`** · 4 图 **`0.45 s`** · 8 图 **`0.81 s`** · 16 图 **`1.65 s`**（中位耗时）；
- **公开 DL3DV-32 全链路与流式加载**：32/32 全注册，`24.55 MiB` PLY → `1.89 MiB` SOG，`10 Mb/s` 限速 gzip 首帧中位 **`2.58 s`**；
- **本机非 Mock SE-DGS 端到端校验**：纯 PyTorch CUDA 兜底引擎（[`se_dgs_torch_engine.py`](src/workers/se_dgs_torch_engine.py)）无需编译 `nvcc`/`gsplat` 即可在 8 GB Windows RTX 4060 上 **`37.7 s`** 走完 PyCOLMAP → SE-Gate → DMOS → `.sog`/`.glb` 闭环；完整 7,000 步高清训练由 Linux/云端 `gsplat`（[`train_se_dgs.py`](scripts/train_se_dgs.py)）承接。

</details>

---

## 🏛️ 全栈协同平台架构

<div align="center">
  <img src="docs/assets/pipeline-overview-zh.svg" alt="行视棱境端到端闭环系统架构图" width="100%" />
</div>

<br />

### 六大收敛协同平台视图（`AtelierLayout`）

| 路由 | 视图名称 | 核心交互与闭环能力 |
| :---: | :--- | :--- |
| `/` | **首页 · 光场与 SE-DGS 总览** | 真实点云驱动的 WebGL 粒子舞台，串联 **SE-DGS v1.5**、**Embodied-NBV** 核心指标与卷帘诊断对比 |
| `/studio` | **空间仿真与重建工作台** | 4 步引导式建图、**实体小车实时采集**与 MP4 抽帧、不可变批次冻结、**9 套显存感知模型配方**、双载体 3D 仿真与 NBV 评估 |
| `/replay` | **可复现演示回放中心** | 分阶段视频到 3DGS 全链路回放、实时 GPU 遥测监控面板与零等待嵌入式三维场景预演 |
| `/lab` | **SE-DGS × H200 实证实验台** | 接入 **74 组 SE-DGS + 91 组 H200** 实测基准、视觉暗室卷帘对照与 **LaTeX / CSV / JSON** 一键导出 |
| `/showcase` | **多维视觉与 SE-Gate 公开展厅** | 免登录访问，内置真实 **SE-Gate 三态诊断展台**、交互式 `.glb` 点云骨架、6 套 `.sog` 馆藏与工作台一键克隆 |
| `/applications` | **行业应用与成本估算中心** | 覆盖校园巡检、文博建档、受限管廊等落地蓝图，内置 STM32 平衡小车热点拆解与可交互 ROI 部署估算器 |

<details>
<summary><b>📐 展开查看软件分层架构图（前端 4 层分离 × 后端 5 层 DDD × 独立引擎层 × Pull Worker）</b></summary>

```mermaid
flowchart TB
    subgraph WEB["前端 4 层关注点分离 · React 19 + TS + Three.js + SuperSplat"]
        UI["6 大收敛视图 (/ · /studio · /replay · /lab · /showcase · /applications)<br/>模型配方抽屉 · 小车实时采集 · 卷帘消融实验台"]
        STATE["TanStack Query v5 + Zustand + OpenAPI 自动生成类型客户端"]
        E3D["独立懒加载 3D 渲染引擎 (engine3d/)<br/>VirtualCameraCanvas · PointCloudViewer · SuperSplatFrame"]
    end

    subgraph API["统一 v2 后端 5 层 DDD · FastAPI + Alembic (SQLite / PostgreSQL)"]
        HTTP["interfaces/http/v1<br/>统一 Envelope 契约 + Origin/Cookie 安全防护"]
        APP["application 服务层<br/>Auth · Scene · Revision · RoverCapture · SimNBV · Job · Benchmark · Showcase · AppHub"]
        INFRA["infrastructure 基础设施<br/>SQLite / PostgreSQL 双模仓储 (19 ORM 表) + SHA-256 对象存储"]
    end

    subgraph COMPUTE["显存解耦算力平面 · Engines & Pull-Mode Worker"]
        REG["src/engines<br/>ModelRegistry (9 套配方) · SEDGSAdapter · min_vram_gb 路由"]
        WAG["src/worker_agent<br/>心跳 · 租约续期 · 幂等领单 · SHA-256 产物回传"]
        WRK["src/workers 核心算法引擎<br/>Embodied-NBV · DA3-BASE + B1 SE-Gate · B2+C DMOS · PyCOLMAP · gsplat/CUDA · SOG"]
    end

    UI --> STATE --> HTTP --> APP --> INFRA
    UI --> E3D
    APP -.->|任务队列与状态机| WAG
    WAG --> REG --> WRK
```

</details>

| 代码层级 | 目录路径 | 核心工程职责 |
| :--- | :--- | :--- |
| **前端交互与 3D 引擎** | [`src/web/src/`](src/web/src/) | 4 层分离：`app/`+`atelier/`、`pages/`+`features/`+`shared/`、`services/api/`+`stores/` 与完全隔离懒加载的 `engine3d/` |
| **统一双模后端平台** | [`src/backend/`](src/backend/) | 5 层 DDD（`interfaces/http/v1` → `schemas` → `application` → `domain` → `infrastructure`），19 张 ORM 表、4 轮 Alembic 迁移，支持 `local-demo` / `team-prod` |
| **模型注册表与适配器** | [`src/engines/`](src/engines/) | 零 Web/DB 依赖的 `ModelRegistry`（9 套版本化配方）、`SEDGSAdapter`、`EmbodiedNBVAdapter` 与显存能力路由 |
| **核心视觉算法 Worker** | [`src/workers/`](src/workers/) | `da3_support_maps`、`da3_geometry_losses`、`da3_to_colmap_init`、`se_dgs_pipeline`、`se_dgs_torch_engine`、`embodied_nbv`、`reconstruct_gaussians` |
| **Pull-Mode 算力代理** | [`src/worker_agent/`](src/worker_agent/) | 异构算力节点注册、心跳续租、断点幂等领单与 SHA-256 校验产物上传 |
| **自动化质量门禁套件** | [`tests/`](tests/) + `.github/` | Vitest、TypeScript 检查、Vite Three.js 分包守卫、Ruff、Mypy、Pytest（单测/集成/E2E）与算法 `unittest` |

---

## 🤖 具身硬件与低成本落地

依托团队已获**中国机器人及人工智能大赛国家级奖项**的直驱底盘工程基础，构建**“极低成本实体小车 + 高自由度 6-DoF 机械臂仿真”**双载体协同路线：

<table>
  <tr>
    <th width="34%">整机装配实拍（STM32 + OLED + MPU-6050）</th>
    <th width="34%">双轮无刷直驱与编码器底盘</th>
    <th width="32%">自研 STM32F103C8T6 载板 PCB</th>
  </tr>
  <tr>
    <td align="center"><img src="src/web/public/applications/rover-assembly.jpg" alt="STM32 平衡小车整机实拍" width="100%" /></td>
    <td align="center"><img src="src/web/public/applications/rover-drive.jpg" alt="无刷直驱电机与双轮底盘" width="100%" /></td>
    <td align="center"><img src="src/web/public/applications/rover-pcb.png" alt="STM32F103C8T6 载板 PCB" width="100%" /></td>
  </tr>
</table>

| 硬件部署档位 | 核心配置组成 | 预估硬件 BOM | 对比激光测绘方案（¥180K） | 适用落地场景 |
| :--- | :--- | :---: | :---: | :--- |
| **教学/科研入门档** | STM32F103C8T6 载板 + 双无刷直驱电机 + MPU-6050 + SJCAM C100+ 相机 | **¥688 (~$95)** | **降本 99.62%** | 校园走廊巡检、实验室桌面/房间重建 |
| **标准巡检档** | 升级 3D 打印减震云台 + 大容量 3S 锂电 + 无线图传回传 | **¥988 (~$137)** | **降本 99.45%** | 智慧楼宇巡检、小型文博展柜建档 |
| **全景高速采集档** | 搭载独立 360° 全景运动相机 + 多停位轨迹记录 | **¥1,380 (~$192)** | **降本 99.23%** | 大尺度室内展厅、机房管廊三维数字孪生 |
| **纯视觉仿真工位** | 6-DoF 眼在手协作机械臂解析逆解 + URDF/GLB 加载 | **¥0（纯软件）** | **零硬件门槛** | NBV 算法验证、遮挡压测与稀疏视角消融 |

---

## 🚀 快速开始

### 环境要求
- **Python 3.12+** · **Node.js 22.12+** · **FFmpeg**（用于 MP4 抽帧导入）

### 1. 一键启动全栈平台（推荐 · 开箱即用）

**Windows PowerShell** 下执行一键脚本，自动初始化本地 SQLite、拉起本地 Worker 并启动 `http://127.0.0.1:8000/`（内置一键演示登录）：
```powershell
powershell -ExecutionPolicy Bypass -File scripts/start-local.ps1 -WithMockWorker
```

**手动安装与编译（Linux / macOS / Windows）：**
```bash
python -m venv .venv
# 激活环境: source .venv/bin/activate  （Windows 使用 .\.venv\Scripts\Activate.ps1）
pip install -r src/backend/requirements.txt
npm --prefix src/web ci && npm --prefix src/web run build
uvicorn src.backend.main:create_app --factory --host 127.0.0.1 --port 8000
```

### 2. 独立运行 SE-DGS v1.5 训练与 DA3-Sim3 净化 CLI

```bash
# 运行 SE-DGS v1.5（B1 SE-Gate + 自适应 Opt A + B2 退火 + C DMOS）
python scripts/train_se_dgs.py \
  --scene-dir ./cloud_data/sim_corner \
  --output-dir ./outputs/sim_corner_sedgs \
  --mode G5_se_dgs \
  --da3-raw ./da3_cache/sim_corner/raw.npz \
  --steps 7000 --lambda-metric 0.20 --lambda-ordinal 0.05 --lambda-surface 0.01 --eta-max 0.70

# 独立复现保边型 DA3 几何净化与 RANSAC Sim3 外参无损注入
python -m src.workers.da3_to_colmap_init \
  --base-registration-dir ./data/registered \
  --raw-npz ./data/point-multi/raw.npz \
  --train-images-list ./data/train_images.txt \
  --holdout-list ./data/holdout.txt \
  --output-registration-dir ./data/registered-purified \
  --mode edge-preserving --target-points 25000
```

### 3. 运行全栈质量门禁与自动化测试

```bash
# 前端：Vitest 单元测试 + TypeScript 检查 + 生产构建 + Three.js 懒加载分包校验
npm --prefix src/web run test && npm --prefix src/web run build

# 后端与核心算法：Ruff + Mypy + Pytest + 算法 Unittest
ruff check src/backend src/engines src/worker_agent tests/unit tests/integration tests/e2e
mypy src/backend src/engines src/worker_agent
pytest -v
python -m unittest tests/test_embodied_nbv.py tests/test_da3_to_colmap_init.py tests/test_splat_registration.py tests/test_worker_reporting.py tests/test_workflow.py -v
```

---

## 🗺️ 演进路线图

- [x] **M0–M4 全栈工程收敛**：统一双模 5 层 DDD FastAPI 后端、`ModelRegistry` 9 套配方路由、Pull-Mode GPU Worker 与六大收敛前端视图（含 `/replay` 与实体小车采集）。
- [x] **SE-DGS v1.5 与 13 页技术预印本**：零参数 B1 `SE-Gate` + 自适应 `Opt A` + B2 在线退火 + C DMOS，完成 **74 组 GPU 消融与多种子验证** 及 7 组出版级图件。
- [x] **Round 1 H200 系统基准矩阵**：91/91 独立作业（295 评测切片）全面接入 `/lab` 实验台并支持 LaTeX / CSV / JSON 一键导出。
- [x] **DA3 保边净化与双载体 Embodied-NBV**：完成自拍 `+3.70 dB` 初始化实测与 `+17.19 dB` 背面主动补盲验证。
- [ ] **`SE-Gate` → 实体小车在线闭环补拍**：将实时 `UNCONFIRMED` 边界不确定性直接反馈给实体底盘导航，在等路程预算下实测真机增益。
- [ ] **动态 4DGS 与可碰撞流形网格拓展**：面向具身操作演进动态 4D 高斯与 2DGS/TSDF 水密网格导出，服务 Sim2Real 仿真训练。

---

## 📚 引用与文档导航

### 核心文档索引

| 分类 | 核心文档 |
| :--- | :--- |
| **技术论文与调研** | [13 页双栏预印本 PDF](docs/research/embodiedsplat-preprint/main.pdf) · [论文与图件构建指南](docs/research/embodiedsplat-preprint/README.md) · [具身双载体视觉调研](docs/research/spatial-vision-research.md) · [4C 国奖作品调研](docs/research/4c-award-review.md) |
| **实验与模型参数** | [SE-DGS 对外演示与参数总览](docs/SE-DGS_对外演示与模型参数总览.md) · [SE-DGS 74 组消融分析报告](docs/experiments/se-dgs-pro6000-ablation.md) · [冻结参数 JSON](docs/experiments/se_dgs_pro6000_params.json) · [公开样例实测](docs/experiments/public-sample-benchmark.md) · [仿真扫描验收](docs/experiments/sim-scan-demo.md) |
| **架构与工程契约** | [架构中心](docs/architecture/README.md) · [业务需求 PRD](docs/architecture/00-PRD-业务需求与边界说明书.md) · [技术决策 ADR](docs/architecture/01-ADR-技术选型决策记录.md) · [分层架构 HLD](docs/architecture/02-HLD-系统分层架构设计.md) · [数据模型与状态机](docs/architecture/03-DB-数据模型与状态机设计.md) · [API 规范](docs/architecture/04-API-接口与响应规范.md) · [引擎协议](docs/architecture/05-MODEL-模型引擎与Worker协议.md) |
| **顶层设计与治理** | [项目总览](docs/design/project-overview.md) · [云端试跑手册](docs/design/cloud-pilot.md) · [源码布局说明](src/README.md) · [版本变更记录](CHANGELOG.md) · [贡献指南](CONTRIBUTING.md) |

### 学术引用（BibTeX）

如果本项目的设计思想、消融基准或代码对您的研究或工程有所帮助，欢迎点击仓库右侧 **Cite this repository** 或按如下方式引用：

```bibtex
@software{embodiedsplat_sedgs_2026,
  title   = {EmbodiedSplat (行视棱境): Active Viewpoint Planning and Signed-Evidence 3D Gaussian Splatting for Embodied Agents},
  author  = {EmbodiedSplat Contributors},
  year    = {2026},
  version = {2.1.0},
  url     = {https://github.com/Azure-d-source/EmbodiedSplat}
}
```

---

## 🤝 开源许可与致谢

本项目基于 [MIT License](LICENSE) 开源。特别致谢 [3D Gaussian Splatting](https://repo-sam.inria.fr/fungraph/3d-gaussian-splatting/)、[gsplat](https://github.com/nerfstudio-project/gsplat)、[Depth Anything V3 (`DA3-BASE`)](https://huggingface.co/depth-anything/DA3-BASE)、[DN-Splatter](https://github.com/maturk/dn-splatter)、[Nerfstudio / Splatfacto](https://docs.nerf.studio/)、[COLMAP / PyCOLMAP](https://colmap.github.io/)、[Brush](https://github.com/ArthurBrussee/brush) 以及 [PlayCanvas SuperSplat & SplatTransform](https://developer.playcanvas.com/user-manual/supersplat/viewer/) 等开源社区先驱工作。

<div align="center">
  <sub>🌐 Looking for English? <a href="README.md">Switch to English Documentation (README.md) →</a></sub>
</div>
