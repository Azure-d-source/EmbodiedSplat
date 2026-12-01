import type { ReactNode } from 'react'

interface SourceMeta {
  label: string
  tone: string
  dot: string
}

const SOURCE_MAP: Record<string, SourceMeta> = {
  sim_rover: {
    label: '仿真 · STM32 平衡小车',
    tone: 'border-teal-200 bg-teal-50/90 text-teal-800',
    dot: 'bg-teal-600',
  },
  sim_arm: {
    label: '仿真 · 6-DoF 机械臂',
    tone: 'border-indigo-200 bg-indigo-50/90 text-indigo-800',
    dot: 'bg-indigo-600',
  },
  sim_dual: {
    label: '仿真 · 双载体协同',
    tone: 'border-teal-200 bg-teal-50/90 text-teal-800',
    dot: 'bg-teal-600',
  },
  user_photo: {
    label: '实拍 · 多视角照片',
    tone: 'border-slate-200 bg-slate-100/90 text-slate-700',
    dot: 'bg-slate-600',
  },
  video_frame: {
    label: '实拍 · MP4 抽帧',
    tone: 'border-sky-200 bg-sky-50/90 text-sky-800',
    dot: 'bg-sky-600',
  },
  public_dataset: {
    label: '实拍 · 公开数据集',
    tone: 'border-zinc-200 bg-zinc-100 text-zinc-700',
    dot: 'bg-zinc-600',
  },
  cloud_h200: {
    label: '云端 · H200 预制',
    tone: 'border-amber-200 bg-amber-50/90 text-amber-800',
    dot: 'bg-amber-600',
  },
}

const DARK_SOURCE_MAP: Record<string, string> = {
  sim_rover: 'border-teal-400/30 bg-teal-950/70 text-teal-200',
  sim_arm: 'border-indigo-400/30 bg-indigo-950/70 text-indigo-200',
  sim_dual: 'border-teal-400/30 bg-teal-950/70 text-teal-200',
  user_photo: 'border-slate-500/40 bg-slate-800/80 text-slate-200',
  video_frame: 'border-sky-400/30 bg-sky-950/70 text-sky-200',
  public_dataset: 'border-zinc-500/40 bg-zinc-800/80 text-zinc-200',
  cloud_h200: 'border-amber-400/30 bg-amber-950/70 text-amber-200',
}

export function formatSourceLabel(kind?: string | null): string {
  if (!kind) return '未标注来源'
  return SOURCE_MAP[kind]?.label ?? kind
}

export function SourceBadge({
  kind,
  suffix,
  variant = 'light',
  icon,
}: {
  kind?: string | null
  suffix?: string
  variant?: 'light' | 'dark'
  icon?: ReactNode
}) {
  const key = kind ?? ''
  const meta = SOURCE_MAP[key]
  const tone =
    variant === 'dark'
      ? DARK_SOURCE_MAP[key] ?? 'border-slate-600/50 bg-slate-900/80 text-slate-200'
      : meta?.tone ?? 'border-slate-200 bg-slate-100 text-slate-700'

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-medium tracking-tight ${tone}`}
    >
      {icon ?? (
        <span
          className={`h-1.5 w-1.5 rounded-full ${
            variant === 'dark' ? 'bg-current opacity-85' : meta?.dot ?? 'bg-slate-500'
          }`}
        />
      )}
      <span>{meta?.label ?? (kind || '未知来源')}</span>
      {suffix ? <span className="opacity-70">· {suffix}</span> : null}
    </span>
  )
}
