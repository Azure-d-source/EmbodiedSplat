# 源码布局

视觉作业在开发机和云 GPU 使用相同的命令行和文件约定。各作业记录冻结的输入、参数及产物，供查看器和工作台使用。 [云 GPU 试跑](../docs/design/cloud-pilot.md)

| 目录 | 阶段与职责 |
| --- | --- |
| `backend/` | **当前正式 v2 五层 DDD 后端**（`src.backend.main:create_app`）：支持 SQLite `local-demo` 与 PostgreSQL `team-prod` 一码双模、鉴权、双载体仿真与 NBV 接口、算力队列、Benchmark 与行业应用中心。 |
| `engines/` | 模型抽象与能力路由层（`ModelRegistry`、`ModelAdapter`、`EmbodiedNBVAdapter`、`MockPipelineAdapter` 等），零 Web 依赖。 |
| `worker_agent/` | 显存解耦 Pull-Mode 算力代理（注册、心跳、租约续期、SHA-256 产物上传）。 |
| `workers/` | 视频抽帧，调用 DA3、COLMAP、Brush、SplatTransform 与留出渲染评估；并包含双载体具身 NBV 规划（[`embodied_nbv.py`](workers/embodied_nbv.py)）与保边 DA3 几何净化 Sim3 注入初始化（[`da3_to_colmap_init.py`](workers/da3_to_colmap_init.py)）。 |
| `web/` | 场景、照片、批次、作业状态、注册覆盖、点云与 3DGS 查看、具身仿真相机取景。 |
| [`web/scan-demo/`](web/scan-demo/) | 具身仿真扫描台简版。24 个机位、RGB-D 采集、点云融合和单物体 3DGS 对照。 |
| `api/` | **历史过渡/遗留区**（早期 SQLite 原型 `src/api/main.py` 与 v1 PG 版 `src/api/platform/`，保留供历史回归测试参考，不再作为主入口）。 |

文件交接与验收依据见 [系统架构](../docs/design/platform-architecture.md)和[实施指南](../docs/design/implementation-guide.md)。

## 本地启动工作台

当前统一使用 `src.backend.main:create_app`（本地 `local-demo` 默认 SQLite，生产 `team-prod` 切换 PostgreSQL）：

```powershell
# 一键启动全栈工作台 + Mock Worker（推荐）
powershell -ExecutionPolicy Bypass -File scripts/start-local.ps1 -WithMockWorker
```

或手动启动：

```powershell
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r src/backend/requirements.txt
npm --prefix src/web ci
npm --prefix src/web run build
.\.venv\Scripts\python.exe -m uvicorn src.backend.main:create_app --factory --host 127.0.0.1 --port 8000
```

打开 [工作台](http://127.0.0.1:8000/) 或 [OpenAPI 文档](http://127.0.0.1:8000/docs)。编辑前端时保留后端进程，在另一个终端执行 `npm --prefix src/web run dev`，Vite 自动转发 `/api` 请求。

> 历史原型说明：早期 `src/api/main.py` 与 `src/api/platform/app.py` 仅保留用于历史回归验证。

启动真实 GPU Worker 时，可使用 `scripts/start-local.ps1 -GpuWorker` 或手动拉起 Pull-Mode 代理：

```powershell
.\.venv\Scripts\python.exe -m src.worker_agent
```

### 查看三维结果与虚拟取景

- 在工作台的 **查看批次** 选择已完成的批次。**点云** 打开该批次的 GLB，支持拖动、缩放、调节点尺寸和重置视角。**3DGS** 从同源 iframe 加载该批次的 SOG，缺少 SOG 时打开 PLY。
- 创建来源为 **虚拟相机** 的场景，打开 **虚拟相机** 标签。用预设或小车机位角度、高度和距离预览取景。点击 **拍摄并上传** 补拍一张，或点击 **环拍并上传 24 张** 完成一圈。上传的照片会自动加入当前布局的待确认批次。
- 点击 **确认照片批次**，分别提交 **多图点云融合** 和 **3DGS 实景重建 → 普通重建**。看到桌上机器人的黄色 **07** 背面徽章后，可移动或旋转展品，捕捉新布局并确认新批次。使用 **查看批次**切换历史，展开 **查看批次的原图顺序** 可在工作台里打开任意原图。 [仿真扫描验收记录](../docs/experiments/sim-scan-demo.md)
- `npm run dev` 和 `npm run build` 从锁定版本的 npm 包复制 SuperSplat 脚本、样式、WASM 和许可到 `public/supersplat/`。生产构建将它们复制到 `dist/supersplat/`，启动 FastAPI 后与工作台同源，浏览无需 CDN。构建会检查 Three.js 仅通过两个三维模块的动态导入加载。

2026 年 11 月 24 日在本机 Edge 验证了上述流程。复用 P3 的真实 GLB 和 32 图 SOG、PLY，验证了点云调参与环绕查看。模拟旧批次晚完成后，正在查看的批次和画布保持稳定。正面、左侧取景上传的两张 RGB PNG 哈希不同，实际 DA3 融合返回 200,000 点，工作台轮询后加载新 GLB。浏览器限制外网访问期间，查看与取景流程未发出外部请求。

## 回归验证

```powershell
.\.venv\Scripts\python.exe -m pip install -r tests/requirements.txt
.\.venv\Scripts\python.exe -m unittest discover -s tests -v
npm --prefix src/web run build
```

## 仿真扫描台简版

准备 Python 3.11+、NumPy、Pillow、SciPy、Node.js，以及项目实测使用的 Brush 0.3.0 和 SplatTransform 3.12.0。在项目根目录运行，指定一个新输出目录和两个工具的实际路径。

```powershell
python src/web/scan-demo/build.py data/sim-workbench-demo `
    --brush 'D:/vision-tools/brush/brush_app.exe' `
    --splat-tool 'D:/vision-tools/node_modules/@playcanvas/splat-transform/bin/cli.mjs'
```

打开生成的 `demo/index.html`。把 `embodiedsplat-scan-demo.zip` 解压到同一目录可直接分享两页演示。原始 RGB、毫米深度图、已知相机参数、两组 PLY 和留出渲染保存在输出目录。页面按选定机位取用生成的 RGB-D，交互时执行点云融合，高斯查看器加载预先训练的环拍模型。 [仿真实测记录](../docs/experiments/public-sample-benchmark.md#仿真扫描台简版)

## 本地视觉作业

先按已验证版本准备 DA3 源码和本机 BASE 权重、PyCOLMAP、Brush，以及需要 SOG 时使用的 Node.js 和 SplatTransform。点云与 3DGS 可以使用各自的 Python 环境。照片作为位置参数按采集顺序输入，每次运行指定一个新输出目录。

```powershell
$photos = @(Get-ChildItem -LiteralPath .\data\frames -File |
    Where-Object Extension -In '.jpg', '.jpeg', '.png' |
    Sort-Object Name | ForEach-Object FullName)
$da3Model = 'D:\vision-models\DA3-BASE'
$brush = 'D:\vision-tools\brush_app.exe'
$splatCli = 'D:\vision-tools\node_modules\@playcanvas\splat-transform\bin\cli.mjs'

# 样例文件名按拍摄顺序编号。先比较首图和前四张。
python .\src\workers\point_cloud.py --model-dir $da3Model --output-dir .\data\point-single $photos[0]
$pointPhotos = $photos | Select-Object -First 4
python .\src\workers\point_cloud.py --model-dir $da3Model --output-dir .\data\point-multi @pointPhotos

# 短轮验证注册、优化和压缩。按画质检查再提高步数。
python .\src\workers\reconstruct_gaussians.py --brush-exe $brush --splat-transform-cli $splatCli --steps 400 --output-dir .\data\gs-smoke @photos
```

点云作业输出 `scene.glb` 与 `manifest.json`，增加 `--with-depth` 可导出深度预览。高斯作业要求照片使用同一相机和画幅，保存 `scene.ply`、注册结果及 `manifest.json`，指定 `--splat-transform-cli` 时追加 `scene.sog`。用独立查看器打开产物。短轮仅用于检查流程，正式画质用固定视角和实际参数验收。

高斯作业可用 `--ssim-weight 0.40` 复现结构损失候选。增加 `--eval-split-every 8` 时，Brush 从已注册照片中留出每八张中的一张，保存最后一个检查点的渲染及 `evaluation/holdout.txt`，并在清单中记录哪些照片参与场景优化。候选间需要锁定相机位姿时，使用同一份已注册目录按云试跑手册的命令训练。 [固定留出视角复跑](../docs/design/cloud-pilot.md#3-固定留出视角和参数调优)

点云作业增加 `--with-raw` 时，会在浏览资产导出前同步保存 `raw.npz`，其中包括有序的 RGB、深度、置信度和相机内外参。直接匹配原始输入顺序。外参使用 OpenCV 世界到相机坐标，深度与置信度保留模型原精度。用仿真真值或已知参照统一尺度后再做几何误差评估。未启用该开关时沿用原 GLB 路线。

- [点云作业](workers/point_cloud.py) · [3DGS 作业](workers/reconstruct_gaussians.py) · [保边 DA3 净化注入](workers/da3_to_colmap_init.py) · [双载体 Embodied-NBV](workers/embodied_nbv.py)
- [工具版本、权重与复现配置](../docs/design/implementation-guide.md)

## 保边 DA3 几何净化与 Sim3 注入

将 `point_cloud.py --with-raw` 导出的 `raw.npz` 进行深度断层剔除、多视重投影一致性过滤与确定性体素采样，再以 COLMAP 稀疏点为锚点拟合 RANSAC Sim3 对齐写入新版 `sparse/0/points3D.bin`（保持原有 `cameras.bin` / `images.bin` 外参不变，并自动校验证明留出帧不混入训练）：

```powershell
python -m src.workers.da3_to_colmap_init `
  --base-registration-dir .\data\registered `
  --raw-npz .\data\point-multi\raw.npz `
  --train-images-list .\data\train_images.txt `
  --holdout-list .\data\holdout.txt `
  --output-registration-dir .\data\registered-purified `
  --mode edge-preserving --target-points 25000 --seed 42
```

## 双载体 Embodied-NBV 仿真规划

[`src/workers/embodied_nbv.py`](workers/embodied_nbv.py) 提供无头仿真的运动学接口与下一最优视角规划器：

- `RoverKinematics`：支持 `0.18 m` 低姿巡航与 `0.36 m` 桅杆原地抬升双高度候选空间，原地抬升动作代价低于长距底盘绕行。
- `ArmKinematics`：通过 `solve_6dof_arm_ik` 求解六轴眼在手机械臂在 `low (0.18 m)` / `mid (0.36 m)` / `overhead (0.56 m)` 三档工作姿态下的关节角 `[q1..q6]` 与加权关节运动代价。
- `EmbodiedNBVPlanner`：基于 3D 体素未观测增益、入射角不确定性增益、30%–60% SfM 共视安全窗奖励与载体运动代价输出完整决策轨迹及 `evaluate_fixed_sequence` 固定序列对照指标。

## 视频抽帧

安装 FFmpeg 及 Python 3.11 或更新版。先对有重叠的短片段按 2 帧/秒试采样，例如从第 0 秒开始的 12 秒，最多取 24 张候选图。

```powershell
python -m src.workers.extract_frames .\data\scene.mp4 --start 0 --duration 12 --fps 2 --max-frames 24 --output-dir .\data\video-candidates
```

输出有序 RGB PNG 和记录原视频 SHA-256、截取参数、FFmpeg 版本的 `manifest.json`。筛掉重复、模糊或缺少重叠的画面后，按采集顺序提交同一组图片至点云或高斯作业。下一轮改采样频率或区间时使用新的输出目录。 [视频抽帧作业](workers/extract_frames.py) · [视频与云端重建](../docs/design/cloud-pilot.md#4-虚拟小车自有视频与预制公开资产)

## 留出视角评估

在含 NumPy、Pillow 和 scikit-image 的 Python 环境运行。冻结留出清单，每行写一个画面文件名。参考目录使用配准准备阶段的 RGB 图，渲染目录只放同批留出画面，文件主名和尺寸保持一致。

```powershell
python -m src.workers.evaluate_renderings --reference-dir .\data\registered\images --render-dir .\data\eval_6000 --holdout-list .\data\holdout.txt --output .\data\eval-6000.json
```

报告记录每张参考图和渲染图的 SHA-256、PSNR、SSIM、强边缘误差，以及均值和各指标最差视角。相同图像的 PSNR 在 JSON 里用空值与精确匹配字段标识。 [评估入口](workers/evaluate_renderings.py) · [精细化验收](../docs/experiments/visual-quality-plan.md)
