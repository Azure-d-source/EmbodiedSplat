import { useState } from 'react'
import { CloudUpload, Film, ImagePlus, Sparkles } from 'lucide-react'
import { toast } from 'sonner'
import { formatApiError, jobsApi, scenesApi } from '../../services/api/client'
import type { VideoImport } from '../../services/api/client'
import { useInvalidateScene, useSceneVideos } from '../../services/api/hooks'

export function IngestPanel({
  sceneId,
  disabled,
  assetCount = 0,
}: {
  sceneId: string
  disabled: boolean
  assetCount?: number
}) {
  const invalidate = useInvalidateScene(sceneId)
  const { data: videos = [] } = useSceneVideos(sceneId)

  const [photoFiles, setPhotoFiles] = useState<FileList | null>(null)
  const [originKind, setOriginKind] = useState('user_photo')
  const [layoutKey, setLayoutKey] = useState('')
  const [viewLabel, setViewLabel] = useState('正面')

  const [mp4File, setMp4File] = useState<File | null>(null)
  const [fps, setFps] = useState(2)
  const [maxFrames, setMaxFrames] = useState(24)
  const [activeVideo, setActiveVideo] = useState<VideoImport | null>(null)
  const [selectedCandidates, setSelectedCandidates] = useState<string[]>([])

  const [prebuiltFiles, setPrebuiltFiles] = useState<FileList | null>(null)
  const [methodName, setMethodName] = useState('Edge-Aware 3DGS (H200)')
  const [recipeVersion, setRecipeVersion] = useState('r2-h200')
  const [evalJson, setEvalJson] = useState('')

  const [busy, setBusy] = useState(false)

  async function handleLoadSelfCaptureSample() {
    if (disabled || busy) return
    setBusy(true)
    try {
      const sampleCount = 8
      let uploaded = 0
      for (let i = 1; i <= sampleCount; i++) {
        const idx = String(i).padStart(2, '0')
        const resp = await fetch(`/self-capture/view-${idx}.webp`)
        if (!resp.ok) throw new Error(`读取内置自采样本失败: view-${idx}.webp`)
        const blob = await resp.blob()
        const form = new FormData()
        form.append('image', new File([blob], `selfcap_view_${idx}.webp`, { type: 'image/webp' }))
        form.append('view_label', `自采实景-${idx}`)
        form.append('origin_kind', 'user_photo')
        form.append('layout_key', 'selfcap_8v')
        await scenesApi.uploadAsset(sceneId, form)
        uploaded++
      }
      invalidate()
      toast.success(`已导入 ${uploaded} 帧团队真实自采实景图，请前往「② 冻结」并提交 SE-DGS 实跑`)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : formatApiError(err))
    } finally {
      setBusy(false)
    }
  }

  async function handlePhotoUpload(e: React.FormEvent) {
    e.preventDefault()
    if (!photoFiles || photoFiles.length === 0 || disabled) return
    setBusy(true)
    try {
      let count = 0
      for (const file of Array.from(photoFiles)) {
        const form = new FormData()
        form.append('image', file)
        form.append('view_label', `${viewLabel}-${++count}`)
        form.append('origin_kind', originKind)
        if (layoutKey.trim()) form.append('layout_key', layoutKey.trim())
        await scenesApi.uploadAsset(sceneId, form)
      }
      invalidate()
      setPhotoFiles(null)
      toast.success(`成功上传 ${count} 张照片`)
    } catch (err) {
      toast.error(formatApiError(err))
    } finally {
      setBusy(false)
    }
  }

  async function handleExtractMp4(e: React.FormEvent) {
    e.preventDefault()
    if (!mp4File || disabled) return
    setBusy(true)
    try {
      const video = await scenesApi.uploadVideo(sceneId, mp4File, {
        start_seconds: 0,
        fps,
        max_frames: maxFrames,
      })
      setActiveVideo(video)
      setSelectedCandidates(video.candidates.map((c) => c.candidate_id))
      invalidate()
      toast.success(`MP4 抽帧完成：共提取 ${video.candidates.length} 张候选帧`)
    } catch (err) {
      toast.error(formatApiError(err))
    } finally {
      setBusy(false)
    }
  }

  async function handleImportCandidates() {
    if (!activeVideo || selectedCandidates.length === 0 || disabled) return
    setBusy(true)
    try {
      const imported = await scenesApi.importVideoCandidates(sceneId, activeVideo.video_id, {
        candidate_ids: selectedCandidates,
        layout_key: layoutKey.trim() || undefined,
      })
      invalidate()
      toast.success(`已将 ${imported.length} 帧导入场景素材库`)
    } catch (err) {
      toast.error(formatApiError(err))
    } finally {
      setBusy(false)
    }
  }

  async function handlePrebuiltImport(e: React.FormEvent) {
    e.preventDefault()
    if (!prebuiltFiles || prebuiltFiles.length === 0 || disabled) return
    setBusy(true)
    try {
      const form = new FormData()
      form.append('method_name', methodName)
      form.append('recipe_version', recipeVersion)
      form.append('carrier_type', 'cloud_h200')
      if (evalJson.trim()) form.append('eval_json', evalJson.trim())
      Array.from(prebuiltFiles).forEach((f) => form.append('files', f))
      const res = await jobsApi.importPrebuilt(sceneId, form)
      invalidate()
      setPrebuiltFiles(null)
      toast.success(
        `已导入云端产物 (${res.job.artifacts.length} 个文件)` +
          (res.evaluation_created ? '，并自动录入学术评测' : ''),
      )
    } catch (err) {
      toast.error(formatApiError(err))
    } finally {
      setBusy(false)
    }
  }

  const readinessPct = Math.min(100, Math.round((assetCount / 8) * 100))
  const readinessTone =
    assetCount >= 8
      ? 'border-emerald-400/35 bg-emerald-500/10 text-emerald-300'
      : assetCount >= 3
        ? 'border-sky-400/35 bg-sky-500/10 text-sky-300'
        : 'border-amber-400/35 bg-amber-500/10 text-amber-300'
  const readinessMsg =
    assetCount >= 8
      ? `已采集 ${assetCount} 帧 · 达到推荐视角密度，可前往「② 冻结」`
      : assetCount >= 3
        ? `已采集 ${assetCount} 帧 · 满足最低 3 帧门槛（建议 ≥ 8 帧提升 SfM 重叠）`
        : `当前 ${assetCount} 帧 · 至少需 3 帧才可启动 SfM 注册`

  return (
    <div className="space-y-3.5 text-xs text-[var(--st-ink)]">
      {/* Ingest Readiness Check (P1-06) */}
      <div className={`rounded-xl border p-2.5 space-y-1.5 ${readinessTone}`}>
        <div className="flex items-center justify-between font-mono text-[10px]">
          <span>采集就绪体检 · INGEST READINESS</span>
          <span>{assetCount} / 8 帧</span>
        </div>
        <div className="h-1.5 w-full overflow-hidden rounded-full bg-black/25">
          <div
            className="h-full rounded-full bg-current transition-all duration-300"
            style={{ width: `${readinessPct}%` }}
          />
        </div>
        <div className="text-[10.5px] opacity-90">{readinessMsg}</div>
      </div>

      {/* 0. One-Click Real Self-Capture Sample Pack for Live SE-DGS Run */}
      <div className="st-card space-y-2 border-[var(--st-accent)]/35 bg-[var(--st-accent-soft)] p-3">
        <div className="flex items-center justify-between">
          <span className="inline-flex items-center gap-1.5 font-semibold text-[var(--st-accent-ink)]">
            <Sparkles className="h-3.5 w-3.5" />
            一键载入 8 帧团队手持样例
          </span>
          <span className="font-mono text-[9.5px] text-[var(--st-sub)]">HANDHELD RGB</span>
        </div>
        <p className="text-[10.5px] leading-relaxed text-[var(--st-sub)]">
          向当前场景上传 8 张团队手持实拍原图（非实车现场），冻结批次后提交 <code className="font-mono">se-dgs-gsplat-v1</code>，即可在本机 NVIDIA RTX 4060 实跑 PyCOLMAP → 深度先验 → B1 SE-Gate → CUDA 3DGS → SOG 闭环。
        </p>
        <button
          type="button"
          disabled={disabled || busy}
          onClick={() => void handleLoadSelfCaptureSample()}
          className="st-btn-primary w-full py-2 text-xs disabled:opacity-50"
        >
          {busy ? '正在导入实采图像…' : '一键载入 8 帧自采实景图像'}
        </button>
      </div>

      {/* 1. Image Upload */}
      <form onSubmit={(e) => void handlePhotoUpload(e)} className="st-card space-y-2.5 p-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1.5 font-semibold">
            <ImagePlus className="h-3.5 w-3.5 text-[var(--st-ice)]" />
            批量上传静态照片
          </div>
          <span className="font-mono text-[9.5px] text-[var(--st-mute)]">JPG / PNG / WebP</span>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <select
            value={originKind}
            onChange={(e) => setOriginKind(e.target.value)}
            className="st-input px-2 py-1.5 text-[11px]"
          >
            <option value="user_photo">实拍自传</option>
            <option value="public_dataset">公开数据集</option>
          </select>
          <input
            type="text"
            value={viewLabel}
            onChange={(e) => setViewLabel(e.target.value)}
            placeholder="机位前缀"
            className="st-input px-2 py-1.5 text-[11px]"
          />
        </div>
        <input
          type="text"
          value={layoutKey}
          onChange={(e) => setLayoutKey(e.target.value)}
          placeholder="可选布局标识（如 layout_a）"
          className="st-input w-full px-2.5 py-1.5 text-[11px]"
        />
        <label className="block cursor-pointer rounded-lg border border-dashed border-[var(--st-line-strong)] bg-[var(--st-input)] px-3 py-2.5 text-center transition hover:border-[var(--st-ice)]">
          <input
            type="file"
            multiple
            accept="image/jpeg,image/png,image/webp"
            onChange={(e) => setPhotoFiles(e.target.files)}
            className="hidden"
          />
          <span className="font-mono text-[10.5px] text-[var(--st-sub)]">
            {photoFiles?.length ? `已选 ${photoFiles.length} 张图像` : '点击选择多视角照片文件…'}
          </span>
        </label>
        <button
          type="submit"
          disabled={disabled || busy || !photoFiles?.length}
          className="st-btn-primary w-full py-2 text-xs"
        >
          上传所选照片
        </button>
      </form>

      {/* 2. MP4 Frame Extraction */}
      <form onSubmit={(e) => void handleExtractMp4(e)} className="st-card space-y-2.5 p-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1.5 font-semibold">
            <Film className="h-3.5 w-3.5 text-[var(--st-accent)]" />
            MP4 视频智能抽帧
          </div>
          <span className="font-mono text-[9.5px] text-[var(--st-mute)]">≤ 200 MiB</span>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <label className="text-[10.5px] text-[var(--st-sub)]">
            抽帧 FPS
            <input
              type="number"
              step="0.5"
              min="0.1"
              max="30"
              value={fps}
              onChange={(e) => setFps(Number(e.target.value))}
              className="st-input mt-1 w-full px-2 py-1 font-mono text-[11px]"
            />
          </label>
          <label className="text-[10.5px] text-[var(--st-sub)]">
            最大帧数
            <input
              type="number"
              min="1"
              max="120"
              value={maxFrames}
              onChange={(e) => setMaxFrames(Number(e.target.value))}
              className="st-input mt-1 w-full px-2 py-1 font-mono text-[11px]"
            />
          </label>
        </div>
        <label className="block cursor-pointer rounded-lg border border-dashed border-[var(--st-line-strong)] bg-[var(--st-input)] px-3 py-2.5 text-center transition hover:border-[var(--st-accent)]">
          <input
            type="file"
            accept="video/mp4"
            onChange={(e) => setMp4File(e.target.files?.[0] ?? null)}
            className="hidden"
          />
          <span className="font-mono text-[10.5px] text-[var(--st-sub)]">
            {mp4File ? mp4File.name : '点击选择 MP4 环拍视频…'}
          </span>
        </label>
        <button
          type="submit"
          disabled={disabled || busy || !mp4File}
          className="st-btn-ghost w-full py-2 font-medium"
        >
          上传并抽取候选帧
        </button>

        {activeVideo && (
          <div className="space-y-2 rounded-lg border border-[var(--st-ice)]/35 bg-[var(--st-ice-soft)] p-2.5">
            <div className="flex items-center justify-between text-[11px]">
              <span className="truncate font-medium">{activeVideo.filename}</span>
              <span className="shrink-0 font-mono text-[var(--st-ice)] tabular-nums">
                {selectedCandidates.length}/{activeVideo.candidates.length} 帧
              </span>
            </div>
            <button
              type="button"
              disabled={busy || selectedCandidates.length === 0}
              onClick={() => void handleImportCandidates()}
              className="st-btn-primary w-full py-1.5 text-[11px]"
            >
              导入选中帧至素材库
            </button>
          </div>
        )}

        {videos.length > 0 && !activeVideo && (
          <div className="font-mono text-[10px] text-[var(--st-mute)]">
            本场景已有 {videos.length} 条视频抽帧记录
          </div>
        )}
      </form>

      {/* 3. Prebuilt Cloud Import */}
      <form onSubmit={(e) => void handlePrebuiltImport(e)} className="st-card space-y-2.5 p-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1.5 font-semibold text-[var(--st-lime)]">
            <CloudUpload className="h-3.5 w-3.5" />
            导入云端预计算产物
          </div>
          <span className="font-mono text-[9.5px] text-[var(--st-mute)]">H200 直导</span>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <input
            type="text"
            value={methodName}
            onChange={(e) => setMethodName(e.target.value)}
            placeholder="方法名"
            className="st-input px-2 py-1.5 text-[11px]"
          />
          <input
            type="text"
            value={recipeVersion}
            onChange={(e) => setRecipeVersion(e.target.value)}
            placeholder="配方版本"
            className="st-input px-2 py-1.5 font-mono text-[11px]"
          />
        </div>
        <label className="block cursor-pointer rounded-lg border border-dashed border-[var(--st-line-strong)] bg-[var(--st-input)] px-3 py-2 text-center transition hover:border-[var(--st-lime)]">
          <input
            type="file"
            multiple
            onChange={(e) => setPrebuiltFiles(e.target.files)}
            className="hidden"
          />
          <span className="font-mono text-[10.5px] text-[var(--st-sub)]">
            {prebuiltFiles?.length ? `已选 ${prebuiltFiles.length} 个产物文件` : '选择 .GLB / .PLY / .SOG 文件…'}
          </span>
        </label>
        <textarea
          rows={2}
          value={evalJson}
          onChange={(e) => setEvalJson(e.target.value)}
          placeholder='可选评测 JSON，例如 {"psnr_mean": 29.34, "ssim_mean": 0.921}'
          className="st-input w-full p-2 font-mono text-[10.5px]"
        />
        <button
          type="submit"
          disabled={disabled || busy || !prebuiltFiles?.length}
          className="st-btn-ghost w-full py-2 font-medium text-[var(--st-lime)]"
        >
          直导云端 3D 产物
        </button>
      </form>
    </div>
  )
}
