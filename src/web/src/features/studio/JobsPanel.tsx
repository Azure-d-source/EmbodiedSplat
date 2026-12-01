import { useState } from 'react'
import { Download, Play, RefreshCw, XCircle } from 'lucide-react'
import { toast } from 'sonner'
import { formatApiError, jobsApi } from '../../services/api/client'
import {
  useInvalidateScene,
  useRecipes,
  useSceneJobs,
  useSceneRevisions,
} from '../../services/api/hooks'
import { useStudioStore } from '../../stores/useStudioStore'

export function JobsPanel({ sceneId, disabled }: { sceneId: string; disabled: boolean }) {
  const invalidate = useInvalidateScene(sceneId)
  const { data: revisions = [] } = useSceneRevisions(sceneId)
  const { data: recipes = [] } = useRecipes(true)
  const { data: jobs = [] } = useSceneJobs(sceneId)

  const activeRevisionId = useStudioStore((s) => s.activeRevisionId)
  const setActiveRevisionId = useStudioStore((s) => s.setActiveRevisionId)
  const selectedRunByKind = useStudioStore((s) => s.selectedRunByKind)
  const setSelectedRunForKind = useStudioStore((s) => s.setSelectedRunForKind)
  const setViewportMode = useStudioStore((s) => s.setViewportMode)

  const [selectedRecipeId, setSelectedRecipeId] = useState('mock-point-cloud-v1')
  const [busy, setBusy] = useState(false)

  const currentRevId = activeRevisionId || revisions[0]?.revision_id || ''
  const selectedRecipe = recipes.find((r) => r.recipe_id === selectedRecipeId)

  async function handleSubmitJob(e: React.FormEvent) {
    e.preventDefault()
    if (!currentRevId || disabled) return
    setBusy(true)
    try {
      const job = await jobsApi.submit({
        scene_id: sceneId,
        revision_id: currentRevId,
        recipe_id: selectedRecipeId,
      })
      invalidate()
      toast.success(`已提交作业 #${job.run_number} (${job.recipe_id})`)
    } catch (err) {
      toast.error(formatApiError(err))
    } finally {
      setBusy(false)
    }
  }

  async function handleRerun(jobId: string) {
    setBusy(true)
    try {
      const next = await jobsApi.rerun(jobId, crypto.randomUUID())
      invalidate()
      toast.success(`已创建非破坏性重跑运行 #${next.run_number}`)
    } catch (err) {
      toast.error(formatApiError(err))
    } finally {
      setBusy(false)
    }
  }

  async function handleCancel(jobId: string) {
    setBusy(true)
    try {
      await jobsApi.cancel(jobId)
      invalidate()
      toast.info('已取消排队作业')
    } catch (err) {
      toast.error(formatApiError(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="space-y-3.5 text-xs text-[var(--st-ink)]">
      <form onSubmit={(e) => void handleSubmitJob(e)} className="st-card space-y-2.5 p-3">
        <div className="font-mono text-[10px] uppercase tracking-[0.16em] text-[var(--st-sub)]">
          DISPATCH COMPUTE JOB
        </div>
        <div>
          <label className="block text-[10.5px] text-[var(--st-sub)]">选择冻结批次</label>
          <select
            value={currentRevId}
            onChange={(e) => setActiveRevisionId(e.target.value)}
            className="st-input mt-1 w-full px-2.5 py-1.5 text-[11px]"
          >
            {revisions.length === 0 ? (
              <option value="">请先在底部胶片坞勾选帧并冻结批次</option>
            ) : (
              revisions.map((r) => (
                <option key={r.revision_id} value={r.revision_id}>
                  v{r.version} · {r.asset_ids.length} 张 · {r.layout_key || '默认布局'}
                </option>
              ))
            )}
          </select>
        </div>

        <div>
          <div className="flex items-center justify-between">
            <label className="block text-[10.5px] text-[var(--st-sub)]">模型与参数配方</label>
            {selectedRecipe ? (
              <span className="font-mono text-[10px] text-[var(--st-ice)] tabular-nums">
                {selectedRecipe.min_vram_gb === 0
                  ? 'CPU / Mock'
                  : selectedRecipe.min_vram_gb <= 8
                    ? `${selectedRecipe.min_vram_gb}GB · 4060`
                    : `${selectedRecipe.min_vram_gb}GB+ · 云端`}
              </span>
            ) : null}
          </div>
          <select
            value={selectedRecipeId}
            onChange={(e) => setSelectedRecipeId(e.target.value)}
            className="st-input mt-1 w-full px-2.5 py-1.5 text-[11px]"
          >
            {recipes
              .filter((r) => r.engine_key !== 'prebuilt_import')
              .map((r) => (
                <option key={r.recipe_id} value={r.recipe_id}>
                  [{r.job_kind}] {r.name} ({r.min_vram_gb}GB)
                </option>
              ))}
          </select>
        </div>

        <button
          type="submit"
          disabled={disabled || busy || !currentRevId}
          className="st-btn-primary flex w-full items-center justify-center gap-1.5 py-2 text-xs"
        >
          <Play className="h-3.5 w-3.5" />
          提交至算力调度队列
        </button>
      </form>

      {/* Job History & Multi-run Switcher */}
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <span className="font-mono text-[10px] uppercase tracking-[0.16em] text-[var(--st-sub)]">
            RUN QUEUE &amp; ARTIFACTS
          </span>
          <span className="font-mono text-[10px] text-[var(--st-mute)] tabular-nums">{jobs.length} runs</span>
        </div>

        {jobs.length === 0 ? (
          <div className="rounded-xl border border-dashed border-[var(--st-line)] p-5 text-center font-mono text-[11px] text-[var(--st-mute)]">
            尚无重建作业记录
          </div>
        ) : (
          <div className="st-scroll max-h-[420px] space-y-2 overflow-y-auto pr-1">
            {jobs.map((job) => {
              const isSelected = selectedRunByKind[job.job_kind] === job.job_id
              const badgeTone =
                job.status === 'succeeded'
                  ? 'border-[var(--st-lime)]/40 bg-[var(--st-lime-soft)] text-[var(--st-lime)]'
                  : job.status === 'failed'
                    ? 'border-rose-500/40 bg-rose-500/15 text-rose-300'
                    : job.status === 'running'
                      ? 'border-[var(--st-ice)]/40 bg-[var(--st-ice-soft)] text-[var(--st-ice)]'
                      : 'border-[var(--st-line)] bg-[var(--st-card)] text-[var(--st-sub)]'
              return (
                <div
                  key={job.job_id}
                  className={`rounded-xl border p-2.5 transition ${
                    isSelected
                      ? 'border-[var(--st-accent)] bg-[var(--st-accent-soft)]'
                      : 'border-[var(--st-line)] bg-[var(--st-card)]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono font-semibold tabular-nums">
                      #{job.run_number} · {job.job_kind}
                    </span>
                    <span className={`rounded-full border px-2 py-0.5 font-mono text-[9.5px] ${badgeTone}`}>
                      {job.status} {job.status === 'running' ? `${job.progress_pct}%` : ''}
                    </span>
                  </div>
                  <div className="mt-1 truncate font-mono text-[10px] text-[var(--st-sub)]">
                    {job.recipe_id}
                  </div>

                  {job.status === 'running' && (
                    <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-[var(--st-line)]">
                      <div
                        className="h-full rounded-full bg-[var(--st-ice)] transition-all"
                        style={{ width: `${Math.max(4, Math.min(100, job.progress_pct))}%` }}
                      />
                    </div>
                  )}

                  {job.artifacts.length > 0 && (
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {job.artifacts.map((art) => (
                        <a
                          key={art.artifact_id}
                          href={art.download_url}
                          className="inline-flex items-center gap-1 rounded-md border border-[var(--st-line)] bg-[var(--st-input)] px-2 py-0.5 font-mono text-[10px] text-[var(--st-sub)] transition hover:border-[var(--st-ice)] hover:text-[var(--st-ink)]"
                        >
                          <Download className="h-3 w-3" />
                          {art.filename}
                        </a>
                      ))}
                    </div>
                  )}

                  <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                    {job.status === 'succeeded' && (
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedRunForKind(job.job_kind, job.job_id)
                          if (job.job_kind === 'point_cloud') setViewportMode('point_cloud')
                          if (job.job_kind === 'splat') setViewportMode('splat')
                          toast.info(`已加载 #${job.run_number} 至三维视口`)
                        }}
                        className="st-btn-primary px-2.5 py-1 text-[10px]"
                      >
                        {isSelected ? '正在检视' : '装载至视口'}
                      </button>
                    )}
                    {(job.status === 'succeeded' || job.status === 'failed') && !disabled && (
                      <button
                        type="button"
                        onClick={() => void handleRerun(job.job_id)}
                        className="st-btn-ghost inline-flex items-center gap-1 px-2 py-1 text-[10px]"
                      >
                        <RefreshCw className="h-2.5 w-2.5" />
                        重跑
                      </button>
                    )}
                    {job.status === 'queued' && !disabled && (
                      <button
                        type="button"
                        onClick={() => void handleCancel(job.job_id)}
                        className="inline-flex items-center gap-1 rounded-lg border border-rose-500/40 bg-rose-500/10 px-2 py-1 text-[10px] text-rose-300 hover:bg-rose-500/20"
                      >
                        <XCircle className="h-2.5 w-2.5" />
                        取消
                      </button>
                    )}
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </div>
    </div>
  )
}
