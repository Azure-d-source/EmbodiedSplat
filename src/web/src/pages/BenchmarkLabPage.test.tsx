import '@testing-library/jest-dom/vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { SplitSliderDiff } from '../shared/ui/SplitSliderDiff'
import { SeDgsPro6000Section } from '../features/lab/SeDgsPro6000Section'
import { SourceBadge } from '../shared/ui/SourceBadge'

describe('SplitSliderDiff academic component', () => {
  it('renders baseline and ours labels and updates split ratio slider', () => {
    render(<SplitSliderDiff leftLabel="Baseline-3DGS" rightLabel="EdgeAware-Ours" />)
    expect(screen.getByText('Baseline-3DGS')).toBeInTheDocument()
    expect(screen.getByText('EdgeAware-Ours')).toBeInTheDocument()

    const slider = screen.getByLabelText('对比滑杆比例') as HTMLInputElement
    expect(slider.value).toBe('50')
    fireEvent.change(slider, { target: { value: '75' } })
    expect(slider.value).toBe('75')
    expect(screen.getByText('75%')).toBeInTheDocument()
  })

  it('switches between curated ablation presets', () => {
    render(
      <SplitSliderDiff
        leftLabel="Default-Left"
        rightLabel="Default-Right"
        presets={[
          {
            id: 'p1',
            label: 'Preset One',
            caption: 'Caption One',
            leftLabel: 'L1',
            rightLabel: 'R1',
            deltaSummary: '+1.0 dB',
            leftMetrics: [{ label: 'M1', value: '10' }],
            rightMetrics: [{ label: 'M2', value: '20' }],
          },
          {
            id: 'p2',
            label: 'Preset Two',
            caption: 'Caption Two',
            leftLabel: 'L2',
            rightLabel: 'R2',
            deltaSummary: '+2.0 dB',
            leftMetrics: [{ label: 'M3', value: '30' }],
            rightMetrics: [{ label: 'M4', value: '40' }],
          },
        ]}
      />,
    )

    expect(screen.getByText('L1')).toBeInTheDocument()
    fireEvent.click(screen.getByText('Preset Two'))
    expect(screen.getByText('L2')).toBeInTheDocument()
    expect(screen.getByText('R2')).toBeInTheDocument()
  })
})

describe('SourceBadge provenance indicator', () => {
  it('maps simulation and real capture kinds to Chinese labels', () => {
    render(
      <div>
        <SourceBadge kind="sim_rover" />
        <SourceBadge kind="user_photo" />
      </div>,
    )
    expect(screen.getByText('仿真 · STM32 平衡小车')).toBeInTheDocument()
    expect(screen.getByText('实拍 · 多视角照片')).toBeInTheDocument()
  })
})

describe('SeDgsPro6000Section real ablation showcase', () => {
  it('renders 62-run Pro 6000 + T4 SE-DGS results and switches scenes and visual tabs', () => {
    render(<SeDgsPro6000Section />)
    expect(screen.getByText('RTX PRO 6000 · 56 组')).toBeInTheDocument()
    expect(screen.getByText('T4 · 6 组')).toBeInTheDocument()
    expect(screen.getByText(/23\.658/)).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: '自采双高度 28v' }))
    expect(screen.getByText(/反证 2B/)).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'T4 候选对照' }))
    expect(screen.getByText(/Opt B 证伪对比/)).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: '三态门控' }))
    expect(screen.getByText('证实 · 度量')).toBeInTheDocument()
  })
})
