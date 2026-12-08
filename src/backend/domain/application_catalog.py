# ruff: noqa: E501
"""Application designs, research references, engineering milestones, and planning estimates."""

from __future__ import annotations

from typing import Literal

from ..schemas.applications import (
    AcademicPaperData,
    ApplicationRoadmapData,
    ApplicationScenarioData,
    BomItemData,
    CarrierMode,
    CostComparisonItemData,
    DeploymentEstimateData,
    DeploymentEstimateRequest,
    HardwareTier,
    PlanStatus,
    RoadmapMilestoneData,
    ScenarioMetricData,
    TeamAchievementData,
    WorkflowStepData,
)

PROJECT_REPO_URL = "https://github.com/Azure-d-source/EmbodiedSplat"

DOMAIN_CATALOG: list[dict[str, str]] = [
    {"id": "smart_campus_building", "label": "智慧楼宇与校园巡检"},
    {"id": "cultural_heritage", "label": "文博浮雕与数字文创"},
    {"id": "industrial_facility", "label": "机房管廊与受限运维"},
    {"id": "embodied_real2sim", "label": "实采数据与重建实验"},
    {"id": "campus_outdoor_plaza", "label": "室外园区与非结构化地形"},
    {"id": "precision_inspection", "label": "机械臂虚拟工位"},
]

PAPER_CATEGORIES: list[dict[str, str]] = [
    {"id": "rover_slam", "label": "小车与移动建图"},
    {"id": "core_3dgs", "label": "视觉几何与重建"},
    {"id": "arm_extension", "label": "机械臂与仿真"},
]

ALLOWED_PLAN_TRANSITIONS: dict[PlanStatus, set[PlanStatus]] = {
    "draft": {"validated", "field_ready", "archived"},
    "validated": {"draft", "field_ready", "deployed", "archived"},
    "field_ready": {"validated", "deployed", "archived"},
    "deployed": {"field_ready", "archived"},
    "archived": {"draft"},
}

HARDWARE_TIER_COSTS_CNY: dict[HardwareTier, int] = {
    "edu_budget": 688,
    "standard_rover": 988,
    "pro_panoramic": 1380,
    "virtual_sim_only": 0,
}

# Legacy illustrative comparison budgets, retained for existing API consumers.
TRADITIONAL_BASELINE_CNY: dict[CarrierMode, int] = {
    "rover_physical": 180_000,
    "hybrid_coop": 260_000,
    "arm_virtual": 220_000,
}


APPLICATION_SCENARIOS: list[ApplicationScenarioData] = [
    ApplicationScenarioData(
        scenario_id="rover-campus-inspection",
        code="APP-01",
        title="校园空间巡检",
        subtitle="沿走廊分段驻停，给每次巡检留下一份可以回看的三维档案。",
        domain="smart_campus_building",
        domain_label="智慧楼宇与校园巡检",
        competition_track="智能城市与交通 · 图像处理与模式识别",
        carrier_mode="rover_physical",
        carrier_label="实体小车",
        feasibility_badge="现场试点方案",
        physical_ready=True,
        summary="沿楼层动线设置固定停位，用车载相机记录门洞、转角和设备间入口。工作台将不同日期的采集批次独立留档，便于运维人员从同一视角复核变化。",
        pain_points=[
            "转角与重复墙面容易造成跟踪中断。",
            "行驶中的模糊帧会降低相机注册成功率。",
        ],
        solution_highlights=[
            "以编码器和 MPU-6050 记录底盘状态，驻停后再拍摄。",
            "保留原片与采集顺序，在工作台筛除模糊帧、检查相邻机位重叠。",
        ],
        hardware_cost_cny=688,
        traditional_cost_cny=180000,
        cost_reduction_pct=99.62,
        recommended_views=32,
        recommended_area_sqm=36.0,
        recommended_tier="edu_budget",
        recommended_compute="local_4060",
        bom_items=[
            BomItemData(
                component="STM32F103C8T6 主控与 PCB 载板",
                spec="参考设计含 OLED、蓝牙接口和降压电路",
                quantity=1,
                unit_cost_cny=86,
                category="控制电路",
                note="电路与引脚见 YuXBai 原理图",
            ),
            BomItemData(
                component="无刷直驱电机与车轮",
                spec="双路编码器，双轮独立驱动",
                quantity=2,
                unit_cost_cny=95,
                category="行走机构",
                note="电机与编码器接口见参考设计",
            ),
            BomItemData(
                component="MPU-6050、3S 电池与机身支架",
                spec="姿态采样、底盘供电与结构固定",
                quantity=1,
                unit_cost_cny=175,
                category="姿态与结构",
                note="参考资料附 v3 支架打印文件",
            ),
            BomItemData(
                component="SJCAM C100+ 相机与安装件",
                spec="独立记录视频，离线导入工作台",
                quantity=1,
                unit_cost_cny=237,
                category="拟选相机",
                note="相机为拟配载荷，安装位置需实车复核",
            ),
        ],
        workflow_steps=[
            WorkflowStepData(
                step=1,
                title="规划巡检停位",
                detail="在转角、门口及设备前预设相机停位。",
                output_artifact="停位与路线清单",
            ),
            WorkflowStepData(
                step=2,
                title="驻停与图像质检",
                detail="记录原片、停位序号和模糊帧。",
                output_artifact="可用帧清单",
            ),
            WorkflowStepData(
                step=3,
                title="相机注册与重建",
                detail="运行 SfM，检查注册情况后训练 3DGS。",
                output_artifact="相机轨迹与空间模型",
            ),
            WorkflowStepData(
                step=4,
                title="复核与归档",
                detail="在浏览器检查遮挡，按批次保存模型。",
                output_artifact="巡检批次与补拍清单",
            ),
        ],
        verified_metrics=[
            ScenarioMetricData(
                label="参考主控",
                value="STM32F103C8T6",
                evidence_source="YuXBai 电路原理图与固件工程",
            ),
            ScenarioMetricData(
                label="姿态反馈",
                value="MPU-6050",
                evidence_source="YuXBai 固件的 IMU 与 DMP 模块",
            ),
            ScenarioMetricData(
                label="直驱零齿隙控制",
                value="100 线霍尔",
                evidence_source="万宝至无刷直驱 + 三环 PID 驻停抓拍",
            ),
        ],
        related_paper_ids=["activesplat-2025", "da3-2026", "photoslam-2024", "hgs-planner-2025", "3dgs-2023"],
        preview_sog_url="/applications/assets/rover-campus-inspection/scene.sog",
        preview_glb_url="/applications/assets/rover-campus-inspection/points.glb",
        preview_source_images=[
            "/applications/assets/rover-campus-inspection/thumb-01.jpg",
            "/applications/assets/rover-campus-inspection/thumb-02.jpg",
            "/applications/assets/rover-campus-inspection/thumb-03.jpg",
        ],
        source_dataset_name="COLMAP South Building（校园教学楼建筑立面）",
        source_dataset_paper="Schönberger & Frahm, Structure-from-Motion Revisited (CVPR 2016)",
        source_dataset_url="https://huggingface.co/datasets/alexmkwizu/colmap-testing-dataset/tree/main/south-building",
        reconstruction_summary="DA3-BASE (ICLR 2026) 150,000 点先验 · 自研 SE-DGS v1.5 (11/20 配准, B1 证实 28.5% / 否决 25.0%) · 6,000 Gaussians · SOG 87.6 KB",
        studio_preset="dl3dv",
        studio_carrier="rover",
    ),
    ApplicationScenarioData(
        scenario_id="rover-heritage-museum",
        code="APP-02",
        title="展厅与藏品建档",
        subtitle="围绕展台采集侧面与背面，在浏览器中复核展品细节。",
        domain="cultural_heritage",
        domain_label="文博展厅与数字文创",
        competition_track="智能教育与文化 · 数字文博与科普交互",
        carrier_mode="rover_physical",
        carrier_label="实体小车",
        feasibility_badge="展厅采集方案",
        physical_ready=True,
        summary="面向校史馆和小型展厅，在允许拍摄的区域沿展台外围停拍。根据展柜反光和现场照明试配偏振镜与补光，将通过质检的影像处理成可交互的展品档案。",
        pain_points=[
            "玻璃反射会遮挡铭文及标签。",
            "只能从一侧接近展柜时，背面常缺少图像。",
        ],
        solution_highlights=[
            "在展柜外记录可达机位、遮挡面和光照条件。",
            "上传不同俯仰角的原片，检查模型背面后制定补拍计划。",
        ],
        hardware_cost_cny=988,
        traditional_cost_cny=85000,
        cost_reduction_pct=98.84,
        recommended_views=28,
        recommended_area_sqm=16.0,
        recommended_tier="standard_rover",
        recommended_compute="local_4060",
        bom_items=[
            BomItemData(
                component="无刷平衡小车底盘",
                spec="主控、双电机、IMU、车体与电池",
                quantity=1,
                unit_cost_cny=451,
                category="基础底盘",
                note="沿用参考设计的控制与结构方案",
            ),
            BomItemData(
                component="相机、存储卡与安装件",
                spec="独立录制展台环拍序列",
                quantity=1,
                unit_cost_cny=327,
                category="成像组件",
                note="根据安装空间和照度选型",
            ),
            BomItemData(
                component="偏振镜、补光与俯仰支架",
                spec="围绕固定展台调节视线与照明方向",
                quantity=1,
                unit_cost_cny=210,
                category="光学附件",
                note="现场试拍后决定偏振与补光角度",
            ),
        ],
        workflow_steps=[
            WorkflowStepData(
                step=1,
                title="勘查展柜",
                detail="记录玻璃反射、展柜高度和允许拍摄区域。",
                output_artifact="采集草图",
            ),
            WorkflowStepData(
                step=2,
                title="环拍与补拍",
                detail="查看展品背面和顶部，补充缺失机位。",
                output_artifact="展品多视角原片",
            ),
            WorkflowStepData(
                step=3,
                title="训练与压缩",
                detail="比较初始化方案，导出浏览器可读的模型。",
                output_artifact="展品 SOG 资产",
            ),
            WorkflowStepData(
                step=4,
                title="展厅复核",
                detail="比较原片与渲染，确认铭文和轮廓的可见性。",
                output_artifact="复核记录与展项",
            ),
        ],
        verified_metrics=[
            ScenarioMetricData(
                label="自采样例",
                value="25 帧",
                evidence_source="平台展厅的自建样件采集记录",
            ),
            ScenarioMetricData(
                label="样例资产",
                value="440.7 KB",
                evidence_source="自建样件 SOG 发布记录",
            ),
            ScenarioMetricData(
                label="初始化对照",
                value="3 组",
                evidence_source="同一自采样件的 400 步 Brush 开发实验",
            ),
        ],
        related_paper_ids=["da3-2026", "gaussmi-2025", "dnsplatter-2025", "colmap-2016"],
        preview_sog_url="/applications/assets/rover-heritage-museum/scene.sog",
        preview_glb_url="/applications/assets/rover-heritage-museum/points.glb",
        preview_source_images=[
            "/applications/assets/rover-heritage-museum/thumb-01.jpg",
            "/applications/assets/rover-heritage-museum/thumb-02.jpg",
            "/applications/assets/rover-heritage-museum/thumb-03.jpg",
        ],
        source_dataset_name="ETH3D Relief（历史建筑石刻浮雕立面）",
        source_dataset_paper="Schöps et al., ETH3D Multi-View Stereo Benchmark (CVPR 2017)",
        source_dataset_url="https://huggingface.co/datasets/alexmkwizu/colmap-testing-dataset/tree/main/relief",
        reconstruction_summary="DA3-BASE (ICLR 2026) 150,000 点先验 · 自研 SE-DGS v1.5 (10/14 配准, B1 证实 46.9% / 否决 13.2%) · 6,000 Gaussians · SOG 85.4 KB · PSNR 19.65 dB",
        studio_preset="self",
        studio_carrier="rover",
    ),
    ApplicationScenarioData(
        scenario_id="rover-confined-corridor",
        code="APP-03",
        title="受限空间双高度采集",
        subtitle="在管廊和机柜通道试配第二个拍摄高度，补充设备上缘视野。",
        domain="industrial_facility",
        domain_label="机房管廊与受限运维",
        competition_track="智能制造与工业互联网 · 设施智能运维",
        carrier_mode="rover_physical",
        carrier_label="实体小车",
        feasibility_badge="双高度设计",
        physical_ready=True,
        summary="为狭长通道设计低位与抬升机位，分别观察设备下缘和顶部。先用仿真比较覆盖，再在现场复核桅杆稳定性、转弯半径和通道净空。",
        pain_points=[
            "低机位容易遗漏上方管线和柜顶。",
            "抬升相机可能改变两轮车的重心和驻停稳定性。",
        ],
        solution_highlights=[
            "保持相同视角数，在仿真布局中比较纯低位与双高度策略。",
            "先验证支架刚度和停车振动，再开展双高度实采。",
        ],
        hardware_cost_cny=1380,
        traditional_cost_cny=240000,
        cost_reduction_pct=99.43,
        recommended_views=48,
        recommended_area_sqm=55.0,
        recommended_tier="pro_panoramic",
        recommended_compute="cloud_h200",
        bom_items=[
            BomItemData(
                component="平衡底盘与测距组件",
                spec="STM32 控制、编码器、电池与测距选件",
                quantity=1,
                unit_cost_cny=580,
                category="机身",
                note="按通道净空复核尺寸",
            ),
            BomItemData(
                component="可调高度支架",
                spec="轻型桅杆、导轨与固定座",
                quantity=1,
                unit_cost_cny=240,
                category="结构扩展",
                note="两档相机高度需完成重心测试",
            ),
            BomItemData(
                component="广角相机与测距附件",
                spec="记录走廊两侧视野并辅助复核间距",
                quantity=1,
                unit_cost_cny=420,
                category="视觉载荷",
                note="视场角与最近对焦距离按现场选型",
            ),
            BomItemData(
                component="照明与离线存储附件",
                spec="分段照明与原片留档",
                quantity=1,
                unit_cost_cny=140,
                category="采集附件",
                note="以现场照明测试确定用量",
            ),
        ],
        workflow_steps=[
            WorkflowStepData(
                step=1,
                title="建立低位基线",
                detail="固定帧数，在虚拟通道采集低位轨迹。",
                output_artifact="基线轨迹",
            ),
            WorkflowStepData(
                step=2,
                title="比较两档高度",
                detail="记录两档机位对顶部与侧面的观察范围。",
                output_artifact="仿真覆盖对照",
            ),
            WorkflowStepData(
                step=3,
                title="现场检查",
                detail="试装支架后复核相机稳定性和通道净空。",
                output_artifact="实车检查记录",
            ),
            WorkflowStepData(
                step=4,
                title="建图与补拍",
                detail="结合未覆盖区域调整下一批机位。",
                output_artifact="管廊模型与盲区清单",
            ),
        ],
        verified_metrics=[
            ScenarioMetricData(
                label="仿真视角预算",
                value="16 个",
                evidence_source="sim_corner 固定帧数对比",
            ),
            ScenarioMetricData(
                label="纯低位顶部召回",
                value="14.83%",
                evidence_source="sim_corner · rover_low16 · CPU 仿真",
            ),
            ScenarioMetricData(
                label="双高度顶部召回",
                value="43.88%",
                evidence_source="sim_corner · rover_mixed16 · CPU 仿真",
            ),
        ],
        related_paper_ids=["dnsplatter-2025", "splatnav-2025", "vggt-slam-2-2026", "rt-guide-2025", "pings-2025"],
        preview_sog_url="/applications/assets/rover-confined-corridor/scene.sog",
        preview_glb_url="/applications/assets/rover-confined-corridor/points.glb",
        preview_source_images=[
            "/applications/assets/rover-confined-corridor/thumb-01.jpg",
            "/applications/assets/rover-confined-corridor/thumb-02.jpg",
            "/applications/assets/rover-confined-corridor/thumb-03.jpg",
        ],
        source_dataset_name="DL3DV Indoor Aisle（真实室内廊道与受限展架空间）",
        source_dataset_paper="Ling et al., DL3DV-10K Indoor Scene Dataset (CVPR 2024)",
        source_dataset_url="https://github.com/DL3DV-10K/Dataset",
        reconstruction_summary="DA3-BASE (ICLR 2026) 200,000 点先验 · 自研 SE-DGS v1.5 + Opt A 自适应激活 (B1 证实 12.6% / 否决 19.6%) · 6,000 Gaussians · SOG 88.8 KB",
        studio_preset="dl3dv",
        studio_carrier="rover",
    ),
    ApplicationScenarioData(
        scenario_id="hybrid-real-to-sim-twin",
        code="APP-04",
        title="实采数据与重建对照",
        subtitle="冻结采集图像和相机位姿，逐组比较稀疏视角下的重建初始化。",
        domain="embodied_real2sim",
        domain_label="实采数据与重建实验",
        competition_track="人工智能应用 · 视觉重建",
        carrier_mode="hybrid_coop",
        carrier_label="实采与实验",
        feasibility_badge="第二轮先导方案",
        physical_ready=True,
        summary="把同一批 RGB 数据分配给 COLMAP、朴素 DA3 和保边 DA3 三组初始化。第二轮先导包已准备训练照片和独立定位的视频留出帧，待训练回传后比较画质与开销。",
        pain_points=[
            "改变机位、点数与训练步数会混淆初始化的效果。",
            "开发样例中的指标难以直接推断新场景表现。",
        ],
        solution_highlights=[
            "两种 DA3 方案使用相同追加点数，并共享相机与训练设置。",
            "训练和留出分开冻结，分别记录准备耗时、训练耗时和图像指标。",
        ],
        hardware_cost_cny=1180,
        traditional_cost_cny=260000,
        cost_reduction_pct=99.55,
        recommended_views=40,
        recommended_area_sqm=30.0,
        recommended_tier="standard_rover",
        recommended_compute="cloud_h200",
        bom_items=[
            BomItemData(
                component="基础采集套件",
                spec="平衡小车底盘、相机与机身安装件",
                quantity=1,
                unit_cost_cny=688,
                category="采集载体",
                note="按基础巡检套件估算",
            ),
            BomItemData(
                component="标定板与尺度参照件",
                spec="记录参考尺寸与相机参数",
                quantity=1,
                unit_cost_cny=260,
                category="标定附件",
                note="每次调整载荷后复核标定",
            ),
            BomItemData(
                component="扩展架与采集附件",
                spec="补充机位高度和固定方式",
                quantity=1,
                unit_cost_cny=232,
                category="科研扩展",
                note="按实际试验设计配置",
            ),
        ],
        workflow_steps=[
            WorkflowStepData(
                step=1,
                title="冻结采集批次",
                detail="保存训练照片、相机参数和独立定位的留出帧。",
                output_artifact="冻结清单",
            ),
            WorkflowStepData(
                step=2,
                title="准备三组种子",
                detail="将朴素和保边 DA3 种子对齐到同一 SfM 坐标系。",
                output_artifact="三组初始化",
            ),
            WorkflowStepData(
                step=3,
                title="同预算训练",
                detail="固定训练步数与随机种子，单列预处理耗时。",
                output_artifact="训练日志",
            ),
            WorkflowStepData(
                step=4,
                title="留出评估",
                detail="比较全图与展品区域指标，记录反光、细边等失败例。",
                output_artifact="对照评估表",
            ),
        ],
        verified_metrics=[
            ScenarioMetricData(
                label="自采训练照片",
                value="26 张",
                evidence_source="第二轮先导包冻结清单",
            ),
            ScenarioMetricData(
                label="独立定位留出",
                value="7 帧",
                evidence_source="在冻结照片地图上定位的视频帧",
            ),
            ScenarioMetricData(
                label="先导训练矩阵",
                value="5 项",
                evidence_source="Koivu 复核、自采三组与 Coffee Room 参考",
            ),
        ],
        related_paper_ids=[
            "da3-2026",
            "dnsplatter-2025",
            "mipsplatting-2024",
            "fisherrf-2024",
        ],
        preview_sog_url="/applications/assets/hybrid-real-to-sim-twin/scene.sog",
        preview_glb_url="/applications/assets/hybrid-real-to-sim-twin/points.glb",
        preview_source_images=[
            "/applications/assets/hybrid-real-to-sim-twin/thumb-01.jpg",
            "/applications/assets/hybrid-real-to-sim-twin/thumb-02.jpg",
            "/applications/assets/hybrid-real-to-sim-twin/thumb-03.jpg",
        ],
        source_dataset_name="Nerfstudio Poster（室内展板与房间多视角实拍）",
        source_dataset_paper="Tancik et al., Nerfstudio (SIGGRAPH 2023)",
        source_dataset_url="https://huggingface.co/datasets/nerfstudioteam/datasets/tree/main/poster",
        reconstruction_summary="DA3-BASE (ICLR 2026) 150,000 点先验 · 自研 SE-DGS v1.5 (12/20 配准 + Opt A 激活, B1 证实 25.6% / 否决 28.6%) · 6,000 Gaussians · SOG 87.0 KB",
        studio_preset="self",
        studio_carrier="rover",
    ),
    ApplicationScenarioData(
        scenario_id="rover-outdoor-courtyard",
        code="APP-05",
        title="室外园区与非结构化林地巡检",
        subtitle="应对树荫光照突变与复杂地表纹理，完成半开放园区与林荫步道的移动建图。",
        domain="campus_outdoor_plaza",
        domain_label="室外园区与非结构化地形",
        competition_track="智能城市与交通 · 园区室外巡检与环境监测",
        carrier_mode="rover_physical",
        carrier_label="实体小车",
        feasibility_badge="室外拓展方案",
        physical_ready=True,
        summary="将无刷平衡小车的应用边界从室内走廊拓展至校园林荫广场与室外园区。借助 DA3 多视角几何先验与 3DGS 视图相关着色，抑制树影斑驳和高频枝叶带来的点云噪点，实现室外路径可交互三维存档。",
        pain_points=[
            "室外强对比树影与逆光会导致传统特征提取密度急剧下降。",
            "非结构化地表、树干遮挡和开阔天际线易造成单目尺度和远景漂浮伪影。",
        ],
        solution_highlights=[
            "利用 DA3-BASE 置信度过滤与保边净化剔除天空及枝叶飞点，稳固林地与建筑立面几何。",
            "通过高摩擦 65mm 宽胎无刷直驱底盘配合驻停稳态抓拍，保障户外碎叶步道采图清晰度。",
        ],
        hardware_cost_cny=988,
        traditional_cost_cny=195000,
        cost_reduction_pct=99.49,
        recommended_views=36,
        recommended_area_sqm=80.0,
        recommended_tier="standard_rover",
        recommended_compute="local_4060",
        bom_items=[
            BomItemData(
                component="YuXBai 零齿隙无刷直驱底盘 + 高摩擦宽胎",
                spec="万宝至 100 线无刷直驱 + 65mm 海绵内胆轮胎",
                quantity=1,
                unit_cost_cny=451,
                category="户外行走底盘",
                note="适应园区砖地与林荫步道微起伏",
            ),
            BomItemData(
                component="SJCAM C100+ 4K 防抖相机 + 遮光罩",
                spec="4K 广角防抖 + 户外强光抑眩光挂载",
                quantity=1,
                unit_cost_cny=327,
                category="独立视觉载荷",
                note="压制逆光与树影频闪过曝",
            ),
            BomItemData(
                component="MPU-6050 姿态稳态触发 + 户外续航电包",
                spec="3S 高倍率动力锂电 + 蓝牙定步距巡航",
                quantity=1,
                unit_cost_cny=210,
                category="供电与姿态",
                note="支持室外连续多航段巡检",
            ),
        ],
        workflow_steps=[
            WorkflowStepData(
                step=1,
                title="划分林地与建筑航段",
                detail="按树干遮挡与光线变化分段规划驻停点位。",
                output_artifact="室外巡检航线",
            ),
            WorkflowStepData(
                step=2,
                title="强光稳态多视角采图",
                detail="避开剧烈逆光晃动，采集 24–36 帧高重叠序列。",
                output_artifact="室外多视角原片",
            ),
            WorkflowStepData(
                step=3,
                title="DA3 去噪与 Brush 3DGS 训练",
                detail="剔除天空飞点并重建林地地表、树干与周边建筑。",
                output_artifact="室外点云与 SOG 模型",
            ),
            WorkflowStepData(
                step=4,
                title="园区数字档案复核",
                detail="在浏览器检查树荫盲区与通道可达性并留档对比。",
                output_artifact="园区三维巡检档案",
            ),
        ],
        verified_metrics=[
            ScenarioMetricData(
                label="DA3 几何点云",
                value="150,000 点",
                evidence_source="Nerfstudio Redwoods2 · RTX 4060 2.98s 实测",
            ),
            ScenarioMetricData(
                label="3DGS 高斯数",
                value="18,619 簇",
                evidence_source="Brush 4500 步实测重建",
            ),
            ScenarioMetricData(
                label="SOG 极致压缩",
                value="14.51× (296 KB)",
                evidence_source="PlayCanvas splat-transform 实测输出",
            ),
        ],
        related_paper_ids=["da3-2026", "splatnav-2025", "rt-guide-2025", "3dgs-2023", "sog-2025"],
        preview_sog_url="/applications/assets/rover-outdoor-courtyard/scene.sog",
        preview_glb_url="/applications/assets/rover-outdoor-courtyard/points.glb",
        preview_source_images=[
            "/applications/assets/rover-outdoor-courtyard/thumb-01.jpg",
            "/applications/assets/rover-outdoor-courtyard/thumb-02.jpg",
            "/applications/assets/rover-outdoor-courtyard/thumb-03.jpg",
        ],
        source_dataset_name="Nerfstudio Redwoods2（户外林地与校园非结构化地形）",
        source_dataset_paper="Tancik et al., Nerfstudio (SIGGRAPH 2023)",
        source_dataset_url="https://huggingface.co/datasets/nerfstudioteam/datasets/tree/main/redwoods2",
        reconstruction_summary="DA3-BASE (ICLR 2026) 150,000 点先验 · 自研 SE-DGS v1.5 (11/20 配准 + Opt A 激活, B1 证实 17.1% / 否决 8.7%) · 6,000 Gaussians · SOG 86.7 KB",
        studio_preset="dl3dv",
        studio_carrier="rover",
    ),
    ApplicationScenarioData(
        scenario_id="arm-virtual-inspection",
        code="APP-06",
        title="机械臂眼在手仿真",
        subtitle="在虚拟工位设计腕部相机的观测轨迹，检验遮挡与覆盖。",
        domain="precision_inspection",
        domain_label="机械臂虚拟工位",
        competition_track="智能制造与工业互联网 · 前瞻仿真拓展接口",
        carrier_mode="arm_virtual",
        carrier_label="机械臂仿真",
        feasibility_badge="虚拟工位",
        physical_ready=False,
        summary="将相机放在虚拟机械臂末端，在同一模型上比较等距环绕与主动选视。导出相机外参和覆盖结果，作为未来选型、标定与真机联调的输入。",
        pain_points=[
            "工件凹槽和背面容易被固定拍摄轨迹遮挡。",
            "虚拟可见机位需要再通过真机的可达性和安全校验。",
        ],
        solution_highlights=[
            "固定布景、视角预算与可达候选集，观察两种策略的表面召回变化。",
            "保留虚拟相机轨迹及其坐标约定，用于复核后续手眼标定。",
        ],
        hardware_cost_cny=0,
        traditional_cost_cny=220000,
        cost_reduction_pct=100.0,
        recommended_views=24,
        recommended_area_sqm=4.0,
        recommended_tier="virtual_sim_only",
        recommended_compute="local_4060",
        bom_items=[
            BomItemData(
                component="虚拟机械臂与场景",
                spec="工作台内置模型和样例",
                quantity=1,
                unit_cost_cny=0,
                category="仿真模块",
                note="使用现有计算设备",
            ),
            BomItemData(
                component="虚拟腕部相机",
                spec="相机参数与可视范围配置",
                quantity=1,
                unit_cost_cny=0,
                category="相机模型",
                note="仅用于软件预演",
            ),
            BomItemData(
                component="相机轨迹导出",
                spec="记录相机位姿与坐标约定",
                quantity=1,
                unit_cost_cny=0,
                category="数据导出",
                note="控制器适配与实机另行评估",
            ),
        ],
        workflow_steps=[
            WorkflowStepData(
                step=1,
                title="布置工位",
                detail="选择样件，设置相机参数与候选机位。",
                output_artifact="虚拟工位",
            ),
            WorkflowStepData(
                step=2,
                title="生成基线轨迹",
                detail="等距采样并记录可见表面。",
                output_artifact="固定轨迹覆盖",
            ),
            WorkflowStepData(
                step=3,
                title="比较主动选视",
                detail="保持视角预算相同，检查背面、顶部的覆盖。",
                output_artifact="两种策略对照",
            ),
            WorkflowStepData(
                step=4,
                title="导出与复核",
                detail="记录相机坐标、观察顺序与机位。",
                output_artifact="离线预演轨迹",
            ),
        ],
        verified_metrics=[
            ScenarioMetricData(
                label="仿真视角预算",
                value="16 个",
                evidence_source="sim_corner 眼在手相机基准",
            ),
            ScenarioMetricData(
                label="等距环绕表面召回",
                value="92.95%",
                evidence_source="sim_corner · arm_fixed16 · CPU 仿真",
            ),
            ScenarioMetricData(
                label="主动选视表面召回",
                value="96.21%",
                evidence_source="sim_corner · arm_nbv16 · CPU 仿真",
            ),
        ],
        related_paper_ids=["objsplat-2026", "manisplat-2026", "robosplat-2025", "gennbv-2024"],
        preview_sog_url="/applications/assets/arm-virtual-inspection/scene.sog",
        preview_glb_url="/applications/assets/arm-virtual-inspection/points.glb",
        preview_source_images=[
            "/applications/assets/arm-virtual-inspection/thumb-01.jpg",
            "/applications/assets/arm-virtual-inspection/thumb-02.jpg",
            "/applications/assets/arm-virtual-inspection/thumb-03.jpg",
        ],
        source_dataset_name="EmbodiedSplat Close-Up Calibration Cube（近景标定样件多视角精密巡检）",
        source_dataset_paper="EmbodiedSplat Close-Up Multi-View Calibration & SE-DGS v1.5 Evaluation",
        source_dataset_url="https://github.com/Azure-d-source/EmbodiedSplat",
        reconstruction_summary="DA3-BASE (ICLR 2026) 150,000 点先验 · 自研 SE-DGS v1.5 (20/20 全视角配准, B1 否决反光背景 78.6% 保留有效目标) · 6,000 Gaussians · SOG 84.5 KB",
        studio_preset="calibration",
        studio_carrier="arm",
    ),
]


ACADEMIC_PAPERS: list[AcademicPaperData] = [
    AcademicPaperData(
        paper_id="da3-2026",
        short_name="Depth Anything 3 (DA3)",
        title="Depth Anything 3: Recovering the Visual Space from Any Views",
        authors="Haotong Lin, Sili Chen, Junhao Liew, Donny Y. Chen, Zhenyu Li, Guang Shi, Jiashi Feng, Bingyi Kang",
        venue="ICLR 2026 Oral",
        year=2026,
        arxiv_id="arXiv:2511.10647",
        paper_url="https://arxiv.org/abs/2511.10647",
        category="core_3dgs",
        category_label="视觉几何与重建",
        carrier_tags=["core_vision", "pose_camera", "mobile_rover"],
        domain_tags=["smart_campus_building", "cultural_heritage", "embodied_real2sim"],
        core_method="通过深度与射线联合预测，从单张或多张图像恢复空间一致的几何。",
        practical_value="提供深度、位姿与点云先验，适合检查稀疏输入的初始化质量。",
        platform_alignment="已用于几何初始化先导。第二轮冻结 COLMAP、原始 DA3 与保边 DA3 配置，训练结果待回传。",
        key_metric="ICLR 2026 Oral",
    ),
    AcademicPaperData(
        paper_id="activesplat-2025",
        short_name="ActiveSplat",
        title="ActiveSplat: High-Fidelity Scene Reconstruction through Active Gaussian Splatting",
        authors="Yuetao Li, Zijia Kuang, Ting Li, Qun Hao, Zike Yan, Guyue Zhou, Shaohui Zhang",
        venue="IEEE RA-L 2025",
        year=2025,
        arxiv_id="arXiv:2410.21955",
        paper_url="https://arxiv.org/abs/2410.21955",
        category="rover_slam",
        category_label="小车与移动建图",
        carrier_tags=["mobile_rover", "active_nbv", "real_world"],
        domain_tags=["smart_campus_building", "industrial_facility", "embodied_real2sim"],
        core_method="结合高斯地图与稀疏拓扑，分层规划全局探索和局部补拍。",
        practical_value="将候选停位的可达性与视角信息增益一起评估。",
        platform_alignment="小车主动采集的规划参考，可用于设计同等帧预算下的选位对照。",
        key_metric="IEEE RA-L 2025",
    ),
    AcademicPaperData(
        paper_id="vggt-2025",
        short_name="VGGT",
        title="VGGT: Visual Geometry Grounded Transformer",
        authors="Jianyuan Wang, Minghao Chen, Nikita Karaev, Andrea Vedaldi, Christian Rupprecht, David Novotny",
        venue="CVPR 2025 · Best Paper",
        year=2025,
        arxiv_id="arXiv:2503.11651",
        paper_url="https://openaccess.thecvf.com/content/CVPR2025/html/Wang_VGGT_Visual_Geometry_Grounded_Transformer_CVPR_2025_paper.html",
        category="core_3dgs",
        category_label="视觉几何与重建",
        carrier_tags=["core_vision", "pose_camera"],
        domain_tags=["smart_campus_building", "embodied_real2sim"],
        core_method="在一次前向推理中估计相机参数、深度、点图和点轨迹。",
        practical_value="可以同时检查单目影像的位姿与稠密几何，为 DA3 提供可对照的几何先验。",
        platform_alignment="建议在同一组自采训练视角上与 DA3、COLMAP 比较配准成功率、几何误差和耗时。",
        key_metric="CVPR 2025 · Best Paper",
    ),
    AcademicPaperData(
        paper_id="objsplat-2026",
        short_name="ObjSplat",
        title="ObjSplat: Geometry-Aware Gaussian Surfels for Active Object Reconstruction",
        authors="Yuetao Li, Zhizhou Jia, Yu Zhang, Qun Hao, Shaohui Zhang",
        venue="IEEE T-ASE 2026",
        year=2026,
        arxiv_id="arXiv:2601.06997",
        paper_url="https://arxiv.org/abs/2601.06997",
        category="arm_extension",
        category_label="机械臂与仿真",
        carrier_tags=["robotic_arm", "active_nbv"],
        domain_tags=["precision_inspection"],
        core_method="用高斯面元和遮挡感知评分选位，并通过多步前瞻规划重建目标。",
        practical_value="将外观、封闭网格与采集路径放在同一物体级任务里考察。",
        platform_alignment="为机械臂眼在手仿真的遮挡评价、覆盖率和路径代价提供直接参考。",
        key_metric="IEEE T-ASE 2026",
    ),
    AcademicPaperData(
        paper_id="photoslam-2024",
        short_name="Photo-SLAM",
        title="Photo-SLAM: Real-time Simultaneous Localization and Photorealistic Mapping for Monocular, Stereo, and RGB-D Cameras",
        authors="Huajian Huang, Longwei Li, Hui Cheng, Sai-Kit Yeung",
        venue="CVPR 2024",
        year=2024,
        arxiv_id="arXiv:2311.16728",
        paper_url="https://arxiv.org/abs/2311.16728",
        category="rover_slam",
        category_label="小车与移动建图",
        carrier_tags=["mobile_rover", "pose_camera", "real_world"],
        domain_tags=["smart_campus_building", "industrial_facility"],
        core_method="利用几何特征定位，结合高斯图元在线更新外观。",
        practical_value="论文覆盖单目、双目和 RGB-D，可区分传感器输入与算力条件。",
        platform_alignment="和当前离线注册流程对照，评估在线单目定位的关键帧选择与延迟。",
        key_metric="CVPR 2024",
    ),
    AcademicPaperData(
        paper_id="mapanything-2026",
        short_name="MapAnything",
        title="MapAnything: Universal Feed-Forward Metric 3D Reconstruction",
        authors="Nikhil Keetha, Norman Müller, Johannes Schönberger 等",
        venue="3DV 2026",
        year=2026,
        arxiv_id="arXiv:2509.13414",
        paper_url="https://arxiv.org/abs/2509.13414",
        category="core_3dgs",
        category_label="视觉几何与重建",
        carrier_tags=["core_vision", "pose_camera"],
        domain_tags=["industrial_facility", "embodied_real2sim"],
        core_method="用一个前向模型根据图像及可选内参、姿态或深度恢复米制几何。",
        practical_value="支持利用已知标定或深度提高尺度一致性。",
        platform_alignment="可用标定板或已知长度检查尺度误差，并记录额外输入对结果的影响。",
        key_metric="3DV 2026",
    ),
    AcademicPaperData(
        paper_id="rt-guide-2025",
        short_name="RT-GuIDE",
        title="RT-GuIDE: Real-Time Gaussian Splatting for Information-Driven Exploration",
        authors="Yuezhan Tao, Dexter Ong, Varun Murali, Igor Spasojevic, Pratik Chaudhari, Vijay Kumar",
        venue="IEEE RA-L 2025",
        year=2025,
        arxiv_id="arXiv:2409.18122",
        paper_url="https://arxiv.org/abs/2409.18122",
        category="rover_slam",
        category_label="小车与移动建图",
        carrier_tags=["mobile_rover", "active_nbv", "real_world"],
        domain_tags=["smart_campus_building", "industrial_facility"],
        core_method="用高斯地图估计观测收益并并行规划探索路径。",
        practical_value="论文包含闭环仿真与实景实验，可参考运行时与视角分数的评测设计。",
        platform_alignment="为小车驻停采集设计地图完成度、几何质量和规划耗时三个指标。",
        key_metric="IEEE RA-L 2025",
    ),
    AcademicPaperData(
        paper_id="vggt-slam-2-2026",
        short_name="VGGT-SLAM 2.0",
        title="VGGT-SLAM 2.0: Real-time Dense Feed-forward Scene Reconstruction",
        authors="Dominic Maggio, Luca Carlone",
        venue="arXiv 预印本 · 2026",
        year=2026,
        arxiv_id="arXiv:2601.19887",
        paper_url="https://arxiv.org/abs/2601.19887",
        category="rover_slam",
        category_label="小车与移动建图",
        carrier_tags=["mobile_rover", "pose_camera", "real_world"],
        domain_tags=["smart_campus_building", "industrial_facility"],
        core_method="用因子图增量对齐 VGGT 子地图，并用注意力特征验证回环候选。",
        practical_value="作者报告普通 RGB 输入和地面机器人 Jetson Thor 机载实验。",
        platform_alignment="适合对照长走廊分段配准和回访定位，复现时应单列设备与运行成本。",
        key_metric="arXiv 预印本 · 2026",
    ),
    AcademicPaperData(
        paper_id="manisplat-2026",
        short_name="ManiSplat",
        title="ManiSplat: Manipulation Trajectory Synthesis from Monocular Video via Decoupled 3D Gaussian Splatting",
        authors="Wenhao Hu, Haonan Zhou, Liu Liu, Yun Du, Xinjie Wang, Ziang Li, Zhizhong Su, Gaoang Wang",
        venue="IJCAI 2026",
        year=2026,
        arxiv_id="IJCAI Proceedings",
        paper_url="https://ijcai.org/proceedings/2026/133",
        category="arm_extension",
        category_label="机械臂与仿真",
        carrier_tags=["robotic_arm", "core_vision"],
        domain_tags=["precision_inspection", "embodied_real2sim"],
        core_method="从单目第一视角视频中分开建模机械臂、物体与背景，并进行时空对齐。",
        practical_value="可构建用于轨迹合成的可控仿真场景。",
        platform_alignment="为虚拟工位中的物体、机械臂和相机分别建模提供新参考。",
        key_metric="IJCAI 2026",
    ),
    AcademicPaperData(
        paper_id="splatnav-2025",
        short_name="Splat-Nav",
        title="Splat-Nav: Safe Real-Time Robot Navigation in Gaussian Splatting Maps",
        authors="Timothy Chen, Ola Shorinwa, Joseph Bruno 等",
        venue="IEEE T-RO 2025",
        year=2025,
        arxiv_id="arXiv:2403.02751",
        paper_url="https://arxiv.org/abs/2403.02751",
        category="rover_slam",
        category_label="小车与移动建图",
        carrier_tags=["mobile_rover", "pose_camera", "real_world"],
        domain_tags=["smart_campus_building", "industrial_facility"],
        core_method="从高斯地图构建可通行走廊，并利用机载 RGB 图像定位。",
        practical_value="将地图定位、碰撞约束和路径生成拆成可测模块。",
        platform_alignment="用于规划受限空间动线的参考，实车仍需标定底盘和测量净空。",
        key_metric="IEEE T-RO 2025",
    ),
    AcademicPaperData(
        paper_id="gaussmi-2025",
        short_name="GauSS-MI",
        title="GauSS-MI: Gaussian Splatting Shannon Mutual Information for Active 3D Reconstruction",
        authors="Yuhan Xie, Yixi Cai, Yinqiang Zhang, Lei Yang, Jia Pan",
        venue="RSS 2025",
        year=2025,
        arxiv_id="arXiv:2504.21067",
        paper_url="https://arxiv.org/abs/2504.21067",
        category="rover_slam",
        category_label="小车与移动建图",
        carrier_tags=["mobile_rover", "active_nbv"],
        domain_tags=["cultural_heritage", "smart_campus_building"],
        core_method="用香农互信息给新视角排序，优先补拍外观不确定的区域。",
        practical_value="为几何覆盖之外的视觉质量提供候选机位评分。",
        platform_alignment="可作为 NBV 对照，按相同帧数比较留出视图质量。",
        key_metric="RSS 2025",
    ),
    AcademicPaperData(
        paper_id="dnsplatter-2025",
        short_name="DN-Splatter",
        title="DN-Splatter: Depth and Normal Priors for Gaussian Splatting and Meshing",
        authors="Matias Turkulainen, Xuqian Ren, Iaroslav Melekhov, Otto Seiskari, Esa Rahtu, Juho Kannala",
        venue="WACV 2025",
        year=2025,
        arxiv_id="arXiv:2403.17822",
        paper_url="https://arxiv.org/abs/2403.17822",
        category="core_3dgs",
        category_label="视觉几何与重建",
        carrier_tags=["core_vision", "mobile_rover", "real_world"],
        domain_tags=["cultural_heritage", "industrial_facility", "embodied_real2sim"],
        core_method="在高斯优化中加入深度和法向约束，并支持提取网格。",
        practical_value="为弱纹理室内表面提供可检验的几何约束。",
        platform_alignment="已纳入首轮室内重建对照。按场景查看图像指标与深度代理误差。",
        key_metric="WACV 2025",
    ),
    AcademicPaperData(
        paper_id="hgs-planner-2025",
        short_name="HGS-Planner",
        title="HGS-Planner: Hierarchical Planning Framework for Active Scene Reconstruction Using 3D Gaussian Splatting",
        authors="Zijun Xu, Rui Jin, Ke Wu, Yi Zhao 等",
        venue="ICRA 2025",
        year=2025,
        arxiv_id="arXiv:2409.17624",
        paper_url="https://arxiv.org/abs/2409.17624",
        category="rover_slam",
        category_label="小车与移动建图",
        carrier_tags=["mobile_rover", "active_nbv", "real_world"],
        domain_tags=["smart_campus_building", "industrial_facility"],
        core_method="对 RGB-D 高斯地图分层选位，同时考虑全局探索和局部重建。",
        practical_value="公开仿真和实机实验，可追踪轨迹和地图覆盖。",
        platform_alignment="对照小车停位策略，衡量相同采集预算下的覆盖率和路径长度。",
        key_metric="ICRA 2025",
    ),
    AcademicPaperData(
        paper_id="pings-2025",
        short_name="PINGS",
        title="PINGS: Gaussian Splatting Meets Distance Fields within a Point-Based Implicit Neural Map",
        authors="Yue Pan, Xingguang Zhong, Liren Jin, Louis Wiesmann, Marija Popovic, Jens Behley, Cyrill Stachniss",
        venue="RSS 2025",
        year=2025,
        arxiv_id="RSS Open Access",
        paper_url="https://roboticsproceedings.org/rss21/p040.html",
        category="rover_slam",
        category_label="小车与移动建图",
        carrier_tags=["mobile_rover", "core_vision", "real_world"],
        domain_tags=["smart_campus_building", "industrial_facility"],
        core_method="联合视觉和 LiDAR，将高斯外观与符号距离场放在同一张地图中。",
        practical_value="把区域外观和可测的表面几何一起表示。",
        platform_alignment="用于评估今后引入测距传感器的收益，可和现有纯视觉采集对照。",
        key_metric="RSS 2025",
    ),
    AcademicPaperData(
        paper_id="robosplat-2025",
        short_name="RoboSplat",
        title="Novel Demonstration Generation with Gaussian Splatting Enables Robust One-Shot Manipulation",
        authors="Sizhe Yang, Wenye Yu, Jia Zeng, Jun Lv, Kerui Ren, Cewu Lu, Dahua Lin, Jiangmiao Pang",
        venue="RSS 2025",
        year=2025,
        arxiv_id="arXiv:2504.13175",
        paper_url="https://roboticsproceedings.org/rss21/p146.html",
        category="arm_extension",
        category_label="机械臂与仿真",
        carrier_tags=["robotic_arm", "core_vision", "real_world"],
        domain_tags=["precision_inspection"],
        core_method="通过编辑物体与机器人相关的三维高斯生成多样化操作示范。",
        practical_value="提供从少量实拍示范扩展多视角训练数据的方式。",
        platform_alignment="为后续合成眼在手训练视图提供参考，当前仿真以选位与可达性分析为主。",
        key_metric="RSS 2025",
    ),
    AcademicPaperData(
        paper_id="splatam-2024",
        short_name="SplaTAM",
        title="SplaTAM: Splat, Track & Map 3D Gaussians for Dense RGB-D SLAM",
        authors="Nikhil Keetha, Jay Karhade, Krishna Murthy Jatavallabhula 等",
        venue="CVPR 2024",
        year=2024,
        arxiv_id="arXiv:2312.02126",
        paper_url="https://arxiv.org/abs/2312.02126",
        category="rover_slam",
        category_label="小车与移动建图",
        carrier_tags=["mobile_rover", "pose_camera", "real_world"],
        domain_tags=["industrial_facility", "smart_campus_building"],
        core_method="使用 RGB-D 帧和渲染残差更新相机轨迹与稠密高斯地图。",
        practical_value="深度观测和地图覆盖共同约束跟踪与建图。",
        platform_alignment="为仿真 RGB-D 输入提供对照，便于和实体小车单目方案逐项比较。",
        key_metric="CVPR 2024",
    ),
    AcademicPaperData(
        paper_id="fisherrf-2024",
        short_name="FisherRF",
        title="FisherRF: Active View Selection and Mapping with Radiance Fields Using Fisher Information",
        authors="Wen Jiang, Boshu Lei, Kostas Daniilidis",
        venue="ECCV 2024 Oral",
        year=2024,
        arxiv_id="arXiv:2311.17874",
        paper_url="https://www.ecva.net/papers/eccv_2024/papers_ECCV/papers/02130.pdf",
        category="rover_slam",
        category_label="小车与移动建图",
        carrier_tags=["mobile_rover", "active_nbv", "robotic_arm"],
        domain_tags=["embodied_real2sim", "precision_inspection"],
        core_method="利用 Fisher 信息估计观测对辐射场参数的预期约束。",
        practical_value="可为候选位姿赋予信息增益分数。",
        platform_alignment="可和均匀选位、覆盖率启发式一起做主动采集对照。",
        key_metric="ECCV 2024 Oral",
    ),
    AcademicPaperData(
        paper_id="mipsplatting-2024",
        short_name="Mip-Splatting",
        title="Mip-Splatting: Alias-free 3D Gaussian Splatting",
        authors="Zehao Yu, Anpei Chen, Binbin Huang, Torsten Sattler, Andreas Geiger",
        venue="CVPR 2024 · Best Student Paper",
        year=2024,
        arxiv_id="arXiv:2311.16493",
        paper_url="https://arxiv.org/abs/2311.16493",
        category="core_3dgs",
        category_label="视觉几何与重建",
        carrier_tags=["core_vision"],
        domain_tags=["smart_campus_building", "cultural_heritage", "embodied_real2sim"],
        core_method="通过三维平滑和二维 Mip 滤波抑制采样率变化导致的锯齿。",
        practical_value="适用于回看近远不同的展厅图片与浏览器缩放效果。",
        platform_alignment="作为多尺度渲染对照，可评估贴近和拉远时的纹理稳定性。",
        key_metric="CVPR 2024 · Best Student Paper",
    ),
    AcademicPaperData(
        paper_id="2dgs-2024",
        short_name="2D Gaussian Splatting",
        title="2D Gaussian Splatting for Geometrically Accurate Radiance Fields",
        authors="Binbin Huang, Zehao Yu, Anpei Chen, Andreas Geiger, Shenghua Gao",
        venue="SIGGRAPH 2024",
        year=2024,
        arxiv_id="arXiv:2403.17888",
        paper_url="https://arxiv.org/abs/2403.17888",
        category="core_3dgs",
        category_label="视觉几何与重建",
        carrier_tags=["core_vision"],
        domain_tags=["industrial_facility", "cultural_heritage", "embodied_real2sim"],
        core_method="用二维高斯面元表示表面，并对深度畸变与法向一致性施加约束。",
        practical_value="适合评估物体轮廓和表面几何。",
        platform_alignment="作为重建对照，配合同组训练视角观察边缘与表面平整度。",
        key_metric="SIGGRAPH 2024",
    ),
    AcademicPaperData(
        paper_id="gennbv-2024",
        short_name="GenNBV",
        title="GenNBV: Generalizable Next-Best-View Policy for Active 3D Reconstruction",
        authors="Xiao Chen, Quanyi Li, Tai Wang, Tianfan Xue, Jiangmiao Pang",
        venue="CVPR 2024",
        year=2024,
        arxiv_id="arXiv:2402.16174",
        paper_url="https://arxiv.org/abs/2402.16174",
        category="arm_extension",
        category_label="机械臂与仿真",
        carrier_tags=["robotic_arm", "active_nbv"],
        domain_tags=["precision_inspection", "embodied_real2sim"],
        core_method="在仿真中训练无人机的通用下一最佳视角策略，使用五维动作空间。",
        practical_value="将观测表示、动作空间与覆盖奖励纳入同一评价流程。",
        platform_alignment="机械臂仿真可参考其评价设计，动作改用受关节限位约束的候选位姿。",
        key_metric="CVPR 2024",
    ),
    AcademicPaperData(
        paper_id="3dgs-2023",
        short_name="3D Gaussian Splatting",
        title="3D Gaussian Splatting for Real-Time Radiance Field Rendering",
        authors="Bernhard Kerbl, Georgios Kopanas, Thomas Leimkühler, George Drettakis",
        venue="SIGGRAPH 2023 · ACM TOG",
        year=2023,
        arxiv_id="arXiv:2308.04079",
        paper_url="https://arxiv.org/abs/2308.04079",
        category="core_3dgs",
        category_label="视觉几何与重建",
        carrier_tags=["core_vision", "real_world"],
        domain_tags=["smart_campus_building", "cultural_heritage", "embodied_real2sim"],
        core_method="用可优化、可渲染的各向异性三维高斯表达场景外观。",
        practical_value="从多视角图像重建可交互浏览的照片级场景。",
        platform_alignment="平台采用高斯场景表示，可通过公开展厅查看 SOG 压缩后的样例。",
        key_metric="SIGGRAPH 2023 · ACM TOG",
    ),
    AcademicPaperData(
        paper_id="colmap-2016",
        short_name="COLMAP (SfM)",
        title="Structure-from-Motion Revisited",
        authors="Johannes L. Schönberger, Jan-Michael Frahm",
        venue="CVPR 2016",
        year=2016,
        arxiv_id="CVF Open Access",
        paper_url="https://openaccess.thecvf.com/content_cvpr_2016/html/Schonberger_Structure-from-Motion_Revisited_CVPR_2016_paper.html",
        category="core_3dgs",
        category_label="视觉几何与重建",
        carrier_tags=["core_vision", "pose_camera"],
        domain_tags=["smart_campus_building", "cultural_heritage", "industrial_facility"],
        core_method="通过图像匹配、几何验证、增量三角化和平差重建相机姿态与稀疏结构。",
        practical_value="视角注册率、重投影误差和轨迹都能进入质检。",
        platform_alignment="已用作位姿及稀疏点云基线，并与 DA3 点云对齐形成初始化对照。",
        key_metric="CVPR 2016",
    ),
    AcademicPaperData(
        paper_id="sog-2025",
        short_name="PlayCanvas SOG & Brush",
        title="SOG: Self-Organizing Gaussians & Open-Source Web 3DGS Delivery (SuperSplat / Brush)",
        authors="PlayCanvas Team & Arthur Brussee (Brush v0.3.0)",
        venue="Open-Source Web3D · 2025",
        year=2025,
        arxiv_id="PlayCanvas SOG Spec",
        paper_url="https://blog.playcanvas.com/playcanvas-open-sources-sog-format-for-gaussian-splatting/",
        category="core_3dgs",
        category_label="视觉几何与重建",
        carrier_tags=["core_vision", "real_world"],
        domain_tags=["smart_campus_building", "cultural_heritage", "embodied_real2sim"],
        core_method="将无序 3DGS 高斯属性组织为二维空间自组织纹理并进行分块压缩，实现浏览器端低带宽秒级解码渲染。",
        practical_value="把数十 MiB 的原始 PLY 高斯资产压至 1–3 MiB，支撑 10 Mb/s 限速网络 2.58 s 首帧交互漫游。",
        platform_alignment="直接构成平台末端交付与公开展厅核心链路（Brush 训练 → SplatTransform SOG 压缩 → SuperSplat 同源浏览）。",
        key_metric="24.55 MiB → 1.89 MiB (13× 压缩)",
    ),
]

# Verified multi-link resources (PDF, official repo/project page, 5-stage pipeline role)
_PAPER_ENRICHMENT: dict[str, dict[str, str | None]] = {
    "da3-2026": {
        "pdf_url": "https://arxiv.org/pdf/2511.10647",
        "code_url": "https://github.com/ByteDance-Seed/Depth-Anything-3",
        "pipeline_stage": "03 点云几何 DA3",
    },
    "activesplat-2025": {
        "pdf_url": "https://arxiv.org/pdf/2410.21955",
        "code_url": "https://li-yuetao.github.io/ActiveSplat/",
        "pipeline_stage": "01 主动规划 NBV",
    },
    "vggt-2025": {
        "pdf_url": "https://arxiv.org/pdf/2503.11651",
        "code_url": "https://github.com/facebookresearch/vggt",
        "pipeline_stage": "03 点云几何 DA3",
    },
    "objsplat-2026": {
        "pdf_url": "https://arxiv.org/pdf/2601.06997",
        "code_url": "https://li-yuetao.github.io/ObjSplat-page/",
        "pipeline_stage": "01 主动规划 NBV",
    },
    "photoslam-2024": {
        "pdf_url": "https://arxiv.org/pdf/2311.16728",
        "code_url": "https://github.com/HuajianUP/Photo-SLAM",
        "pipeline_stage": "02 相机位姿 SfM",
    },
    "mapanything-2026": {
        "pdf_url": "https://arxiv.org/pdf/2509.13414",
        "code_url": "https://github.com/facebookresearch/map-anything",
        "pipeline_stage": "03 点云几何 DA3",
    },
    "rt-guide-2025": {
        "pdf_url": "https://arxiv.org/pdf/2409.18122",
        "code_url": "https://github.com/KumarRobotics/RT-GuIDE",
        "pipeline_stage": "01 主动规划 NBV",
    },
    "vggt-slam-2-2026": {
        "pdf_url": "https://arxiv.org/pdf/2601.19887",
        "code_url": "https://arxiv.org/abs/2601.19887",
        "pipeline_stage": "02 相机位姿 SfM",
    },
    "manisplat-2026": {
        "pdf_url": "https://www.ijcai.org/proceedings/2026/0133.pdf",
        "code_url": "https://ijcai.org/proceedings/2026/133",
        "pipeline_stage": "04 高斯重建 3DGS",
    },
    "splatnav-2025": {
        "pdf_url": "https://arxiv.org/pdf/2403.02751",
        "code_url": "https://github.com/StanfordMSL/SplatNav",
        "pipeline_stage": "05 轻量化与导航",
    },
    "gaussmi-2025": {
        "pdf_url": "https://arxiv.org/pdf/2504.21067",
        "code_url": "https://arxiv.org/abs/2504.21067",
        "pipeline_stage": "01 主动规划 NBV",
    },
    "dnsplatter-2025": {
        "pdf_url": "https://arxiv.org/pdf/2403.17822",
        "code_url": "https://github.com/maturk/dn-splatter",
        "pipeline_stage": "04 高斯重建 3DGS",
    },
    "hgs-planner-2025": {
        "pdf_url": "https://arxiv.org/pdf/2409.17624",
        "code_url": "https://arxiv.org/abs/2409.17624",
        "pipeline_stage": "01 主动规划 NBV",
    },
    "pings-2025": {
        "pdf_url": "https://roboticsproceedings.org/rss21/p040.pdf",
        "code_url": "https://github.com/PRBonn/PINGS",
        "pipeline_stage": "04 高斯重建 3DGS",
    },
    "robosplat-2025": {
        "pdf_url": "https://arxiv.org/pdf/2504.13175",
        "code_url": "https://roboticsproceedings.org/rss21/p146.html",
        "pipeline_stage": "04 高斯重建 3DGS",
    },
    "splatam-2024": {
        "pdf_url": "https://arxiv.org/pdf/2312.02126",
        "code_url": "https://github.com/spla-tam/SplaTAM",
        "pipeline_stage": "02 相机位姿 SfM",
    },
    "fisherrf-2024": {
        "pdf_url": "https://arxiv.org/pdf/2311.17874",
        "code_url": "https://github.com/JiangWenPL/FisherRF",
        "pipeline_stage": "01 主动规划 NBV",
    },
    "mipsplatting-2024": {
        "pdf_url": "https://arxiv.org/pdf/2311.16493",
        "code_url": "https://github.com/autonomousvision/mip-splatting",
        "pipeline_stage": "04 高斯重建 3DGS",
    },
    "2dgs-2024": {
        "pdf_url": "https://arxiv.org/pdf/2403.17888",
        "code_url": "https://github.com/hbb1/2d-gaussian-splatting",
        "pipeline_stage": "04 高斯重建 3DGS",
    },
    "gennbv-2024": {
        "pdf_url": "https://arxiv.org/pdf/2402.16174",
        "code_url": "https://github.com/zju3dv/GenNBV",
        "pipeline_stage": "01 主动规划 NBV",
    },
    "3dgs-2023": {
        "pdf_url": "https://arxiv.org/pdf/2308.04079",
        "code_url": "https://github.com/graphdeco-inria/gaussian-splatting",
        "pipeline_stage": "04 高斯重建 3DGS",
    },
    "colmap-2016": {
        "pdf_url": "https://openaccess.thecvf.com/content_cvpr_2016/papers/Schonberger_Structure-from-Motion_Revisited_CVPR_2016_paper.pdf",
        "code_url": "https://github.com/colmap/colmap",
        "pipeline_stage": "02 相机位姿 SfM",
    },
    "sog-2025": {
        "pdf_url": None,
        "code_url": "https://github.com/playcanvas/splat-transform",
        "pipeline_stage": "05 轻量化与导航",
    },
}

for _paper in ACADEMIC_PAPERS:
    _extra = _PAPER_ENRICHMENT.get(_paper.paper_id, {})
    _paper.pdf_url = _extra.get("pdf_url")
    _paper.code_url = _extra.get("code_url")
    _stage = _extra.get("pipeline_stage")
    if _stage:
        _paper.pipeline_stage = _stage
    _paper.citation_gb = (
        f"{_paper.authors}. {_paper.title}[C/OL]. "
        f"{_paper.venue}, {_paper.year}. {_paper.paper_url}"
    )


TEAM_ACHIEVEMENTS: list[TeamAchievementData] = [
    TeamAchievementData(
        achievement_id="ach-national-rover",
        badge="国家级实体落地背书",
        title="实体小车获中国机器人及人工智能大赛（识别赛道）国家级奖项",
        metric_highlight="识别赛道 · 国家级奖项",
        summary="团队另一套实体小车已在全国赛事识别赛道完成真机落地并斩获国家级奖项，成熟的嵌入式控制、视觉感知与现场联调工程体系完整延续至本项目。",
        evidence_tag="团队已落地参赛实体小车",
    ),
    TeamAchievementData(
        achievement_id="ach-h200-round1",
        badge="首轮消融实证",
        title="完成 H200 第一轮 91 项室内与仿真重建对照消融",
        metric_highlight="91/91 项作业",
        summary="覆盖 10 个 MuSHRoom 真实房间与 2 个仿真展件，系统量化了分散选视（+2.57 dB / 2.9× 算法收益）、双高度交替（+6.29 dB）、抬头覆盖（+12.59 dB，zMAE -79%）与 DA3 注入（+3.70 dB）等关键规律。",
        evidence_tag="第一轮完整配置、留出渲染与指标归档",
    ),
    TeamAchievementData(
        achievement_id="ach-edge-sog-loop",
        badge="全链路平台闭环",
        title="端云协同 3DGS 平台与自采实拍样件浏览器秒开验证",
        metric_highlight="SOG 13× 压缩",
        summary="自建 25 帧实拍与公开样件已在本机 RTX 4060 全链路跑通，经 PlayCanvas SOG 压缩至 440 KB–1.89 MiB，在公开展厅实现 10 Mb/s 宽带秒级首帧交互漫游。",
        evidence_tag="公开展厅 · 本机 4060 与多展件实测",
    ),
]


ROADMAP_MILESTONES: list[RoadmapMilestoneData] = [
    RoadmapMilestoneData(
        milestone_id="ms-phase1-foundation",
        phase="PHASE 01",
        title="第一轮 91 项消融基线归档与 YuXBai 硬件资料沉淀",
        status="completed",
        status_label="已完成",
        progress_pct=100,
        target_window="基线封版",
        category="hardware",
        category_label="基线与硬件沉淀",
        summary="完成第一轮 91 项 H200 对照实验的数据归档、消融归因与平台化展示，并完整沉淀 YuXBai 双轮无刷直驱平衡底盘的原理图、立创 PCB、三环 PID 固件与 v3 打印结构件。",
        deliverables=[
            "10 房 MuSHRoom 确认集（10/10 SSIM 领先）与仿真对照实验归档",
            "STM32F103C8T6 电路、MPU-6050 DMP 固件与 3D 打印结构工程包",
            "5 层后端 + 6 层前端统一空间工作台与公开展厅上线验证",
        ],
        workload_note="工作量交付：91 项实验作业归档 + 5 套典型应用场景 + 22 篇顶会文献图谱。",
    ),
    RoadmapMilestoneData(
        milestone_id="ms-phase2-round2-paradigm",
        phase="PHASE 02",
        title="第二轮训练包与「Active-Purified-GS」新范式模块重组探索",
        status="in_progress",
        status_label="第二轮攻关中",
        progress_pct=65,
        target_window="第二轮训练包",
        category="round2_training",
        category_label="第二轮训练与新范式",
        summary="基于第一轮消融实验的定量结论，将高收益模块进行系统性组合，探索「Embodied-NBV 共视锁控 + DA3 保边 Sim3 无损注入 + SO3×R3 位姿精修 + DN/Mip/2DGS 融合」新范式结构。",
        deliverables=[
            "冻结第二轮先导训练包：Koivu 16 视角稀疏基线 + 26 帧实拍训练 / 7 帧独立定位留出",
            "三组公平对照初始化（COLMAP / 朴素 DA3 / 保边净化 DA3）统一超参评测",
            "沉淀新范式架构消融矩阵，验证复杂遮挡与稀疏视角下的画质与几何双提升",
        ],
        workload_note="工作量交付：5 项冻结先导作业 + 新范式模块重组消融包 + 统一留出评测表。",
    ),
    RoadmapMilestoneData(
        milestone_id="ms-phase3-rover-field",
        phase="PHASE 03",
        title="YuXBai 实体平衡小车装调与 SJCAM C100+ 现场采集闭环",
        status="planned",
        status_label="装调验证中",
        progress_pct=35,
        target_window="实车联调阶段",
        category="hardware",
        category_label="实体小车落地",
        summary="复用团队国赛级小车装调经验，完成万宝至零齿隙无刷底盘与 40 g SJCAM C100+ 4K 拇指相机的快拆重心标定，落地「蓝牙定步距驻停采图 → 工作台自动抽帧 → 3DGS 建图发布」现场闭环。",
        deliverables=[
            "相机挂载后的低重心标定、驻停收敛（< 0.8 s）与零模糊采图协议验证",
            "校园走廊 / 展厅实车采集序列、SfM 共视安全窗（30%–60%）质检报告",
            "首批实体小车实采 SOG 展品上架公开展厅，支持浏览器交互复核",
        ],
        workload_note="工作量交付：实车硬件联调 + 驻停采图协议 + 首批实车三维展厅作品。",
    ),
    RoadmapMilestoneData(
        milestone_id="ms-phase4-cloud-domain",
        phase="PHASE 04",
        title="云端生产集群部署、正式 HTTPS 域名上线与弹性 GPU 调度",
        status="planned",
        status_label="云端与域名计划",
        progress_pct=25,
        target_window="Track B 云端交付",
        category="domain_ops",
        category_label="云端与域名部署",
        summary="按 Track B 生产架构将平台部署至云端服务器，接入正式独立域名与全站 HTTPS 证书，并通过 Pull-Mode 认证接口弹性调度云端 H200 / A100 GPU Worker，实现多人并发在线重建。",
        deliverables=[
            "Docker Compose 一键编排：同源 Web / FastAPI、PostgreSQL 数据库与对象存储迁移",
            "正式公网域名解析、TLS/HTTPS 自动续签与全链路健康探针（/health/ready）",
            "云端独立 GPU Worker 拉取队列联调、公网压测与 10 Mb/s 首帧加载验收",
        ],
        workload_note="工作量交付：云端生产环境 + 正式 HTTPS 域名 + 弹性 GPU 异步算力集群。",
    ),
]


_SCENARIO_BY_ID: dict[str, ApplicationScenarioData] = {
    item.scenario_id: item for item in APPLICATION_SCENARIOS
}


def get_scenario_by_id(scenario_id: str) -> ApplicationScenarioData | None:
    """Return a scenario blueprint by its stable identifier."""
    return _SCENARIO_BY_ID.get(scenario_id)


def list_scenarios_filtered(
    *,
    carrier_mode: str | None = None,
    domain: str | None = None,
) -> list[ApplicationScenarioData]:
    """Filter application scenarios by carrier mode and/or application domain."""
    results = list(APPLICATION_SCENARIOS)
    if carrier_mode:
        results = [item for item in results if item.carrier_mode == carrier_mode]
    if domain:
        results = [item for item in results if item.domain == domain]
    return results


def list_papers_filtered(
    *,
    category: str | None = None,
    carrier_tag: str | None = None,
    domain: str | None = None,
    keyword: str | None = None,
) -> list[AcademicPaperData]:
    """Filter curated high-value academic papers by category, carrier tag, domain, or keyword."""
    results = list(ACADEMIC_PAPERS)
    if category:
        results = [item for item in results if item.category == category]
    if carrier_tag:
        results = [item for item in results if carrier_tag in item.carrier_tags]
    if domain:
        results = [item for item in results if domain in item.domain_tags]
    if keyword and keyword.strip():
        needle = keyword.strip().lower()
        results = [
            item
            for item in results
            if needle in item.short_name.lower()
            or needle in item.title.lower()
            or needle in item.authors.lower()
            or needle in item.venue.lower()
            or needle in item.core_method.lower()
            or needle in item.practical_value.lower()
            or needle in item.platform_alignment.lower()
        ]
    return results


def get_application_roadmap() -> ApplicationRoadmapData:
    """Return official team achievements, Round-2 training package plan, and cloud/domain roadmap."""
    return ApplicationRoadmapData(
        repo_url=PROJECT_REPO_URL,
        achievements=list(TEAM_ACHIEVEMENTS),
        milestones=list(ROADMAP_MILESTONES),
    )


def compute_deployment_estimate(
    request: DeploymentEstimateRequest,
) -> DeploymentEstimateData:
    """Apply illustrative hardware, duration, and image-quality assumptions for planning."""
    scenario = get_scenario_by_id(request.scenario_id)
    if scenario is None:
        raise ValueError(f"Unknown scenario_id: {request.scenario_id}")

    # 1. Hardware CAPEX & Traditional Baseline
    if request.carrier_mode == "arm_virtual" or request.hardware_tier == "virtual_sim_only":
        hardware_cost = 0
    else:
        if request.carrier_mode == scenario.carrier_mode and request.hardware_tier == scenario.recommended_tier:
            hardware_cost = scenario.hardware_cost_cny
        else:
            hardware_cost = HARDWARE_TIER_COSTS_CNY[request.hardware_tier]
            if request.carrier_mode == "hybrid_coop":
                hardware_cost += 260  # Calibration and scale-reference accessories.
        if request.has_panoramic_camera and request.hardware_tier == "edu_budget":
            hardware_cost += 180
        elif not request.has_panoramic_camera and request.hardware_tier == "pro_panoramic":
            hardware_cost -= 220

    baseline_cost = max(
        scenario.traditional_cost_cny,
        TRADITIONAL_BASELINE_CNY[request.carrier_mode],
    )
    savings_cny = max(0, baseline_cost - hardware_cost)
    savings_pct = round((savings_cny / baseline_cost) * 100.0, 2) if baseline_cost > 0 else 0.0

    # 2. Capture & Compute Turnaround
    views = request.target_views
    area = request.area_sqm
    if request.carrier_mode == "arm_virtual":
        capture_minutes = round(max(1.5, (views * 2.5) / 60.0 + 1.0), 1)
    else:
        sec_per_view = 6.0 if request.has_panoramic_camera else 8.5
        travel_sec = (area ** 0.5) * 13.0
        capture_minutes = round((travel_sec + views * sec_per_view) / 60.0, 1)

    da3_seconds = round(max(0.45, views * 0.105), 2)
    if request.compute_mode == "cloud_h200":
        da3_seconds = round(da3_seconds * 0.42, 2)
        recon_minutes = round(max(0.8, 0.45 + views * 0.032), 1)
    else:
        recon_minutes = round(max(1.8, 0.9 + views * 0.095), 1)

    total_turnaround = round(capture_minutes + (da3_seconds / 60.0) + recon_minutes, 1)

    # 3. SOG Asset Size & 10 Mb/s First-Frame Load
    pano_factor = 1.12 if request.has_panoramic_camera else 1.0
    area_factor = 1.0 + min(area, 200.0) / 160.0
    estimated_sog_mb = round(max(0.45, views * 0.062 * pano_factor * area_factor), 2)
    first_frame_load_sec = round(0.65 + estimated_sog_mb / 1.15, 2)

    # 4. Quality & NBV Budget Forecast
    recommended_nbv_budget = max(12, min(views, int(round(views * 0.65))))
    view_density = views / max(area ** 0.5, 1.5)
    base_psnr = 23.0 if request.carrier_mode != "arm_virtual" else 26.5
    density_bonus = min(4.8, view_density * 0.42)
    pano_bonus = 0.65 if request.has_panoramic_camera else 0.0
    expected_psnr = round(min(32.5, base_psnr + density_bonus + pano_bonus), 2)
    expected_ssim = round(min(0.962, 0.828 + (expected_psnr - 22.0) * 0.0125), 4)
    pano_cov_bonus = 2.5 if request.has_panoramic_camera else 0.0
    expected_coverage = round(
        min(98.5, 74.5 + min(22.0, view_density * 2.1) + pano_cov_bonus),
        1,
    )

    # 5. Feasibility Level, Recommendations & Engineering Warnings
    warnings: list[str] = []
    recommendations: list[str] = []
    feasibility_level: Literal["ready_now", "sim_first", "cloud_recommended"]

    if request.carrier_mode == "arm_virtual":
        feasibility_level = "sim_first"
        feasibility_label = "虚拟工位预演"
        recommendations.append(
            "使用现有计算设备建立虚拟工位，保存相机参数和轨迹；实体机械臂与控制器另行选型。"
        )
        recommendations.append(
            f"建议设置 Embodied-NBV 预算 {recommended_nbv_budget} 帧，导出 transforms.json 留作后续接口规范。"
        )
    elif request.compute_mode == "local_4060" and (views > 80 or area > 80.0):
        feasibility_level = "cloud_recommended"
        feasibility_label = "建议分块或使用高显存节点"
        warnings.append(
            f"当前规模（{area:.0f} m² / {views} 视角）超出本机 RTX 4060 8 GB 显存舒适区，"
            "建议切换云端 H200 Worker 或按区域拆分为多个 Revision。"
        )
        recommendations.append(
            "先用一个区域校核显存与耗时，再据此决定完整作业的规模和执行节点。"
        )
    else:
        feasibility_level = "ready_now"
        feasibility_label = "实车与平台全链路可落地"
        recommendations.append(
            f"建议采用 Embodied-NBV {recommended_nbv_budget} 个分散关键停位，结合双高度或俯仰视角补齐弱纹理与顶部盲区。"
        )
        recommendations.append(
            "先以短动线试拍确认驻停稳态收敛与 30%–60% SfM 共视重叠率，再运行 DA3 保边 Sim3 注入与 Brush 3DGS 训练。"
        )

    if request.carrier_mode == "rover_physical" and request.hardware_tier == "virtual_sim_only":
        warnings.append(
            "已选择「实体小车」模式但硬件档位为纯仿真，估算中已按零硬件投入计，"
            "实机装配请切换至无刷小车档位。"
        )

    if views < 16:
        warnings.append(
            "目标视角数低于 16 帧，复杂遮挡场景可能出现背面空洞，建议至少采集 24–32 帧。"
        )

    if first_frame_load_sec > 5.0:
        warnings.append(
            f"预计 SOG 资产 {estimated_sog_mb:.2f} MB"
            f"（10 Mb/s 首帧约 {first_frame_load_sec:.1f} s），"
            "建议开启展品裁剪或分块流式加载。"
        )

    if request.has_panoramic_camera and request.carrier_mode != "arm_virtual":
        recommendations.append(
            "选用广角载荷时，单独复核内参与畸变，查看画面边缘的有效覆盖。"
        )

    cost_comparison = [
        CostComparisonItemData(
            label="本平台无刷小车方案" if request.carrier_mode != "arm_virtual" else "本平台纯仿真方案",
            cost_cny=hardware_cost,
            kind="ours",
        ),
        CostComparisonItemData(
            label="历史假设预算（规格与用途不同）",
            cost_cny=baseline_cost,
            kind="baseline",
        ),
    ]

    return DeploymentEstimateData(
        scenario_id=scenario.scenario_id,
        scenario_title=scenario.title,
        carrier_mode=request.carrier_mode,
        hardware_tier=request.hardware_tier,
        compute_mode=request.compute_mode,
        hardware_cost_cny=hardware_cost,
        traditional_baseline_cny=baseline_cost,
        savings_cny=savings_cny,
        savings_pct=savings_pct,
        capture_minutes=capture_minutes,
        da3_seconds=da3_seconds,
        recon_minutes=recon_minutes,
        total_turnaround_minutes=total_turnaround,
        estimated_sog_mb=estimated_sog_mb,
        first_frame_load_sec_10mbps=first_frame_load_sec,
        recommended_nbv_budget=recommended_nbv_budget,
        sfm_overlap_window="30%–60%",
        expected_psnr_db=expected_psnr,
        expected_ssim=expected_ssim,
        expected_coverage_pct=expected_coverage,
        feasibility_level=feasibility_level,
        feasibility_label=feasibility_label,
        recommendations=recommendations,
        warnings=warnings,
        cost_comparison=cost_comparison,
    )
