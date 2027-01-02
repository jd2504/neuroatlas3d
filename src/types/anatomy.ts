export type PrimaryLayerId = 'cortical' | 'midbrain' | 'deep';

export type PackId =
  | 'cortex'
  | 'midbrain_brainstem'
  | 'deep_nuclei'
  | 'white_matter'
  | 'vasculature';

export type AnatomicalSystemId =
  | 'cortex_lobe'
  | 'brainstem_cerebellum'
  | 'cranial_nerves'
  | 'diencephalon'
  | 'thalamic_nuclei'
  | 'basal_ganglia'
  | 'limbic'
  | 'ventricles'
  | 'white_matter'
  | 'vasculature';

export type LayerVisibilityMode = 'solid' | 'ghost' | 'hidden';

export type Hemisphere = 'left' | 'right' | 'midline';

export type ShadingMode = 'atlas' | 'tissue' | 'colorblind';

export type SliceAxis = 'none' | 'axial' | 'coronal' | 'sagittal';

export interface CameraFocusPreset {
  target: [number, number, number];
  position: [number, number, number];
}

export interface AtlasStructure {
  id: string;
  meshNode: string;
  pack: PackId;
  name: string;
  synonyms: string[];
  layer: PrimaryLayerId;
  system: AnatomicalSystemId;
  hemisphere: Hemisphere;
  ontologyId: string;
  atlasColor: string;
  tissueColor: string;
  summary: string;
  function: string;
  bloodSupply: string;
  pathways: string;
  clinicalCorrelates: string;
  vignettePrompt?: string;
  references?: string[];
  cameraFocus: CameraFocusPreset;
}

export interface PackManifestEntry {
  id: PackId;
  label: string;
  file: string;
  primaryLayer: PrimaryLayerId;
  isOverlay: boolean;
  meshNodes: string[];
  triangleCount: number;
  byteSize: number;
  compressed: boolean;
}

export interface AtlasManifest {
  schemaVersion: string;
  coordinateSpace: 'MNI152_RAS_NORMALIZED';
  coordinateSpaceNote?: string;
  generatedAt: string;
  packs: PackManifestEntry[];
}

export interface ViewSnapshot {
  layers: Record<PrimaryLayerId, LayerVisibilityMode>;
  systems: Record<AnatomicalSystemId, boolean>;
  hemispheres: { left: boolean; right: boolean };
  isolatedId: string | null;
  hiddenStructureIds: string[];
}

export interface SavedCameraView {
  id: string;
  name: string;
  description: string;
  isBuiltIn?: boolean;
  createdAt: number;
  camera: CameraFocusPreset;
  layers: Record<PrimaryLayerId, LayerVisibilityMode>;
  systems: Record<AnatomicalSystemId, boolean>;
  hemispheres: { left: boolean; right: boolean };
  shadingMode?: ShadingMode;
  sliceAxis: SliceAxis;
  sliceOffset: number;
  sliceFlip: boolean;
  selectedId: string | null;
}

export interface StructureNote {
  structureId: string;
  bookmarked: boolean;
  note: string;
  updatedAt: number;
}

export type StudyMode =
  | 'pin_identify'
  | 'find_on_model'
  | 'clinical_vignette'
  | 'flashcards';

export type PinInputMode = 'multiple_choice' | 'free_text';

export type FsrsRating = 1 | 2 | 3 | 4; // 1=Again, 2=Hard, 3=Good, 4=Easy

export interface FsrsCardState {
  structureId: string;
  stability: number; // days
  difficulty: number; // 1..10
  reps: number;
  lapses: number;
  dueAt: number; // epoch ms
  lastReviewedAt: number | null;
  correctStreak?: number; // consecutive spaced correct reviews; absent on older saved cards
}

export type FeatureKey =
  | 'layer_midbrain'
  | 'layer_deep'
  | 'systems_overlays'
  | 'slicing_planes'
  | 'tissue_mode'
  | 'study_suite';

export type SubscriptionTier = 'free' | 'pro';
