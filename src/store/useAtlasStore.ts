import { create } from 'zustand';
import { ATLAS_STRUCTURES, STRUCTURE_BY_ID } from '../data/atlasCatalog';
import { hasFeatureAccess } from '../lib/entitlements';
import { createInitialCard, loadAllFsrsCards, saveFsrsCard, scheduleFsrsCard } from '../lib/fsrs';
import type {
  AnatomicalSystemId,
  AtlasManifest,
  FeatureKey,
  FsrsCardState,
  FsrsRating,
  LayerVisibilityMode,
  PackId,
  PinInputMode,
  PrimaryLayerId,
  ShadingMode,
  SliceAxis,
  StudyMode,
  SubscriptionTier,
  ViewSnapshot,
} from '../types/anatomy';

export const DEFAULT_CAMERA = {
  position: [-2.15, 0.72, 2.35] as [number, number, number],
  target: [0, -0.08, 0] as [number, number, number],
};

export const ORIENTATION_PRESETS: Record<
  'A' | 'P' | 'S' | 'I' | 'L' | 'R',
  { label: string; position: [number, number, number]; target: [number, number, number] }
> = {
  A: { label: 'Anterior', position: [0, 0.05, 2.55], target: [0, -0.04, 0] },
  P: { label: 'Posterior', position: [0, 0.05, -2.55], target: [0, -0.04, 0] },
  S: { label: 'Superior', position: [0, 2.65, 0.15], target: [0, -0.04, 0] },
  I: { label: 'Inferior', position: [0, -2.65, 0.15], target: [0, -0.04, 0] },
  L: { label: 'Left Lateral', position: [-2.55, 0.05, 0], target: [0, -0.04, 0] },
  R: { label: 'Right Lateral', position: [2.55, 0.05, 0], target: [0, -0.04, 0] },
};

const NEXT_LAYER_MODE: Record<LayerVisibilityMode, LayerVisibilityMode> = {
  solid: 'ghost',
  ghost: 'hidden',
  hidden: 'solid',
};

export interface AtlasStoreState {
  // Manifest & lazy pack telemetry
  manifest: AtlasManifest | null;
  loadedPacks: Partial<Record<PackId, boolean>>;
  loadingPacks: Partial<Record<PackId, boolean>>;
  setManifest: (manifest: AtlasManifest) => void;
  setPackLoading: (packId: PackId, loading: boolean) => void;
  markPackLoaded: (packId: PackId) => void;

  // Freemium Entitlements (Pro enabled by default in Phase 0 spike; toggleable to test Free tier)
  tier: SubscriptionTier;
  proGateFeature: FeatureKey | null;
  setTier: (tier: SubscriptionTier) => void;
  closeProGate: () => void;
  requireFeature: (feature: FeatureKey) => boolean;

  // Layer, System & Hemisphere Visibility
  layers: Record<PrimaryLayerId, LayerVisibilityMode>;
  systems: Record<AnatomicalSystemId, boolean>;
  hemispheres: { left: boolean; right: boolean };
  isolatedId: string | null;
  hiddenStructureIds: string[];
  restoreSnapshot: ViewSnapshot | null;

  cycleLayer: (layer: PrimaryLayerId) => void;
  setLayerMode: (layer: PrimaryLayerId, mode: LayerVisibilityMode) => void;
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
  cameraRequest: {
    position: [number, number, number];
    target: [number, number, number];
    nonce: number;
  } | null;
  selectStructure: (id: string | null, opts?: { focus?: boolean }) => void;
  setHoveredId: (id: string | null) => void;
  focusStructure: (id: string) => void;
  searchRevealStructure: (id: string) => void;
  snapOrientation: (dir: keyof typeof ORIENTATION_PRESETS) => void;
  resetView: () => void;

  // Study Suite & On-Device FSRS
  studyOpen: boolean;
  studyMode: StudyMode;
  studyFilterLayer: PrimaryLayerId | 'all';
  studyTissueExam: boolean;
  studyPinInputMode: PinInputMode;
  studyTargetId: string | null;
  studyFeedback: { correct: boolean; message: string; tappedId?: string } | null;
  studyFlashcardFlipped: boolean;
  fsrsCards: Record<string, FsrsCardState>;

  hydrateFsrs: () => Promise<void>;
  openStudy: (initialStructureId?: string, mode?: StudyMode) => void;
  closeStudy: () => void;
  setStudyMode: (mode: StudyMode) => void;
  setStudyFilterLayer: (layer: PrimaryLayerId | 'all') => void;
  setStudyTissueExam: (enabled: boolean) => void;
  setStudyPinInputMode: (mode: PinInputMode) => void;
  flipFlashcard: () => void;
  nextStudyCard: () => void;
  submitModelTapForStudy: (structureId: string) => void;
  setStudyFeedback: (feedback: { correct: boolean; message: string; tappedId?: string } | null) => void;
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
  cards: Record<string, FsrsCardState>,
  excludeId?: string | null,
): string {
  const candidates = ATLAS_STRUCTURES.filter((s) => {
    if (layerFilter !== 'all' && s.layer !== layerFilter) return false;
    if (mode === 'clinical_vignette' && !s.vignettePrompt) return false;
    return true;
  });
  const pool = candidates.length > 0 ? candidates : ATLAS_STRUCTURES;
  const filtered = pool.length > 1 && excludeId ? pool.filter((s) => s.id !== excludeId) : pool;

  const now = Date.now();
  // Prioritize due FSRS cards first, then unseen cards
  filtered.sort((a, b) => {
    const ca = cards[a.id];
    const cb = cards[b.id];
    const dueA = ca ? ca.dueAt : now - 1;
    const dueB = cb ? cb.dueAt : now - 1;
    return dueA - dueB;
  });

  return filtered[0].id;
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
  setTier: (tier) => {
    if (tier === 'free') {
      set({
        tier: 'free',
        layers: { cortical: 'solid', midbrain: 'hidden', deep: 'hidden' },
        systems: {
          cortex_lobe: true,
          brainstem_cerebellum: false,
          cranial_nerves: false,
          diencephalon: false,
          basal_ganglia: false,
          limbic: false,
          ventricles: false,
          white_matter: false,
          vasculature: false,
        },
        sliceAxis: 'none',
        shadingMode: 'atlas',
        studyOpen: false,
      });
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
          basal_ganglia: true,
          limbic: true,
          ventricles: true,
          white_matter: false,
          vasculature: false,
        },
      });
    }
  },
  closeProGate: () => set({ proGateFeature: null }),
  requireFeature: (feature) => {
    const allowed = hasFeatureAccess(get().tier, feature);
    if (!allowed) {
      set({ proGateFeature: feature });
    }
    return allowed;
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
    basal_ganglia: true,
    limbic: true,
    ventricles: true,
    white_matter: false,
    vasculature: false,
  },
  hemispheres: { left: true, right: true },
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

  toggleSystem: (system) => {
    const state = get();
    if (system !== 'cortex_lobe' && !state.requireFeature('systems_overlays')) return;
    set((s) => {
      const nextVal = !s.systems[system];
      const nextLayers = { ...s.layers };
      // If enabling a deep/midbrain overlay whose primary layer is hidden, reveal it cleanly
      if (nextVal) {
        if (
          (system === 'white_matter' ||
            system === 'vasculature' ||
            system === 'ventricles' ||
            system === 'limbic' ||
            system === 'basal_ganglia' ||
            system === 'diencephalon') &&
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
    set((s) => {
      const next = { ...s.hemispheres, [hemi]: !s.hemispheres[hemi] };
      // Keep at least one hemisphere enabled or allow full midline view
      return { hemispheres: next };
    }),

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
    if (state.shadingMode === 'atlas' && !state.requireFeature('tissue_mode')) return;
    set((s) => ({ shadingMode: s.shadingMode === 'atlas' ? 'tissue' : 'atlas' }));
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
  cameraRequest: null,

  selectStructure: (id, opts) => {
    const state = get();
    if (state.studyOpen && id && (state.studyMode === 'find_on_model' || state.studyMode === 'clinical_vignette')) {
      state.submitModelTapForStudy(id);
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

    // Auto-ghost blocking outer cortical layer when revealing midbrain or deep anatomy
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

  // Study Suite
  studyOpen: false,
  studyMode: 'pin_identify',
  studyFilterLayer: 'all',
  studyTissueExam: false,
  studyPinInputMode: 'multiple_choice',
  studyTargetId: null,
  studyFeedback: null,
  studyFlashcardFlipped: false,
  fsrsCards: {},

  hydrateFsrs: async () => {
    const loaded = await loadAllFsrsCards();
    set({ fsrsCards: loaded });
  },

  openStudy: (initialStructureId, mode) => {
    const state = get();
    if (!state.requireFeature('study_suite')) return;
    const activeMode = mode ?? state.studyMode;
    const targetId =
      initialStructureId ??
      pickNextStudyStructure(activeMode, state.studyFilterLayer, state.fsrsCards);
    const snapshot = state.restoreSnapshot ?? captureSnapshot(state);

    set({
      studyOpen: true,
      studyMode: activeMode,
      studyTargetId: targetId,
      studyFeedback: null,
      studyFlashcardFlipped: false,
      selectedId: null,
      restoreSnapshot: snapshot,
    });

    // For Pin & Identify and Flashcards, auto-reveal and focus the pinned target in 3D
    if (activeMode === 'pin_identify' || activeMode === 'flashcards') {
      const target = STRUCTURE_BY_ID[targetId];
      if (target) {
        const nextLayers = { ...get().layers };
        if (target.layer !== 'cortical' && nextLayers.cortical === 'solid') {
          nextLayers.cortical = 'ghost';
        }
        nextLayers[target.layer] = 'solid';
        set((s) => ({
          layers: nextLayers,
          systems: { ...s.systems, [target.system]: true },
          cameraRequest: {
            position: target.cameraFocus.position,
            target: target.cameraFocus.target,
            nonce: Date.now() + Math.random(),
          },
        }));
      }
    }
  },

  closeStudy: () => {
    const state = get();
    set({
      studyOpen: false,
      studyTargetId: null,
      studyFeedback: null,
      studyFlashcardFlipped: false,
      shadingMode: state.studyTissueExam ? 'atlas' : state.shadingMode,
    });
  },

  setStudyMode: (mode) => {
    const state = get();
    const targetId = pickNextStudyStructure(mode, state.studyFilterLayer, state.fsrsCards);
    set({
      studyMode: mode,
      studyTargetId: targetId,
      studyFeedback: null,
      studyFlashcardFlipped: false,
    });
    if (mode === 'pin_identify' || mode === 'flashcards') {
      const target = STRUCTURE_BY_ID[targetId];
      if (target) {
        const nextLayers = { ...get().layers };
        if (target.layer !== 'cortical' && nextLayers.cortical === 'solid') {
          nextLayers.cortical = 'ghost';
        }
        nextLayers[target.layer] = 'solid';
        set((s) => ({
          layers: nextLayers,
          systems: { ...s.systems, [target.system]: true },
          cameraRequest: {
            position: target.cameraFocus.position,
            target: target.cameraFocus.target,
            nonce: Date.now() + Math.random(),
          },
        }));
      }
    }
  },

  setStudyFilterLayer: (layer) => {
    const state = get();
    const targetId = pickNextStudyStructure(state.studyMode, layer, state.fsrsCards);
    set({
      studyFilterLayer: layer,
      studyTargetId: targetId,
      studyFeedback: null,
      studyFlashcardFlipped: false,
    });
    if (state.studyMode === 'pin_identify' || state.studyMode === 'flashcards') {
      get().focusStructure(targetId);
    }
  },

  setStudyTissueExam: (enabled) =>
    set({
      studyTissueExam: enabled,
      shadingMode: enabled ? 'tissue' : 'atlas',
    }),

  setStudyPinInputMode: (mode) => set({ studyPinInputMode: mode }),

  flipFlashcard: () => set((s) => ({ studyFlashcardFlipped: !s.studyFlashcardFlipped })),

  nextStudyCard: () => {
    const state = get();
    const nextId = pickNextStudyStructure(
      state.studyMode,
      state.studyFilterLayer,
      state.fsrsCards,
      state.studyTargetId,
    );
    set({
      studyTargetId: nextId,
      studyFeedback: null,
      studyFlashcardFlipped: false,
    });
    if (state.studyMode === 'pin_identify' || state.studyMode === 'flashcards') {
      const target = STRUCTURE_BY_ID[nextId];
      if (target) {
        const nextLayers = { ...get().layers };
        if (target.layer !== 'cortical' && nextLayers.cortical === 'solid') {
          nextLayers.cortical = 'ghost';
        }
        nextLayers[target.layer] = 'solid';
        set((s) => ({
          layers: nextLayers,
          systems: { ...s.systems, [target.system]: true },
          cameraRequest: {
            position: target.cameraFocus.position,
            target: target.cameraFocus.target,
            nonce: Date.now() + Math.random(),
          },
        }));
      }
    }
  },

  submitModelTapForStudy: (tappedId) => {
    const state = get();
    if (!state.studyTargetId) return;
    const target = STRUCTURE_BY_ID[state.studyTargetId];
    const tapped = STRUCTURE_BY_ID[tappedId];
    if (!target || !tapped) return;

    const isCorrect = tappedId === state.studyTargetId;
    set({
      studyFeedback: {
        correct: isCorrect,
        tappedId,
        message: isCorrect
          ? `Correct! You located ${target.name}.`
          : `You tapped ${tapped.name}. Keep exploring or reveal the target.`,
      },
    });
    if (isCorrect) {
      void get().rateCurrentStudyCard(3);
    }
  },

  setStudyFeedback: (feedback) => set({ studyFeedback: feedback }),

  rateCurrentStudyCard: async (rating) => {
    const state = get();
    if (!state.studyTargetId) return;
    const existing =
      state.fsrsCards[state.studyTargetId] ?? createInitialCard(state.studyTargetId);
    const updated = scheduleFsrsCard(existing, rating);
    set((s) => ({
      fsrsCards: { ...s.fsrsCards, [updated.structureId]: updated },
    }));
    await saveFsrsCard(updated);
  },
}));
