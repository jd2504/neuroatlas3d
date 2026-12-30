import type { AtlasStructure, ShadingMode } from '../types/anatomy';

/**
 * Okabe-Ito color-blind-safe anatomical palette ensuring clear perceptual
 * separation across deuteranopia, protanopia, and tritanopia.
 */
const OKABE_ITO_BY_SYSTEM: Record<AtlasStructure['system'], string> = {
  cortex_lobe: '#56b4e9', // Sky blue
  brainstem_cerebellum: '#009e73', // Bluish green
  cranial_nerves: '#f0e442', // High-contrast yellow
  diencephalon: '#e69f00', // Orange
  thalamic_nuclei: '#f5c26b', // Light orange, inside the thalamus
  basal_ganglia: '#0072b2', // Deep blue
  limbic: '#cc79a7', // Reddish magenta-rose (distinct from sky/orange)
  ventricles: '#88d4f5', // Pale cyan
  white_matter: '#e2e8f0', // Crisp off-white
  vasculature: '#d55e00', // Vermilion
};

export function resolveStructureColor(
  structure: AtlasStructure,
  mode: ShadingMode,
): string {
  if (mode === 'tissue') return structure.tissueColor;
  if (mode === 'colorblind') return OKABE_ITO_BY_SYSTEM[structure.system];
  return structure.atlasColor;
}
