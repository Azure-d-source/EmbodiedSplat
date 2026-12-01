import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  ArrowRight,
  Award,
  CheckCircle2,
  Circle,
  Cloud,
  Cpu,
  ExternalLink,
  FolderKanban,
  Globe,
  LogIn,
  Rocket,
  Sparkles,
  Trash2,
  Wrench,
} from 'lucide-react'
import { toast } from 'sonner'
import {
  applicationsApi,
  formatApiError,
  type ApplicationPlan,
  type PlanStatus,
} from '../../services/api/client'
import { useApplicationPlans, useApplicationRoadmap, useCurrentUser } from '../../services/api/hooks'
import { useStudioStore } from '../../stores/useStudioStore'

interface TeamPlansPanelProps {
  onCreateNew: () => void
  onPlansChanged: () => void
}

const STATUS_META: Record<
  PlanStatus,
  { label: string; badgeClass: string; next?: PlanStatus; nextLabel?: string }
> = {
  draft: { label: '草稿评估', badgeClass: 'ap-badge ap-badge--warn', next: 'validated', nextLabel: '标记已评审' },
  validated: { label: '已评审通过', badgeClass: 'ap-badge ap-badge--hybrid', next: 'field_ready', nextLabel: '推进可实装' },
  field_ready: { label: '具备实装条件', badgeClass: 'ap-badge ap-badge--physical', next: 'deployed', nextLabel: '标记已部署' },
  deployed: { label: '已现场部署', badgeClass: 'ap-badge ap-badge--physical' },
  archived: { label: '已归档', badgeClass: 'ap-badge ap-badge--danger', next: 'draft', nextLabel: '恢复草稿' },
}

export function TeamPlansPanel({ onCreateNew, onPlansChanged }: TeamPlansPanelProps) {
  const navigate = useNavigate()
  const { data: user, isLoading: sessionLoading, isError: sessionError, refetch: refreshSession } = useCurrentUser()
  const openAuth = useStudioStore((s) => s.openAuth)
  const setActiveSceneId = useStudioStore((s) => s.setActiveSceneId)
  const setCarrier = useStudioStore((s) => s.setCarrier)

  const roadmapQuery = useApplicationRoadmap()
  const roadmap = roadmapQuery.data
  const [statusFilter, setStatusFilter] = useState<string>('all')
  const { data: plans = [], isLoading, isError: plansError, refetch } = useApplicationPlans(
    statusFilter === 'all' ? undefined : statusFilter,
    Boolean(user),
  )
  const [busyPlanId, setBusyPlanId] = useState<string | null>(null)

  const handleAdvanceStatus = async (plan: ApplicationPlan, nextStatus: PlanStatus) => {
    setBusyPlanId(plan.plan_id)
    try {
      await applicationsApi.updatePlanStatus(plan.plan_id, { status: nextStatus })
      toast.success(`计划「${plan.title}」已更新为 ${STATUS_META[nextStatus].label}`)
      await refetch()
      onPlansChanged()
    } catch (err) {
      toast.error(formatApiError(err))
    } finally {
      setBusyPlanId(null)
    }
  }

  const handleDelete = async (plan: ApplicationPlan) => {
    setBusyPlanId(plan.plan_id)
    try {
      await applicationsApi.deletePlan(plan.plan_id)
      toast.success('已删除该落地部署计划')
      await refetch()
      onPlansChanged()
    } catch (err) {
      toast.error(formatApiError(err))
    } finally {
      setBusyPlanId(null)
    }
  }

  const handleLaunchScene = async (plan: ApplicationPlan) => {
    setBusyPlanId(plan.plan_id)
    try {
      const result = await applicationsApi.launchScene(plan.plan_id)
      setActiveSceneId(result.scene_id)
      setCarrier(result.recommended_carrier)
      toast.success(`已创建空间工作台场景「${result.scene_title}」`)
      await refetch()
      onPlansChanged()
      navigate(result.studio_url)
    } catch (err) {
      toast.error(formatApiError(err))
    } finally {
      setBusyPlanId(null)
    }
  }

  return (
    <div className="space-y-6">
      {roadmapQuery.isError && (
        <div className="ap-card p-6 flex flex-wrap items-center justify-between gap-3" role="alert">
          <p>暂时无法读取团队成果与研发路线。</p>
          <button type="button" className="ap-btn-ghost" onClick={() => void roadmapQuery.refetch()}>重新加载路线</button>
        </div>
      )}
      {roadmapQuery.isLoading && (
        <p className="ap-card p-6" role="status">正在读取团队成果与研发路线…</p>
      )}
      {roadmap && (
        <section className="ap-card p-6 sm:p-7 space-y-5" aria-label="团队工程成果">
          <div className="flex flex-wrap items-start justify-between gap-4 border-b pb-4" style={{ borderColor: 'var(--ap-line)' }}>
            <div>
              <div className="flex items-center gap-2 text-xs font-mono uppercase tracking-wider" style={{ color: 'var(--ap-emerald)' }}>
                <Award className="h-4 w-4" />
                ENGINEERING RECORD
              </div>
              <h3 className="mt-1 text-xl font-semibold" style={{ color: 'var(--ap-ink)' }}>
                团队工程成果
              </h3>
            </div>
            <a
              href={roadmap.repo_url}
              target="_blank"
              rel="noreferrer"
              className="ap-btn-ghost"
            >
              项目仓库
              <ExternalLink className="h-3.5 w-3.5" />
            </a>
          </div>

          <div className="grid gap-4 lg:grid-cols-3">
            {roadmap.achievements.map((ach) => (
              <div
                key={ach.achievement_id}
                className="rounded-2xl p-5 border flex flex-col justify-between gap-3"
                style={{ background: 'var(--ap-bg)', borderColor: 'var(--ap-line)' }}
              >
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="ap-badge ap-badge--physical">{ach.badge}</span>
                    <span className="font-mono text-xs font-bold" style={{ color: 'var(--ap-accent)' }}>
                      {ach.metric_highlight}
                    </span>
                  </div>
                  <h4 className="text-sm font-semibold leading-snug" style={{ color: 'var(--ap-ink)' }}>
                    {ach.title}
                  </h4>
                  <p className="text-sm leading-relaxed" style={{ color: 'var(--ap-sub)' }}>
                    {ach.summary}
                  </p>
                </div>
                <div className="pt-2 border-t text-[11px] font-mono" style={{ borderColor: 'var(--ap-line)', color: 'var(--ap-mute)' }}>
                  {ach.evidence_tag}
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* ── PART 2: Round-2 Paradigm Training Package + Rover Field + Cloud & Domain Roadmap ── */}
      {roadmap && (
        <section className="ap-card p-6 sm:p-7 space-y-5" aria-label="团队演进路线与第二轮训练云端部署计划">
          <div className="flex flex-wrap items-start justify-between gap-3 border-b pb-4" style={{ borderColor: 'var(--ap-line)' }}>
            <div>
              <div className="flex items-center gap-2 text-xs font-mono uppercase tracking-wider" style={{ color: 'var(--ap-accent)' }}>
                <Sparkles className="h-4 w-4" />
                ENGINEERING ROADMAP
              </div>
              <h3 className="mt-1 text-xl font-semibold" style={{ color: 'var(--ap-ink)' }}>
                研发与交付路线
              </h3>
              <p className="mt-1 text-xs leading-relaxed" style={{ color: 'var(--ap-sub)' }}>
                从基线归档、第二轮对照，到实车联调与云端交付，每个阶段都列出可检查的交付物。
              </p>
            </div>
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            {roadmap.milestones.map((ms) => {
              const statusBadge =
                ms.status === 'completed'
                  ? 'ap-badge ap-badge--physical'
                  : ms.status === 'in_progress'
                    ? 'ap-badge ap-badge--hybrid'
                    : 'ap-badge ap-badge--warn'
              const CategoryIcon =
                ms.category === 'round2_training'
                  ? Cpu
                  : ms.category === 'domain_ops'
                    ? Globe
                    : ms.category === 'cloud_deploy'
                      ? Cloud
                      : Wrench
              const DeliverableIcon = ms.status === 'completed' ? CheckCircle2 : Circle

              return (
                <article
                  key={ms.milestone_id}
                  className="rounded-2xl p-5 border flex flex-col justify-between gap-4"
                  style={{ background: 'var(--ap-bg)', borderColor: 'var(--ap-line)' }}
                >
                  <div className="space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-xs font-bold" style={{ color: 'var(--ap-accent)' }}>
                          {ms.phase}
                        </span>
                        <span className={statusBadge}>{ms.status_label}</span>
                        <span className="inline-flex items-center gap-1 text-[11px]" style={{ color: 'var(--ap-mute)' }}>
                          <CategoryIcon className="h-3.5 w-3.5" />
                          {ms.category_label}
                        </span>
                      </div>
                      <span className="font-mono text-[11px]" style={{ color: 'var(--ap-sub)' }}>
                        {ms.target_window}
                      </span>
                    </div>

                    <h4 className="text-base font-semibold leading-snug" style={{ color: 'var(--ap-ink)' }}>
                      {ms.title}
                    </h4>
                    <p className="text-sm leading-relaxed" style={{ color: 'var(--ap-sub)' }}>
                      {ms.summary}
                    </p>

                    <ul className="space-y-1.5 pt-1 text-sm" style={{ color: 'var(--ap-ink)' }}>
                      {ms.deliverables.map((item, idx) => (
                        <li key={idx} className="flex items-start gap-2">
                          <DeliverableIcon className="h-3.5 w-3.5 shrink-0 mt-0.5" style={{ color: 'var(--ap-sub)' }} />
                          <span>{item}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  <div
                    className="pt-3 border-t space-y-2 text-[11px] font-mono"
                    style={{ borderColor: 'var(--ap-line)', color: 'var(--ap-mute)' }}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span>阶段推进度</span>
                      <span style={{ color: 'var(--ap-accent)' }}>{ms.progress_pct}%</span>
                    </div>
                    <div className="h-1.5 w-full rounded-full overflow-hidden" style={{ background: 'var(--ap-line)' }}>
                      <div
                        className="h-full rounded-full transition-all"
                        style={{
                          width: `${Math.max(8, Math.min(100, ms.progress_pct))}%`,
                          background: ms.status === 'completed' ? 'var(--ap-emerald)' : 'var(--ap-accent)',
                        }}
                      />
                    </div>
                    <div>{ms.workload_note}</div>
                  </div>
                </article>
              )
            })}
          </div>
        </section>
      )}

      {/* ── PART 3: Interactive Team Custom Deployment Plans & One-Click Studio Launch ── */}
      {sessionLoading ? (
        <p className="ap-card p-6" role="status">正在获取登录状态…</p>
      ) : sessionError ? (
        <div className="ap-card p-6 space-y-3" role="alert">
          <p>暂时无法确认登录状态。</p>
          <button type="button" className="ap-btn-ghost" onClick={() => void refreshSession()}>重新获取登录状态</button>
        </div>
      ) : !user ? (
        <section className="ap-card p-8 text-center space-y-4" aria-label="团队落地计划登录引导">
          <div
            className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl"
            style={{ background: 'var(--ap-accent-soft)', color: 'var(--ap-accent)' }}
          >
            <FolderKanban className="h-6 w-6" />
          </div>
          <div className="space-y-1.5 max-w-lg mx-auto">
            <h3 className="text-lg font-semibold" style={{ color: 'var(--ap-ink)' }}>
              团队部署计划
            </h3>
            <p className="text-xs leading-relaxed" style={{ color: 'var(--ap-sub)' }}>
              登录后可保存小车与仿真方案，跟踪评审状态，并从方案创建工作台场景。
            </p>
          </div>
          <button type="button" className="ap-btn-primary" onClick={() => openAuth('login')}>
            <LogIn className="h-4 w-4" />
            登录 / 一键演示登录
          </button>
        </section>
      ) : (
        <section className="space-y-4" aria-label="团队落地计划列表">
          <div className="ap-card p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-semibold mr-1" style={{ color: 'var(--ap-ink)' }}>
                团队自定义落地计划：
              </span>
              {[
                { id: 'all', label: '全部计划' },
                { id: 'draft', label: '草稿' },
                { id: 'validated', label: '已评审' },
                { id: 'field_ready', label: '可实装' },
                { id: 'deployed', label: '已部署' },
              ].map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  className={`ap-pill ${statusFilter === tab.id ? 'is-active' : ''}`}
                  aria-pressed={statusFilter === tab.id}
                  onClick={() => setStatusFilter(tab.id)}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <button type="button" className="ap-btn-primary" onClick={onCreateNew}>
              新建评估方案
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>

          {plansError ? (
            <div className="ap-card p-6 space-y-3 text-center" role="alert">
              <p>团队部署计划暂时无法读取。</p>
              <button type="button" className="ap-btn-ghost" onClick={() => void refetch()}>重新加载计划</button>
            </div>
          ) : isLoading ? (
            <div className="ap-card p-10 text-center text-sm" role="status" style={{ color: 'var(--ap-mute)' }}>
              正在读取团队落地方案…
            </div>
          ) : plans.length === 0 ? (
            <div className="ap-card p-10 text-center space-y-3">
              <p className="text-sm" style={{ color: 'var(--ap-sub)' }}>
                {statusFilter === 'all' ? '团队还没有部署计划。可先测算一套方案，再将它保存到这里。' : '当前状态下没有部署计划。'}
              </p>
              <button type="button" className="ap-btn-primary" onClick={statusFilter === 'all' ? onCreateNew : () => setStatusFilter('all')}>
                {statusFilter === 'all' ? '前往方案评估器' : '查看全部计划'}
              </button>
            </div>
          ) : (
            <div className="grid gap-4 lg:grid-cols-2">
              {plans.map((plan) => {
                const meta = STATUS_META[plan.status] ?? STATUS_META.draft
                const expectedPsnr = Number(plan.estimate?.expected_psnr_db ?? 0)
                const expectedCoverage = Number(plan.estimate?.expected_coverage_pct ?? 0)
                const sogMb = Number(plan.estimate?.estimated_sog_mb ?? 0)
                const computeLabel = plan.compute_mode === 'cloud_h200' ? '云端 H200' : '本机 4060'
                const busy = busyPlanId === plan.plan_id

                return (
                  <article key={plan.plan_id} className="ap-card p-5 flex flex-col justify-between gap-4">
                    <div className="space-y-3">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <span className={meta.badgeClass}>{meta.label}</span>
                            <span className="text-xs font-mono" style={{ color: 'var(--ap-mute)' }}>
                              {plan.scenario_title}
                            </span>
                          </div>
                          <h4 className="mt-1.5 text-base font-semibold" style={{ color: 'var(--ap-ink)' }}>
                            {plan.title}
                          </h4>
                        </div>
                        <button
                          type="button"
                          className="ap-btn-ghost px-2.5 py-1.5"
                          aria-label={`删除计划 ${plan.title}`}
                          disabled={busy}
                          onClick={() => handleDelete(plan)}
                        >
                          <Trash2 className="h-3.5 w-3.5" style={{ color: 'var(--ap-rose)' }} />
                        </button>
                      </div>

                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs font-mono">
                        <div className="rounded-lg p-2.5 border" style={{ background: 'var(--ap-bg)', borderColor: 'var(--ap-line)' }}>
                          <div className="text-[10px]" style={{ color: 'var(--ap-mute)' }}>算力节点</div>
                          <div className="mt-0.5 font-semibold" style={{ color: 'var(--ap-emerald)' }}>
                            {computeLabel}
                          </div>
                        </div>
                        <div className="rounded-lg p-2.5 border" style={{ background: 'var(--ap-bg)', borderColor: 'var(--ap-line)' }}>
                          <div className="text-[10px]" style={{ color: 'var(--ap-mute)' }}>空间 / 视角</div>
                          <div className="mt-0.5 font-semibold" style={{ color: 'var(--ap-ink)' }}>
                            {plan.area_sqm}m² · {plan.target_views}帧
                          </div>
                        </div>
                        <div className="rounded-lg p-2.5 border" style={{ background: 'var(--ap-bg)', borderColor: 'var(--ap-line)' }}>
                          <div className="text-[10px]" style={{ color: 'var(--ap-mute)' }}>预期画质</div>
                          <div className="mt-0.5 font-semibold" style={{ color: 'var(--ap-accent)' }}>
                            {expectedPsnr ? `${expectedPsnr} dB` : '--'}
                          </div>
                        </div>
                        <div className="rounded-lg p-2.5 border" style={{ background: 'var(--ap-bg)', borderColor: 'var(--ap-line)' }}>
                          <div className="text-[10px]" style={{ color: 'var(--ap-mute)' }}>覆盖 / SOG</div>
                          <div className="mt-0.5 font-semibold" style={{ color: 'var(--ap-ink)' }}>
                            {expectedCoverage ? `${expectedCoverage}%` : '--'}{sogMb ? ` · ${sogMb}MB` : ''}
                          </div>
                        </div>
                      </div>

                      {plan.notes && (
                        <p className="text-xs leading-relaxed" style={{ color: 'var(--ap-sub)' }}>
                          备注：{plan.notes}
                        </p>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t" style={{ borderColor: 'var(--ap-line)' }}>
                      <div className="flex flex-wrap items-center gap-2">
                        {meta.next && (
                          <button
                            type="button"
                            className="ap-btn-ghost"
                            disabled={busy}
                            onClick={() => handleAdvanceStatus(plan, meta.next!)}
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" style={{ color: 'var(--ap-emerald)' }} />
                            {meta.nextLabel}
                          </button>
                        )}
                        {plan.launched_scene_id && (
                          <button
                            type="button"
                            className="ap-btn-ghost"
                            onClick={() => {
                              setActiveSceneId(plan.launched_scene_id!)
                              navigate(`/studio?scene=${plan.launched_scene_id}`)
                            }}
                          >
                            打开已联动场景
                          </button>
                        )}
                      </div>

                      <button
                        type="button"
                        className="ap-btn-primary"
                        disabled={busy}
                        onClick={() => handleLaunchScene(plan)}
                      >
                        <Rocket className="h-3.5 w-3.5" />
                        {plan.launched_scene_id ? '再次生成工作台场景' : '一键生成工作台场景'}
                      </button>
                    </div>
                  </article>
                )
              })}
            </div>
          )}
        </section>
      )}
    </div>
  )
}
