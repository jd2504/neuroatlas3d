import { create } from 'zustand';
import { ATLAS_STRUCTURES, STRUCTURE_BY_ID } from '../data/atlasCatalog';
import { isPartOf } from '../data/catalog/thalamicNuclei';
import {
  deleteSavedView,
  loadSavedViews,
  loadStructureNotes,
  putSavedView,
  putStructureNote,
} from '../lib/bookmarksDb';
import { getBillingAdapter } from '../lib/billing';
import type {
  BillingMode,
  BillingProduct,
  EntitlementSnapshot,
  EntitlementSource,
  PortalResult,
  PurchaseResult,
} from '../lib/billing';
import { hasFeatureAccess } from '../lib/entitlements';
import { createInitialCard, loadAllFsrsCards, saveFsrsCard, scheduleFsrsCard } from '../lib/fsrs';
import { isPinnedMode, isQuestionOpen } from '../lib/studyLogic';
import type {
  AnatomicalSystemId,
  AtlasManifest,
  CameraFocusPreset,
  FeatureKey,
  FsrsCardState,
  FsrsRating,
  LayerVisibilityMode,
  PackId,
  PinInputMode,
  PrimaryLayerId,
  SavedCameraView,
  ShadingMode,
  SliceAxis,
  StructureNote,
  StudyMode,
  SubscriptionTier,
  ViewSnapshot,
} from '../types/anatomy';

// Scene axes: +X = patient left, +Y = superior, +Z = anterior (see assets-pipeline/gifti.ts)
export const DEFAULT_CAMERA: CameraFocusPreset = {
  position: [2.15, 0.72, 2.35],
  target: [0, -0.08, 0],
};

export const ORIENTATION_PRESETS: Record<
  'A' | 'P' | 'S' | 'I' | 'L' | 'R',
  { label: string; position: [number, number, number]; target: [number, number, number] }
> = {
  A: { label: 'Anterior', position: [0, 0.05, 2.55], target: [0, -0.04, 0] },
  P: { label: 'Posterior', position: [0, 0.05, -2.55], target: [0, -0.04, 0] },
  S: { label: 'Superior', position: [0, 2.65, 0.15], target: [0, -0.04, 0] },
  I: { label: 'Inferior', position: [0, -2.65, 0.15], target: [0, -0.04, 0] },
  L: { label: 'Left Lateral', position: [2.55, 0.05, 0], target: [0, -0.04, 0] },
  R: { label: 'Right Lateral', position: [-2.55, 0.05, 0], target: [0, -0.04, 0] },
};

const NEXT_LAYER_MODE: Record<LayerVisibilityMode, LayerVisibilityMode> = {
  solid: 'ghost',
  ghost: 'hidden',
  hidden: 'solid',
};

const NEXT_SHADING_MODE: Record<ShadingMode, ShadingMode> = {
  atlas: 'tissue',
  tissue: 'colorblind',
  colorblind: 'atlas',
};

export interface AtlasStoreState {
  // Manifest & lazy pack telemetry
  manifest: AtlasManifest | null;
  loadedPacks: Partial<Record<PackId, boolean>>;
  loadingPacks: Partial<Record<PackId, boolean>>;
  setManifest: (manifest: AtlasManifest) => void;
  setPackLoading: (packId: PackId, loading: boolean) => void;
  markPackLoaded: (packId: PackId) => void;

  // Freemium Entitlements & Production Billing
  tier: SubscriptionTier;
  proGateFeature: FeatureKey | null;
  billingMode: BillingMode;
  billingProviderLabel: string;
  billingSource: EntitlementSource;
  canToggleDemoTier: boolean;
  billingFallbackReason: string | null;
  billingLoading: boolean;
  billingError: string | null;
  billingOfferings: BillingProduct[];
  entitlementsSnapshot: EntitlementSnapshot | null;
  setTier: (tier: SubscriptionTier) => void;
  closeProGate: () => void;
  openProUpgradeModal: (feature?: FeatureKey) => void;
  requireFeature: (feature: FeatureKey) => boolean;
  hydrateBilling: () => Promise<EntitlementSnapshot>;
  purchaseProduct: (productId: string) => Promise<PurchaseResult>;
  restorePurchases: () => Promise<EntitlementSnapshot>;
  openBillingPortal: () => Promise<PortalResult>;

  // Layer, System, Opacity & Hemisphere Visibility
  layers: Record<PrimaryLayerId, LayerVisibilityMode>;
  systems: Record<AnatomicalSystemId, boolean>;
  hemispheres: { left: boolean; right: boolean };
  ghostOpacity: number;
  isolatedId: string | null;
  hiddenStructureIds: string[];
  restoreSnapshot: ViewSnapshot | null;

  cycleLayer: (layer: PrimaryLayerId) => void;
  setLayerMode: (layer: PrimaryLayerId, mode: LayerVisibilityMode) => void;
  setGhostOpacity: (opacity: number) => void;
  toggleSystem: (system: AnatomicalSystemId) => void;
  toggleHemisphere: (hemi: 'left' | 'right') => void;
  isolateStructure: (id: string) => void;
  clearIsolation: () => void;
  hideStructure: (id: string) => void;
  unhideAllStructures: () => void;
  restorePreviousView: () => void;

  // Visual Shading & 3D Slicing
  shadingMode: ShadingMode;
  sliceAxis: SliceAxis;
  sliceOffset: number;
  sliceFlip: boolean;
  toggleShadingMode: () => void;
  setShadingMode: (mode: ShadingMode) => void;
  setSliceAxis: (axis: SliceAxis) => void;
  setSliceOffset: (offset: number) => void;
  toggleSliceFlip: () => void;

  // Selection & Camera Focus
  selectedId: string | null;
  hoveredId: string | null;
  liveCamera: CameraFocusPreset;
  cameraRequest: {
    position: [number, number, number];
    target: [number, number, number];
    nonce: number;
  } | null;
  setLiveCamera: (cam: CameraFocusPreset) => void;
  selectStructure: (id: string | null, opts?: { focus?: boolean }) => void;
  setHoveredId: (id: string | null) => void;
  focusStructure: (id: string) => void;
  searchRevealStructure: (id: string) => void;
  snapOrientation: (dir: keyof typeof ORIENTATION_PRESETS) => void;
  resetView: () => void;

  // Phase 2: Saved Camera Views, Bookmarks & Personal Notes (IndexedDB)
  savedViews: SavedCameraView[];
  structureNotes: Record<string, StructureNote>;
  hydrateUserData: () => Promise<void>;
  saveCurrentView: (name: string, description?: string) => Promise<SavedCameraView>;
  applySavedView: (view: SavedCameraView) => void;
  removeSavedView: (id: string) => Promise<void>;
  toggleBookmark: (structureId: string) => Promise<void>;
  updateStructureNote: (structureId: string, note: string) => Promise<void>;

  // Phase 3: Onboarding Tutorial & Offline JSON Backup/Restore
  tutorialOpen: boolean;
  backupOpen: boolean;
  openTutorial: () => void;
  closeTutorial: () => void;
  openBackupModal: () => void;
  closeBackupModal: () => void;
  applyRestoredData: (summary: {
    fsrsCards: Record<string, FsrsCardState>;
    savedViews: SavedCameraView[];
    structureNotes: Record<string, StructureNote>;
    appliedPreferences: {
      shadingMode?: ShadingMode;
      ghostOpacity?: number;
      tutorialCompleted?: boolean;
    };
  }) => void;

  // Study Suite & On-Device FSRS
  studyOpen: boolean;
  studyMode: StudyMode;
  studyFilterLayer: PrimaryLayerId | 'all';
  studyDueOnly: boolean;
  studyTissueExam: boolean;
  studyPinInputMode: PinInputMode;
  studyTargetId: string | null;
  studyFeedback: { correct: boolean; message: string; tappedId?: string } | null;
  studyFlashcardFlipped: boolean;
  studyHintShown: boolean;
  studyGraded: boolean; // the current card already has its one grade
  studyRevealed: boolean; // the student asked to be shown the target
  studyPeelMode: boolean; // taps hide structures instead of answering
  studySessionStats: { attempted: number; correct: number };
  fsrsCards: Record<string, FsrsCardState>;

  hydrateFsrs: () => Promise<void>;
  openStudy: (initialStructureId?: string, mode?: StudyMode) => void;
  closeStudy: () => void;
  setStudyMode: (mode: StudyMode) => void;
  setStudyFilterLayer: (layer: PrimaryLayerId | 'all') => void;
  setStudyDueOnly: (dueOnly: boolean) => void;
  setStudyTissueExam: (enabled: boolean) => void;
  setStudyPinInputMode: (mode: PinInputMode) => void;
  revealStudyHint: () => void;
  flipFlashcard: () => void;
  nextStudyCard: () => void;
  submitModelTapForStudy: (structureId: string) => void;
  toggleStudyPeelMode: () => void;
  setStudyFeedback: (feedback: { correct: boolean; message: string; tappedId?: string } | null) => void;
  recordStudyAttempt: (correct: boolean) => void;
  rateCurrentStudyCard: (rating: FsrsRating) => Promise<void>;
}

function captureSnapshot(state: AtlasStoreState): ViewSnapshot {
  return {
    layers: { ...state.layers },
    systems: { ...state.systems },
    hemispheres: { ...state.hemispheres },
    isolatedId: state.isolatedId,
    hiddenStructureIds: [...state.hiddenStructureIds],
  };
}

function pickNextStudyStructure(
  mode: StudyMode,
  layerFilter: PrimaryLayerId | 'all',
  dueOnly: boolean,
  cards: Record<string, FsrsCardState>,
  excludeId?: string | null,
): string {
  const now = Date.now();
  const candidates = ATLAS_STRUCTURES.filter((s) => {
    if (layerFilter !== 'all' && s.layer !== layerFilter) return false;
    if (mode === 'clinical_vignette' && !s.vignettePrompt) return false;
    if (dueOnly) {
      const c = cards[s.id];
      if (c && c.dueAt > now) return false;
    }
    return true;
  });
  const fallbackPool =
    mode === 'clinical_vignette'
      ? ATLAS_STRUCTURES.filter((s) => Boolean(s.vignettePrompt))
      : ATLAS_STRUCTURES;
  const pool = candidates.length > 0 ? candidates : fallbackPool;
  const filtered = pool.length > 1 && excludeId ? pool.filter((s) => s.id !== excludeId) : pool;

  filtered.sort((a, b) => {
    const ca = cards[a.id];
    const cb = cards[b.id];
    const dueA = ca ? ca.dueAt : now - 1;
    const dueB = cb ? cb.dueAt : now - 1;
    return dueA - dueB;
  });

  return filtered[0].id;
}

/**
 * State for a fresh quiz card. Every study entry point goes through this, so a card can never start
 * with its target hidden by an earlier slice, hemisphere, layer or hide action.
 */
function startStudyCard(
  state: AtlasStoreState,
  mode: StudyMode,
  targetId: string,
): Partial<AtlasStoreState> {
  const target = STRUCTURE_BY_ID[targetId];
  const base: Partial<AtlasStoreState> = {
    studyMode: mode,
    studyTargetId: targetId,
    studyFeedback: null,
    studyFlashcardFlipped: false,
    studyHintShown: false,
    studyGraded: false,
    studyRevealed: false,
    studyPeelMode: false,
    selectedId: null,
    hoveredId: null,
    isolatedId: null,
    hiddenStructureIds: [],
    hemispheres: { left: true, right: true },
    sliceAxis: 'none',
    sliceOffset: 0,
  };
  if (!target) return base;

  const layers = { ...state.layers };
  if (isPinnedMode(mode)) {
    if (target.layer !== 'cortical' && layers.cortical === 'solid') layers.cortical = 'ghost';
    layers[target.layer] = 'solid';
    return {
      ...base,
      layers,
      systems: { ...state.systems, [target.system]: true },
      cameraRequest: {
        position: target.cameraFocus.position,
        target: target.cameraFocus.target,
        nonce: Date.now() + Math.random(),
      },
    };
  }

  // Find and vignette modes switch everything on and start from the default camera, so neither the
  // visible anatomy nor the previous card's framing hints at the answer
  for (const layer of Object.keys(layers) as PrimaryLayerId[]) {
    if (layers[layer] === 'hidden') layers[layer] = 'solid';
  }
  const systems = { ...state.systems };
  for (const system of Object.keys(systems) as AnatomicalSystemId[]) systems[system] = true;
  return {
    ...base,
    layers,
    systems,
    cameraRequest: { ...DEFAULT_CAMERA, nonce: Date.now() + Math.random() },
  };
}

export const useAtlasStore = create<AtlasStoreState>((set, get) => ({
  manifest: null,
  loadedPacks: {},
  loadingPacks: {},
  setManifest: (manifest) => set({ manifest }),
  setPackLoading: (packId, loading) =>
    set((s) => ({ loadingPacks: { ...s.loadingPacks, [packId]: loading } })),
  markPackLoaded: (packId) =>
    set((s) => ({
      loadedPacks: { ...s.loadedPacks, [packId]: true },
      loadingPacks: { ...s.loadingPacks, [packId]: false },
    })),

  tier: 'pro',
  proGateFeature: null,
  billingMode: 'local',
  billingProviderLabel: 'Local Preview Mode',
  billingSource: 'local_demo',
  canToggleDemoTier: true,
  billingFallbackReason: null,
  billingLoading: false,
  billingError: null,
  billingOfferings: [],
  entitlementsSnapshot: null,
  setTier: (tier) => {
    const state = get();
    if (tier === 'pro' && !state.canToggleDemoTier) {
      set({ proGateFeature: 'study_suite' });
      return;
    }
    const adapter = getBillingAdapter();
    if (tier === 'free') {
      set((s) => ({
        tier: 'free',
        layers: { cortical: 'solid', midbrain: 'hidden', deep: 'hidden' },
        systems: {
          cortex_lobe: true,
          brainstem_cerebellum: false,
          cranial_nerves: false,
          diencephalon: false,
          thalamic_nuclei: false,
          basal_ganglia: false,
          limbic: false,
          ventricles: false,
          white_matter: false,
          vasculature: false,
        },
        sliceAxis: 'none',
        shadingMode: s.shadingMode === 'tissue' ? 'atlas' : s.shadingMode,
        studyOpen: false,
      }));
    } else {
      set({
        tier: 'pro',
        proGateFeature: null,
        layers: { cortical: 'solid', midbrain: 'solid', deep: 'solid' },
        systems: {
          cortex_lobe: true,
          brainstem_cerebellum: true,
          cranial_nerves: true,
          diencephalon: true,
          thalamic_nuclei: false,
          basal_ganglia: true,
          limbic: true,
          ventricles: true,
          white_matter: false,
          vasculature: false,
        },
      });
    }
    if (state.canToggleDemoTier && adapter.setDemoTier) {
      void adapter.setDemoTier(tier).then((snap) => {
        set({ entitlementsSnapshot: snap, billingSource: snap.source });
      });
    }
  },
  closeProGate: () => set({ proGateFeature: null, billingError: null }),
  openProUpgradeModal: (feature = 'study_suite') =>
    set({ proGateFeature: feature, billingError: null }),
  requireFeature: (feature) => {
    const allowed = hasFeatureAccess(get().tier, feature);
    if (!allowed) {
      set({ proGateFeature: feature });
    }
    return allowed;
  },
  hydrateBilling: async () => {
    const adapter = getBillingAdapter();
    set({
      billingLoading: true,
      billingError: null,
      billingMode: adapter.mode,
      billingProviderLabel: adapter.providerLabel,
      canToggleDemoTier: adapter.canToggleDemoTier,
      billingFallbackReason: adapter.fallbackReason ?? null,
    });
    const [snapshot, offerings] = await Promise.all([
      adapter.initialize(),
      adapter.getOfferings(),
    ]);
    set((s) => ({
      billingLoading: false,
      billingMode: adapter.mode,
      billingProviderLabel: adapter.providerLabel,
      billingSource: snapshot.source,
      canToggleDemoTier: adapter.canToggleDemoTier,
      billingFallbackReason: adapter.fallbackReason ?? null,
      billingOfferings: offerings,
      entitlementsSnapshot: snapshot,
      tier: snapshot.tier,
      proGateFeature: snapshot.tier === 'pro' ? null : s.proGateFeature,
      ...(snapshot.tier === 'free'
        ? {
            layers: { cortical: 'solid', midbrain: 'hidden', deep: 'hidden' },
            systems: {
              cortex_lobe: true,
              brainstem_cerebellum: false,
              cranial_nerves: false,
              diencephalon: false,
              thalamic_nuclei: false,
              basal_ganglia: false,
              limbic: false,
              ventricles: false,
              white_matter: false,
              vasculature: false,
            },
            sliceAxis: 'none' as const,
            shadingMode: s.shadingMode === 'tissue' ? ('atlas' as const) : s.shadingMode,
            studyOpen: false,
          }
        : {}),
    }));
    return snapshot;
  },
  purchaseProduct: async (productId) => {
    const adapter = getBillingAdapter();
    set({ billingLoading: true, billingError: null });
    const result = await adapter.purchase(productId);
    if (result.status === 'purchased' && result.entitlements) {
      const snap = result.entitlements;
      set({
        billingLoading: false,
        billingError: null,
        entitlementsSnapshot: snap,
        billingSource: snap.source,
        tier: snap.tier,
        proGateFeature: snap.tier === 'pro' ? null : get().proGateFeature,
        ...(snap.tier === 'pro'
          ? {
              layers: { cortical: 'solid', midbrain: 'solid', deep: 'solid' },
              systems: {
                cortex_lobe: true,
                brainstem_cerebellum: true,
                cranial_nerves: true,
                diencephalon: true,
                thalamic_nuclei: false,
                basal_ganglia: true,
                limbic: true,
                ventricles: true,
                white_matter: false,
                vasculature: false,
              },
            }
          : {}),
      });
    } else if (result.status === 'error') {
      set({
        billingLoading: false,
        billingError: result.errorMessage || 'Purchase could not be completed.',
      });
    } else {
      set({ billingLoading: false });
    }
    return result;
  },
  restorePurchases: async () => {
    const adapter = getBillingAdapter();
    set({ billingLoading: true, billingError: null });
    try {
      const snap = await adapter.restorePurchases();
      set((s) => ({
        billingLoading: false,
        entitlementsSnapshot: snap,
        billingSource: snap.source,
        tier: snap.tier,
        proGateFeature: snap.tier === 'pro' ? null : s.proGateFeature,
        ...(snap.tier === 'pro'
          ? {
              layers: { cortical: 'solid', midbrain: 'solid', deep: 'solid' },
              systems: {
                cortex_lobe: true,
                brainstem_cerebellum: true,
                cranial_nerves: true,
                diencephalon: true,
                thalamic_nuclei: false,
                basal_ganglia: true,
                limbic: true,
                ventricles: true,
                white_matter: false,
                vasculature: false,
              },
            }
          : {}),
      }));
      return snap;
    } catch (err) {
      const fallback = await adapter.getEntitlements();
      set({
        billingLoading: false,
        billingError:
          err instanceof Error ? err.message : 'Unable to restore purchases right now.',
      });
      return fallback;
    }
  },
  openBillingPortal: async () => {
    const adapter = getBillingAdapter();
    set({ billingLoading: true, billingError: null });
    const res = await adapter.openManagementPortal();
    set({
      billingLoading: false,
      billingError: res.opened ? null : (res.errorMessage ?? null),
    });
    return res;
  },

  layers: {
    cortical: 'solid',
    midbrain: 'solid',
    deep: 'solid',
  },
  systems: {
    cortex_lobe: true,
    brainstem_cerebellum: true,
    cranial_nerves: true,
    diencephalon: true,
    thalamic_nuclei: false,
    basal_ganglia: true,
    limbic: true,
    ventricles: true,
    white_matter: false,
    vasculature: false,
  },
  hemispheres: { left: true, right: true },
  ghostOpacity: 0.25,
  isolatedId: null,
  hiddenStructureIds: [],
  restoreSnapshot: null,

  cycleLayer: (layer) => {
    const state = get();
    if (layer === 'midbrain' && !state.requireFeature('layer_midbrain')) return;
    if (layer === 'deep' && !state.requireFeature('layer_deep')) return;
    set((s) => ({
      layers: { ...s.layers, [layer]: NEXT_LAYER_MODE[s.layers[layer]] },
      isolatedId: null,
    }));
  },

  setLayerMode: (layer, mode) => {
    const state = get();
    if (layer === 'midbrain' && mode !== 'hidden' && !state.requireFeature('layer_midbrain')) return;
    if (layer === 'deep' && mode !== 'hidden' && !state.requireFeature('layer_deep')) return;
    set((s) => ({
      layers: { ...s.layers, [layer]: mode },
      isolatedId: null,
    }));
  },

  setGhostOpacity: (opacity) => set({ ghostOpacity: Math.min(0.65, Math.max(0.06, opacity)) }),

  toggleSystem: (system) => {
    const state = get();
    if (system !== 'cortex_lobe' && !state.requireFeature('systems_overlays')) return;
    set((s) => {
      const nextVal = !s.systems[system];
      const nextLayers = { ...s.layers };
      if (nextVal) {
        if (
          (system === 'white_matter' ||
            system === 'vasculature' ||
            system === 'ventricles' ||
            system === 'limbic' ||
            system === 'basal_ganglia' ||
            system === 'diencephalon' ||
            system === 'thalamic_nuclei') &&
          nextLayers.deep === 'hidden'
        ) {
          nextLayers.deep = 'solid';
        }
        if (
          (system === 'brainstem_cerebellum' || system === 'cranial_nerves') &&
          nextLayers.midbrain === 'hidden'
        ) {
          nextLayers.midbrain = 'solid';
        }
      }
      return {
        systems: { ...s.systems, [system]: nextVal },
        layers: nextLayers,
      };
    });
  },

  toggleHemisphere: (hemi) =>
    set((s) => ({ hemispheres: { ...s.hemispheres, [hemi]: !s.hemispheres[hemi] } })),

  isolateStructure: (id) => {
    const state = get();
    const snapshot = state.restoreSnapshot ?? captureSnapshot(state);
    set({
      isolatedId: id,
      restoreSnapshot: snapshot,
      hiddenStructureIds: state.hiddenStructureIds.filter((h) => h !== id),
    });
  },

  clearIsolation: () => set({ isolatedId: null }),

  hideStructure: (id) => {
    const state = get();
    const snapshot = state.restoreSnapshot ?? captureSnapshot(state);
    set({
      hiddenStructureIds: state.hiddenStructureIds.includes(id)
        ? state.hiddenStructureIds
        : [...state.hiddenStructureIds, id],
      selectedId: state.selectedId === id ? null : state.selectedId,
      restoreSnapshot: snapshot,
    });
  },

  unhideAllStructures: () => set({ hiddenStructureIds: [], isolatedId: null }),

  restorePreviousView: () => {
    const snap = get().restoreSnapshot;
    if (!snap) return;
    set({
      layers: snap.layers,
      systems: snap.systems,
      hemispheres: snap.hemispheres,
      isolatedId: snap.isolatedId,
      hiddenStructureIds: snap.hiddenStructureIds,
      restoreSnapshot: null,
      cameraRequest: {
        position: DEFAULT_CAMERA.position,
        target: DEFAULT_CAMERA.target,
        nonce: Date.now() + Math.random(),
      },
    });
  },

  shadingMode: 'atlas',
  sliceAxis: 'none',
  sliceOffset: 0,
  sliceFlip: false,

  toggleShadingMode: () => {
    const state = get();
    if (state.tier === 'free') {
      // Accessibility palette (Okabe-Ito colorblind) is always available on Free tier
      set({ shadingMode: state.shadingMode === 'colorblind' ? 'atlas' : 'colorblind' });
      return;
    }
    const next = NEXT_SHADING_MODE[state.shadingMode];
    if (next === 'tissue' && !state.requireFeature('tissue_mode')) return;
    set({ shadingMode: next });
  },

  setShadingMode: (mode) => {
    if (mode === 'tissue' && !get().requireFeature('tissue_mode')) return;
    set({ shadingMode: mode });
  },

  setSliceAxis: (axis) => {
    if (axis !== 'none' && !get().requireFeature('slicing_planes')) return;
    set({ sliceAxis: axis, sliceOffset: 0 });
  },

  setSliceOffset: (offset) => set({ sliceOffset: offset }),
  toggleSliceFlip: () => set((s) => ({ sliceFlip: !s.sliceFlip })),

  selectedId: null,
  hoveredId: null,
  liveCamera: DEFAULT_CAMERA,
  cameraRequest: null,

  setLiveCamera: (cam) => set({ liveCamera: cam }),

  selectStructure: (id, opts) => {
    const state = get();
    if (state.studyOpen && id && (state.studyMode === 'find_on_model' || state.studyMode === 'clinical_vignette')) {
      if (state.studyPeelMode) state.hideStructure(id);
      else state.submitModelTapForStudy(id);
      return;
    }
    set({ selectedId: id });
    if (id && opts?.focus) {
      get().focusStructure(id);
    }
  },

  setHoveredId: (id) => set({ hoveredId: id }),

  focusStructure: (id) => {
    const structure = STRUCTURE_BY_ID[id];
    if (!structure) return;
    set({
      cameraRequest: {
        position: structure.cameraFocus.position,
        target: structure.cameraFocus.target,
        nonce: Date.now() + Math.random(),
      },
    });
  },

  searchRevealStructure: (id) => {
    const state = get();
    const target = STRUCTURE_BY_ID[id];
    if (!target) return;

    if (target.layer === 'midbrain' && !state.requireFeature('layer_midbrain')) return;
    if (target.layer === 'deep' && !state.requireFeature('layer_deep')) return;
    if (
      (target.system === 'white_matter' || target.system === 'vasculature') &&
      !state.requireFeature('systems_overlays')
    ) {
      return;
    }

    const snapshot = state.restoreSnapshot ?? captureSnapshot(state);
    const nextLayers = { ...state.layers };
    const nextSystems = { ...state.systems, [target.system]: true };
    const nextHemis = { ...state.hemispheres };

    if (target.layer === 'midbrain' || target.layer === 'deep') {
      if (nextLayers.cortical === 'solid') {
        nextLayers.cortical = 'ghost';
      }
      nextLayers[target.layer] = 'solid';
    } else {
      nextLayers.cortical = 'solid';
    }

    if (target.hemisphere === 'left') nextHemis.left = true;
    if (target.hemisphere === 'right') nextHemis.right = true;

    set({
      layers: nextLayers,
      systems: nextSystems,
      hemispheres: nextHemis,
      isolatedId: null,
      hiddenStructureIds: state.hiddenStructureIds.filter((h) => h !== id),
      selectedId: id,
      restoreSnapshot: snapshot,
      cameraRequest: {
        position: target.cameraFocus.position,
        target: target.cameraFocus.target,
        nonce: Date.now() + Math.random(),
      },
    });

    // Looking up the answer while a find question is open counts as a miss, and ends the question
    if (id === state.studyTargetId && !isPinnedMode(state.studyMode) && isQuestionOpen(state)) {
      set({
        studyRevealed: true,
        studyPeelMode: false,
        studyFeedback: {
          correct: false,
          message: `Shown: ${target.name}. This card will come back soon.`,
        },
      });
      if (!state.studyGraded) {
        state.recordStudyAttempt(false);
        void get().rateCurrentStudyCard(1);
      }
    }
  },

  snapOrientation: (dir) => {
    const preset = ORIENTATION_PRESETS[dir];
    set({
      cameraRequest: {
        position: preset.position,
        target: preset.target,
        nonce: Date.now() + Math.random(),
      },
    });
  },

  resetView: () =>
    set({
      layers:
        get().tier === 'free'
          ? { cortical: 'solid', midbrain: 'hidden', deep: 'hidden' }
          : { cortical: 'solid', midbrain: 'solid', deep: 'solid' },
      hemispheres: { left: true, right: true },
      isolatedId: null,
      hiddenStructureIds: [],
      restoreSnapshot: null,
      sliceAxis: 'none',
      sliceOffset: 0,
      selectedId: null,
      cameraRequest: {
        position: DEFAULT_CAMERA.position,
        target: DEFAULT_CAMERA.target,
        nonce: Date.now() + Math.random(),
      },
    }),

  // Phase 2: Saved Views, Bookmarks & Personal Notes
  savedViews: [],
  structureNotes: {},

  hydrateUserData: async () => {
    const [views, notes] = await Promise.all([loadSavedViews(), loadStructureNotes()]);
    set({ savedViews: views, structureNotes: notes });
  },

  saveCurrentView: async (name, description = '') => {
    const s = get();
    const view: SavedCameraView = {
      id: `user_view_${Date.now()}`,
      name: name.trim() || 'Custom 3D View',
      description: description.trim() || `Saved ${s.sliceAxis !== 'none' ? `${s.sliceAxis} slice` : '3D'} study view`,
      isBuiltIn: false,
      createdAt: Date.now(),
      camera: s.liveCamera,
      layers: { ...s.layers },
      systems: { ...s.systems },
      hemispheres: { ...s.hemispheres },
      shadingMode: s.shadingMode,
      sliceAxis: s.sliceAxis,
      sliceOffset: s.sliceOffset,
      sliceFlip: s.sliceFlip,
      selectedId: s.selectedId,
    };
    set((curr) => ({ savedViews: [view, ...curr.savedViews] }));
    await putSavedView(view);
    return view;
  },

  applySavedView: (view) => {
    const state = get();
    if (view.sliceAxis !== 'none' && !state.requireFeature('slicing_planes')) return;
    if (view.layers.midbrain !== 'hidden' && !state.requireFeature('layer_midbrain')) return;
    if (view.layers.deep !== 'hidden' && !state.requireFeature('layer_deep')) return;
    if (view.shadingMode === 'tissue' && !state.requireFeature('tissue_mode')) return;
    const usesProSystem = Object.entries(view.systems).some(
      ([sys, enabled]) => sys !== 'cortex_lobe' && enabled,
    );
    if (usesProSystem && !state.requireFeature('systems_overlays')) return;

    const snapshot = state.restoreSnapshot ?? captureSnapshot(state);
    set({
      layers: { ...view.layers },
      // Views saved before the thalamic nuclei existed have no entry for them
      systems: { ...view.systems, thalamic_nuclei: view.systems.thalamic_nuclei ?? false },
      hemispheres: { ...view.hemispheres },
      shadingMode: view.shadingMode ?? state.shadingMode,
      sliceAxis: view.sliceAxis,
      sliceOffset: view.sliceOffset,
      sliceFlip: view.sliceFlip,
      isolatedId: null,
      hiddenStructureIds: [],
      selectedId: view.selectedId,
      restoreSnapshot: snapshot,
      cameraRequest: {
        position: view.camera.position,
        target: view.camera.target,
        nonce: Date.now() + Math.random(),
      },
    });
  },

  removeSavedView: async (id) => {
    set((s) => ({ savedViews: s.savedViews.filter((v) => v.id !== id) }));
    await deleteSavedView(id);
  },

  toggleBookmark: async (structureId) => {
    const existing = get().structureNotes[structureId];
    const updated: StructureNote = {
      structureId,
      bookmarked: !(existing?.bookmarked ?? false),
      note: existing?.note ?? '',
      updatedAt: Date.now(),
    };
    set((s) => ({
      structureNotes: { ...s.structureNotes, [structureId]: updated },
    }));
    await putStructureNote(updated);
  },

  updateStructureNote: async (structureId, note) => {
    const existing = get().structureNotes[structureId];
    const updated: StructureNote = {
      structureId,
      bookmarked: existing?.bookmarked ?? true,
      note,
      updatedAt: Date.now(),
    };
    set((s) => ({
      structureNotes: { ...s.structureNotes, [structureId]: updated },
    }));
    await putStructureNote(updated);
  },

  // Phase 3: Onboarding Tutorial & Offline JSON Backup/Restore
  tutorialOpen: false,
  backupOpen: false,
  openTutorial: () => set({ tutorialOpen: true, backupOpen: false }),
  closeTutorial: () => set({ tutorialOpen: false }),
  openBackupModal: () => set({ backupOpen: true, tutorialOpen: false }),
  closeBackupModal: () => set({ backupOpen: false }),
  applyRestoredData: (summary) =>
    set((s) => {
      const nextShading =
        summary.appliedPreferences.shadingMode === 'tissue' && s.tier === 'free'
          ? 'atlas'
          : (summary.appliedPreferences.shadingMode ?? s.shadingMode);
      return {
        fsrsCards: summary.fsrsCards,
        savedViews: summary.savedViews,
        structureNotes: summary.structureNotes,
        shadingMode: nextShading,
        ghostOpacity:
          summary.appliedPreferences.ghostOpacity !== undefined
            ? Math.min(0.65, Math.max(0.06, summary.appliedPreferences.ghostOpacity))
            : s.ghostOpacity,
      };
    }),

  // Study Suite
  studyOpen: false,
  studyMode: 'pin_identify',
  studyFilterLayer: 'all',
  studyDueOnly: false,
  studyTissueExam: false,
  studyPinInputMode: 'multiple_choice',
  studyTargetId: null,
  studyFeedback: null,
  studyFlashcardFlipped: false,
  studyHintShown: false,
  studyGraded: false,
  studyRevealed: false,
  studyPeelMode: false,
  studySessionStats: { attempted: 0, correct: 0 },
  fsrsCards: {},

  hydrateFsrs: async () => {
    const loaded = await loadAllFsrsCards();
    set({ fsrsCards: loaded });
  },

  openStudy: (initialStructureId, mode) => {
    const state = get();
    if (!state.requireFeature('study_suite')) return;
    const activeMode = mode ?? state.studyMode;
    const validInitial =
      initialStructureId &&
      (activeMode !== 'clinical_vignette' || Boolean(STRUCTURE_BY_ID[initialStructureId]?.vignettePrompt))
        ? initialStructureId
        : undefined;
    const targetId =
      validInitial ??
      pickNextStudyStructure(activeMode, state.studyFilterLayer, state.studyDueOnly, state.fsrsCards);
    set({
      ...startStudyCard(state, activeMode, targetId),
      studyOpen: true,
      restoreSnapshot: state.restoreSnapshot ?? captureSnapshot(state),
    });
  },

  closeStudy: () => {
    const state = get();
    set({
      studyOpen: false,
      studyTargetId: null,
      studyFeedback: null,
      studyFlashcardFlipped: false,
      studyHintShown: false,
      studyGraded: false,
      studyRevealed: false,
      studyPeelMode: false,
      hiddenStructureIds: state.restoreSnapshot?.hiddenStructureIds ?? [],
      shadingMode: state.studyTissueExam ? 'atlas' : state.shadingMode,
    });
  },

  setStudyMode: (mode) => {
    const s = get();
    const targetId = pickNextStudyStructure(mode, s.studyFilterLayer, s.studyDueOnly, s.fsrsCards);
    set(startStudyCard(s, mode, targetId));
  },

  setStudyFilterLayer: (layer) => {
    const s = get();
    const targetId = pickNextStudyStructure(s.studyMode, layer, s.studyDueOnly, s.fsrsCards);
    set({ ...startStudyCard(s, s.studyMode, targetId), studyFilterLayer: layer });
  },

  setStudyDueOnly: (dueOnly) => {
    const s = get();
    const targetId = pickNextStudyStructure(s.studyMode, s.studyFilterLayer, dueOnly, s.fsrsCards);
    set({ ...startStudyCard(s, s.studyMode, targetId), studyDueOnly: dueOnly });
  },

  setStudyTissueExam: (enabled) =>
    set({
      studyTissueExam: enabled,
      shadingMode: enabled ? 'tissue' : 'atlas',
    }),

  setStudyPinInputMode: (mode) => set({ studyPinInputMode: mode }),

  revealStudyHint: () => set({ studyHintShown: true }),

  flipFlashcard: () => set((s) => ({ studyFlashcardFlipped: !s.studyFlashcardFlipped })),

  nextStudyCard: () => {
    const s = get();
    const nextId = pickNextStudyStructure(
      s.studyMode,
      s.studyFilterLayer,
      s.studyDueOnly,
      s.fsrsCards,
      s.studyTargetId,
    );
    set(startStudyCard(s, s.studyMode, nextId));
  },

  toggleStudyPeelMode: () => set((s) => ({ studyPeelMode: !s.studyPeelMode })),

  submitModelTapForStudy: (tappedId) => {
    const state = get();
    if (!state.studyTargetId || !isQuestionOpen(state)) return;
    const target = STRUCTURE_BY_ID[state.studyTargetId];
    const tapped = STRUCTURE_BY_ID[tappedId];
    if (!target || !tapped) return;

    const isCorrect =
      tappedId === state.studyTargetId || isPartOf(tappedId, state.studyTargetId);
    set({
      studyFeedback: {
        correct: isCorrect,
        tappedId,
        message: isCorrect
          ? `Correct! You located ${target.name}.`
          : `You tapped ${tapped.name}. Keep exploring or reveal the target.`,
      },
    });
    // Only the first tap is graded, so finding it after several misses is not scored as recall
    if (!state.studyGraded) {
      state.recordStudyAttempt(isCorrect);
      void get().rateCurrentStudyCard(isCorrect ? 3 : 1);
    }
  },

  setStudyFeedback: (feedback) => set({ studyFeedback: feedback }),

  recordStudyAttempt: (correct) =>
    set((s) => ({
      studySessionStats: {
        attempted: s.studySessionStats.attempted + 1,
        correct: s.studySessionStats.correct + (correct ? 1 : 0),
      },
    })),

  rateCurrentStudyCard: async (rating) => {
    const state = get();
    if (!state.studyTargetId) return;
    const existing =
      state.fsrsCards[state.studyTargetId] ?? createInitialCard(state.studyTargetId);
    const updated = scheduleFsrsCard(existing, rating);
    set((s) => ({
      studyGraded: true,
      fsrsCards: { ...s.fsrsCards, [updated.structureId]: updated },
    }));
    await saveFsrsCard(updated);
  },
}));
