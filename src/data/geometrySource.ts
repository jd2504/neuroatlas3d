import type { AtlasStructure } from '../types/anatomy';

/**
 * Only two sources of geometry come from human imaging data: the fsaverage5 cortex and the paired
 * ENIGMA subcortical surfaces. Everything else in assets-pipeline/build-packs.ts is a hand-made shape.
 */
export function isSchematic(structure: Pick<AtlasStructure, 'pack' | 'hemisphere'>): boolean {
  if (structure.pack === 'cortex') return false;
  return !(structure.pack === 'deep_nuclei' && structure.hemisphere !== 'midline');
}

export const SCHEMATIC_NOTE =
  'Simplified, hand-made shape. Use it for general location and relationships, not exact size or form.';
