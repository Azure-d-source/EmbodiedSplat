import { Aperture, AudioWaveform, Box, ScanLine } from 'lucide-react'

const TRAINING_STEPS = [
  { title: '相机位姿', subtitle: 'PyCOLMAP', icon: Aperture },
  { title: '多视证据', subtitle: 'SE-Gate', icon: ScanLine },
  { title: '高斯优化', subtitle: '3D Gaussian Splatting', icon: AudioWaveform },
]

export function ReplayPipelineGraphic({ stage, trainingProgress }: { stage: number; trainingProgress: number }) {
  const training = stage === 2
  const active = Math.min(TRAINING_STEPS.length - 1, Math.floor(trainingProgress * TRAINING_STEPS.length))
  return (
    <div className="replay-schematic" aria-hidden="true">
      <div className="replay-instrument">
        <i className="replay-orbit replay-orbit--flat" />
        <i className="replay-orbit replay-orbit--left" />
        <i className="replay-orbit replay-orbit--right" />
        <i className="replay-orbit replay-orbit--outer" />
        <span className="replay-instrument-core"><Box size={40} strokeWidth={1.25} /></span>
      </div>
      {training && (
        <ol className="replay-methods">
          {TRAINING_STEPS.map(({ title, subtitle, icon: Icon }, index) => (
            <li key={title} data-current={index === active}>
              <Icon size={18} /><div><strong>{title}</strong><small>{subtitle}</small></div>
            </li>
          ))}
        </ol>
      )}
      {training && <span className="replay-schematic-label">算法流程示意</span>}
    </div>
  )
}
