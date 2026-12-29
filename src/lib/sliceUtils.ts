import type { AtlasStructure, SliceAxis } from '../types/anatomy';

/**
 * Converts normalized scene sliceOffset into approximate MNI millimeters (the cortex is fsaverage/MNI305, other shapes were placed in MNI152).
 * Scene mapping from assets-pipeline/gifti.ts:
 *   x_gl = -x_mni / 100   (scene +X is patient left)
 *   y_gl = (z_mni - 10) / 100
 *   z_gl = (y_mni + 18) / 100
 *
 * sliceOffset always runs in the anatomical direction (right, superior, anterior), so only the
 * sagittal axis differs in sign from the scene. Use sliceOffsetToScene before comparing to geometry.
 */
export function sliceOffsetToScene(axis: SliceAxis, offset: number): number {
  return axis === 'sagittal' ? -offset : offset;
}

/** Converts a slice offset to millimeters for display. */
export function formatMniSliceCoordinate(axis: SliceAxis, offset: number): string {
  if (axis === 'axial') {
    const zMm = Math.round(offset * 100 + 10);
    return `Z = ${zMm >= 0 ? '+' : ''}${zMm} mm (MNI)`;
  }
  if (axis === 'coronal') {
    const yMm = Math.round(offset * 100 - 18);
    return `Y = ${yMm >= 0 ? '+' : ''}${yMm} mm (MNI)`;
  }
  if (axis === 'sagittal') {
    const xMm = Math.round(offset * 100);
    return `X = ${xMm >= 0 ? '+' : ''}${xMm} mm (MNI)`;
  }
  return 'Off';
}

/**
 * Finds anatomical structures intersected by (or immediately adjacent to) the
 * active axial/coronal/sagittal slicing plane, sorted by proximity.
 */
export function findStructuresNearSlice(
  axis: SliceAxis,
  offset: number,
  structures: AtlasStructure[],
  toleranceSceneUnits = 0.095,
  limit = 10,
): AtlasStructure[] {
  if (axis === 'none') return [];
  const scenePos = sliceOffsetToScene(axis, offset);
  const axisIdx = axis === 'sagittal' ? 0 : axis === 'axial' ? 1 : 2;

  return structures
    .map((s) => ({
      structure: s,
      dist: Math.abs(s.cameraFocus.target[axisIdx] - scenePos),
    }))
    .filter((entry) => entry.dist <= toleranceSceneUnits)
    .sort((a, b) => a.dist - b.dist)
    .slice(0, limit)
    .map((entry) => entry.structure);
}
