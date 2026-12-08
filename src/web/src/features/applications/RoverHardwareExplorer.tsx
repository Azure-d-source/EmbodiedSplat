import { useState } from 'react'
import { Cpu, Layers, Radio, Sparkles, Zap } from 'lucide-react'

interface RoverHotspot {
  id: string
  num: string
  label: string
  category: string
  xPct: number
  yPct: number
  spec: string
  roleTag: string
  roleIn3DGS: string
}

const HOTSPOTS: RoverHotspot[] = [
  {
    id: 'camera-mount',
    num: '01',
    label: 'SJCAM 速影 C100+ 4K 拇指相机扩展位',
    category: '独立视觉载荷',
    xPct: 50,
    yPct: 14,
    spec: '4K 防抖录制 · 仅 ~40g 超轻机身 · 磁吸/背夹快拆 · 本地高速 TF 独立存储',
    roleTag: '~40g 4K 防抖载荷',
    roleIn3DGS: '完全解耦 MCU 带宽，不破坏两轮直立重心裕度，独立录制 MP4 影像并导入工作台自动抽帧。',
  },
  {
    id: 'stm32-pcb',
    num: '02',
    label: 'STM32F103C8T6 + 立创自研 PCB 载板',
    category: '主控与电路',
    xPct: 68,
    yPct: 26,
    spec: '72MHz ARM Cortex-M3 · TIM2/3 硬件编码器捕获 · MP1584EN 5V 降压 · 五向按键',
    roleTag: '72MHz 三环 PID 主控',
    roleIn3DGS: '高频执行直立环/速度环/转向环三环串级 PID，保证停稳抓拍姿态收敛时间 < 0.8 s。',
  },
  {
    id: 'oled-imu',
    num: '03',
    label: 'MPU-6050 六轴 IMU + 0.96 寸 IIC OLED',
    category: '姿态感知',
    xPct: 51,
    yPct: 31,
    spec: '硬件 DMP 姿态解算 · 三轴陀螺仪 + 加速度计 · IIC 实时遥测状态屏',
    roleTag: 'DMP 零抖动抓拍触发',
    roleIn3DGS: '实时监测机身倾角与角速度，仅在零抖动稳态窗口触发采图，大幅降低运动模糊废片率。',
  },
  {
    id: 'bluetooth',
    num: '04',
    label: 'JDY-31 蓝牙 3.0 无线串口模块',
    category: '无线指令通信',
    xPct: 33,
    yPct: 29,
    spec: '5V 串口透传 · 兼容手机端蓝牙串口助手与上位机定步距控制',
    roleTag: 'NBV 定步距指令透传',
    roleIn3DGS: '按平台 Embodied-NBV 规划的停位序列遥控移动与转向，稳定维持 30%–60% SfM 共视重叠率。',
  },
  {
    id: 'battery-frame',
    num: '05',
    label: '3S 11.1V 航模锂电池 + 3D 打印 v3 机架',
    category: '动力供电与结构',
    xPct: 52,
    yPct: 56,
    spec: 'XT30 航模高倍率动力锂电 + SolidWorks 全装配 3D 打印支架 + M3 铜柱隔离',
    roleTag: '90min 续航 · 低重心',
    roleIn3DGS: '低重心紧凑布局，支持 90 分钟连续巡航采集，单人可装配复刻与现场快速换电。',
  },
  {
    id: 'brushless-motor',
    num: '06',
    label: '万宝至 38.8×40 直流无刷直驱伺服电机',
    category: '零齿隙核心动力',
    xPct: 62,
    yPct: 75,
    spec: '12V 内置驱动 · 双通道 100 线高精度霍尔编码器 · 65mm 海绵内胆高摩擦轮',
    roleTag: '100 线零齿隙直驱',
    roleIn3DGS: '无减速齿轮箱直驱，彻底消除传统减速电机的齿轮回程间隙与微幅晃动，显著提升 COLMAP 配准率。',
  },
]

const MEDIA_VIEWS = [
  {
    id: 'hotspots',
    label: '交互热点拆解',
    src: '/applications/rover-assembly.jpg',
    caption: '点击照片上的蓝光圆点，查看 YuXBai 无刷平衡车与 SJCAM C100+ 核心器件参数',
  },
  {
    id: 'drive',
    label: '直驱底盘实拍',
    src: '/applications/rover-drive.jpg',
    caption: '拆开上层 PCB 后的双轮万宝至直驱无刷伺服电机与 3D 打印机身支架',
  },
  {
    id: 'pid',
    label: '三环 PID 框图',
    src: '/applications/rover-pid.png',
    caption: '直立环 PD + 速度环 PI + 转向环三环串级控制架构（源自实际固件工程资料）',
  },
  {
    id: 'arch',
    label: '系统模块架构',
    src: '/applications/rover-arch.png',
    caption: 'STM32F103C8T6 外设总线、编码器捕获、MPU6050 IIC 与蓝牙串口连接拓扑',
  },
  {
    id: 'pcb',
    label: '立创自研 PCB',
    src: '/applications/rover-pcb.png',
    caption: '模块直插可复用立创 PCB 3D 预览，含 ZH1.5-8P 电机接口与 XT30 供电口',
  },
] as const

export function RoverHardwareExplorer() {
  const [viewId, setViewId] = useState<(typeof MEDIA_VIEWS)[number]['id']>('hotspots')
  const [activeHotspotId, setActiveHotspotId] = useState<string>(HOTSPOTS[5].id)

  const currentView = MEDIA_VIEWS.find((v) => v.id === viewId) ?? MEDIA_VIEWS[0]
  const activeSpot = HOTSPOTS.find((h) => h.id === activeHotspotId) ?? HOTSPOTS[0]

  return (
    <section
      className="ap-card p-5 sm:p-6 space-y-4"
      aria-label="无刷平衡小车硬件结构交互拆解"
    >
      <div className="flex flex-wrap items-start justify-between gap-3 border-b pb-4" style={{ borderColor: 'var(--ap-line)' }}>
        <div>
          <div className="flex items-center gap-2 text-xs font-mono uppercase tracking-wider" style={{ color: 'var(--ap-accent)' }}>
            <Cpu className="h-4 w-4" />
            INTERACTIVE HARDWARE TEARDOWN · 实体小车硬件交互拆解
          </div>
          <h3 className="mt-1 text-lg font-semibold" style={{ color: 'var(--ap-ink)' }}>
            YuXBai 零齿隙无刷平衡底盘 × SJCAM C100+ 4K 载荷架构
          </h3>
        </div>

        <div className="flex flex-wrap gap-1.5" role="group" aria-label="硬件视图切换">
          {MEDIA_VIEWS.map((view) => (
            <button
              key={view.id}
              type="button"
              className={'ap-pill text-xs py-1.5 px-3' + (viewId === view.id ? ' is-active' : '')}
              aria-pressed={viewId === view.id}
              onClick={() => setViewId(view.id)}
            >
              {view.label}
            </button>
          ))}
        </div>
      </div>

      <div className="grid gap-5 lg:grid-cols-12 items-start">
        {/* Left: Photo / Diagram Stage with Interactive Hotspot Pins */}
        <div className="lg:col-span-7 space-y-2.5">
          <div
            className="relative overflow-hidden rounded-2xl border"
            style={{
              borderColor: 'var(--ap-line-strong)',
              background: viewId === 'pid' || viewId === 'arch' ? '#ffffff' : 'var(--ap-bg-2)',
              aspectRatio: '16 / 10',
            }}
          >
            <img
              src={currentView.src}
              alt={currentView.caption}
              className={`h-full w-full ${viewId === 'pid' || viewId === 'arch' || viewId === 'pcb' ? 'object-contain p-2' : 'object-cover'}`}
            />

            {viewId === 'hotspots' &&
              HOTSPOTS.map((spot) => {
                const isSelected = spot.id === activeHotspotId
                return (
                  <button
                    key={spot.id}
                    type="button"
                    aria-label={`查看硬件热点 ${spot.label}`}
                    aria-pressed={isSelected}
                    onClick={() => setActiveHotspotId(spot.id)}
                    className={`ap-hotspot-pin ${isSelected ? 'is-active' : ''}`}
                    style={{ left: `${spot.xPct}%`, top: `${spot.yPct}%` }}
                  >
                    <span>{spot.num}</span>
                  </button>
                )
              })}
          </div>
          <p className="text-xs leading-relaxed" style={{ color: 'var(--ap-sub)' }}>
            {currentView.caption}
          </p>
        </div>

        {/* Right: Active Component Deep Dive + Quick Hotspot List */}
        <div className="lg:col-span-5 flex flex-col gap-3">
          <div
            className="rounded-2xl p-4 border space-y-3"
            style={{ background: 'var(--ap-bg)', borderColor: 'var(--ap-line-strong)' }}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="ap-badge ap-badge--hybrid">
                <Sparkles className="h-3 w-3" />
                热点 {activeSpot.num} · {activeSpot.category}
              </span>
              <span className="font-mono text-xs font-semibold px-2.5 py-0.5 rounded-full" style={{ background: 'var(--ap-emerald-soft)', color: 'var(--ap-emerald)' }}>
                {activeSpot.roleTag}
              </span>
            </div>

            <h4 className="text-base font-semibold leading-snug" style={{ color: 'var(--ap-ink)' }}>
              {activeSpot.label}
            </h4>

            <div className="space-y-2 text-xs leading-relaxed">
              <div className="rounded-xl p-2.5 border" style={{ background: 'var(--ap-surface)', borderColor: 'var(--ap-line)' }}>
                <div className="flex items-center gap-1.5 font-semibold mb-1" style={{ color: 'var(--ap-ink)' }}>
                  <Layers className="h-3.5 w-3.5" style={{ color: 'var(--ap-accent)' }} />
                  硬件规格与引脚特性
                </div>
                <p style={{ color: 'var(--ap-sub)' }}>{activeSpot.spec}</p>
              </div>
              <div className="rounded-xl p-2.5 border" style={{ background: 'var(--ap-surface)', borderColor: 'var(--ap-line)' }}>
                <div className="flex items-center gap-1.5 font-semibold mb-1" style={{ color: 'var(--ap-emerald)' }}>
                  <Zap className="h-3.5 w-3.5" />
                  对 3DGS 采集重建的直接价值
                </div>
                <p style={{ color: 'var(--ap-sub)' }}>{activeSpot.roleIn3DGS}</p>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-1.5">
            {HOTSPOTS.map((spot) => {
              const selected = spot.id === activeHotspotId
              return (
                <button
                  key={spot.id}
                  type="button"
                  onClick={() => {
                    setViewId('hotspots')
                    setActiveHotspotId(spot.id)
                  }}
                  className="text-left rounded-xl px-3 py-2 border text-xs transition cursor-pointer"
                  style={{
                    borderColor: selected ? 'var(--ap-accent)' : 'var(--ap-line)',
                    background: selected ? 'var(--ap-accent-soft)' : 'var(--ap-surface)',
                    color: 'var(--ap-ink)',
                  }}
                >
                  <div className="flex items-center justify-between font-mono text-[10px]" style={{ color: 'var(--ap-accent)' }}>
                    <span>{spot.num} · {spot.category}</span>
                    <Radio className="h-3 w-3 opacity-75" />
                  </div>
                  <div className="mt-0.5 font-medium truncate">{spot.label}</div>
                </button>
              )
            })}
          </div>
        </div>
      </div>
    </section>
  )
}
