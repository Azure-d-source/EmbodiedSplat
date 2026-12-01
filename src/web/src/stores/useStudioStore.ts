import { create } from 'zustand'
import type { NBVPlanData } from '../services/api/client'

export type ViewportMode = 'sim' | 'point_cloud' | 'splat'
export type CarrierKind = 'arm' | 'rover'
export type InspectorTab = 'sim' | 'ingest' | 'jobs'
export type PlatformTheme = 'ceramic' | 'mist' | 'obsidian'
export type HomeTheme = 'mist' | 'glacier' | 'observatory'
export type LabTheme = 'glacial' | 'paper' | 'darkroom'
export type ShowcaseTheme = 'mist' | 'ceramic' | 'gallery'
export type SimExhibitPreset = 'calibration' | 'cad' | 'r7' | 'dl3dv' | 'self'
export type SimLightingPreset = 'twilight' | 'porcelain' | 'nordic' | 'gallery'
export type SimCameraView = 'studio' | 'eye'
export type OcclusionMode = 'none' | 'wall' | 'pillars'
export type LeftLabTab = 'coverage' | 'outliner' | 'ruler'
export type WorkflowStep = 1 | 2 | 3 | 4

export interface HoveredAssetPose {
  azimuthDeg: number
  elevationDeg: number
  distanceM: number
  label: string
}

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
  authModalTab: 'login' | 'register'
  openAuth: (tab: 'login' | 'register') => void
  homeTheme: HomeTheme
  setHomeTheme: (theme: HomeTheme) => void
  platformTheme: PlatformTheme
  setPlatformTheme: (theme: PlatformTheme) => void
  studioTheme: PlatformTheme
  setStudioTheme: (theme: PlatformTheme) => void
  labTheme: LabTheme
  setLabTheme: (theme: LabTheme) => void
  showcaseTheme: ShowcaseTheme
  setShowcaseTheme: (theme: ShowcaseTheme) => void
  applicationsTheme: PlatformTheme
  setApplicationsTheme: (theme: PlatformTheme) => void
  simExhibitPreset: SimExhibitPreset
  setSimExhibitPreset: (preset: SimExhibitPreset) => void
  simLightingPreset: SimLightingPreset
  setSimLightingPreset: (preset: SimLightingPreset) => void
  simCameraView: SimCameraView
  setSimCameraView: (view: SimCameraView) => void
  pipVisible: boolean
  setPipVisible: (visible: boolean) => void
  showGrid: boolean
  setShowGrid: (v: boolean) => void
  showFrustum: boolean
  setShowFrustum: (v: boolean) => void
  showTrajectory: boolean
  setShowTrajectory: (v: boolean) => void
  showVoxels: boolean
  setShowVoxels: (v: boolean) => void
  occlusionMode: OcclusionMode
  setOcclusionMode: (mode: OcclusionMode) => void
  cameraFov: number
  setCameraFov: (fov: number) => void
  rulerActive: boolean
  setRulerActive: (active: boolean) => void
  flythroughPlaying: boolean
  setFlythroughPlaying: (playing: boolean) => void
  leftLabTab: LeftLabTab
  setLeftLabTab: (tab: LeftLabTab) => void
  workflowStep: WorkflowStep
  setWorkflowStep: (step: WorkflowStep) => void
  hoveredAssetPose: HoveredAssetPose | null
  setHoveredAssetPose: (pose: HoveredAssetPose | null) => void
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
  carrier: 'rover',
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
  authModalTab: 'login',
  openAuth: (tab) => set({ authModalOpen: true, authModalTab: tab }),
  homeTheme: 'mist',
  setHomeTheme: (homeTheme) => set({ homeTheme }),
  platformTheme: 'ceramic',
  setPlatformTheme: (platformTheme) => set({ platformTheme }),
  studioTheme: 'obsidian',
  setStudioTheme: (studioTheme) =>
    set({
      studioTheme,
      simLightingPreset:
        studioTheme === 'ceramic'
          ? 'porcelain'
          : studioTheme === 'mist'
            ? 'nordic'
            : 'twilight',
    }),
  labTheme: 'glacial',
  setLabTheme: (labTheme) => set({ labTheme }),
  showcaseTheme: 'mist',
  setShowcaseTheme: (showcaseTheme) => set({ showcaseTheme }),
  applicationsTheme: 'mist',
  setApplicationsTheme: (applicationsTheme) => set({ applicationsTheme }),
  simExhibitPreset: 'calibration',
  setSimExhibitPreset: (simExhibitPreset) => set({ simExhibitPreset }),
  simLightingPreset: 'twilight',
  setSimLightingPreset: (simLightingPreset) => set({ simLightingPreset }),
  simCameraView: 'studio',
  setSimCameraView: (simCameraView) => set({ simCameraView }),
  pipVisible: true,
  setPipVisible: (pipVisible) => set({ pipVisible }),
  showGrid: true,
  setShowGrid: (showGrid) => set({ showGrid }),
  showFrustum: true,
  setShowFrustum: (showFrustum) => set({ showFrustum }),
  showTrajectory: true,
  setShowTrajectory: (showTrajectory) => set({ showTrajectory }),
  showVoxels: true,
  setShowVoxels: (showVoxels) => set({ showVoxels }),
  occlusionMode: 'none',
  setOcclusionMode: (occlusionMode) => set({ occlusionMode }),
  cameraFov: 50,
  setCameraFov: (cameraFov) => set({ cameraFov }),
  rulerActive: false,
  setRulerActive: (rulerActive) => set({ rulerActive }),
  flythroughPlaying: false,
  setFlythroughPlaying: (flythroughPlaying) => set({ flythroughPlaying }),
  leftLabTab: 'coverage',
  setLeftLabTab: (leftLabTab) => set({ leftLabTab }),
  workflowStep: 1,
  setWorkflowStep: (workflowStep) => set({ workflowStep }),
  hoveredAssetPose: null,
  setHoveredAssetPose: (hoveredAssetPose) => set({ hoveredAssetPose }),
  setActiveSceneId: (sceneId) =>
    set({
      activeSceneId: sceneId,
      activeRevisionId: null,
      selectedAssetIds: [],
      selectedRunByKind: {},
      hoveredAssetPose: null,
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
