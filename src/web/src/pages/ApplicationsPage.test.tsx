import '@testing-library/jest-dom/vitest'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ApplicationsPage } from './ApplicationsPage'
import {
  applicationsApi,
  authApi,
  type ApplicationRoadmap,
  type ApplicationScenario,
  type DeploymentEstimate,
} from '../services/api/client'
import { useStudioStore } from '../stores/useStudioStore'

const MOCK_SCENARIOS: ApplicationScenario[] = [
  {
    scenario_id: 'rover-campus-inspection',
    code: 'APP-01',
    title: '无刷平衡小车室内巡检与空间数字孪生',
    subtitle: '百元级零齿隙无刷平衡车 + SJCAM C100+ 4K 拇指相机',
    domain: 'smart_campus_building',
    domain_label: '智慧楼宇与校园巡检',
    competition_track: '智能城市与交通',
    carrier_mode: 'rover_physical',
    carrier_label: '主力方案 · 实体小车可落地',
    feasibility_badge: '主力实装 · ¥688 整机落地',
    physical_ready: true,
    summary: '全自研 STM32F103 无刷平衡车 + SJCAM C100+ 4K 采图生成轻量 SOG。',
    pain_points: ['激光扫描仪价格昂贵'],
    solution_highlights: ['万宝至无刷直驱零齿隙 + DA3 保边净化'],
    hardware_cost_cny: 688,
    traditional_cost_cny: 180000,
    cost_reduction_pct: 99.62,
    recommended_views: 32,
    recommended_area_sqm: 36,
    recommended_tier: 'edu_budget',
    recommended_compute: 'local_4060',
    bom_items: [
      {
        component: '万宝至直流无刷直驱伺服电机 (38.8×40)',
        spec: '12V 内置驱动 + 双通道 100 线霍尔编码器',
        quantity: 2,
        unit_cost_cny: 95,
        category: '零齿隙动力',
        note: '无减速齿轮箱直驱',
      },
      {
        component: 'SJCAM 速影 C100+ 4K 防抖拇指运动相机',
        spec: '4K 防抖 + 磁吸背夹快拆',
        quantity: 1,
        unit_cost_cny: 237,
        category: '独立视觉载荷',
        note: '~40g 超轻机身',
      },
    ],
    workflow_steps: [
      {
        step: 1,
        title: '无刷平衡小车驻停采图',
        detail: '停稳抓拍',
        output_artifact: '32 帧原图',
      },
    ],
    verified_metrics: [
      { label: '整机硬件落地成本', value: '¥688 (降本 99.6%)', evidence_source: 'YuXBai + SJCAM 实单' },
    ],
    related_paper_ids: ['activesplat-2025', 'da3-2026'],
    preview_sog_url: '/applications/assets/rover-campus-inspection/scene.sog',
    preview_glb_url: '/applications/assets/rover-campus-inspection/points.glb',
    preview_source_images: [
      '/applications/assets/rover-campus-inspection/thumb-01.jpg',
      '/applications/assets/rover-campus-inspection/thumb-02.jpg',
      '/applications/assets/rover-campus-inspection/thumb-03.jpg',
    ],
    source_dataset_name: 'COLMAP South Building（校园教学楼建筑立面）',
    source_dataset_paper: 'Schönberger & Frahm (CVPR 2016)',
    source_dataset_url: 'https://huggingface.co/datasets/alexmkwizu/colmap-testing-dataset/tree/main/south-building',
    reconstruction_summary: 'DA3-BASE 150,000 点 · Brush 4500 步 7,937 Gaussians · SOG 152 KB',
    studio_preset: 'dl3dv',
    studio_carrier: 'rover',
  },
  {
    scenario_id: 'arm-virtual-inspection',
    code: 'APP-05',
    title: '【拓展方向】六轴眼在手机械臂工业质检虚拟仿真',
    subtitle: '次要前瞻拓展：零硬件投入完成 6-DoF 眼在手预演',
    domain: 'precision_inspection',
    domain_label: '机械臂前瞻仿真（拓展）',
    competition_track: '智能制造与工业互联网',
    carrier_mode: 'arm_virtual',
    carrier_label: '拓展参考 · 仅虚拟仿真',
    feasibility_badge: '前瞻拓展 · 零硬件纯仿真',
    physical_ready: false,
    summary: '纯视觉 6-DoF 机械臂虚拟仿真拓展模块。',
    pain_points: ['实体六轴机械臂价格高昂'],
    solution_highlights: ['零硬件采购完成盲区预演'],
    hardware_cost_cny: 0,
    traditional_cost_cny: 220000,
    cost_reduction_pct: 100,
    recommended_views: 24,
    recommended_area_sqm: 4,
    recommended_tier: 'virtual_sim_only',
    recommended_compute: 'local_4060',
    bom_items: [
      {
        component: '6-DoF 眼在手机械臂数字孪生模块（平台内置）',
        spec: '球腕解析 IK + 关节限位',
        quantity: 1,
        unit_cost_cny: 0,
        category: '虚拟仿真拓展',
        note: '零真机投入',
      },
    ],
    workflow_steps: [
      {
        step: 1,
        title: '加载虚拟工业展件',
        detail: '加载涡轮 CAD',
        output_artifact: '虚拟工位',
      },
    ],
    verified_metrics: [
      { label: 'R7 前景 PSNR', value: '30.43 dB', evidence_source: '24 机位闭环实测' },
    ],
    related_paper_ids: ['gennbv-2024'],
    preview_sog_url: '/showcase-media/r7/scene.sog',
    preview_glb_url: '/showcase-media/r7/points.glb',
    studio_preset: 'cad',
    studio_carrier: 'arm',
  },
]

const MOCK_ESTIMATE: DeploymentEstimate = {
  scenario_id: 'rover-campus-inspection',
  scenario_title: '无刷平衡小车室内巡检与空间数字孪生',
  carrier_mode: 'rover_physical',
  hardware_tier: 'edu_budget',
  compute_mode: 'local_4060',
  hardware_cost_cny: 868,
  traditional_baseline_cny: 180000,
  savings_cny: 179132,
  savings_pct: 99.52,
  capture_minutes: 4.5,
  da3_seconds: 3.36,
  recon_minutes: 3.9,
  total_turnaround_minutes: 8.5,
  estimated_sog_mb: 2.72,
  first_frame_load_sec_10mbps: 3.02,
  recommended_nbv_budget: 21,
  sfm_overlap_window: '30%–60%',
  expected_psnr_db: 25.89,
  expected_ssim: 0.8766,
  expected_coverage_pct: 88.2,
  feasibility_level: 'ready_now',
  feasibility_label: '实体无刷小车即刻落地 · 全链路闭环',
  recommendations: ['无刷平衡小车 + SJCAM C100+ 4K 整机预算约 ¥868'],
  warnings: [],
  cost_comparison: [
    { label: '本平台无刷小车方案', cost_cny: 868, kind: 'ours' },
    { label: '传统专业激光/真机方案', cost_cny: 180000, kind: 'baseline' },
  ],
}

const MOCK_ROADMAP: ApplicationRoadmap = {
  repo_url: 'https://github.com/Azure-d-source/EmbodiedSplat',
  achievements: [
    {
      achievement_id: 'ach-national-rover',
      badge: '国家级实体落地背书',
      title: '实体小车获中国机器人及人工智能大赛国家级奖项',
      metric_highlight: '识别赛道 · 国家级奖项',
      summary: '团队已落地另一套实体小车并获奖。',
      evidence_tag: '已落地硬件工程能力验证',
    },
  ],
  milestones: [
    {
      milestone_id: 'ms-phase2-round2-paradigm',
      phase: 'PHASE 02',
      title: 'Round-2「Active-Purified-GS」新范式训练包与消融模块重组',
      status: 'in_progress',
      status_label: '攻关进行中',
      progress_pct: 65,
      target_window: '2026.12 上旬',
      category: 'round2_training',
      category_label: '第二轮训练包与新范式',
      summary: '基于第一轮消融模块重组。',
      deliverables: ['DA3-BASE 保边净化 + Sim3 无损注入'],
      workload_note: '覆盖 10 房 + 实车序列',
    },
    {
      milestone_id: 'ms-phase4-cloud-domain',
      phase: 'PHASE 04',
      title: '云端生产集群部署、正式 HTTPS 域名上线与弹性 GPU 算力调度',
      status: 'planned',
      status_label: '云端上线排期',
      progress_pct: 30,
      target_window: 'Track B',
      category: 'domain_ops',
      category_label: '云端与域名部署',
      summary: 'Docker Compose + 正式 HTTPS 域名上线。',
      deliverables: ['HTTPS 正式域名 + Pull-Mode Worker'],
      workload_note: '零返工平滑上线',
    },
  ],
}

function renderPage() {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter>
        <ApplicationsPage />
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

describe('ApplicationsPage (行业应用中心 · 小车主力版)', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
    useStudioStore.setState({ applicationsTheme: 'mist' })
    vi.spyOn(authApi, 'session').mockResolvedValue(null)
    vi.spyOn(applicationsApi, 'listScenarios').mockImplementation(async (params) => {
      const items = MOCK_SCENARIOS.filter((s) => {
        if (params?.carrier_mode && s.carrier_mode !== params.carrier_mode) return false
        if (params?.domain && s.domain !== params.domain) return false
        return true
      })
      return {
        items,
        domains: [
          { id: 'smart_campus_building', label: '智慧楼宇与校园巡检' },
          { id: 'precision_inspection', label: '机械臂前瞻仿真（拓展）' },
        ],
        total_physical_ready: 4,
        total_virtual_sim: 1,
      }
    })
    vi.spyOn(applicationsApi, 'listPapers').mockResolvedValue({
      items: [
        {
          paper_id: 'da3-2026',
          short_name: 'Depth Anything 3 (DA3)',
          title: 'Depth Anything 3: Recovering the Visual Space from Any Views',
          authors: 'Haotong Lin et al.',
          venue: 'ICLR 2026 Oral',
          year: 2026,
          arxiv_id: 'arXiv:2511.10647',
          paper_url: 'https://arxiv.org/abs/2511.10647',
          pdf_url: 'https://arxiv.org/pdf/2511.10647',
          code_url: 'https://github.com/ByteDance-Seed/Depth-Anything-3',
          pipeline_stage: '03 点云几何 DA3',
          citation_gb: 'Haotong Lin et al. Depth Anything 3[C/OL]. ICLR 2026 Oral, 2026.',
          category: 'core_3dgs',
          category_label: '点云 DA3 / 3DGS / 位姿相机基座',
          carrier_tags: ['core_vision', 'pose_camera'],
          domain_tags: ['smart_campus_building'],
          core_method: '统一 Depth-Ray 多视角几何恢复',
          practical_value: '低成本纯单目小车秒级点云先验',
          platform_alignment: '本平台核心几何推理基座',
          key_metric: 'ICLR 2026 Oral',
        },
      ],
      total: 1,
      categories: [
        { id: 'rover_slam', label: '移动小车主动建图与导航（主线）' },
        { id: 'core_3dgs', label: '点云 DA3 / 3DGS / 位姿相机基座' },
        { id: 'arm_extension', label: '机械臂眼在手拓展参考（次选）' },
      ],
    })
    vi.spyOn(applicationsApi, 'estimate').mockResolvedValue(MOCK_ESTIMATE)
    vi.spyOn(applicationsApi, 'roadmap').mockResolvedValue(MOCK_ROADMAP)
  })

  it('switches cleanly between mist blue, ceramic white, and obsidian dark themes', async () => {
    renderPage()
    const theme = screen.getByRole('combobox', { name: '界面主题切换' })
    expect(theme).toHaveValue('mist')
    fireEvent.change(theme, { target: { value: 'ceramic' } })
    expect(useStudioStore.getState().applicationsTheme).toBe('ceramic')
    expect(theme).toHaveValue('ceramic')

    fireEvent.change(theme, { target: { value: 'obsidian' } })
    expect(useStudioStore.getState().applicationsTheme).toBe('obsidian')
    expect(theme).toHaveValue('obsidian')
  })

  it('recovers from a failed catalog request without reporting a false empty result', async () => {
    vi.mocked(applicationsApi.listScenarios).mockRejectedValueOnce(new Error('目录请求失败'))
    renderPage()
    expect(await screen.findByText('场景目录暂时无法读取')).toBeInTheDocument()
    expect(screen.queryByText('没有符合条件的场景')).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '重新加载' }))
    expect(await screen.findByText(MOCK_SCENARIOS[0].bom_items[0].component)).toBeInTheDocument()
    expect(screen.queryByText('场景目录暂时无法读取')).not.toBeInTheDocument()
  })

  it('clears incompatible carrier and domain filters and restores the catalog', async () => {
    renderPage()
    await screen.findByText(MOCK_SCENARIOS[0].bom_items[0].component)
    fireEvent.click(screen.getByRole('button', { name: '实体小车' }))
    fireEvent.change(screen.getByLabelText('按应用领域筛选'), { target: { value: 'precision_inspection' } })
    expect(await screen.findByText('没有符合条件的场景')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '清除筛选' }))
    expect(await screen.findByText(MOCK_SCENARIOS[0].bom_items[0].component)).toBeInTheDocument()
    expect(screen.getByLabelText('按应用领域筛选')).toHaveValue('')
  })

  it('recovers the research library and clears a search with no matches', async () => {
    vi.mocked(applicationsApi.listPapers).mockRejectedValueOnce(new Error('文献请求失败'))
    renderPage()
    const navigation = within(screen.getByRole('navigation', { name: '应用模块功能分区' }))
    fireEvent.click(navigation.getByRole('button', { name: '研究文献' }))
    expect(await screen.findByText('研究文献暂时无法读取')).toBeInTheDocument()
    expect(screen.queryByText('没有符合条件的文献')).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '重新加载' }))
    const original = { name: '公开原文 Depth Anything 3 (DA3)' }
    expect(await screen.findByRole('link', original)).toHaveAttribute('href', 'https://arxiv.org/abs/2511.10647')
    expect(screen.getByRole('link', { name: 'PDF 全文 Depth Anything 3 (DA3)' })).toHaveAttribute(
      'href',
      'https://arxiv.org/pdf/2511.10647',
    )
    expect(screen.getByRole('link', { name: '开源仓库或主页 Depth Anything 3 (DA3)' })).toHaveAttribute(
      'href',
      'https://github.com/ByteDance-Seed/Depth-Anything-3',
    )
    fireEvent.change(screen.getByRole('searchbox', { name: '检索论文关键词' }), {
      target: { value: 'no-matching-paper' },
    })
    expect(screen.getByText('没有符合条件的文献')).toBeInTheDocument()
    expect(screen.queryByRole('link', original)).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '清除筛选' }))
    expect(screen.getByRole('link', original)).toBeInTheDocument()
  })

  it('opens equipment, cost, literature and roadmap details for a guest', async () => {
    const plansRequest = vi.spyOn(applicationsApi, 'listPlans')
    renderPage()
    await waitFor(() => {
      expect(screen.getByText('万宝至直流无刷直驱伺服电机 (38.8×40)')).toBeInTheDocument()
      expect(screen.getByText('SJCAM 速影 C100+ 4K 防抖拇指运动相机')).toBeInTheDocument()
    })

    // Open value & paradigm cabin & verify Round-2 paradigm + backend technical forecast
    fireEvent.click(screen.getByRole('button', { name: /进入范式与任务规划/ }))
    await waitFor(() => {
      expect(screen.getByText('实体无刷小车即刻落地 · 全链路闭环')).toBeInTheDocument()
      expect(screen.getByText(/从第一轮 91 项消融实证走向/)).toBeInTheDocument()
    })
    fireEvent.click(screen.getByRole('button', { name: /Embodied-NBV 共视锁控/ }))
    expect(screen.getByText(/10 房 MuSHRoom 确认集 10\/10 证明/)).toBeInTheDocument()

    // Open literature vault cabin & verify DA3 ICLR 2026 Oral card
    const navigation = within(screen.getByRole('navigation', { name: '应用模块功能分区' }))
    fireEvent.click(navigation.getByRole('button', { name: '研究文献' }))
    await waitFor(() => {
      expect(
        screen.getByText(/Depth Anything 3: Recovering the Visual Space/),
      ).toBeInTheDocument()
    })

    // Open team plans & roadmap cabin & verify National Award + Round-2 + Cloud/Domain milestones
    fireEvent.click(navigation.getByRole('button', { name: '团队路线' }))
    await waitFor(() => {
      expect(
        screen.getByText(MOCK_ROADMAP.achievements[0].title),
      ).toBeInTheDocument()
      expect(
        screen.getByText('Round-2「Active-Purified-GS」新范式训练包与消融模块重组'),
      ).toBeInTheDocument()
      expect(
        screen.getByText('云端生产集群部署、正式 HTTPS 域名上线与弹性 GPU 算力调度'),
      ).toBeInTheDocument()
    })
    expect(plansRequest).not.toHaveBeenCalled()
  })

  it('supports interactive rover hardware hotspots, embedded 3D mini viewer, and 5-stage lineage graph', async () => {
    renderPage()
    // 1. Hardware hotspot click switches active spec panel
    const camHotspot = await screen.findByRole('button', {
      name: /查看硬件热点 SJCAM 速影 C100\+/,
    })
    fireEvent.click(camHotspot)
    expect(camHotspot).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByText(/~40g 4K 防抖载荷/)).toBeInTheDocument()

    // Switch to real PID diagram tab
    fireEvent.click(screen.getByRole('button', { name: '三环 PID 框图' }))
    expect(screen.getByText(/直立环 PD \+ 速度环 PI/)).toBeInTheDocument()

    // 2. Real source thumbnails + 1:1 provenance + on-demand 3DGS mini viewer
    expect(screen.getByText('原图 · 点云 · 3DGS 一一对应')).toBeInTheDocument()
    expect(screen.getAllByAltText(/真实多视角输入帧/)).toHaveLength(3)
    fireEvent.click(screen.getByRole('button', { name: /3DGS 实景漫游/ }))
    expect(screen.getByRole('button', { name: '收起三维预览窗' })).toBeInTheDocument()

    // 3. Five-stage literature lineage graph filters papers cleanly
    const navigation = within(screen.getByRole('navigation', { name: '应用模块功能分区' }))
    fireEvent.click(navigation.getByRole('button', { name: '研究文献' }))
    expect(await screen.findByText(/五段闭环技术论文图谱/)).toBeInTheDocument()
    const da3Chip = screen.getByRole('button', { name: 'Depth Anything 3 (DA3)' })
    fireEvent.click(da3Chip)
    expect(await screen.findByRole('link', { name: '公开原文 Depth Anything 3 (DA3)' })).toBeInTheDocument()
  })
})
