import { useState } from 'react'
import { CloudUpload, Film, ImagePlus } from 'lucide-react'
import { toast } from 'sonner'
import { formatApiError, jobsApi, scenesApi } from '../../services/api/client'
import type { VideoImport } from '../../services/api/client'
import { useInvalidateScene, useSceneVideos } from '../../services/api/hooks'

export function IngestPanel({ sceneId, disabled }: { sceneId: string; disabled: boolean }) {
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

  return (
    <div className="space-y-4 text-xs">
      {/* 1. Image Upload */}
      <form
        onSubmit={(e) => void handlePhotoUpload(e)}
        className="space-y-2.5 rounded-xl border border-slate-200 bg-slate-50/70 p-3"
      >
        <div className="flex items-center gap-1.5 font-semibold text-slate-900">
          <ImagePlus className="h-3.5 w-3.5 text-teal-700" />
          批量上传静态照片 (JPG / PNG / WebP)
        </div>
        <div className="grid grid-cols-2 gap-2">
          <select
            value={originKind}
            onChange={(e) => setOriginKind(e.target.value)}
            className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs"
          >
            <option value="user_photo">实拍自传</option>
            <option value="public_dataset">公开数据集</option>
          </select>
          <input
            type="text"
            value={viewLabel}
            onChange={(e) => setViewLabel(e.target.value)}
            placeholder="机位前缀"
            className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs"
          />
        </div>
        <input
          type="text"
          value={layoutKey}
          onChange={(e) => setLayoutKey(e.target.value)}
          placeholder="可选布局标识（如 layout_a）"
          className="w-full rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs"
        />
        <input
          type="file"
          multiple
          accept="image/jpeg,image/png,image/webp"
          onChange={(e) => setPhotoFiles(e.target.files)}
          className="block w-full text-[11px] text-slate-500 file:mr-2 file:rounded-md file:border-0 file:bg-slate-200 file:px-2.5 file:py-1 file:text-xs file:font-medium"
        />
        <button
          type="submit"
          disabled={disabled || busy || !photoFiles?.length}
          className="w-full rounded-lg bg-slate-900 py-1.5 font-medium text-white transition hover:bg-slate-800 disabled:opacity-40"
        >
          上传所选照片
        </button>
      </form>

      {/* 2. MP4 Frame Extraction */}
      <form
        onSubmit={(e) => void handleExtractMp4(e)}
        className="space-y-2.5 rounded-xl border border-slate-200 bg-slate-50/70 p-3"
      >
        <div className="flex items-center gap-1.5 font-semibold text-slate-900">
          <Film className="h-3.5 w-3.5 text-teal-700" />
          MP4 视频上传抽帧 (≤ 200 MiB)
        </div>
        <div className="grid grid-cols-2 gap-2">
          <label className="text-[11px] text-slate-600">
            抽帧 FPS
            <input
              type="number"
              step="0.5"
              min="0.1"
              max="30"
              value={fps}
              onChange={(e) => setFps(Number(e.target.value))}
              className="mt-0.5 w-full rounded-lg border border-slate-200 bg-white px-2 py-1 font-mono"
            />
          </label>
          <label className="text-[11px] text-slate-600">
            最大帧数
            <input
              type="number"
              min="1"
              max="120"
              value={maxFrames}
              onChange={(e) => setMaxFrames(Number(e.target.value))}
              className="mt-0.5 w-full rounded-lg border border-slate-200 bg-white px-2 py-1 font-mono"
            />
          </label>
        </div>
        <input
          type="file"
          accept="video/mp4"
          onChange={(e) => setMp4File(e.target.files?.[0] ?? null)}
          className="block w-full text-[11px] text-slate-500 file:mr-2 file:rounded-md file:border-0 file:bg-slate-200 file:px-2.5 file:py-1 file:text-xs file:font-medium"
        />
        <button
          type="submit"
          disabled={disabled || busy || !mp4File}
          className="w-full rounded-lg bg-teal-700 py-1.5 font-medium text-white transition hover:bg-teal-800 disabled:opacity-40"
        >
          上传并抽取候选帧
        </button>

        {activeVideo && (
          <div className="space-y-2 rounded-lg border border-teal-200 bg-white p-2">
            <div className="flex items-center justify-between text-[11px]">
              <span className="truncate font-medium text-slate-800">{activeVideo.filename}</span>
              <span className="shrink-0 font-mono text-slate-500 tabular-nums">
                {selectedCandidates.length}/{activeVideo.candidates.length} 帧
              </span>
            </div>
            <button
              type="button"
              disabled={busy || selectedCandidates.length === 0}
              onClick={() => void handleImportCandidates()}
              className="w-full rounded-md bg-slate-900 py-1 text-[11px] font-medium text-white"
            >
              导入选中帧至素材库
            </button>
          </div>
        )}

        {videos.length > 0 && !activeVideo && (
          <div className="font-mono text-[10px] text-slate-500">
            本场景已有 {videos.length} 条视频抽帧记录
          </div>
        )}
      </form>

      {/* 3. Prebuilt Cloud Import */}
      <form
        onSubmit={(e) => void handlePrebuiltImport(e)}
        className="space-y-2.5 rounded-xl border border-amber-200 bg-amber-50/40 p-3"
      >
        <div className="flex items-center gap-1.5 font-semibold text-amber-950">
          <CloudUpload className="h-3.5 w-3.5 text-amber-700" />
          导入云端预计算产物 (H200 直导)
        </div>
        <div className="grid grid-cols-2 gap-2">
          <input
            type="text"
            value={methodName}
            onChange={(e) => setMethodName(e.target.value)}
            placeholder="方法名"
            className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs"
          />
          <input
            type="text"
            value={recipeVersion}
            onChange={(e) => setRecipeVersion(e.target.value)}
            placeholder="配方版本"
            className="rounded-lg border border-slate-200 bg-white px-2 py-1 font-mono text-xs"
          />
        </div>
        <input
          type="file"
          multiple
          onChange={(e) => setPrebuiltFiles(e.target.files)}
          className="block w-full text-[11px] text-slate-500 file:mr-2 file:rounded-md file:border-0 file:bg-amber-100 file:px-2.5 file:py-1 file:text-xs file:font-medium file:text-amber-900"
        />
        <textarea
          rows={2}
          value={evalJson}
          onChange={(e) => setEvalJson(e.target.value)}
          placeholder='可选评测 JSON，例如 {"psnr_mean": 29.34, "ssim_mean": 0.921, "edge_mae_mean": 0.062}'
          className="w-full rounded-lg border border-slate-200 bg-white p-2 font-mono text-[11px]"
        />
        <button
          type="submit"
          disabled={disabled || busy || !prebuiltFiles?.length}
          className="w-full rounded-lg bg-amber-700 py-1.5 font-medium text-white transition hover:bg-amber-800 disabled:opacity-40"
        >
          直导 .GLB / .PLY / .SOG 资产
        </button>
      </form>
    </div>
  )
}
