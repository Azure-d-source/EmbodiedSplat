import { useEffect, useMemo, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import {
  CheckCircle2,
  ChevronRight,
  Copy,
  Cpu,
  HardDrive,
  Lock,
  Plus,
  Search,
  Server,
  X,
} from 'lucide-react'
import { toast } from 'sonner'
import { formatApiError, jobsApi } from '../services/api/client'
import type { RecipeItem, WorkerNodeItem } from '../services/api/client'
import { queryKeys, useCurrentUser, useRecipes, useWorkers } from '../services/api/hooks'
import { SlideOverDrawer } from '../shared/ui/SlideOverDrawer'
import { useStudioStore } from '../stores/useStudioStore'

const STAGE_LABELS: Record<string, string> = {
  all: '全部阶段',
  point_cloud: '点云生成 (DA3)',
  da3_purify: '保边净化 (Sim3)',
  splat: '3DGS 重建 (SOG)',
  evaluate: '留出视角评测',
}

function workerMatchesRecipe(worker: WorkerNodeItem, recipe: RecipeItem): boolean {
  const vramOk = worker.vram_gb >= recipe.min_vram_gb
  const engineOk =
    worker.supported_engines.length === 0 ||
    worker.supported_engines.includes(recipe.engine_key) ||
    (recipe.min_vram_gb === 0 && worker.is_mock)
  return vramOk && engineOk
}

export function ModelHubPage() {
  const qc = useQueryClient()
  const { data: user } = useCurrentUser()
  const setAuthModalOpen = useStudioStore((s) => s.setAuthModalOpen)
  const { data: recipes = [], isLoading: loadingRecipes } = useRecipes(Boolean(user))
  const { data: workers = [] } = useWorkers(Boolean(user))

  const [search, setSearch] = useState('')
  const [stageFilter, setStageFilter] = useState('all')
  const [tierFilter, setTierFilter] = useState<'all' | 'mock' | 'local' | 'cloud'>('all')
  const [inspectRecipe, setInspectRecipe] = useState<RecipeItem | null>(null)
  const [showRawJson, setShowRawJson] = useState(false)

  const [showCreate, setShowCreate] = useState(false)
  const [recipeId, setRecipeId] = useState('')
  const [jobKind, setJobKind] = useState('splat')
  const [name, setName] = useState('')
  const [version, setVersion] = useState('2.1.0')
  const [engineKey, setEngineKey] = useState('cloud_round2_3dgs')
  const [minVram, setMinVram] = useState(24)
  const [paramsText, setParamsText] = useState('{\n  "steps": 15000,\n  "ssim_weight": 0.4\n}')
  const [errMsg, setErrMsg] = useState('')
  const [submitting, setSubmitting] = useState(false)

  useEffect(() => {
    if (!showCreate) return
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') setShowCreate(false)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [showCreate])

  const stageCounts = useMemo(() => {
    const counts: Record<string, number> = { all: recipes.length }
    for (const r of recipes) {
      counts[r.job_kind] = (counts[r.job_kind] ?? 0) + 1
    }
    return counts
  }, [recipes])

  const filteredRecipes = useMemo(() => {
    const q = search.trim().toLowerCase()
    return recipes.filter((r) => {
      if (stageFilter !== 'all' && r.job_kind !== stageFilter) return false
      if (tierFilter === 'mock' && r.min_vram_gb !== 0) return false
      if (tierFilter === 'local' && (r.min_vram_gb === 0 || r.min_vram_gb > 8)) return false
      if (tierFilter === 'cloud' && r.min_vram_gb <= 8) return false
      if (q) {
        const hay = `${r.name} ${r.recipe_id} ${r.engine_key} ${r.description}`.toLowerCase()
        if (!hay.includes(q)) return false
      }
      return true
    })
  }, [recipes, search, stageFilter, tierFilter])

  if (!user) {
    return (
      <div className="flex min-h-[65vh] items-center justify-center px-4">
        <div className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-sm">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl border border-teal-200 bg-teal-50">
            <Lock className="h-5 w-5 text-teal-700" />
          </div>
          <div className="mt-4 font-mono text-[11px] font-semibold tracking-widest uppercase text-teal-700">
            Model Registry &amp; Compute Fleet
          </div>
          <h2 className="mt-1.5 text-xl font-bold tracking-tight text-slate-900">
            登录后查看模型配方与算力节点
          </h2>
          <p className="mt-2 text-xs leading-relaxed text-slate-500">
            管理算法配方的显存门槛（本地 RTX 4060 8 GB vs 云端 H200）、超参快照与实时在线 Pull Worker 能力路由。
          </p>
          <button
            type="button"
            onClick={() => setAuthModalOpen(true)}
            className="mt-5 rounded-xl bg-slate-900 px-5 py-2.5 text-xs font-medium text-white transition hover:bg-teal-800"
          >
            登录 / 一键本地演示
          </button>
        </div>
      </div>
    )
  }

  async function handleCreateRecipe(e: React.FormEvent) {
    e.preventDefault()
    setErrMsg('')
    setSubmitting(true)
    try {
      const parsedParams = JSON.parse(paramsText) as Record<string, unknown>
      await jobsApi.createRecipe({
        recipe_id: recipeId.trim(),
        job_kind: jobKind,
        name: name.trim(),
        version: version.trim(),
        engine_key: engineKey.trim(),
        min_vram_gb: minVram,
        default_params: parsedParams,
        description: 'Round 2 迭代注册配方',
      })
      await qc.invalidateQueries({ queryKey: queryKeys.recipes })
      setShowCreate(false)
      setRecipeId('')
      setName('')
      toast.success('已注册新算法配方')
    } catch (err) {
      setErrMsg(formatApiError(err))
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="space-y-7 pb-8">
      {/* Page Header */}
      <header className="flex flex-wrap items-end justify-between gap-4 border-b border-slate-200 pb-5">
        <div>
          <div className="font-mono text-[11px] font-semibold tracking-widest uppercase text-teal-700">
            ModelRegistry &amp; Capability Routing
          </div>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-950">
            模型配方目录与算力路由中心
          </h1>
          <p className="mt-1 text-xs text-slate-500">
            依据 <code className="rounded bg-slate-100 px-1 py-0.5 font-mono">min_vram_gb</code> 自动匹配在线节点；超出本地 RTX 4060 (8 GB) 的 Round 2 重型配方由云端 GPU Worker 接单或直导
          </p>
        </div>

        {user.role === 'admin' && (
          <button
            type="button"
            onClick={() => setShowCreate(true)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 text-xs font-medium text-white transition hover:bg-teal-800"
          >
            <Plus className="h-3.5 w-3.5" />
            注册 Round 2 新配方
          </button>
        )}
      </header>

      {/* Top: Live Compute Fleet Telemetry Strip */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="flex items-center gap-1.5 font-mono text-xs font-semibold uppercase tracking-wider text-slate-700">
            <Server className="h-3.5 w-3.5 text-teal-700" />
            Live Compute Fleet ({workers.length})
          </h2>
          <span className="font-mono text-[11px] text-slate-400">Pull-Mode Heartbeat · 10s</span>
        </div>

        {workers.length === 0 ? (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-dashed border-slate-300 bg-white px-4 py-3.5 text-xs text-slate-600">
            <div>
              当前暂无在线 Pull Worker 节点。启动本地或云端算力守护进程后将自动呈现硬件画像与 VRAM 能力条。
            </div>
            <button
              type="button"
              onClick={() => {
                void navigator.clipboard?.writeText('python -m src.worker_agent')
                toast.success('已复制 Worker 启动命令')
              }}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 font-mono text-[11px] text-slate-800 hover:bg-slate-100"
            >
              <Copy className="h-3 w-3 text-teal-700" />
              python -m src.worker_agent
            </button>
          </div>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {workers.map((w) => {
              const vramPct = Math.min(100, Math.max(6, Math.round((w.vram_gb / 80) * 100)))
              return (
                <div
                  key={w.worker_id}
                  className="rounded-xl border border-slate-200 bg-white p-4 transition hover:border-slate-300"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate text-sm font-semibold text-slate-900">{w.name}</span>
                    <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 font-mono text-[10px] font-medium text-emerald-700">
                      <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-500" />
                      {w.status}
                    </span>
                  </div>

                  <div className="mt-2 flex items-center justify-between text-xs text-slate-600 tabular-nums">
                    <span className="inline-flex items-center gap-1.5">
                      <HardDrive className="h-3.5 w-3.5 text-slate-400" />
                      {w.hardware_profile}
                    </span>
                    <span className="font-mono font-semibold text-slate-900">
                      {w.vram_gb} GB VRAM {w.is_mock ? '(Mock)' : ''}
                    </span>
                  </div>

                  <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                    <div
                      className="h-full rounded-full bg-teal-600"
                      style={{ width: `${w.is_mock ? 8 : vramPct}%` }}
                    />
                  </div>

                  <div className="mt-2.5 flex flex-wrap gap-1">
                    {w.supported_engines.map((eng) => (
                      <span
                        key={eng}
                        className="rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 font-mono text-[10px] text-slate-600"
                      >
                        {eng}
                      </span>
                    ))}
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </section>

      {/* Main: Two-Column Hugging Face Style Filterable Directory */}
      <section className="grid gap-6 lg:grid-cols-[250px_minmax(0,1fr)]">
        {/* Left Filter Rail */}
        <aside className="space-y-5 lg:sticky lg:top-20 lg:self-start">
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="搜索配方名 / engine_key…"
              className="w-full rounded-xl border border-slate-200 bg-white py-2 pr-3 pl-8 text-xs outline-none focus:border-teal-600 focus:ring-2 focus:ring-teal-100"
            />
          </div>

          <div className="space-y-1.5 rounded-xl border border-slate-200 bg-white p-3">
            <div className="px-1 font-mono text-[10px] font-semibold uppercase tracking-wider text-slate-400">
              Pipeline Stage
            </div>
            {(['all', 'point_cloud', 'da3_purify', 'splat', 'evaluate'] as const).map((st) => {
              const active = stageFilter === st
              return (
                <button
                  key={st}
                  type="button"
                  onClick={() => setStageFilter(st)}
                  className={`flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-xs transition ${
                    active
                      ? 'bg-slate-900 font-medium text-white'
                      : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                  }`}
                >
                  <span>{STAGE_LABELS[st]}</span>
                  <span
                    className={`font-mono text-[10px] tabular-nums ${
                      active ? 'text-slate-300' : 'text-slate-400'
                    }`}
                  >
                    {stageCounts[st] ?? 0}
                  </span>
                </button>
              )
            })}
          </div>

          <div className="space-y-1.5 rounded-xl border border-slate-200 bg-white p-3">
            <div className="px-1 font-mono text-[10px] font-semibold uppercase tracking-wider text-slate-400">
              Hardware Capability
            </div>
            {(
              [
                ['all', '全部算力门槛'],
                ['mock', '0 GB · CPU / Mock'],
                ['local', '≤ 8 GB · 本地 RTX 4060'],
                ['cloud', '> 8 GB · 云端 H200'],
              ] as const
            ).map(([tier, label]) => {
              const active = tierFilter === tier
              return (
                <button
                  key={tier}
                  type="button"
                  onClick={() => setTierFilter(tier)}
                  className={`flex w-full items-center rounded-lg px-2.5 py-1.5 text-left text-xs transition ${
                    active
                      ? 'bg-teal-700 font-medium text-white'
                      : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                  }`}
                >
                  {label}
                </button>
              )
            })}
          </div>
        </aside>

        {/* Right Scannable Directory List */}
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="flex items-center gap-1.5 text-sm font-semibold text-slate-900">
              <Cpu className="h-4 w-4 text-teal-700" />
              已注册算法配方
              <span className="font-mono text-xs text-slate-500 tabular-nums">
                ({filteredRecipes.length} / {recipes.length})
              </span>
            </h2>
          </div>

          {loadingRecipes ? (
            <div className="space-y-2.5">
              {[1, 2, 3].map((n) => (
                <div key={n} className="h-24 animate-pulse rounded-xl border border-slate-200 bg-white" />
              ))}
            </div>
          ) : filteredRecipes.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-300 bg-white py-12 text-center text-xs text-slate-500">
              没有匹配当前筛选条件的模型配方
            </div>
          ) : (
            <div className="divide-y divide-slate-200 overflow-hidden rounded-xl border border-slate-200 bg-white">
              {filteredRecipes.map((recipe) => {
                const matchingWorkers = workers.filter((w) => workerMatchesRecipe(w, recipe))
                const tierBadge =
                  recipe.min_vram_gb === 0
                    ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                    : recipe.min_vram_gb <= 8
                      ? 'border-sky-200 bg-sky-50 text-sky-700'
                      : 'border-amber-200 bg-amber-50 text-amber-800'
                const tierText =
                  recipe.min_vram_gb === 0
                    ? '0 GB · CPU / Mock'
                    : recipe.min_vram_gb <= 8
                      ? `${recipe.min_vram_gb} GB · 4060 兼容`
                      : `${recipe.min_vram_gb}+ GB · 云端 GPU`

                return (
                  <div
                    key={recipe.recipe_id}
                    className="flex flex-col justify-between gap-3 p-4 transition hover:bg-slate-50/80 sm:flex-row sm:items-center"
                  >
                    <div className="min-w-0 space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-semibold text-slate-900">{recipe.name}</span>
                        <span className="rounded border border-slate-200 bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] text-slate-700">
                          v{recipe.version}
                        </span>
                        <span className="rounded bg-teal-50 px-2 py-0.5 font-mono text-[10px] font-medium text-teal-800">
                          {recipe.job_kind}
                        </span>
                        <span
                          className={`rounded-full border px-2 py-0.5 font-mono text-[10px] font-medium tabular-nums ${tierBadge}`}
                        >
                          {tierText}
                        </span>
                      </div>

                      <div className="font-mono text-[11px] text-slate-500">
                        {recipe.recipe_id} · engine: {recipe.engine_key}
                      </div>

                      {recipe.description ? (
                        <p className="line-clamp-1 text-xs text-slate-600">{recipe.description}</p>
                      ) : null}
                    </div>

                    <div className="flex shrink-0 items-center gap-3">
                      {workers.length > 0 && (
                        <span
                          className={`inline-flex items-center gap-1 font-mono text-[11px] ${
                            matchingWorkers.length > 0 ? 'text-emerald-700' : 'text-amber-700'
                          }`}
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          {matchingWorkers.length > 0
                            ? `${matchingWorkers.length} 节点可接单`
                            : '需云端/预计算'}
                        </span>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          setShowRawJson(false)
                          setInspectRecipe(recipe)
                        }}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 transition hover:bg-slate-900 hover:text-white"
                      >
                        检视参数
                        <ChevronRight className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </div>
      </section>

      {/* Parameter Inspector Drawer */}
      <SlideOverDrawer
        open={Boolean(inspectRecipe)}
        onClose={() => setInspectRecipe(null)}
        title={inspectRecipe?.name ?? ''}
        subtitle={
          inspectRecipe
            ? `${inspectRecipe.recipe_id} · v${inspectRecipe.version} · ${inspectRecipe.engine_key}`
            : undefined
        }
      >
        {inspectRecipe ? (
          <div className="space-y-5 text-xs">
            <div className="space-y-1.5">
              <h3 className="font-semibold text-slate-900">能力路由匹配</h3>
              {workers.length === 0 ? (
                <p className="rounded-xl border border-dashed border-slate-200 p-3 text-slate-500">
                  当前无在线 Worker，提交该配方后任务将保持排队等待匹配节点。
                </p>
              ) : (
                <div className="space-y-1.5">
                  {workers.map((w) => {
                    const ok = workerMatchesRecipe(w, inspectRecipe)
                    return (
                      <div
                        key={w.worker_id}
                        className={`flex items-center justify-between rounded-xl border px-3 py-2 ${
                          ok
                            ? 'border-emerald-200 bg-emerald-50/50 text-emerald-900'
                            : 'border-slate-200 bg-slate-50 text-slate-500'
                        }`}
                      >
                        <span className="font-medium">{w.name}</span>
                        <span className="font-mono text-[11px] tabular-nums">
                          {w.vram_gb}GB · {ok ? '兼容可调度' : `显存不足 (需 ${inspectRecipe.min_vram_gb}GB)`}
                        </span>
                      </div>
                    )
                  })}
                </div>
              )}
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <h3 className="font-semibold text-slate-900">默认超参配置</h3>
                <button
                  type="button"
                  onClick={() => setShowRawJson((v) => !v)}
                  className="font-mono text-[11px] text-teal-700 hover:underline"
                >
                  {showRawJson ? '切换结构化表格' : '查看 Raw JSON'}
                </button>
              </div>

              {showRawJson ? (
                <pre className="overflow-x-auto rounded-xl border border-slate-200 bg-slate-950 p-3.5 font-mono text-[11px] text-slate-200">
                  {JSON.stringify(inspectRecipe.default_params, null, 2)}
                </pre>
              ) : Object.keys(inspectRecipe.default_params).length === 0 ? (
                <p className="rounded-xl border border-dashed border-slate-200 p-4 text-slate-400">
                  无自定义超参
                </p>
              ) : (
                <div className="divide-y divide-slate-100 rounded-xl border border-slate-200">
                  {Object.entries(inspectRecipe.default_params).map(([k, v]) => (
                    <div key={k} className="flex items-center justify-between gap-4 px-3.5 py-2.5">
                      <span className="font-mono text-slate-500">{k}</span>
                      <span className="truncate font-mono font-semibold text-slate-900 tabular-nums">
                        {typeof v === 'object' ? JSON.stringify(v) : String(v)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        ) : null}
      </SlideOverDrawer>

      {/* Register Round 2 Recipe Modal */}
      {showCreate ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/45 p-4 backdrop-blur-xs"
          onClick={(e) => {
            if (e.target === e.currentTarget) setShowCreate(false)
          }}
          role="dialog"
          aria-modal="true"
          aria-label="注册 Round 2 新配方"
        >
          <div className="w-full max-w-xl rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h2 className="text-base font-semibold text-slate-900">注册 Round 2 新算法配方</h2>
                <p className="text-xs text-slate-500">声明最低显存门槛与默认超参模板</p>
              </div>
              <button
                type="button"
                onClick={() => setShowCreate(false)}
                className="rounded-lg border border-slate-200 p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={(e) => void handleCreateRecipe(e)} className="mt-4 grid gap-3 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-medium text-slate-700">Recipe ID</label>
                <input
                  required
                  value={recipeId}
                  onChange={(e) => setRecipeId(e.target.value)}
                  placeholder="edge-aware-r2-fast"
                  className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-1.5 font-mono text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700">名称</label>
                <input
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Fast Edge-Aware R2"
                  className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-1.5 text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700">最低显存 (GB)</label>
                <input
                  type="number"
                  min={0}
                  max={512}
                  value={minVram}
                  onChange={(e) => setMinVram(Number(e.target.value))}
                  className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-1.5 font-mono text-xs tabular-nums"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700">作业类型</label>
                <select
                  value={jobKind}
                  onChange={(e) => setJobKind(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-1.5 text-xs"
                >
                  <option value="splat">splat (3DGS)</option>
                  <option value="point_cloud">point_cloud (DA3)</option>
                  <option value="da3_purify">da3_purify (Sim3 注入)</option>
                  <option value="evaluate">evaluate (留出评测)</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700">引擎标识 (engine_key)</label>
                <input
                  required
                  value={engineKey}
                  onChange={(e) => setEngineKey(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-1.5 font-mono text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700">版本号</label>
                <input
                  required
                  value={version}
                  onChange={(e) => setVersion(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-1.5 font-mono text-xs"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-700">默认超参 JSON</label>
                <textarea
                  rows={4}
                  value={paramsText}
                  onChange={(e) => setParamsText(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-200 p-2.5 font-mono text-xs"
                />
              </div>
              {errMsg && (
                <p className="sm:col-span-2 rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-700">
                  {errMsg}
                </p>
              )}
              <div className="flex justify-end gap-2 pt-2 sm:col-span-2">
                <button
                  type="button"
                  onClick={() => setShowCreate(false)}
                  className="rounded-lg border border-slate-200 px-3.5 py-1.5 text-xs text-slate-600 hover:bg-slate-50"
                >
                  取消
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="rounded-lg bg-teal-700 px-4 py-1.5 text-xs font-medium text-white hover:bg-teal-800 disabled:opacity-50"
                >
                  {submitting ? '注册中…' : '保存配方'}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}
    </div>
  )
}
