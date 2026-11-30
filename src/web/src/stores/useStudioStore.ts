import { create } from 'zustand'
import type { NBVPlanData } from '../services/api/client'

export type ViewportMode = 'sim' | 'point_cloud' | 'splat'
export type CarrierKind = 'arm' | 'snake'
export type InspectorTab = 'sim' | 'ingest' | 'jobs'

export interface SimPoseState {
  azimuthDeg: number
  elevationDeg: number
  distanceM: number
  posture: 'low' | 'mid' | 'overhead' | 'raised'
  layoutKey: string
  exhibitX: number
  exhibitZ: number
  exhibitYawDeg: number
}

interface StudioState {
  authModalOpen: boolean
  activeSceneId: string | null
  activeRevisionId: string | null
  viewportMode: ViewportMode
  inspectorTab: InspectorTab
  selectedAssetIds: string[]
  carrier: CarrierKind
  simPose: SimPoseState
  nbvPlan: NBVPlanData | null
  activeNbvStepIndex: number
  selectedRunByKind: Record<string, string>
  customRobotGlbUrl: string | null

  setAuthModalOpen: (open: boolean) => void
  setActiveSceneId: (sceneId: string | null) => void
  setActiveRevisionId: (revisionId: string | null) => void
  setViewportMode: (mode: ViewportMode) => void
  setInspectorTab: (tab: InspectorTab) => void
  toggleAssetSelection: (assetId: string) => void
  setSelectedAssetIds: (ids: string[]) => void
  setCarrier: (carrier: CarrierKind) => void
  updateSimPose: (patch: Partial<SimPoseState>) => void
  setNbvPlan: (plan: NBVPlanData | null) => void
  setActiveNbvStepIndex: (idx: number) => void
  setSelectedRunForKind: (kind: string, jobId: string) => void
  setCustomRobotGlbUrl: (url: string | null) => void
}

export const useStudioStore = create<StudioState>((set) => ({
  authModalOpen: false,
  activeSceneId: null,
  activeRevisionId: null,
  viewportMode: 'sim',
  inspectorTab: 'sim',
  selectedAssetIds: [],
  carrier: 'snake',
  simPose: {
    azimuthDeg: 0,
    elevationDeg: 21,
    distanceM: 0.85,
    posture: 'low',
    layoutKey: 'layout_a',
    exhibitX: 0,
    exhibitZ: 0,
    exhibitYawDeg: 0,
  },
  nbvPlan: null,
  activeNbvStepIndex: 0,
  selectedRunByKind: {},
  customRobotGlbUrl: null,

  setAuthModalOpen: (open) => set({ authModalOpen: open }),
  setActiveSceneId: (sceneId) =>
    set({
      activeSceneId: sceneId,
      activeRevisionId: null,
      selectedAssetIds: [],
      selectedRunByKind: {},
    }),
  setActiveRevisionId: (revisionId) => set({ activeRevisionId: revisionId }),
  setViewportMode: (mode) => set({ viewportMode: mode }),
  setInspectorTab: (tab) => set({ inspectorTab: tab }),
  toggleAssetSelection: (assetId) =>
    set((state) => ({
      selectedAssetIds: state.selectedAssetIds.includes(assetId)
        ? state.selectedAssetIds.filter((id) => id !== assetId)
        : [...state.selectedAssetIds, assetId],
    })),
  setSelectedAssetIds: (ids) => set({ selectedAssetIds: ids }),
  setCarrier: (carrier) =>
    set((state) => ({
      carrier,
      nbvPlan: null,
      simPose: {
        ...state.simPose,
        posture: carrier === 'arm' ? 'mid' : 'low',
      },
    })),
  updateSimPose: (patch) =>
    set((state) => ({
      simPose: { ...state.simPose, ...patch },
    })),
  setNbvPlan: (plan) => set({ nbvPlan: plan, activeNbvStepIndex: 0 }),
  setActiveNbvStepIndex: (idx) => set({ activeNbvStepIndex: idx }),
  setSelectedRunForKind: (kind, jobId) =>
    set((state) => ({
      selectedRunByKind: { ...state.selectedRunByKind, [kind]: jobId },
    })),
  setCustomRobotGlbUrl: (url) => set({ customRobotGlbUrl: url }),
}))
