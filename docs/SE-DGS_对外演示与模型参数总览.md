# EmbodiedSplat · SE-DGS 对外演示与现阶段模型参数清单

本文档用于对外演示（评委/导师/团队联调），汇总当前阶段已验证的 **WebGL 真三维演示入口**、**模型权重资产** 与 **SE-DGS 核心超参数/实测指标**。

---

## 一、真三维 WebGL 演示入口（SuperSplat 1.43.3 实时渲染）

启动前端服务（`npm --prefix src/web run dev -- --host 0.0.0.0 --port 5173`）后，可直接访问以下页面：

| 演示页面 | 路由 | 可加载的真三维场景（`.sog` / `.glb`） |
| :--- | :--- | :--- |
| **应用场景（小车 + 虚拟仿真）** | `/applications` | `rover-campus-inspection`、`rover-confined-corridor`、`rover-heritage-museum`、`rover-outdoor-courtyard`、`hybrid-real-to-sim-twin`（实景-仿真孪生）、`arm-virtual-inspection` |
| **三维重建展厅（公开 + 仿真）** | `/showcase` | `r7`（`sim_r7` 仿真）、`coffee-room` / `coffee-room-dn`（公开实景）、`koivu-dn`、`dl3dv`、`self-capture`（自采双高度） |
| **实验与消融评测台** | `/benchmarks` | Pro 6000 56 组全量消融图表、`sim_corner` / `coffee_room` / `sim_r7` / `selfcap_28` 定性对比图 |
| **模型与配方注册中心** | `/models` | `se-dgs-gsplat-v1` 等已注册推理/训练配方与显存路由规格 |

> 若需发给外网/异地同事查看：直接将已构建好的静态产物目录 `src/web/dist/` 部署至任意静态托管（如 Vercel / Netlify / Nginx），或通过局域网 IP `http://<本机IP>:5173` 访问。

---

## 二、现阶段模型权重清单（Weights & Checkpoints）

| 组件 | 作用 | 权重形态与路径 | 参数量 / 体量 | 状态 |
| :--- | :--- | :--- | :--- | :--- |
| **1. 冻结深度先验底座** | 单/多目相对尺度深度与原生置信度预测 | `depth-anything/DA3-BASE` (`D:\SplatForge-Runtime\models\DA3-BASE\model.safetensors`) | **516.43 MB**（冻结，不微调） | 本地已就绪 |
| **2. B1 SE-Gate 门控** | 有向对数残差 + 视差带通 + 重投影光度一致性三态路由 | **Training-Free（0 参数）**，逻辑位于 `src/workers/da3_support_maps.py` | **0 可训练参数**（无 `.pt` 权重） | 已验证（替代已废弃 MLP） |
| **3. B2 + C DMOS 损失** | 在线协同退火门控 + Metric / 多步长 Ordinal / Edge-Normal | **Training-Free（0 参数）**，逻辑位于 `src/workers/da3_geometry_losses.py` | **0 可训练参数** | 已验证 |
| **4. 3DGS 场景重建权重** | 最终可渲染的三维高斯场（位置、SH0/SHN、透明度、尺度、四元数） | Web 压缩格式 `.sog` 位于 `src/web/public/showcase-media/*/scene.sog` 与 `src/web/public/applications/assets/*/scene.sog` | 单场景 `0.25 MB – 9.65 MB`（`.sog`） | 可直接在 WebGL 查看 |
| **5. 1m 仿真小车 Demo 初始化权重** | 1m³ 绕场 / 1m 半径 360° 原地自旋 B1 净化初始化 `.ply` | `outputs/demo_1m_cube/demo_1m_cube_sedgs_v15_init.ply` / `outputs/demo_1m_radius_360/demo_1m_radius_360_sedgs_v15.ply` | `95,041` / `199,018` 高斯（`22.48` / `47.07 MB`） | Stage-2 初始化（待 T4 7k 步微调） |

---

## 三、现阶段 SE-DGS 核心超参数（Recipe: `se-dgs-gsplat-v1`）

### 1. 层级 1 已冻结默认参数（Pro 6000 56 组实验验证）
| 参数名 | 数值 | 物理含义与作用 |
| :--- | :---: | :--- |
| `steps` / `geo_start_step` | `7000` / `100` | 总优化步数 / 几何先验介入起始步 |
| `lambda_metric` | `0.20` | `CORROBORATED` 区域对数深度 Huber 监督权重 |
| `lambda_ordinal` | `0.05` | `UNCONFIRMED` 区域多步长 `(4, 8, 16)` 序数铰链权重 |
| `lambda_surface` | **`0.01`** | 边缘感知深度法线平滑权重（从 `0.02` 调优至 `0.01`，消除 `sim_r7` 顶部拉丝） |
| `eta_max` | `0.70` | B2 在线协同进化门控上限（在 `35% → 70%` 步线性退火开启） |
| `agree_log_tolerance` / `occlusion_log_tolerance` | `0.03` / `0.06` | 对数深度一致容差与遮挡/自由空间冲突阈值 |
| `min_parallax_deg` / `max_good_deg` | `12.0°` / `75.0°` | 饱和视差带通窗口（抑制共线冗余与极端掠射角噪声） |
| `photo_sigma` | `0.10` | 重投影 RGB L1 光度一致性温度系数（拦截穿墙误匹配） |
| `min_agree_score` / `max_conflict_score` | `1.20` / `0.35` | 多视角证实阈值 / 严格自由空间冲突否决阈值 |
| `min_vram_gb` | `16` | 推荐训练显存（Colab T4 / L4 / A100 / Pro 6000） |

### 2. 层级 2 定版收敛策略（SE-DGS v1.5，6 组 Colab T4 实测后收敛）
| 参数名 | 定版数值 | 实测依据 |
| :--- | :---: | :--- |
| `vis_norm_mode` (`Opt A`) | **`"auto"`** (`auto_corr_floor=0.25`, `min_vis_score=0.60`, `min_vis_agree_ratio=0.55`) | T4 实测在低重叠 `coffee_room` 将证实率由 `16.67% → 34.24%`，Depth MAE 由 `0.1948 → 0.1734 m`（`-11.0%`）；高重叠 `sim_corner`/`sim_r7`（`≥ 42%`）维持严格 `1.2` 门槛不激活 |
| `surface_alpha_threshold` (`Opt B`) | **`0.0`（已证伪淘汰）** | T4 实测设 `0.90` 未能消除 `sim_r7` 顶部不透明拉丝，反而导致 `sim_corner` 产生前景半透明雾（`-1.08 dB`，Depth MAE 翻倍），故正式关闭 |

---

## 四、已验证核心量化表现（Pro 6000 56 组 + T4 6 组 = 62 组）

- **`sim_corner`（强遮挡虚拟仿真）**：`G1` `22.204 dB / 0.1091 m` → **`SE-DGS (surface=0.01)` `23.658 dB (+1.45 dB) / 0.0620 m (-43.2%)`**，边缘深度误差 `-22.4%`。
- **`sim_r7`（精细零件虚拟仿真）**：`G1` `25.397 dB / 0.0105 m` → **`SE-DGS (surface=0.01)` `25.511 dB (+0.11 dB) / 0.0083 m (-21.3%)`**。
- **`coffee_room`（真实公开低重叠）**：`G5_orig` PSNR **`17.743 dB`** / SSIM **`0.6836`** 优于 `G1`（`17.616 dB / 0.6703`）；启用 **`Opt A`（自动低重叠补偿）**后 Depth MAE 降至 **`0.1734 m`**（`optAB` 达 `0.1672 m / 17.712 dB`，优于 `G1` 的 `0.1712 m`）。
- **`selfcap_dual_height_28`（自采双高度）**：`G1` `21.382 dB` vs `G5_orig` `21.050 dB`（受限于手持无真实深度及高反射冲突区域 `47.17%`）。
