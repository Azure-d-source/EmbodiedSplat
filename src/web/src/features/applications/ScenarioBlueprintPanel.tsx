import {
  ArrowUpRight,
  Bot,
  CheckCircle2,
  Cpu,
  Layers,
  Package,
  ShieldAlert,
  Sparkles,
  Wrench,
} from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import type { ApplicationScenario } from '../../services/api/client'
import { useApplicationPapers } from '../../services/api/hooks'
import { useStudioStore } from '../../stores/useStudioStore'
import { ScenarioMiniViewer } from './ScenarioMiniViewer'

interface ScenarioBlueprintPanelProps {
  scenario: ApplicationScenario
  onOpenEstimator: (scenario: ApplicationScenario) => void
  onSelectPaper: (paperId: string) => void
}

export function ScenarioBlueprintPanel({
  scenario,
  onOpenEstimator,
  onSelectPaper,
}: ScenarioBlueprintPanelProps) {
  const navigate = useNavigate()
  const { data: literature } = useApplicationPapers()
  const relatedPapers = literature?.items.filter((paper) => scenario.related_paper_ids.includes(paper.paper_id)) ?? []
  const setCarrier = useStudioStore((s) => s.setCarrier)
  const setSimExhibitPreset = useStudioStore((s) => s.setSimExhibitPreset)

  const badgeClass =
    scenario.carrier_mode === 'rover_physical'
      ? 'ap-badge ap-badge--physical'
      : scenario.carrier_mode === 'arm_virtual'
        ? 'ap-badge ap-badge--virtual'
        : 'ap-badge ap-badge--hybrid'

  const handleJumpToStudio = () => {
    setCarrier(scenario.studio_carrier)
    if (
      scenario.studio_preset === 'calibration' ||
      scenario.studio_preset === 'cad' ||
      scenario.studio_preset === 'r7' ||
      scenario.studio_preset === 'dl3dv' ||
      scenario.studio_preset === 'self'
    ) {
      setSimExhibitPreset(scenario.studio_preset)
    }
    navigate(`/studio?carrier=${scenario.studio_carrier}&preset=${scenario.studio_preset}`)
  }

  return (
    <section className="ap-card p-6 sm:p-7" aria-label="场景落地方案详单">
      <div className="flex flex-wrap items-start justify-between gap-4 border-b pb-5" style={{ borderColor: 'var(--ap-line)' }}>
        <div className="space-y-2 max-w-3xl">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-mono text-xs font-semibold px-2 py-0.5 rounded-md" style={{ background: 'var(--ap-accent-soft)', color: 'var(--ap-accent)' }}>
              {scenario.code}
            </span>
            <span className={badgeClass}>
              {scenario.carrier_mode === 'arm_virtual' ? <Cpu className="h-3 w-3" /> : <Bot className="h-3 w-3" />}
              {scenario.feasibility_badge}
            </span>
            <span className="text-xs px-2.5 py-0.5 rounded-full border" style={{ borderColor: 'var(--ap-line)', color: 'var(--ap-sub)' }}>
              {scenario.competition_track}
            </span>
          </div>
          <h3 className="text-xl sm:text-2xl font-semibold tracking-tight" style={{ color: 'var(--ap-ink)' }}>
            {scenario.title}
          </h3>
          <p className="text-sm leading-relaxed" style={{ color: 'var(--ap-sub)' }}>
            {scenario.summary}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            className="ap-btn-primary"
            onClick={() => onOpenEstimator(scenario)}
          >
            <Sparkles className="h-4 w-4" />
            进入范式与任务规划
          </button>
          <button type="button" className="ap-btn-ghost" onClick={handleJumpToStudio}>
            进入工作台预演
            <ArrowUpRight className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            className="ap-btn-ghost"
            onClick={() => navigate('/showcase')}
          >
            查看实景展品
            <ArrowUpRight className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Verified Metrics Strip */}
      <div className="grid gap-3 sm:grid-cols-3 py-5 border-b" style={{ borderColor: 'var(--ap-line)' }}>
        {scenario.verified_metrics.map((metric) => (
          <div
            key={metric.label}
            className="rounded-xl p-3.5 border"
            style={{ background: 'var(--ap-bg)', borderColor: 'var(--ap-line)' }}
          >
            <div className="text-xs font-medium" style={{ color: 'var(--ap-mute)' }}>
              {metric.label}
            </div>
            <div className="mt-1 font-mono text-base font-bold tabular-nums" style={{ color: 'var(--ap-accent)' }}>
              {metric.value}
            </div>
            <div className="mt-1 text-xs" style={{ color: 'var(--ap-sub)' }}>
              {metric.evidence_source}
            </div>
          </div>
        ))}
      </div>

      {/* Embedded Live 3DGS / Point Cloud Mini Viewer (1:1 Matched per Scenario) */}
      <div className="py-5 border-b" style={{ borderColor: 'var(--ap-line)' }}>
        <ScenarioMiniViewer
          scenarioId={scenario.scenario_id}
          scenarioTitle={scenario.title}
          sogUrl={scenario.preview_sog_url}
          glbUrl={scenario.preview_glb_url}
          sourceImages={scenario.preview_source_images}
          datasetName={scenario.source_dataset_name}
          datasetPaper={scenario.source_dataset_paper}
          datasetUrl={scenario.source_dataset_url}
          reconstructionSummary={scenario.reconstruction_summary}
        />
      </div>

      {/* Pain points vs Solution highlights */}
      <div className="grid gap-5 lg:grid-cols-2 py-5 border-b" style={{ borderColor: 'var(--ap-line)' }}>
        <div className="rounded-xl p-4 border" style={{ background: 'var(--ap-bg)', borderColor: 'var(--ap-line)' }}>
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider mb-3" style={{ color: 'var(--ap-amber)' }}>
            <ShieldAlert className="h-4 w-4" />
            现场约束
          </div>
          <ul className="space-y-2 text-sm leading-relaxed" style={{ color: 'var(--ap-sub)' }}>
            {scenario.pain_points.map((point, idx) => (
              <li key={idx} className="flex items-start gap-2">
                <span className="font-mono text-xs mt-0.5 font-semibold" style={{ color: 'var(--ap-amber)' }}>
                  0{idx + 1}
                </span>
                <span>{point}</span>
              </li>
            ))}
          </ul>
        </div>

        <div className="rounded-xl p-4 border" style={{ background: 'var(--ap-bg)', borderColor: 'var(--ap-line)' }}>
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider mb-3" style={{ color: 'var(--ap-emerald)' }}>
            <Sparkles className="h-4 w-4" />
            实施方案
          </div>
          <ul className="space-y-2 text-sm leading-relaxed" style={{ color: 'var(--ap-ink)' }}>
            {scenario.solution_highlights.map((item, idx) => (
              <li key={idx} className="flex items-start gap-2">
                <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" style={{ color: 'var(--ap-emerald)' }} />
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>

      {/* 4-Step Pipeline */}
      <div className="py-5 border-b" style={{ borderColor: 'var(--ap-line)' }}>
        <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider mb-3.5" style={{ color: 'var(--ap-mute)' }}>
          <Layers className="h-4 w-4" style={{ color: 'var(--ap-accent)' }} />
          作业流程
        </div>
        <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-4">
          {scenario.workflow_steps.map((step) => (
            <div
              key={step.step}
              className="rounded-xl p-4 border flex flex-col justify-between gap-2"
              style={{ background: 'var(--ap-bg)', borderColor: 'var(--ap-line)' }}
            >
              <div>
                <div className="font-mono text-[11px] font-semibold" style={{ color: 'var(--ap-accent)' }}>
                  STEP 0{step.step}
                </div>
                <div className="mt-1 text-sm font-semibold" style={{ color: 'var(--ap-ink)' }}>
                  {step.title}
                </div>
                <p className="mt-1.5 text-xs leading-relaxed" style={{ color: 'var(--ap-sub)' }}>
                  {step.detail}
                </p>
              </div>
              <div
                className="mt-2 rounded-lg px-2.5 py-1.5 font-mono text-[11px]"
                style={{ background: 'var(--ap-accent-soft)', color: 'var(--ap-accent)' }}
              >
                交付：{step.output_artifact}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Hardware Architecture & Role Breakdown (Pure Engineering — No Price Quoting) */}
      <div className="pt-5">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-3.5">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider" style={{ color: 'var(--ap-mute)' }}>
            {scenario.physical_ready ? (
              <Package className="h-4 w-4" style={{ color: 'var(--ap-emerald)' }} />
            ) : (
              <Wrench className="h-4 w-4" style={{ color: 'var(--ap-violet)' }} />
            )}
            {scenario.physical_ready ? '采集载体硬件分工与三维感知职责' : '6-DoF 虚拟仿真工位模块架构'}
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs font-mono tabular-nums">
            <span className="px-2.5 py-1 rounded-lg font-semibold" style={{ background: 'var(--ap-accent-soft)', color: 'var(--ap-accent)' }}>
              {scenario.physical_ready
                ? `推荐 ${scenario.recommended_views} 视角 · ${scenario.recommended_area_sqm} m²`
                : `虚拟工位预演 · ${scenario.recommended_views} 视角`}
            </span>
          </div>
        </div>

        <div className="overflow-x-auto rounded-xl border" style={{ borderColor: 'var(--ap-line)' }}>
          <table className="ap-table">
            <thead>
              <tr>
                <th>核心部件 / 模块</th>
                <th>技术规格与接口</th>
                <th>功能分层</th>
                <th>数量</th>
                <th>对空间重建的作用</th>
              </tr>
            </thead>
            <tbody>
              {scenario.bom_items.map((item) => (
                <tr key={item.component}>
                  <td className="font-medium">{item.component}</td>
                  <td style={{ color: 'var(--ap-sub)' }}>{item.spec}</td>
                  <td>
                    <span className="text-[11px] px-2 py-0.5 rounded-md font-medium" style={{ background: 'var(--ap-bg-2)', color: 'var(--ap-sub)' }}>
                      {item.category}
                    </span>
                  </td>
                  <td className="font-mono tabular-nums">{item.quantity}</td>
                  <td style={{ color: 'var(--ap-sub)' }}>{item.note}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {relatedPapers.length > 0 && (
          <div className="mt-4 flex flex-wrap items-center gap-2 text-xs">
            <span style={{ color: 'var(--ap-mute)' }}>关联研究</span>
            {relatedPapers.map((paper) => (
              <button
                key={paper.paper_id}
                type="button"
                className="ap-pill"
                onClick={() => onSelectPaper(paper.paper_id)}
              >
                {paper.short_name}
                <ArrowUpRight className="h-3 w-3" />
              </button>
            ))}
          </div>
        )}
      </div>
    </section>
  )
}
