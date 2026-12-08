import { useEffect, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Activity, ArrowUpRight, ChevronDown, Cpu } from 'lucide-react'
import { apiRequest } from '../../services/api/client'
import type { components } from '../../services/api/schema'

type GpuSample = components['schemas']['GpuSample']

const REFRESH_MS = 2000
const gib = (value: number | null) => value === null ? '—' : (value / 1024).toFixed(1)
const timeFormat = new Intl.DateTimeFormat('zh-CN', { timeStyle: 'medium', hour12: false })

export function ReplayGpuPanel({ training }: { training: boolean }) {
  const query = useQuery({
    queryKey: ['health', 'local-gpu'],
    queryFn: ({ signal }) => apiRequest<{ gpu: GpuSample | null }>('/api/v1/health/gpu', { signal }).then(result => result.data),
    refetchInterval: ({ state }) => state.data?.gpu ? REFRESH_MS : 10_000,
    staleTime: REFRESH_MS,
    retry: false,
  })
  const [history, setHistory] = useState<GpuSample[]>([])
  const gpu = query.isError ? null : query.data?.gpu

  useEffect(() => {
    if (!gpu || gpu.utilization_pct === null) return
    setHistory((samples) => {
      const last = samples.at(-1)
      if (last?.sampled_at === gpu.sampled_at) return samples
      return last?.name === gpu.name ? [...samples.slice(-15), gpu] : [gpu]
    })
  }, [gpu])

  const benchmark = gpu?.benchmark
  const load = gpu?.utilization_pct
  const metrics = [
    { label: 'GPU 利用率', value: load == null ? '—' : `${load}%` },
    { label: '显存占用', value: gpu?.memory_total_mib != null ? `${gib(gpu.memory_used_mib)} / ${gib(gpu.memory_total_mib)} GiB` : '—' },
    { label: '功耗', value: gpu?.power_w != null ? `${gpu.power_w.toFixed(1)} W` : '—' },
    { label: '温度', value: gpu?.temperature_c != null ? `${gpu.temperature_c} °C` : '—' },
  ]

  return (
    <aside aria-label="GPU 演示配置与设备遥测" className={`replay-gpu${training ? ' replay-gpu--active' : ''}`}>
      <div className="replay-gpu-head">
        <h2><Cpu size={17} aria-hidden="true" /> 演示目标配置</h2>
      </div>
      <div className="replay-gpu-target">
        <strong>RTX 5070 Ti</strong>
        <span>Laptop GPU · NVIDIA Blackwell</span>
      </div>
      <div className="replay-gpu-specs">
        <div><strong>12 <small>GB</small></strong><span>GDDR7 显存</span></div>
        <div><strong>992</strong><span>AI TOPS</span></div>
      </div>
      <a className="replay-gpu-source" href="https://www.nvidia.com/en-us/geforce/laptops/compare/" target="_blank" rel="noreferrer">
        NVIDIA 官方规格 <ArrowUpRight size={12} aria-hidden="true" />
      </a>
      {gpu && (
        <details className="replay-gpu-telemetry">
          <summary>
            <Activity size={15} aria-hidden="true" />
            <span>本机实时遥测 <small>{gpu.name.replace(/^NVIDIA GeForce /, '')}</small></span>
            <ChevronDown size={15} aria-hidden="true" />
          </summary>
          {benchmark && <p className="replay-gpu-benchmark">FP32 矩阵乘法实测 <strong>{benchmark.fp32_tflops.toFixed(2)} TFLOP/s</strong></p>}
          <dl className="replay-gpu-metrics">
            {metrics.map(({ label, value }) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
          </dl>
          <div className="replay-gpu-graph" role="img" aria-label={`历史利用率采样 ${history.length} 个`}>
            {history.map((sample) => <i key={sample.sampled_at} style={{ height: `${Math.max(4, Math.min(100, sample.utilization_pct ?? 0))}%` }} />)}
          </div>
          <p className="replay-gpu-source">整卡读数 · {timeFormat.format(new Date(gpu.sampled_at))}</p>
        </details>
      )}
    </aside>
  )
}
