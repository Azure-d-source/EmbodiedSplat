import { lazy, Suspense, useEffect, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import {
  BookOpen,
  Box,
  Camera,
  ChevronDown,
  ChevronRight,
  CircleAlert,
  Cpu,
  FolderKanban,
  Layers3,
  LayoutGrid,
  Sparkles,
  Trophy,
} from 'lucide-react'
import SuperSplatFrame from '../engine3d/SuperSplatFrame'
import { LiteratureVaultPanel } from '../features/applications/LiteratureVaultPanel'
import { RoverHardwareExplorer } from '../features/applications/RoverHardwareExplorer'
import { ScenarioBlueprintPanel } from '../features/applications/ScenarioBlueprintPanel'
import { TeamPlansPanel } from '../features/applications/TeamPlansPanel'
import type { ApplicationScenario } from '../services/api/client'
import { useApplicationScenarios } from '../services/api/hooks'
import { useStudioStore, type PlatformTheme } from '../stores/useStudioStore'
import '../styles/applications.css'

const DeploymentEstimatorPanel = lazy(() => import('../features/applications/DeploymentEstimatorPanel').then(
  ({ DeploymentEstimatorPanel: Panel }) => ({ default: Panel }),
))

const SECTIONS = [
  { id: 'scenarios', label: '场景方案', icon: Layers3 },
  { id: 'estimator', label: '价值与新范式', icon: Sparkles },
  { id: 'literature', label: '研究文献', icon: BookOpen },
  { id: 'plans', label: '团队路线', icon: FolderKanban },
] as const

type SectionId = (typeof SECTIONS)[number]['id']

const THEMES: { id: PlatformTheme; label: string }[] = [
  { id: 'mist', label: '淡蓝雾面' },
  { id: 'ceramic', label: '纯净瓷白' },
  { id: 'obsidian', label: '曜夜墨黑' },
]

const CARRIER_FILTERS = [
  { id: '', label: '全部载体' },
  { id: 'rover_physical', label: '实体小车' },
  { id: 'hybrid_coop', label: '实采研究' },
  { id: 'arm_virtual', label: '机械臂仿真' },
] as const

const CARRIER_STYLES = {
  rover_physical: 'physical',
  hybrid_coop: 'hybrid',
  arm_virtual: 'virtual',
}

const ROVER_PHOTOS = [
  {
    src: '/applications/rover-assembly.jpg',
    alt: 'YuXBai 参考小车的两轮底盘、3D 打印机架和控制板',
    label: '装配全貌',
    width: 697,
    height: 523,
  },
  {
    src: '/applications/rover-drive.jpg',
    alt: 'YuXBai 参考小车拆开上层电路后的双轮无刷直驱与机架',
    label: '直驱结构',
    width: 1702,
    height: 1276,
  },
]

const DEFAULT_SCENARIO_ID = 'rover-campus-inspection'

export function ApplicationsPage() {
  const queryClient = useQueryClient()
  const applicationsTheme = useStudioStore((state) => state.applicationsTheme)
  const setApplicationsTheme = useStudioStore((state) => state.setApplicationsTheme)
  const [photoIndex, setPhotoIndex] = useState(0)
  const [heroTwinActive, setHeroTwinActive] = useState(false)
  const [activeSection, setActiveSection] = useState<SectionId>('scenarios')
  const [sectionToFocus, setSectionToFocus] = useState<{ id: string }>()
  const [panoramaMode, setPanoramaMode] = useState(false)
  const [carrierFilter, setCarrierFilter] = useState('')
  const [domainFilter, setDomainFilter] = useState('')
  const [selectedScenarioId, setSelectedScenarioId] = useState(DEFAULT_SCENARIO_ID)
  const [estimatorScenarioId, setEstimatorScenarioId] = useState(DEFAULT_SCENARIO_ID)
  const [paperSelection, setPaperSelection] = useState<{ id: string; revision: number }>()

  const scenarioQuery = useApplicationScenarios()
  const catalog = scenarioQuery.data?.items
  const photo = ROVER_PHOTOS[photoIndex]
  const scenarios = catalog?.filter((item) => (
    (!carrierFilter || item.carrier_mode === carrierFilter) && (!domainFilter || item.domain === domainFilter)
  )) ?? []
  const activeScenario = scenarios.find((item) => item.scenario_id === selectedScenarioId) ?? scenarios[0]

  useEffect(() => {
    if (!sectionToFocus) return
    const target = document.getElementById(sectionToFocus.id)
    target?.focus({ preventScroll: true })
    target?.scrollIntoView?.({ block: 'start' })
  }, [sectionToFocus])

  const openSection = (id: SectionId) => {
    setActiveSection(id)
    setSectionToFocus({ id: 'apps-cabin-' + id })
  }

  const openScenarios = (carrier = '') => {
    setCarrierFilter(carrier)
    setDomainFilter('')
    openSection('scenarios')
  }

  const openEstimator = (scenario: ApplicationScenario) => {
    setEstimatorScenarioId(scenario.scenario_id)
    openSection('estimator')
  }

  const selectPaper = (id: string) => {
    setPaperSelection((current) => ({ id, revision: (current?.revision ?? 0) + 1 }))
    setActiveSection('literature')
  }

  const refreshPlans = () => {
    void queryClient.invalidateQueries({ queryKey: ['applications', 'plans'] })
    void queryClient.invalidateQueries({ queryKey: ['scenes'] })
  }

  const showSection = (id: SectionId) => panoramaMode || activeSection === id

  const catalogStatus = scenarioQuery.isError && !scenarioQuery.isFetching ? (
    <div className="ap-catalog-status ap-card" role="alert">
      <CircleAlert aria-hidden="true" />
      <strong>场景目录暂时无法读取</strong>
      <p>请确认本地平台服务已启动，然后重试。</p>
      <button className="ap-btn-ghost" type="button" onClick={() => void scenarioQuery.refetch()}>
        重新加载
      </button>
    </div>
  ) : (
    <div className="ap-catalog-status ap-card" role="status">正在加载场景目录…</div>
  )

  return (
    <main className="ap-root">
      <div className="ap-container">
        <header className="ap-hero">
          <div className="ap-hero__copy">
            <p className="ap-hero__eyebrow">行视棱境 EMBODIEDSPLAT <span /> 行业应用</p>
            <h1><span>让平衡小车</span><span>看见三维空间</span></h1>
            <p className="ap-hero__description">
              以双轮无刷直驱底盘为采集载体，融合主动视角规划、DA3 几何先验与 3D Gaussian Splatting，将复杂室内空间转化为浏览器秒开的三维数字孪生。
            </p>
            <div className="ap-hero__award">
              <Trophy aria-hidden="true" />
              <div>
                <strong>中国机器人及人工智能大赛</strong>
                <p>国家级奖项 · 团队实体小车成果</p>
              </div>
            </div>
            <div className="ap-hero__actions">
              <button type="button" onClick={() => openScenarios('rover_physical')}>浏览小车方案</button>
              <button type="button" onClick={() => openSection('literature')}>探索研究文献</button>
            </div>
          </div>

          <figure className="ap-hero__figure">
            <div className="ap-hero__image">
              {heroTwinActive && activeScenario?.preview_sog_url ? (
                <div className="h-[320px] w-full overflow-hidden rounded-xl sm:h-[360px]">
                  <SuperSplatFrame
                    key={activeScenario.preview_sog_url}
                    urls={[activeScenario.preview_sog_url]}
                    clean
                    lightBg={applicationsTheme !== 'obsidian'}
                  />
                </div>
              ) : (
                <img src={photo.src} alt={photo.alt} width={photo.width} height={photo.height} fetchPriority="high" />
              )}
            </div>
            <figcaption>
              <div className="ap-hero__caption">
                {heroTwinActive ? <Box size={17} aria-hidden="true" /> : <Camera size={17} aria-hidden="true" />}
                <div>
                  <strong>{heroTwinActive ? (activeScenario?.domain_label ?? '行业 3D 孪生') : 'YuXBai 参考底盘'}</strong>
                  <span>{heroTwinActive ? '实时 3DGS 数字孪生 (.SOG)' : '硬件资料 · 装配实拍 · ¥688 降本 99.6%'}</span>
                </div>
              </div>
              <div className="ap-hero__photos" role="group" aria-label="参考底盘照片">
                {ROVER_PHOTOS.map(({ label }, index) => (
                  <button
                    key={label}
                    type="button"
                    aria-pressed={!heroTwinActive && photoIndex === index}
                    onClick={() => {
                      setHeroTwinActive(false)
                      setPhotoIndex(index)
                    }}
                  >
                    {label}
                  </button>
                ))}
                {activeScenario?.preview_sog_url && (
                  <button
                    type="button"
                    aria-pressed={heroTwinActive}
                    onClick={() => setHeroTwinActive((v) => !v)}
                  >
                    3D 孪生
                  </button>
                )}
              </div>
            </figcaption>
          </figure>
        </header>

        <div className="ap-module-bar">
          <nav className="ap-module-nav" aria-label="应用模块功能分区">
            {SECTIONS.map(({ id, label, icon: Icon }) => (
              <button
                key={id}
                type="button"
                aria-current={activeSection === id ? 'true' : undefined}
                onClick={() => openSection(id)}
              >
                <Icon aria-hidden="true" />
                <span>{label}</span>
              </button>
            ))}
          </nav>
          <div className="ap-module-tools">
            <label className="ap-theme-select">
              <select
                aria-label="界面主题切换"
                value={applicationsTheme}
                onChange={(event) => setApplicationsTheme(event.target.value as PlatformTheme)}
              >
                {THEMES.map(({ id, label }) => <option key={id} value={id}>{label}</option>)}
              </select>
              <ChevronDown size={14} aria-hidden="true" />
            </label>
            <button
              type="button"
              className="ap-btn-ghost ap-panorama-toggle"
              aria-pressed={panoramaMode}
              onClick={() => setPanoramaMode((active) => !active)}
            >
              <LayoutGrid size={16} aria-hidden="true" />全景浏览
            </button>
          </div>
        </div>

        {showSection('scenarios') && (
          <section id="apps-cabin-scenarios" className="ap-section" aria-labelledby="ap-scenarios-title" tabIndex={-1}>
            <div className="ap-section-heading">
              <div>
                <h2 id="ap-scenarios-title">从巡检采集到空间复建</h2>
                <p>按载体与应用领域浏览典型应用场景，查看技术价值、硬件分工、作业流程与实时三维预览。</p>
              </div>
              {catalog && <span className="ap-section-count" aria-live="polite">{scenarios.length} 个场景</span>}
            </div>

            {catalog ? (
              <>
                <div className="ap-scenario-filters">
                  <div className="ap-scenario-filters__carriers" role="group" aria-label="按载体筛选">
                    {CARRIER_FILTERS.map(({ id, label }) => (
                      <button
                        key={label}
                        type="button"
                        className={'ap-pill' + (carrierFilter === id ? ' is-active' : '')}
                        aria-pressed={carrierFilter === id}
                        onClick={() => setCarrierFilter(id)}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                  <label className="ap-domain-select">
                    <select
                      className="ap-input"
                      aria-label="按应用领域筛选"
                      value={domainFilter}
                      onChange={(event) => setDomainFilter(event.target.value)}
                    >
                      <option value="">全部应用领域</option>
                      {scenarioQuery.data?.domains.map((domain) => (
                        <option key={domain.id} value={domain.id}>{domain.label}</option>
                      ))}
                    </select>
                    <ChevronDown size={16} aria-hidden="true" />
                  </label>
                </div>

                {activeScenario ? (
                  <div className="ap-scenario-layout">
                    <div className="ap-scenario-list" role="group" aria-label="选择场景">
                      {scenarios.map((item) => (
                        <button
                          key={item.scenario_id}
                          type="button"
                          className="ap-scenario-option"
                          aria-controls="ap-scenario-detail"
                          aria-pressed={activeScenario.scenario_id === item.scenario_id}
                          onClick={() => {
                            setSelectedScenarioId(item.scenario_id)
                            if (window.matchMedia?.('(max-width: 950px)').matches) {
                              setSectionToFocus({ id: 'ap-scenario-detail' })
                            }
                          }}
                        >
                          <span className={'ap-scenario-option__type ap-scenario-option__type--' + CARRIER_STYLES[item.carrier_mode]}>
                            {item.domain_label}
                          </span>
                          <strong>{item.title}</strong>
                          {item.preview_source_images?.[0] && (
                            <div className="mt-1.5 overflow-hidden rounded-lg border border-black/10">
                              <img
                                src={`${item.preview_source_images[0]}?v=20261208-3`}
                                alt={`${item.domain_label} 实景缩略`}
                                className="h-14 w-full object-cover"
                                loading="lazy"
                              />
                            </div>
                          )}
                          <span className="ap-scenario-option__meta">
                            {item.physical_ready
                              ? `${item.recommended_views} 视角 · ${item.recommended_area_sqm} m²`
                              : `虚拟工位 · ${item.recommended_views} 视角`}
                            <ChevronRight size={16} aria-hidden="true" />
                          </span>
                        </button>
                      ))}
                    </div>
                    <div className="ap-scenario-detail" id="ap-scenario-detail" tabIndex={-1}>
                      <ScenarioBlueprintPanel
                        scenario={activeScenario}
                        onOpenEstimator={openEstimator}
                        onSelectPaper={selectPaper}
                      />
                    </div>
                  </div>
                ) : (
                  <div className="ap-catalog-status ap-card" role="status">
                    <strong>{catalog.length ? '没有符合条件的场景' : '场景目录暂无内容'}</strong>
                    {catalog.length > 0 && (
                      <button type="button" className="ap-btn-ghost" onClick={() => {
                        setCarrierFilter('')
                        setDomainFilter('')
                      }}>
                        清除筛选
                      </button>
                    )}
                  </div>
                )}

                {/* Interactive YuXBai Brushless Rover Hardware Hotspot Explorer */}
                <RoverHardwareExplorer />
              </>
            ) : catalogStatus}
          </section>
        )}

        {showSection('estimator') && (
          <section id="apps-cabin-estimator" className="ap-section" aria-labelledby="ap-estimator-title" tabIndex={-1}>
            <div className="ap-section-heading">
              <div>
                <h2 id="ap-estimator-title">工程部署预算与重建范围估算（经验估算器）</h2>
                <p>按硬件载体与采集视角密度给出经验公式估算范围（非实车现场实测数值），用于项目规划阶段参考。</p>
              </div>
            </div>
            {!catalog ? catalogStatus : catalog.length ? (
              <Suspense fallback={<div className="ap-catalog-status ap-card" role="status">正在加载价值与范式实验室…</div>}>
                <DeploymentEstimatorPanel
                  scenarios={catalog}
                  initialScenarioId={catalog.some((item) => item.scenario_id === estimatorScenarioId)
                    ? estimatorScenarioId : catalog[0].scenario_id}
                  onPlanSaved={() => {
                    refreshPlans()
                    openSection('plans')
                  }}
                />
              </Suspense>
            ) : (
              <div className="ap-catalog-status ap-card" role="status">当前没有可用于任务规划的场景。</div>
            )}
          </section>
        )}

        {showSection('literature') && (
          <div id="apps-cabin-literature" className="ap-section" tabIndex={-1}>
            <LiteratureVaultPanel key={paperSelection?.revision ?? 0} highlightPaperId={paperSelection?.id} />
          </div>
        )}

        {showSection('plans') && (
          <section id="apps-cabin-plans" className="ap-section" aria-labelledby="ap-plans-title" tabIndex={-1}>
            <div className="ap-section-heading">
              <div>
                <h2 id="ap-plans-title">成果与工程路线</h2>
                <p>查看团队竞赛与实验成果、下一阶段的验证任务，以及已保存的部署方案。</p>
              </div>
            </div>
            <TeamPlansPanel onCreateNew={() => openSection('estimator')} onPlansChanged={refreshPlans} />
          </section>
        )}
      </div>
    </main>
  )
}

export default ApplicationsPage
