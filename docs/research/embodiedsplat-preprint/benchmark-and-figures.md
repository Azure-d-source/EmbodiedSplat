# 行视棱境｜国奖样例对标与图件制作清单

2026 年 12 月 8 日 · 团队内部讨论稿

## 对标结论

参考截图的优势是把评委追问的四件事接起来了：解决谁的任务、系统怎样运作、核心方法是什么、项目已经留下什么成果。第 4 页讲目标用户和需求，第 6–7 页把系统架构接到平台界面，第 9–14 页把关键模块接到方法图或输出，第 15 页展示其声称的论文和合作材料，第 17 页列未来工作。这些截图可以作为演示组织的参照。奖项等级由委托方提供，截图中的合作、发表、应用效果与科研归属本轮未做外部核验。

行视棱境已有实体底盘、团队自拍、仿真选视、真实 3DGS 文件和云端回包。现在最影响可信度的是四个跳跃：底盘照片跳到车载重建、展示模型跳到论文数字、联合注册跳到独立测试、单一对照跳到普适性能。逐一补上中间环节，比增加板块和大数字更能改变评委看到的内容。

| 参考材料做法 | 行视棱境现有基础 | 下一份应补的资产与验收标准 |
| --- | --- | --- |
| 第 4 页把需求落到人和任务 | 有六种应用预览、实物与仿真场景 | **P0｜一个可以现场执行的任务卡。** 选室内设备巡检，明确操作者、通行限制、需要检查的一个背面区域、完成条件与失败条件。关联一次真实采集编号。 |
| 第 6–7 页架构和界面成对 | Studio、Replay、展厅、SOG 已有。RTX 4060 有独立短跑记录 | **P0｜一条真实车载证据链。** 同一批从装机和原片，到抽帧、注册、作业、SOG、交互回看的一镜到底视频。旁边附原片与产物哈希、采集设备、成功注册数、有效步数、后端、实际耗时和 GPU 峰值。Replay 预制样件可作备用。 |
| 第 9–14 页每个模块有结构和输出 | NBV、B1/B2、DMOS、实拍门控图与训练回包已具备 | **P0｜一个机制图加一个同视角三列证据图。** 先画出为何遮挡和冲突走不同分支，再给 RGB、先验、三态与同 ROI 的结果。保持图例和颜色一致。 |
| 第 15 页将成果物与组织名称同页呈现 | 有源码、训练清单、可交付模型和便携包 | **P0｜可复核成果目录。** 每个成品都有一个 ID，能点开原片、版本、方法、结果、模型、失败说明。内部初稿写明状态。外部试用获得实际记录后再写在成果页。 |
| 第 17 页给后续路线 | 已有多种子双场景与一批历史试验 | **P1｜独立几何评估、外部基线、等预算主动选视。** 状态卡分别记录已完成、结果不确定以及待采集，日期和负责环节指向文档。 |

## 图件清单与对应页

图件统一用纸白、墨绿、深青和低饱和灰，正负误差用标注与线型共同表达。竞赛版 16∶9、落地到 1920×1080，正文另用单栏出版图。实拍图保留真实像素。合成方法示意在图注明示。应用场景素材按采集来源署名。

| 顺序 | 图件与用途 | 图面应展示 | 输入及当前状态 |
| --- | --- | --- | --- |
| 01 | **首页主视觉与任务卡** · 答辩开场 | 自采样件从原片到可旋转成品的一次视差移动。单行说明谁用、看什么、用何种采集 | **已完成。** [16∶9 真实照片与渲染对照](figures/handheld-capture-case.png) + 论文 [Fig. 7 实拍与平台部署图](figures/fig7_real_capture_and_platform.png) |
| 02 | **全栈系统与算法全景总图** · 系统页 / 论文 Fig. 1 | Embodied-NBV 双载体规划 → B1 零参数 SE-Gate 三态路由 → B2+C DMOS 协同优化 → WebGL `.sog` 交付 | **本轮已升级完成（CCFA 三阶段工作流 G0→G1 精修）。** [Fig. 1 框架全景图](figures/fig1_framework_overview.png) |
| 03 | **跨域实拍门控与数学核函数图** · 机制页 / 论文 Fig. 2 | `sim_corner`、`coffee_room`、`selfcap_28` 三域真实四联图 + 有符号残差判别区间 + $12^\circ\text{--}75^\circ$ 视差带通与光度权重曲线 | **本轮已完成（Nature QA 0 FAIL / 0 WARN）。** [Fig. 2](figures/fig2_se_gate_diagnostics.png)（附 PDF / 可编辑 SVG） |
| 04 | **74 组消融全景与反证检验图** · 核心实验页 / 论文 Fig. 3 | `sim_corner` 7 组渐进架构阶梯（+1.45 dB / −43.2% Depth MAE）、三场景归一化深度误差、单因素反证（放行 59 万冲突像素暴跌 −1.98 dB）及 Tier-2 Opt A vs Opt B 证伪 | **本轮已完成（Nature QA 0 FAIL / 0 WARN）。** [Fig. 3](figures/fig3_pro6000_ablation.png)（附 PDF / 可编辑 SVG） |
| 05 | **相同预算与路径的双载体 NBV 图** · 仿真与主动感知页 / 论文 Fig. 6 | 六轴机械臂 16 视点三维分层轨迹、1–16 步表面召回曲线、25%–70% SfM 共视安全窗与 Recall–Cost 帕累托前沿 | **本轮已完成（直接由 `embodied_nbv.py` 确定性运行导出，0 FAIL）。** [Fig. 6](figures/fig6_embodied_nbv.png)（附 PDF / 可编辑 SVG） |
| 06 | **多种子配对区间、高度分层与 B2 动态曲线** · 统计验证页 / 论文 Fig. 4 | 12 组多种子 95% Student-$t$ 配对区间 + **`sim_r7` 观测高度分层新发现**（同层低视角四项全胜，边缘惩罚全源于未观测高俯角）+ 真实 3 种子 `train_log.csv` B2 在线退火动态 | **本轮已完成（Nature QA 0 FAIL）。** [Fig. 4](figures/fig4_multiseed_and_dynamics.png)（附 PDF / 可编辑 SVG） |
| 07 | **同机位 RGB + ROI 放大 + 校准 L1 残差热力图** · 定性页 / 论文 Fig. 5 | `sim_r7` 同层低视角、高俯角 OOD 视角与 `coffee_room` 真实场景的 Reference / G1 / G5 及 Magma 校准 RGB L1 误差图 | **本轮已完成（Nature QA 0 FAIL / 0 WARN）。** [Fig. 5](figures/fig5_qualitative_renders.png)（附 PDF / 可编辑 SVG） |
| 08 | **真实手持扫描与跨硬件 WebGL 部署图** · 工程落地页 / 论文 Fig. 7 | `cheese_25` 原片/渲染/DA3 稠密初始化消融（+3.70 dB）、RTX 4060 本地 37.7 s 非 mock 实跑与 6 组 `.sog` 轻量化体积对比（0.09–10.12 MB） | **本轮已完成（Nature QA 0 FAIL / 0 WARN）。** [Fig. 7](figures/fig7_real_capture_and_platform.png)（附 PDF / 可编辑 SVG） |
| 09 | **两栏 arXiv 格式论文初稿** · 成果交付页 | 完整 13 页双栏 CVPR/arXiv 排版论文（含 Algorithm 1 伪代码、6 张三线表、7 张高定科研图、15 篇参考文献与完整边界披露） | **本轮已编译验收（0 Overfull、0 未定义引用）。** [main.pdf](main.pdf) · [main.tex](main.tex) |

### 竞赛口播主线

1. 展示一个真实巡检任务与物体背面遮挡，随后直接旋转团队采集样件。
2. 用两个机位图解释哪一面需要补拍，再交代当前 NBV 结果来自仿真。
3. 从同一个物体边界进入 SE-Gate 机制，打开真实门控图，再展示 R7 正负效应。
4. 展示真实工作台和交付包。主现场流程使用已验收的新批次；若现场只运行回放，切换时标明预制场景与历史运行。

最有价值的视觉纪律是一页只提出一个待解释的问题。PPT 的形状、颜色和编号不应承担原片、方法或实测结果的证据角色。

## 两条科研路线

### 论文主线｜检验 SE-DGS 的作用范围

**暂定论文题目**　SE-DGS: Signed Multi-View Evidence for Depth Supervision in Sparse-View Gaussian Splatting。

**当前可写**　同一准备好的稀疏划分下，G5 相对 G1 在 R7 降低整体深度 MAE，同时增加边缘深度误差。Coffee Room 的八项配对区间跨零。双高度自拍在共享 SfM 的单种子记录中，均匀深度基线仍有更高 PSNR。

**第一轮追加实验**　优先做两项，分开回答数据独立性和方法差异。

- **独立划分。** 在既有自拍原片与另一个有参考深度的公开/受控场景上，先锁定训练、调参与最终评估帧。仅用训练图建 SfM、生成初始化和 DA3 缓存。最终帧只在冻结的训练点图中定位，并报告不可定位数量和误差统计口径。深度评估同时报告共同有效范围与方法自身覆盖，防止缺测像素掩盖误差。
- **完整组件对照。** 先固定初始化、分割、输入分辨率、预算和种子，比较 G0、G1、G2、G5，再做 B1、B2、Ordinal、Normal 的预先定义消融。单独用正式发布配置重跑 DNGaussian 或 FatesGS/VGGS 中能匹配同一输入任务的强基线。输出渲染和表面质量可并排，无法对齐的输出指标单独报告。现有历史跨 GPU 数字留在历史表。

统计单位按问题确定。优化稳定性用匹配种子。跨场景泛化按独立场景聚合。实体采集效果用重复采集批次。像素和相邻视角不是独立训练重复。

### 竞赛升级与研究候选｜用重建证据选择补拍机位

把当前系统的两个决策连接成一项可反驳的假设：在可达候选里，优先选择能再次看到未证实边界、并预计保有足够共视的机位，可能比仅追求新增覆盖更快减少边界歧义。现有代码和实验支持的是门控与仿真规划两个分支。**这条联动是下一步候选，尚无观测策略的配对增益。**

最小对照为固定环绕、覆盖贪心、面向边界证据的候选策略。三组使用相同起始帧、帧数、最大路程、速度/可达限制、重建器和停止条件。决策只读取已采图像与位姿或当前模型。评估留出图像从未参与选位。用已知真几何打分的方案可列为仿真 oracle，并在图例标清。主指标可预先采用同路程下的有效表面召回和 Edge MAE。记录注册成功率、失败路线和路径总代价。

## ScholarGPT 与原论文定位

| 工作 | 与我们的重合 | 打磨后可比较的具体问题 |
| --- | --- | --- |
| [DNGaussian](https://arxiv.org/html/2403.06912v3) · [DN-Splatter](https://openaccess.thecvf.com/content/WACV2025/papers/Turkulainen_DN-Splatter_Depth_and_Normal_Priors_for_Gaussian_Splatting_and_Meshing_WACV_2025_paper.pdf) | 稀疏 3DGS 深度正则、深度尺度或法线约束都有先例 | 固定先验与预算，比较有符号拒绝机制是否改变边缘和整体误差 |
| [FatesGS](https://arxiv.org/abs/2501.04628) · [VGGS](https://ojs.aaai.org/index.php/AAAI/article/download/38074/42036#page=5) | 分别有局部深度排序和基于多视先验的深度顺序监督 | 比较三态路由的像素/像素对选择。若只比较新视角 RGB，不能直接结论为表面重建优势 |
| [CoR-GS](https://www.ecva.net/papers/eccv_2024/papers_ECCV/papers/00139.pdf) · [DepthSplat](https://arxiv.org/html/2410.13862v3) | 稀疏视角的一致性、深度与 Gaussian 表达的结合已有多种实现 | 报告我们的证据来源为冻结先验之间的有符号重投影，比较对象和输入保持可见 |
| [FisherRF](https://arxiv.org/abs/2311.17874) · [POp-GS](https://arxiv.org/html/2503.07819v2) · [SA-ResGS](https://arxiv.org/abs/2601.03024) | 3DGS 不确定性驱动的主动选位已有先例，也有将残差监督和主动选位联合建模的工作 | 匹配观测预算与可达性，检验未证实边界这一选位信号的边际价值 |

## 资产快速定位

- **自采奶酪**： `data/real-custom-cheese/` 与 `src/web/public/self-capture/`。Brush 资产适合做从原片到模型的开场。便携包重用同一奶酪 SOG，包内旧清单的双高度数值仍需在发布工程另行修正。
- **自采音箱与水瓶**： `data/real-custom-dualheight/`、`src/web/public/lab-data/se-dgs/montage_selfcap28.jpg` 与 `se_gate_selfcap_speaker.png`。适合真实门控和反例说明。
- **定版、历史实验与模型**： `outputs/outputs_se_dgs_multiseed/`、`outputs/results_tier2_t4/`、`docs/experiments/se-dgs-pro6000-ablation.md`、`src/web/public/showcase-media/`、`outputs/SE-DGS_Portable_Demo/`。系列不同版本分别以运行清单识别。
- **平台与实物**： `src/web/public/applications/`、`src/web/src/pages/ReplayPage.tsx`、`outputs/se_dgs_local_e2e_verify/`、`outputs/demo_1m_cube/` 与 `outputs/demo_1m_radius_360/`。回放页面、非 mock 短跑与实车现场需要各自的凭证。
- **内部初稿**： [论文 PDF](main.pdf) · [LaTeX](main.tex) · [参考文献](references.bib) · [图和表的生成脚本](build_figures.py)。

