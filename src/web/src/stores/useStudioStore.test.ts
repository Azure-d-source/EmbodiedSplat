import { beforeEach, describe, expect, it } from 'vitest'
import { useStudioStore } from './useStudioStore'

describe('useStudioStore', () => {
  beforeEach(() => {
    useStudioStore.setState({
      activeSceneId: null,
      activeRevisionId: null,
      selectedAssetIds: [],
      carrier: 'rover',
      viewportMode: 'sim',
    })
  })

  it('toggles asset selections and resets state on scene change', () => {
    const store = useStudioStore.getState()
    store.setActiveSceneId('scene_1')
    store.toggleAssetSelection('a1')
    store.toggleAssetSelection('a2')
    expect(useStudioStore.getState().selectedAssetIds).toEqual(['a1', 'a2'])

    store.toggleAssetSelection('a1')
    expect(useStudioStore.getState().selectedAssetIds).toEqual(['a2'])

    store.setActiveSceneId('scene_2')
    expect(useStudioStore.getState().selectedAssetIds).toEqual([])
    expect(useStudioStore.getState().activeRevisionId).toBeNull()
  })

  it('updates posture default when switching between rover and arm carriers', () => {
    useStudioStore.getState().setCarrier('arm')
    expect(useStudioStore.getState().simPose.posture).toBe('mid')

    useStudioStore.getState().setCarrier('rover')
    expect(useStudioStore.getState().simPose.posture).toBe('low')
  })

  it('manages studio visual controls and clears hovered pose on scene switch', () => {
    const store = useStudioStore.getState()
    expect(store.studioTheme).toBe('obsidian')

    store.setStudioTheme('ceramic')
    store.setSimExhibitPreset('cad')
    store.setSimLightingPreset('gallery')
    store.setSimCameraView('eye')
    store.setHoveredAssetPose({ azimuthDeg: 90, elevationDeg: 25, distanceM: 0.9, label: 'frame-1' })

    const updated = useStudioStore.getState()
    expect(updated.studioTheme).toBe('ceramic')
    expect(updated.simExhibitPreset).toBe('cad')
    expect(updated.simLightingPreset).toBe('gallery')
    expect(updated.simCameraView).toBe('eye')
    expect(updated.hoveredAssetPose?.label).toBe('frame-1')

    store.setActiveSceneId('scene_next')
    expect(useStudioStore.getState().hoveredAssetPose).toBeNull()
  })

  it('defaults applicationsTheme to mist blue and supports white/black switching', () => {
    const store = useStudioStore.getState()
    expect(store.applicationsTheme).toBe('mist')
    store.setApplicationsTheme('ceramic')
    expect(useStudioStore.getState().applicationsTheme).toBe('ceramic')
    store.setApplicationsTheme('obsidian')
    expect(useStudioStore.getState().applicationsTheme).toBe('obsidian')
  })
})
