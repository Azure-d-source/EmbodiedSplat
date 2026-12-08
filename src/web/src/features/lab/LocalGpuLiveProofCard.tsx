import { useMemo } from 'react'
import { Link } from 'react-router-dom'
import { ArrowUpRight, CheckCircle2, Cpu, ShieldCheck } from 'lucide-react'
import { useSceneJobs, useScenes, useWorkers } from '../../services/api/hooks'

export function LocalGpuLiveProofCard() {
  const { data: scenes = [] } = useScenes()
  const { data: workers = [] } = useWorkers()
  const realScene = useMemo(
    () => scenes.find((s) => s.source_kind === 'user_photo') ?? scenes[0] ?? null,
    [scenes],
  )
  const { data: jobs = [] } = useSceneJobs(realScene?.scene_id ?? null)

  const latestRealJob = useMemo(
    () =>
      [...jobs]
        .filter(
          (j) =>
            j.status === 'succeeded' &&
            j.recipe_id === 'se-dgs-gsplat-v1' &&
            j.metrics?.is_mock !== 1,
        )
        .sort((a, b) => b.run_number - a.run_number)[0] ?? null,
    [jobs],
  )

  const gpuWorker = workers.find((w) => w.status === 'online' && w.has_gpu && !w.is_mock) ?? null
  const m = (latestRealJob?.metrics ?? {}) as Record<string, unknown>
  const psnr = typeof m.psnr_mean === 'number' ? m.psnr_mean : null
  const ssim = typeof m.ssim_mean === 'number' ? m.ssim_mean : null
  const corr = typeof m.corroborated_ratio === 'number' ? m.corroborated_ratio : null
  const rej = typeof m.rejected_ratio === 'number' ? m.rejected_ratio : null
  const gaussians = typeof m.gaussians === 'number' ? m.gaussians : null
  const elapsed = typeof m.elapsed_sec === 'number' ? m.elapsed_sec : null

  return (
    <section className="lb-card p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-300">
            <ShieldCheck className="h-5 w-5" />
          </span>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="at-mono text-[10px] font-semibold uppercase tracking-[0.16em] text-emerald-600 dark:text-emerald-300">
                RTX 4060 Laptop
              </span>
              {latestRealJob && (
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0.5 font-mono text-[10px] font-semibold text-emerald-700 dark:text-emerald-300">
                  <CheckCircle2 className="h-3 w-3" /> 实跑 #{latestRealJob.run_number}
                </span>
              )}
            </div>
            <h3 className="mt-0.5 text-base font-bold text-[var(--lb-ink)]">
              本机运行记录
            </h3>
          </div>
        </div>

        <Link
          to="/studio"
          className="lb-btn lb-btn--primary inline-flex items-center gap-1.5"
        >
          <Cpu className="h-3.5 w-3.5" />
          查看工作台运行详情
          <ArrowUpRight className="h-3.5 w-3.5" />
        </Link>
      </div>

      {latestRealJob ? (
        <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <div className="rounded-xl border border-[var(--lb-line)] bg-[var(--lb-surface-soft)] p-3">
            <div className="at-mono text-[9.5px] uppercase text-[var(--lb-mute)]">本地实跑显卡</div>
            <div className="mt-1 text-xs font-bold text-[var(--lb-ink)]">
              NVIDIA GeForce RTX 4060
            </div>
            <div className="mt-0.5 at-mono text-[10px] text-emerald-600 dark:text-emerald-300">
              {gpuWorker ? '● Worker 实时在线' : '已落盘历史实跑'}
            </div>
          </div>
          <div className="rounded-xl border border-[var(--lb-line)] bg-[var(--lb-surface-soft)] p-3">
            <div className="at-mono text-[9.5px] uppercase text-[var(--lb-mute)]">Holdout PSNR</div>
            <div className="mt-1 at-mono text-base font-bold tabular-nums text-[var(--lb-ink)]">
              {psnr !== null ? `${psnr.toFixed(2)} dB` : '—'}
            </div>
            <div className="mt-0.5 at-mono text-[10px] text-[var(--lb-sub)]">
              SSIM {ssim !== null ? ssim.toFixed(4) : '—'}
            </div>
          </div>
          <div className="rounded-xl border border-[var(--lb-line)] bg-[var(--lb-surface-soft)] p-3">
            <div className="at-mono text-[9.5px] uppercase text-[var(--lb-mute)]">B1 SE-Gate 证实 / 否决</div>
            <div className="mt-1 at-mono text-base font-bold tabular-nums text-[var(--lb-ink)]">
              {corr !== null ? `${(corr * 100).toFixed(1)}%` : '—'}
              <span className="ml-1.5 text-xs font-normal text-rose-500">
                / {rej !== null ? `${(rej * 100).toFixed(1)}%` : '—'}
              </span>
            </div>
            <div className="mt-0.5 at-mono text-[10px] text-[var(--lb-sub)]">
              证实锚定 / 冲突屏蔽
            </div>
          </div>
          <div className="rounded-xl border border-[var(--lb-line)] bg-[var(--lb-surface-soft)] p-3">
            <div className="at-mono text-[9.5px] uppercase text-[var(--lb-mute)]">高斯规模与产物</div>
            <div className="mt-1 at-mono text-base font-bold tabular-nums text-[var(--lb-ink)]">
              {gaussians !== null ? `${gaussians.toLocaleString()} GS` : '—'}
            </div>
            <div className="mt-0.5 at-mono text-[10px] text-[var(--lb-sub)]">
              {latestRealJob.artifacts.length} 个带 SHA-256 文件
            </div>
          </div>
          <div className="rounded-xl border border-[var(--lb-line)] bg-[var(--lb-surface-soft)] p-3">
            <div className="at-mono text-[9.5px] uppercase text-[var(--lb-mute)]">端到端总耗时</div>
            <div className="mt-1 at-mono text-base font-bold tabular-nums text-[var(--lb-ink)]">
              {elapsed !== null ? `${elapsed.toFixed(1)} s` : '—'}
            </div>
            <div className="mt-0.5 at-mono text-[10px] text-[var(--lb-sub)]">
              PyCOLMAP + CUDA EWA + SOG
            </div>
          </div>
        </div>
      ) : (
        <div className="mt-3 rounded-xl border border-dashed border-[var(--lb-line)] p-4 text-xs text-[var(--lb-sub)]">
          当前场景暂无已完成的 SE-DGS 本机任务。可前往工作台查看训练和导出记录。
        </div>
      )}
    </section>
  )
}
