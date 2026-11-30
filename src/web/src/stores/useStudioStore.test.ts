import { beforeEach, describe, expect, it } from 'vitest'
import { useStudioStore } from './useStudioStore'

describe('useStudioStore', () => {
  beforeEach(() => {
    useStudioStore.setState({
      activeSceneId: null,
      activeRevisionId: null,
      selectedAssetIds: [],
      carrier: 'snake',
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

  it('updates posture default when switching between snake and arm carriers', () => {
    useStudioStore.getState().setCarrier('arm')
    expect(useStudioStore.getState().simPose.posture).toBe('mid')

    useStudioStore.getState().setCarrier('snake')
    expect(useStudioStore.getState().simPose.posture).toBe('low')
  })
})
