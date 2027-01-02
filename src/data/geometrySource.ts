import type { AtlasStructure } from '../types/anatomy';
import sources from './generatedGeometrySource.json';

/**
 * Where each shape comes from, written by assets-pipeline/build-packs.ts:
 *   atlas      a published human atlas label or surface
 *   template   outlined on the MNI152 average brain by our pipeline; not expert-validated
 *   schematic  a hand-made shape, placed and fitted to the MNI152 template
 */
export type GeometryKind = 'atlas' | 'template' | 'schematic';

const SOURCES = sources as Record<string, { kind: string; note: string }>;

export function geometryKind(structure: Pick<AtlasStructure, 'id'>): GeometryKind {
  return (SOURCES[structure.id]?.kind as GeometryKind | undefined) ?? 'schematic';
}

export function isSchematic(structure: Pick<AtlasStructure, 'id'>): boolean {
  return geometryKind(structure) === 'schematic';
}

export const GEOMETRY_LABELS: Record<GeometryKind, string> = {
  atlas: 'Atlas',
  template: 'Template outline',
  schematic: 'Schematic',
};

/** List label for shapes that are not straight from a published atlas; empty for those that are. */
export function geometrySuffix(structure: Pick<AtlasStructure, 'id'>): string {
  const kind = geometryKind(structure);
  return kind === 'atlas' ? '' : ` · ${GEOMETRY_LABELS[kind]}`;
}

export const SCHEMATIC_NOTE =
  'Simplified, hand-made shape. Use it for general location and relationships, not exact size or form.';

export function geometryNote(structure: Pick<AtlasStructure, 'id'>): string {
  const kind = geometryKind(structure);
  if (kind === 'schematic') return SCHEMATIC_NOTE;
  const note = SOURCES[structure.id].note;
  return kind === 'atlas'
    ? `Shape source: ${note}.`
    : `${note}. This outline has not been checked by a neuroanatomist.`;
}
