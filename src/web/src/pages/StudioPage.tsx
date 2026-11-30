import { useEffect, useRef, useState } from 'react'
import {
  Archive,
  ArchiveRestore,
  Check,
  CheckSquare,
  ChevronDown,
  ChevronUp,
  Compass,
  FolderPlus,
  Globe,
  History,
  Layers,
  Lock,
  PanelLeftClose,
  PanelLeftOpen,
  PanelRightClose,
  PanelRightOpen,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react'
import { Group, Panel, Separator, usePanelRef } from 'react-resizable-panels'
import { toast } from 'sonner'
import { ViewerStage } from '../engine3d/ViewerStage'
import type { VirtualCameraHandle } from '../engine3d/VirtualCameraCanvas'
import { IngestPanel } from '../features/studio/IngestPanel'
import { JobsPanel } from '../features/studio/JobsPanel'
import { SimNBVPanel } from '../features/studio/SimNBVPanel'
import { formatApiError, scenesApi, showcaseApi } from '../services/api/client'
import type { AssetItem } from '../services/api/client'
import {
  useCurrentUser,
  useInvalidateScene,
  useSceneAssets,
  useSceneJobs,
  useSceneRevisions,
  useScenes,
} from '../services/api/hooks'
import { SourceBadge } from '../shared/ui/SourceBadge'
import { useStudioStore } from '../stores/useStudioStore'

export function StudioPage() {
  const cameraRef = useRef<VirtualCameraHandle | null>(null)
  const leftPanelRef = usePanelRef()
  const rightPanelRef = usePanelRef()

  const { data: user } = useCurrentUser()
  const setAuthModalOpen = useStudioStore((s) => s.setAuthModalOpen)

  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'archived'>('all')
  const { data: scenes = [], isLoading: loadingScenes } = useScenes(statusFilter, Boolean(user))

  const activeSceneId = useStudioStore((s) => s.activeSceneId)
  const setActiveSceneId = useStudioStore((s) => s.setActiveSceneId)
  const activeRevisionId = useStudioStore((s) => s.activeRevisionId)
  const setActiveRevisionId = useStudioStore((s) => s.setActiveRevisionId)
  const viewportMode = useStudioStore((s) => s.viewportMode)
  const setViewportMode = useStudioStore((s) => s.setViewportMode)
  const inspectorTab = useStudioStore((s) => s.inspectorTab)
  const setInspectorTab = useStudioStore((s) => s.setInspectorTab)
  const selectedAssetIds = useStudioStore((s) => s.selectedAssetIds)
  const toggleAssetSelection = useStudioStore((s) => s.toggleAssetSelection)
  const setSelectedAssetIds = useStudioStore((s) => s.setSelectedAssetIds)
  const carrier = useStudioStore((s) => s.carrier)
  const simPose = useStudioStore((s) => s.simPose)
  const nbvPlan = useStudioStore((s) => s.nbvPlan)
  const activeNbvStepIndex = useStudioStore((s) => s.activeNbvStepIndex)
  const customRobotGlbUrl = useStudioStore((s) => s.customRobotGlbUrl)
  const selectedRunByKind = useStudioStore((s) => s.selectedRunByKind)

  useEffect(() => {
    if (!activeSceneId && scenes.length > 0) {
      setActiveSceneId(scenes[0].scene_id)
    }
  }, [activeSceneId, scenes, setActiveSceneId])

  const currentScene = scenes.find((s) => s.scene_id === activeSceneId) ?? scenes[0] ?? null
  const currentId = currentScene?.scene_id ?? null
  const invalidate = useInvalidateScene(currentId)

  const { data: assets = [] } = useSceneAssets(currentId)
  const { data: revisions = [] } = useSceneRevisions(currentId)
  const { data: jobs = [] } = useSceneJobs(currentId)

  const [newTitle, setNewTitle] = useState('')
  const [newSource, setNewSource] = useState('sim_snake')
  const [showCreate, setShowCreate] = useState(false)
  const [leftCollapsed, setLeftCollapsed] = useState(false)
  const [rightCollapsed, setRightCollapsed] = useState(false)
  const [filmstripOpen, setFilmstripOpen] = useState(true)
  const [inspectAsset, setInspectAsset] = useState<AssetItem | null>(null)

  if (!user) {
    return (
      <div className="flex min-h-[70vh] items-center justify-center px-4">
        <div className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-sm">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl border border-teal-200 bg-teal-50">
            <Lock className="h-5 w-5 text-teal-700" />
          </div>
          <div className="mt-4 font-mono text-[11px] font-semibold tracking-widest uppercase text-teal-700">
            Studio Workbench · Auth Required
          </div>
          <h2 className="mt-1.5 text-xl font-bold tracking-tight text-slate-900">
            登录后进入空间采集与 3DGS 工作台
          </h2>
          <p className="mt-2 text-xs leading-relaxed text-slate-500">
            解锁双载体 Embodied-NBV 仿真采集、多视角照片与 MP4 抽帧导入、不可变批次冻结与本地/云端 3DGS 重建流水线。
          </p>
          <button
            type="button"
            onClick={() => setAuthModalOpen(true)}
            className="mt-5 rounded-xl bg-slate-900 px-5 py-2.5 text-xs font-medium text-white transition hover:bg-teal-800"
          >
            登录 / 注册 / 一键本地演示
          </button>
        </div>
      </div>
    )
  }

  const archived = currentScene?.status === 'archived'

  const latestSucceeded = (kind: string) => {
    const selectedId = selectedRunByKind[kind]
    if (selectedId) {
      const hit = jobs.find((j) => j.job_id === selectedId && j.status === 'succeeded')
      if (hit) return hit
    }
    return jobs.find((j) => j.job_kind === kind && j.status === 'succeeded') ?? null
  }
  const pcJob = latestSucceeded('point_cloud')
  const splatJob = latestSucceeded('splat')
  const pointCloudUrl =
    pcJob?.artifacts.find((a) => a.filename.endsWith('.glb'))?.download_url ?? null
  const splatUrls = (splatJob?.artifacts ?? [])
    .filter((a) => a.filename.endsWith('.sog') || a.filename.endsWith('.ply'))
    .sort((a, b) => (a.filename.endsWith('.sog') ? -1 : b.filename.endsWith('.sog') ? 1 : 0))
    .map((a) => a.download_url)

  const activeNbvStep = nbvPlan?.steps[activeNbvStepIndex]

  async function handleCreateScene(e: React.FormEvent) {
    e.preventDefault()
    if (!newTitle.trim()) return
    try {
      const created = await scenesApi.create({ title: newTitle.trim(), source_kind: newSource })
      invalidate()
      setActiveSceneId(created.scene_id)
      setNewTitle('')
      setShowCreate(false)
      toast.success(`已创建场景「${created.title}」`)
    } catch (err) {
      toast.error(formatApiError(err))
    }
  }

  async function handleFreezeRevision() {
    if (!currentId || selectedAssetIds.length === 0) return
    try {
      const rev = await scenesApi.createRevision(currentId, selectedAssetIds)
      invalidate()
      setActiveRevisionId(rev.revision_id)
      setInspectorTab('jobs')
      toast.success(`已冻结批次 v${rev.version}（${rev.asset_ids.length} 张素材）`)
    } catch (err) {
      toast.error(formatApiError(err))
    }
  }

  async function handlePublishShowcase() {
    if (!currentScene) return
    try {
      await showcaseApi.publish({
        scene_id: currentScene.scene_id,
        category: currentScene.source_kind,
        summary: currentScene.description || currentScene.title,
        preview_glb_url: pointCloudUrl,
        preview_sog_url: splatUrls[0] ?? null,
      })
      invalidate()
      toast.success('已将该场景发布至免登录公开展厅')
    } catch (err) {
      toast.error(formatApiError(err))
    }
  }

  function toggleLeftRail() {
    const panel = leftPanelRef.current
    if (!panel) return
    if (panel.isCollapsed()) {
      panel.expand()
      setLeftCollapsed(false)
    } else {
      panel.collapse()
      setLeftCollapsed(true)
    }
  }

  function toggleRightRail() {
    const panel = rightPanelRef.current
    if (!panel) return
    if (panel.isCollapsed()) {
      panel.expand()
      setRightCollapsed(false)
    } else {
      panel.collapse()
      setRightCollapsed(true)
    }
  }

  const leftExplorerContent = (
    <div className="flex h-full flex-col bg-white">
      <div className="flex items-center justify-between border-b border-slate-200 px-3.5 py-2.5">
        <span className="font-mono text-[11px] font-semibold uppercase tracking-wider text-slate-600">
          Scenes ({scenes.length})
        </span>
        <button
          type="button"
          onClick={() => setShowCreate((v) => !v)}
          className="inline-flex items-center gap-1 rounded-md bg-slate-900 px-2 py-1 text-[11px] font-medium text-white transition hover:bg-teal-800"
        >
          <FolderPlus className="h-3 w-3" />
          新建
        </button>
      </div>

      <div className="border-b border-slate-100 px-3 py-2">
        <div className="grid grid-cols-3 rounded-lg bg-slate-100 p-0.5 text-[11px] font-medium">
          {(['all', 'active', 'archived'] as const).map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              className={`rounded-md py-1 transition ${
                statusFilter === st ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-500'
              }`}
            >
              {st === 'all' ? '全部' : st === 'active' ? '进行中' : '已归档'}
            </button>
          ))}
        </div>

        {showCreate && (
          <form
            onSubmit={(e) => void handleCreateScene(e)}
            className="mt-2.5 space-y-2 rounded-xl border border-teal-200 bg-teal-50/40 p-2.5"
          >
            <input
              required
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              placeholder="输入新场景名称"
              className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
            />
            <select
              value={newSource}
              onChange={(e) => setNewSource(e.target.value)}
              className="w-full rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs"
            >
              <option value="sim_snake">仿生蛇形主动仿真</option>
              <option value="sim_arm">6-DoF 机械臂主动仿真</option>
              <option value="user_photo">实拍照片 / MP4 重建</option>
              <option value="public_dataset">公开数据集验证</option>
            </select>
            <button
              type="submit"
              className="w-full rounded-lg bg-teal-700 py-1.5 text-xs font-medium text-white hover:bg-teal-800"
            >
              创建场景
            </button>
          </form>
        )}
      </div>

      <div className="thin-scrollbar flex-1 space-y-1 overflow-y-auto p-2.5">
        {loadingScenes ? (
          <div className="h-24 animate-pulse rounded-xl bg-slate-100" />
        ) : scenes.length === 0 ? (
          <p className="py-8 text-center text-xs text-slate-400">暂无场景，点击上方新建</p>
        ) : (
          scenes.map((sc) => {
            const active = sc.scene_id === currentId
            return (
              <button
                key={sc.scene_id}
                type="button"
                onClick={() => setActiveSceneId(sc.scene_id)}
                className={`relative w-full rounded-lg border px-3 py-2 text-left transition ${
                  active
                    ? 'border-teal-600/40 bg-teal-50/70'
                    : 'border-transparent hover:border-slate-200 hover:bg-slate-50'
                }`}
              >
                {active ? (
                  <span className="absolute inset-y-1.5 left-0.5 w-1 rounded-full bg-teal-700" />
                ) : null}
                <div className="flex items-center justify-between gap-1.5 pl-1">
                  <span className="truncate text-xs font-semibold text-slate-900">{sc.title}</span>
                  {sc.status === 'archived' && (
                    <span className="shrink-0 rounded bg-slate-200 px-1.5 py-0.5 text-[10px] text-slate-600">
                      归档
                    </span>
                  )}
                </div>
                <div className="mt-1 flex items-center justify-between pl-1 font-mono text-[10px] text-slate-500">
                  <span>{sc.source_kind}</span>
                  <span>{sc.visibility === 'public' ? 'PUBLIC' : 'TEAM'}</span>
                </div>
              </button>
            )
          })
        )}
      </div>

      {/* Frozen Revisions History */}
      {currentScene ? (
        <div className="border-t border-slate-200 bg-slate-50/70 p-3">
          <div className="mb-2 flex items-center justify-between font-mono text-[10px] font-semibold uppercase tracking-wider text-slate-500">
            <span className="inline-flex items-center gap-1">
              <History className="h-3 w-3 text-teal-700" />
              Revisions ({revisions.length})
            </span>
          </div>
          {revisions.length === 0 ? (
            <p className="text-[11px] text-slate-400">尚无冻结批次</p>
          ) : (
            <div className="thin-scrollbar max-h-32 space-y-1 overflow-y-auto">
              {revisions.map((rev) => {
                const isRev = rev.revision_id === activeRevisionId
                return (
                  <button
                    key={rev.revision_id}
                    type="button"
                    onClick={() => {
                      setActiveRevisionId(rev.revision_id)
                      setInspectorTab('jobs')
                    }}
                    className={`flex w-full items-center justify-between rounded-md border px-2 py-1 text-[11px] transition ${
                      isRev
                        ? 'border-teal-500 bg-white font-semibold text-teal-900'
                        : 'border-slate-200/80 bg-white text-slate-700 hover:border-slate-300'
                    }`}
                  >
                    <span className="font-mono">v{rev.version}</span>
                    <span className="font-mono text-[10px] text-slate-500 tabular-nums">
                      {rev.asset_ids.length} 帧 · {rev.layout_key || 'default'}
                    </span>
                  </button>
                )
              })}
            </div>
          )}
        </div>
      ) : null}
    </div>
  )

  const rightInspectorContent = (
    <div className="flex h-full flex-col bg-white">
      <div className="border-b border-slate-200 p-2.5">
        <div className="grid grid-cols-3 rounded-lg bg-slate-100 p-1 text-[11px] font-medium">
          <button
            type="button"
            onClick={() => setInspectorTab('sim')}
            className={`inline-flex items-center justify-center gap-1 rounded-md py-1.5 transition ${
              inspectorTab === 'sim' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-500 hover:text-slate-800'
            }`}
          >
            <Compass className="h-3 w-3 text-teal-700" />
            仿真 NBV
          </button>
          <button
            type="button"
            onClick={() => setInspectorTab('ingest')}
            className={`inline-flex items-center justify-center gap-1 rounded-md py-1.5 transition ${
              inspectorTab === 'ingest' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-500 hover:text-slate-800'
            }`}
          >
            <Layers className="h-3 w-3 text-teal-700" />
            采集导入
          </button>
          <button
            type="button"
            onClick={() => setInspectorTab('jobs')}
            className={`inline-flex items-center justify-center gap-1 rounded-md py-1.5 transition ${
              inspectorTab === 'jobs' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-500 hover:text-slate-800'
            }`}
          >
            <Sparkles className="h-3 w-3 text-teal-700" />
            批次作业
          </button>
        </div>
      </div>

      <div className="thin-scrollbar flex-1 overflow-y-auto p-3.5">
        {currentScene ? (
          inspectorTab === 'sim' ? (
            <SimNBVPanel sceneId={currentScene.scene_id} disabled={Boolean(archived)} cameraRef={cameraRef} />
          ) : inspectorTab === 'ingest' ? (
            <IngestPanel sceneId={currentScene.scene_id} disabled={Boolean(archived)} />
          ) : (
            <JobsPanel sceneId={currentScene.scene_id} disabled={Boolean(archived)} />
          )
        ) : (
          <p className="py-6 text-center text-xs text-slate-400">
            选择场景后可在此操作具身仿真、素材导入与重建作业
          </p>
        )}
      </div>
    </div>
  )

  const centerStageContent = currentScene ? (
    <div className="flex h-full flex-col bg-[#0b1017]">
      {/* Dominant Dark 3D Viewport Island */}
      <div className="relative min-h-[360px] flex-1 overflow-hidden">
        <ViewerStage
          mode={viewportMode}
          carrier={carrier}
          simPose={simPose}
          nbvSteps={nbvPlan?.steps}
          activeNbvStepIndex={activeNbvStepIndex}
          customRobotGlbUrl={customRobotGlbUrl}
          cameraRef={cameraRef}
          pointCloudUrl={pointCloudUrl}
          splatUrls={splatUrls}
        />

        {/* Top-Center Floating Mode Pill (SuperSplat style) */}
        <div className="absolute top-3 left-1/2 z-10 flex -translate-x-1/2 items-center gap-1 rounded-xl border border-white/15 bg-slate-950/80 p-1 text-xs font-medium text-slate-300 shadow-lg backdrop-blur-md">
          {(
            [
              ['sim', '双载体仿真'],
              ['point_cloud', '点云 GLB'],
              ['splat', '3DGS 漫游'],
            ] as const
          ).map(([mode, label]) => (
            <button
              key={mode}
              type="button"
              onClick={() => setViewportMode(mode)}
              className={`rounded-lg px-3 py-1 transition ${
                viewportMode === mode
                  ? 'bg-teal-600 text-white shadow-xs'
                  : 'hover:bg-white/10 hover:text-white'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {/* Bottom-Left Floating Telemetry HUD (Rerun / Lattice style) */}
        <div className="pointer-events-none absolute top-3 left-3 z-10 hidden max-w-[260px] flex-col gap-1 sm:flex">
          <div className="rounded-lg border border-white/15 bg-slate-950/75 px-2.5 py-1.5 font-mono text-[10px] text-slate-200 backdrop-blur-md tabular-nums">
            {viewportMode === 'sim' ? (
              <div className="space-y-0.5">
                <div className="text-teal-300">
                  {carrier === 'arm' ? '6-DOF ARM' : 'BIONIC SNAKE'} · {simPose.posture.toUpperCase()}
                </div>
                <div>
                  AZ {Math.round(simPose.azimuthDeg)}° · EL {Math.round(simPose.elevationDeg)}° · R{' '}
                  {simPose.distanceM.toFixed(2)}m
                </div>
                {activeNbvStep ? (
                  <div className="text-amber-300">
                    NBV #{activeNbvStep.step} · SfM {(activeNbvStep.sfm_overlap_ratio * 100).toFixed(0)}%
                  </div>
                ) : null}
              </div>
            ) : viewportMode === 'point_cloud' ? (
              <div>
                <span className="text-sky-300">POINT CLOUD</span> ·{' '}
                {pcJob ? `#${pcJob.run_number} ${pcJob.recipe_id}` : 'NO ARTIFACT'}
              </div>
            ) : (
              <div>
                <span className="text-teal-300">3DGS / SOG</span> ·{' '}
                {splatJob ? `#${splatJob.run_number} ${splatJob.recipe_id}` : 'NO ARTIFACT'}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Bottom Collapsible Asset Filmstrip Dock */}
      <div className="border-t border-slate-200 bg-white">
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2">
          <div className="flex items-center gap-3 text-xs">
            <button
              type="button"
              onClick={() => setFilmstripOpen((v) => !v)}
              className="inline-flex items-center gap-1.5 font-semibold text-slate-900 hover:text-teal-700"
            >
              {filmstripOpen ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronUp className="h-3.5 w-3.5" />}
              场景素材库
              <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] text-slate-600 tabular-nums">
                {assets.length}
              </span>
            </button>
            {assets.length > 0 ? (
              <div className="flex items-center gap-2 text-[11px]">
                <button
                  type="button"
                  onClick={() => setSelectedAssetIds(assets.map((a) => a.asset_id))}
                  className="text-teal-700 hover:underline"
                >
                  全选
                </button>
                <span className="text-slate-300">|</span>
                <button
                  type="button"
                  onClick={() => setSelectedAssetIds([])}
                  className="text-slate-500 hover:underline"
                >
                  清空
                </button>
              </div>
            ) : null}
          </div>

          <button
            type="button"
            disabled={archived || selectedAssetIds.length === 0}
            onClick={() => void handleFreezeRevision()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white transition hover:bg-teal-800 disabled:opacity-40"
          >
            <CheckSquare className="h-3.5 w-3.5" />
            冻结选中为新批次 ({selectedAssetIds.length})
          </button>
        </div>

        {filmstripOpen && (
          <div className="thin-scrollbar overflow-x-auto border-t border-slate-100 px-4 py-2.5">
            {assets.length === 0 ? (
              <p className="py-3 text-center text-xs text-slate-400">
                暂无素材：可在右侧「仿真 NBV」拍摄，或在「采集导入」上传 JPG / PNG / MP4
              </p>
            ) : (
              <div className="flex gap-2.5">
                {assets.map((asset) => {
                  const checked = selectedAssetIds.includes(asset.asset_id)
                  return (
                    <div
                      key={asset.asset_id}
                      className={`group relative w-28 shrink-0 overflow-hidden rounded-xl border bg-white text-[11px] transition ${
                        checked
                          ? 'border-teal-600 ring-2 ring-teal-500/20'
                          : 'border-slate-200 hover:border-slate-300'
                      }`}
                    >
                      <div className="relative">
                        <button
                          type="button"
                          onClick={() => toggleAssetSelection(asset.asset_id)}
                          className="block w-full text-left"
                          title="点击勾选/取消勾选"
                        >
                          <img
                            src={asset.file_url}
                            alt={asset.view_label}
                            className="h-16 w-full bg-slate-100 object-cover"
                            loading="lazy"
                          />
                        </button>
                        <button
                          type="button"
                          onClick={() => toggleAssetSelection(asset.asset_id)}
                          aria-label={`选择 ${asset.view_label}`}
                          className={`absolute top-1.5 left-1.5 flex h-4 w-4 items-center justify-center rounded border transition ${
                            checked
                              ? 'border-teal-600 bg-teal-600 text-white'
                              : 'border-white/80 bg-slate-950/50 text-transparent hover:border-white'
                          }`}
                        >
                          <Check className="h-2.5 w-2.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setInspectAsset(asset)}
                          className="absolute right-1 bottom-1 rounded bg-slate-950/70 px-1.5 py-0.5 font-mono text-[9px] text-white opacity-0 transition group-hover:opacity-100"
                        >
                          放大
                        </button>
                      </div>
                      <div className="truncate px-2 pt-1 font-medium text-slate-800">
                        {asset.view_label}
                      </div>
                      <div className="flex items-center justify-between px-2 pb-1 text-[10px] text-slate-500">
                        <span className="truncate font-mono">{asset.origin_kind}</span>
                        {!asset.in_revision && !archived && (
                          <button
                            type="button"
                            onClick={() =>
                              void scenesApi
                                .withdrawAsset(currentScene.scene_id, asset.asset_id)
                                .then(() => {
                                  invalidate()
                                  toast.success(`已撤回「${asset.view_label}」`)
                                })
                                .catch((e) => toast.error(formatApiError(e)))
                            }
                            className="text-rose-500 hover:text-rose-700"
                            title="撤下未冻结照片"
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        )}
                      </div>
                    </div>
                  )
                })}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  ) : (
    <div className="viewport-grid-bg flex h-full min-h-[460px] items-center justify-center text-sm text-slate-300">
      请在左侧新建或选择一个空间场景
    </div>
  )

  return (
    <div className="flex h-full flex-col">
      {/* Studio Top Command Bar (44px) */}
      <div className="flex h-11 shrink-0 items-center justify-between gap-3 border-b border-slate-200 bg-white px-3 sm:px-4">
        <div className="flex min-w-0 items-center gap-2.5">
          <button
            type="button"
            onClick={toggleLeftRail}
            className="hidden items-center justify-center rounded-md border border-slate-200 p-1 text-slate-600 hover:bg-slate-100 lg:inline-flex"
            title={leftCollapsed ? '展开左侧场景树' : '折叠左侧场景树'}
          >
            {leftCollapsed ? <PanelLeftOpen className="h-3.5 w-3.5" /> : <PanelLeftClose className="h-3.5 w-3.5" />}
          </button>

          {currentScene ? (
            <>
              <h1 className="truncate text-sm font-semibold text-slate-900">{currentScene.title}</h1>
              <div className="hidden sm:block">
                <SourceBadge kind={currentScene.source_kind} />
              </div>
              <span className="hidden rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 font-mono text-[10px] text-slate-600 tabular-nums md:inline-block">
                {revisions.length} rev · {assets.length} frames
              </span>
            </>
          ) : (
            <span className="text-xs text-slate-500">未选择场景</span>
          )}
        </div>

        <div className="flex items-center gap-2">
          {currentScene && user.role === 'admin' && !archived && (
            <button
              type="button"
              onClick={() => void handlePublishShowcase()}
              className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <Globe className="h-3.5 w-3.5 text-teal-700" />
              发布展厅
            </button>
          )}
          {currentScene ? (
            <button
              type="button"
              onClick={() =>
                void (archived
                  ? scenesApi
                      .restore(currentScene.scene_id)
                      .then(() => {
                        invalidate()
                        toast.success('场景已恢复')
                      })
                      .catch((e) => toast.error(formatApiError(e)))
                  : scenesApi
                      .archive(currentScene.scene_id)
                      .then(() => {
                        invalidate()
                        toast.success('场景已归档')
                      })
                      .catch((e) => toast.error(formatApiError(e))))
              }
              className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-600 hover:bg-slate-50"
            >
              {archived ? (
                <>
                  <ArchiveRestore className="h-3.5 w-3.5" /> 恢复
                </>
              ) : (
                <>
                  <Archive className="h-3.5 w-3.5" /> 归档
                </>
              )}
            </button>
          ) : null}

          <button
            type="button"
            onClick={toggleRightRail}
            className="hidden items-center justify-center rounded-md border border-slate-200 p-1 text-slate-600 hover:bg-slate-100 lg:inline-flex"
            title={rightCollapsed ? '展开右侧检查器' : '折叠右侧检查器'}
          >
            {rightCollapsed ? <PanelRightOpen className="h-3.5 w-3.5" /> : <PanelRightClose className="h-3.5 w-3.5" />}
          </button>
        </div>
      </div>

      {/* Desktop Resizable 3-Pane DCC Layout */}
      <div className="hidden min-h-0 flex-1 lg:block">
        <Group orientation="horizontal" className="h-full">
          <Panel
            panelRef={leftPanelRef}
            defaultSize="19%"
            minSize="14%"
            maxSize="30%"
            collapsible
            collapsedSize="0%"
            onResize={(size) => setLeftCollapsed(size.asPercentage === 0)}
          >
            {leftExplorerContent}
          </Panel>

          <Separator className="w-1 bg-slate-200 transition hover:bg-teal-600 data-[separator=active]:bg-teal-600" />

          <Panel defaultSize="55%" minSize="34%">
            {centerStageContent}
          </Panel>

          <Separator className="w-1 bg-slate-200 transition hover:bg-teal-600 data-[separator=active]:bg-teal-600" />

          <Panel
            panelRef={rightPanelRef}
            defaultSize="26%"
            minSize="20%"
            maxSize="38%"
            collapsible
            collapsedSize="0%"
            onResize={(size) => setRightCollapsed(size.asPercentage === 0)}
          >
            {rightInspectorContent}
          </Panel>
        </Group>
      </div>

      {/* Responsive Tablet / Mobile Fallback Stack */}
      <div className="flex flex-col gap-3 p-3 lg:hidden">
        <div className="overflow-hidden rounded-xl border border-slate-200">{centerStageContent}</div>
        <div className="grid gap-3 md:grid-cols-2">
          <div className="overflow-hidden rounded-xl border border-slate-200">{leftExplorerContent}</div>
          <div className="overflow-hidden rounded-xl border border-slate-200">{rightInspectorContent}</div>
        </div>
      </div>

      {/* Photo Lightbox Modal */}
      {inspectAsset ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-xs"
          onClick={(e) => {
            if (e.target === e.currentTarget) setInspectAsset(null)
          }}
          role="dialog"
          aria-modal="true"
          aria-label={inspectAsset.view_label}
        >
          <div className="w-full max-w-3xl overflow-hidden rounded-2xl border border-slate-700 bg-slate-900 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-800 px-4 py-3 text-xs text-slate-200">
              <div className="flex items-center gap-2 font-mono">
                <span className="font-semibold text-white">{inspectAsset.view_label}</span>
                <span className="text-slate-400">
                  {inspectAsset.width}×{inspectAsset.height} · {inspectAsset.origin_kind}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setInspectAsset(null)}
                className="rounded-md p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <img
              src={inspectAsset.file_url}
              alt={inspectAsset.view_label}
              className="max-h-[75vh] w-full bg-black object-contain"
            />
          </div>
        </div>
      ) : null}
    </div>
  )
}
