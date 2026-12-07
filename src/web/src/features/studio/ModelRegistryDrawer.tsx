import { useMemo, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { CheckCircle2, Copy, Cpu, HardDrive, Plus, Server, Sparkles } from 'lucide-react'
import { toast } from 'sonner'
import { formatApiError, jobsApi } from '../../services/api/client'
import type { RecipeItem, WorkerNodeItem } from '../../services/api/client'
import { queryKeys, useCurrentUser, useRecipes, useWorkers } from '../../services/api/hooks'
import { SlideOverDrawer } from '../../shared/ui/SlideOverDrawer'

function workerMatchesRecipe(worker: WorkerNodeItem, recipe: RecipeItem): boolean {
  const vramOk = worker.vram_gb >= recipe.min_vram_gb
  const engineOk =
    worker.supported_engines.length === 0 ||
    worker.supported_engines.includes(recipe.engine_key) ||
    (recipe.min_vram_gb === 0 && worker.is_mock)
  return vramOk && engineOk
}

export function ModelRegistryDrawer({
  open,
  onClose,
  onSelectRecipe,
}: {
  open: boolean
  onClose: () => void
  onSelectRecipe?: (recipeId: string) => void
}) {
  const qc = useQueryClient()
  const { data: user } = useCurrentUser()
  const { data: recipes = [], isLoading } = useRecipes(open && Boolean(user))
  const { data: workers = [] } = useWorkers(open && Boolean(user))

  const [selectedRecipeId, setSelectedRecipeId] = useState<string>('se-dgs-gsplat-v1')
  const [showCreate, setShowCreate] = useState(false)
  const [recipeId, setRecipeId] = useState('')
  const [jobKind, setJobKind] = useState('splat')
  const [name, setName] = useState('')
  const [version, setVersion] = useState('1.6.0')
  const [engineKey, setEngineKey] = useState('se_dgs_gsplat')
  const [minVram, setMinVram] = useState(6)
  const [paramsText, setParamsText] = useState('{\n  "steps": 7000,\n  "lambda_metric": 0.20,\n  "lambda_ordinal": 0.05,\n  "lambda_surface": 0.01\n}')
  const [submitting, setSubmitting] = useState(false)
  const [errMsg, setErrMsg] = useState('')

  const activeRecipes = useMemo(
    () => recipes.filter((r) => r.engine_key !== 'prebuilt_import'),
    [recipes],
  )
  const inspectRecipe =
    activeRecipes.find((r) => r.recipe_id === selectedRecipeId) ?? activeRecipes[0] ?? null

  async function handleCreateRecipe(e: React.FormEvent) {
    e.preventDefault()
    setErrMsg('')
    let parsed: Record<string, unknown> = {}
    try {
      parsed = paramsText.trim() ? (JSON.parse(paramsText) as Record<string, unknown>) : {}
    } catch {
      setErrMsg('默认超参必须是合法的 JSON 对象。')
      return
    }
    setSubmitting(true)
    try {
      await jobsApi.createRecipe({
        recipe_id: recipeId.trim(),
        job_kind: jobKind,
        name: name.trim(),
        version: version.trim(),
        engine_key: engineKey.trim(),
        min_vram_gb: Number(minVram),
        default_params: parsed,
        description: `${name.trim()} (${engineKey.trim()})`,
      })
      await qc.invalidateQueries({ queryKey: queryKeys.recipes })
      toast.success(`已注册模型配方 ${recipeId.trim()}`)
      setSelectedRecipeId(recipeId.trim())
      setShowCreate(false)
      setRecipeId('')
      setName('')
    } catch (err) {
      setErrMsg(formatApiError(err))
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <SlideOverDrawer
      open={open}
      onClose={onClose}
      title="模型配方注册中心 & 在线 Pull Worker 节点"
      subtitle="ModelRegistry · 显存能力路由与 SE-DGS v1.5 参数规格"
    >
      <div className="space-y-5 text-xs text-slate-800">
        {/* Online Compute Workers */}
        <section className="space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 font-mono text-[11px] font-semibold uppercase tracking-wider text-teal-800">
              <Server className="h-3.5 w-3.5" />
              在线算力调度节点 ({workers.length})
            </span>
            {user?.role === 'admin' && (
              <button
                type="button"
                onClick={() => setShowCreate((v) => !v)}
                className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-teal-800"
              >
                <Plus className="h-3 w-3" />
                {showCreate ? '收起注册表单' : '注册新配方'}
              </button>
            )}
          </div>

          {workers.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-3.5 space-y-2">
              <p className="text-[11.5px] text-slate-600">
                当前暂无心跳在线的 Pull Worker。运行以下命令拉起本地 RTX 4060 / 云端算力守护进程：
              </p>
              <div className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-[10.5px] text-slate-700">
                <span className="truncate">python -m src.worker_agent</span>
                <button
                  type="button"
                  onClick={() => {
                    void navigator.clipboard?.writeText('python -m src.worker_agent')
                    toast.success('已复制启动命令')
                  }}
                  className="inline-flex shrink-0 items-center gap-1 text-teal-700 hover:underline"
                >
                  <Copy className="h-3 w-3" /> 复制
                </button>
              </div>
            </div>
          ) : (
            <div className="grid gap-2 sm:grid-cols-2">
              {workers.map((w) => (
                <div
                  key={w.worker_id}
                  className="rounded-xl border border-slate-200 bg-white p-3 space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-slate-900 truncate">{w.name}</span>
                    <span
                      className={`rounded-full px-2 py-0.5 font-mono text-[10px] ${
                        w.is_mock
                          ? 'bg-amber-50 text-amber-800 border border-amber-200'
                          : 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                      }`}
                    >
                      {w.is_mock ? 'MOCK' : 'REAL GPU'} · {w.status}
                    </span>
                  </div>
                  <div className="flex items-center justify-between font-mono text-[10.5px] text-slate-500">
                    <span>{w.hardware_profile}</span>
                    <span>{w.vram_gb} GB VRAM</span>
                  </div>
                  <div className="flex flex-wrap gap-1 pt-0.5">
                    {w.supported_engines.map((eng) => (
                      <span
                        key={eng}
                        className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[9.5px] text-slate-600"
                      >
                        {eng}
                      </span>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Admin Create Recipe Form */}
        {showCreate && user?.role === 'admin' && (
          <form
            onSubmit={(e) => void handleCreateRecipe(e)}
            className="rounded-xl border border-teal-200 bg-teal-50/40 p-3.5 space-y-2.5"
          >
            <div className="font-semibold text-teal-900">注册热插拔算法配方 (Admin)</div>
            <div className="grid gap-2 sm:grid-cols-2">
              <input
                required
                value={recipeId}
                onChange={(e) => setRecipeId(e.target.value)}
                placeholder="recipe_id (如 se-dgs-custom-v1)"
                className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-[11px]"
              />
              <input
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="显示名称"
                className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px]"
              />
              <select
                value={jobKind}
                onChange={(e) => setJobKind(e.target.value)}
                className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-[11px]"
              >
                <option value="splat">splat (3DGS 重建)</option>
                <option value="da3_purify">da3_purify (DA3 净化)</option>
                <option value="point_cloud">point_cloud (点云)</option>
                <option value="evaluate">evaluate (评测)</option>
              </select>
              <input
                required
                value={engineKey}
                onChange={(e) => setEngineKey(e.target.value)}
                placeholder="engine_key (如 se_dgs_gsplat)"
                className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-[11px]"
              />
              <input
                required
                value={version}
                onChange={(e) => setVersion(e.target.value)}
                placeholder="版本号"
                className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-[11px]"
              />
              <input
                type="number"
                min={0}
                value={minVram}
                onChange={(e) => setMinVram(Number(e.target.value))}
                placeholder="最低显存 (GB)"
                className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-[11px]"
              />
            </div>
            <textarea
              rows={4}
              value={paramsText}
              onChange={(e) => setParamsText(e.target.value)}
              className="w-full rounded-lg border border-slate-200 bg-white p-2 font-mono text-[10.5px]"
            />
            {errMsg && <div className="text-[11px] text-rose-600">{errMsg}</div>}
            <button
              type="submit"
              disabled={submitting}
              className="w-full rounded-lg bg-slate-900 py-2 text-xs font-medium text-white hover:bg-teal-800 disabled:opacity-50"
            >
              {submitting ? '注册中…' : '保存并同步至 ModelRegistry'}
            </button>
          </form>
        )}

        {/* Recipe List */}
        <section className="space-y-2">
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 font-mono text-[11px] font-semibold uppercase tracking-wider text-slate-700">
              <Cpu className="h-3.5 w-3.5 text-teal-700" />
              已注册算法配方 ({activeRecipes.length})
            </span>
          </div>

          {isLoading ? (
            <div className="h-24 animate-pulse rounded-xl bg-slate-100" />
          ) : (
            <div className="space-y-2">
              {activeRecipes.map((r) => {
                const isSelected = inspectRecipe?.recipe_id === r.recipe_id
                const isSeDgs = r.recipe_id.includes('se-dgs')
                const matchedWorkers = workers.filter((w) => workerMatchesRecipe(w, r)).length
                return (
                  <div
                    key={r.recipe_id}
                    onClick={() => setSelectedRecipeId(r.recipe_id)}
                    className={`cursor-pointer rounded-xl border p-3 transition ${
                      isSelected
                        ? 'border-teal-600 bg-teal-50/40 shadow-xs'
                        : 'border-slate-200 bg-white hover:border-slate-300'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-semibold text-slate-900">{r.name}</span>
                          {isSeDgs && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-teal-700 px-2 py-0.5 font-mono text-[9.5px] font-semibold text-white">
                              <Sparkles className="h-2.5 w-2.5" /> 核心创新
                            </span>
                          )}
                        </div>
                        <div className="mt-0.5 font-mono text-[10px] text-slate-500">
                          {r.recipe_id} · v{r.version} · engine={r.engine_key}
                        </div>
                      </div>
                      <div className="shrink-0 text-right font-mono text-[10px]">
                        <div className="inline-flex items-center gap-1 rounded bg-slate-100 px-2 py-0.5 text-slate-700">
                          <HardDrive className="h-2.5 w-2.5" />
                          {r.min_vram_gb} GB
                        </div>
                        {workers.length > 0 && (
                          <div className="mt-1 text-[9.5px] text-emerald-700">
                            {matchedWorkers} 节点匹配
                          </div>
                        )}
                      </div>
                    </div>
                    {r.description && (
                      <p className="mt-1.5 text-[11px] leading-relaxed text-slate-600">
                        {r.description}
                      </p>
                    )}
                    {onSelectRecipe &&
                      ['point_cloud', 'da3_purify', 'splat'].includes(r.job_kind) && (
                        <div className="mt-2 flex justify-end">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation()
                              onSelectRecipe(r.recipe_id)
                              onClose()
                            }}
                            className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-2.5 py-1 text-[10.5px] font-medium text-white hover:bg-teal-800"
                          >
                            <CheckCircle2 className="h-3 w-3" />
                            选用此配方提交作业
                          </button>
                        </div>
                      )}
                  </div>
                )
              })}
            </div>
          )}
        </section>

        {/* Active Recipe Parameters Snapshot */}
        {inspectRecipe && (
          <section className="rounded-xl border border-slate-200 bg-slate-50 p-3 space-y-2">
            <div className="font-mono text-[10.5px] font-semibold uppercase tracking-wider text-slate-600">
              DEFAULT PARAMS SNAPSHOT · {inspectRecipe.recipe_id}
            </div>
            <pre className="max-h-56 overflow-auto rounded-lg border border-slate-200 bg-white p-2.5 font-mono text-[10.5px] text-slate-700">
              {JSON.stringify(inspectRecipe.default_params, null, 2)}
            </pre>
          </section>
        )}
      </div>
    </SlideOverDrawer>
  )
}
