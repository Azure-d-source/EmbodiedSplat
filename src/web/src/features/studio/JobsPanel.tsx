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
    <div className="space-y-4 text-xs">
      <form
        onSubmit={(e) => void handleSubmitJob(e)}
        className="space-y-2.5 rounded-xl border border-slate-200 bg-slate-50/70 p-3"
      >
        <div className="font-semibold text-slate-900">提交计算作业</div>
        <div>
          <label className="block text-[11px] text-slate-500">选择冻结批次</label>
          <select
            value={currentRevId}
            onChange={(e) => setActiveRevisionId(e.target.value)}
            className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs"
          >
            {revisions.length === 0 ? (
              <option value="">请先在底部勾选照片并冻结批次</option>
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
            <label className="block text-[11px] text-slate-500">模型与参数配方</label>
            {selectedRecipe ? (
              <span className="font-mono text-[10px] text-teal-700 tabular-nums">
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
            className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs"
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
          className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-teal-700 py-1.5 font-medium text-white transition hover:bg-teal-800 disabled:opacity-40"
        >
          <Play className="h-3.5 w-3.5" />
          提交至算力调度队列
        </button>
      </form>

      {/* Job History & Multi-run Switcher */}
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <span className="font-semibold text-slate-900">作业队列与产物</span>
          <span className="font-mono text-[10px] text-slate-500 tabular-nums">{jobs.length} runs</span>
        </div>
        {jobs.length === 0 ? (
          <p className="rounded-xl border border-dashed border-slate-200 p-4 text-center text-[11px] text-slate-400">
            尚无运行记录
          </p>
        ) : (
          <div className="thin-scrollbar max-h-[420px] space-y-2 overflow-y-auto pr-1">
            {jobs.map((job) => {
              const isSelected = selectedRunByKind[job.job_kind] === job.job_id
              const badgeColor =
                job.status === 'succeeded'
                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                  : job.status === 'failed'
                    ? 'bg-rose-50 text-rose-700 border-rose-200'
                    : job.status === 'running'
                      ? 'bg-sky-50 text-sky-700 border-sky-200'
                      : 'bg-slate-100 text-slate-600 border-slate-200'
              return (
                <div
                  key={job.job_id}
                  className={`rounded-xl border p-2.5 transition ${
                    isSelected ? 'border-teal-600 bg-teal-50/30' : 'border-slate-200 bg-white'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono font-semibold text-slate-900 tabular-nums">
                      #{job.run_number} · {job.job_kind}
                    </span>
                    <span className={`rounded-full border px-2 py-0.5 font-mono text-[10px] ${badgeColor}`}>
                      {job.status} {job.status === 'running' ? `${job.progress_pct}%` : ''}
                    </span>
                  </div>
                  <div className="mt-1 truncate font-mono text-[10px] text-slate-500">
                    {job.recipe_id}
                  </div>

                  {job.status === 'running' && (
                    <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                      <div
                        className="h-full bg-teal-600 transition-all"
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
                          className="inline-flex items-center gap-1 rounded border border-slate-200 bg-slate-50 px-2 py-0.5 font-mono text-[10px] text-slate-700 hover:bg-slate-100"
                        >
                          <Download className="h-3 w-3" />
                          {art.filename}
                        </a>
                      ))}
                    </div>
                  )}

                  <div className="mt-2 flex flex-wrap items-center gap-1.5">
                    {job.status === 'succeeded' && (
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedRunForKind(job.job_kind, job.job_id)
                          if (job.job_kind === 'point_cloud') setViewportMode('point_cloud')
                          if (job.job_kind === 'splat') setViewportMode('splat')
                          toast.info(`已加载 #${job.run_number} 至三维视口`)
                        }}
                        className="rounded bg-slate-900 px-2 py-0.5 text-[10px] font-medium text-white hover:bg-teal-800"
                      >
                        {isSelected ? '正在查看' : '加载到画布'}
                      </button>
                    )}
                    {(job.status === 'succeeded' || job.status === 'failed') && !disabled && (
                      <button
                        type="button"
                        onClick={() => void handleRerun(job.job_id)}
                        className="inline-flex items-center gap-1 rounded border border-slate-200 px-2 py-0.5 text-[10px] text-slate-600 hover:bg-slate-100"
                      >
                        <RefreshCw className="h-2.5 w-2.5" />
                        重跑
                      </button>
                    )}
                    {job.status === 'queued' && !disabled && (
                      <button
                        type="button"
                        onClick={() => void handleCancel(job.job_id)}
                        className="inline-flex items-center gap-1 rounded border border-rose-200 px-2 py-0.5 text-[10px] text-rose-700 hover:bg-rose-50"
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
