import { describe, expect, it } from 'vitest'
import {
  computeParetoFrontier,
  generateLatexTable,
  parseComparisonFilename,
  type SummaryRow,
} from './types'

describe('lab feature utilities', () => {
  it('parses comparison plate filenames accurately across multi-word scenes', () => {
    expect(parseComparisonFilename('comparison-coffee_room-spread16-cross.webp')).toEqual({
      scene: 'coffee_room',
      profile: 'spread16',
      protocol: 'cross',
    })
    expect(parseComparisonFilename('comparison-sim_corner-mixed16-same.webp')).toEqual({
      scene: 'sim_corner',
      profile: 'mixed16',
      protocol: 'same',
    })
  })

  it('computes non-dominated Pareto frontier for minimize-time & maximize-PSNR', () => {
    const frontier = computeParetoFrontier(
      [
        { x: 100, y: 20, scene: 'a', method: 'm1' },
        { x: 200, y: 19, scene: 'b', method: 'm2' }, // dominated by (100, 20)
        { x: 250, y: 24, scene: 'c', method: 'm3' },
        { x: 400, y: 23, scene: 'd', method: 'm4' }, // dominated by (250, 24)
        { x: 500, y: 26, scene: 'e', method: 'm5' },
      ],
      true,
    )
    expect(frontier).toEqual([
      { x: 100, y: 20 },
      { x: 250, y: 24 },
      { x: 500, y: 26 },
    ])
  })

  it('generates valid booktabs LaTeX table highlighting best values', () => {
    const sample: SummaryRow[] = [
      {
        scene: 'coffee_room',
        profile: 'full',
        method: '3dgs',
        status: 'complete',
        train_seconds: 772,
        end_to_end_seconds: 902,
        peak_gpu_mib_sampled: 12033,
        reference: 'iphone',
        protocol: 'all',
        views: 169,
        psnr_db: 22.56,
        ssim: 0.788,
        strong_edge_mae: 0.068,
        z_coverage: 0.91,
        z_mae_m: 0.168,
        z_hit_rate_5cm: 0.286,
      },
      {
        scene: 'coffee_room',
        profile: 'full',
        method: 'dn',
        status: 'complete',
        train_seconds: 950,
        end_to_end_seconds: 1080,
        peak_gpu_mib_sampled: 15000,
        reference: 'iphone',
        protocol: 'all',
        views: 169,
        psnr_db: 22.24,
        ssim: 0.798,
        strong_edge_mae: 0.065,
        z_coverage: 0.92,
        z_mae_m: 0.046,
        z_hit_rate_5cm: 0.779,
      },
    ]
    const tex = generateLatexTable(sample, 'full', 'all')
    expect(tex).toContain('\\toprule')
    expect(tex).toContain('\\textbf{22.56}')
    expect(tex).toContain('\\textbf{0.046}')
    expect(tex).toContain('\\textbf{77.9\\%}')
    expect(tex).toContain('coffee\\_room')
  })
})
