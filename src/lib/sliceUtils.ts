import bounds from '../data/generatedBounds.json';
import type { AtlasStructure, SliceAxis } from '../types/anatomy';

/**
 * Converts a scene sliceOffset into MNI152 millimeters.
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
  if (axis === 'none') return 'Off';
  const [label, mm] =
    axis === 'axial'
      ? ['Z', Math.round(offset * 100 + 10)]
      : axis === 'coronal'
        ? ['Y', Math.round(offset * 100 - 18)]
        : ['X', Math.round(offset * 100)];
  return `${label} = ${mm >= 0 ? '+' : ''}${mm} mm (MNI152)`;
}

/** Scene-space extent of each shipped mesh: [minX, minY, minZ, maxX, maxY, maxZ, mean cross-section]. */
const BOUNDS = bounds as Record<string, number[]>;

/**
 * Draw order for cut faces: thick structures first, so nuclei and long thin tracts are painted on
 * top of whatever they run through (the corticospinal tract inside the pons, for example).
 */
export const CAP_ORDER: Record<string, number> = Object.fromEntries(
  Object.entries(BOUNDS)
    .sort(([, a], [, b]) => b[6] - a[6])
    .map(([node], i) => [node, i]),
);

const CAP_ROTATION: Record<Exclude<SliceAxis, 'none'>, [number, number, number]> = {
  sagittal: [0, Math.PI / 2, 0],
  axial: [-Math.PI / 2, 0, 0],
  coronal: [0, 0, 0],
};

/** Places a unit square over just the part of the slice plane that one structure can fill. */
export function getCapPose(meshNode: string, axis: SliceAxis, offset: number) {
  const b = BOUNDS[meshNode];
  if (axis === 'none' || !b) return null;
  const size = [0, 1, 2].map((k) => b[k + 3] - b[k] + 0.01);
  const position = [0, 1, 2].map((k) => (b[k] + b[k + 3]) / 2) as [number, number, number];
  position[axis === 'sagittal' ? 0 : axis === 'axial' ? 1 : 2] = sliceOffsetToScene(axis, offset);
  const scale: [number, number, number] =
    axis === 'sagittal' ? [size[2], size[1], 1] : axis === 'axial' ? [size[0], size[2], 1] : [size[0], size[1], 1];
  return { position, rotation: CAP_ROTATION[axis], scale };
}

export function isCutByPlane(meshNode: string, axis: SliceAxis, offset: number): boolean {
  const b = BOUNDS[meshNode];
  if (axis === 'none' || !b) return false;
  const k = axis === 'sagittal' ? 0 : axis === 'axial' ? 1 : 2;
  const p = sliceOffsetToScene(axis, offset);
  return p >= b[k] && p <= b[k + 3];
}

/**
 * Every structure the plane cuts, nearest centre first. Structures drawn as a separate left and
 * right shape under one name can also match in the gap between the two on a sagittal plane.
 */
export function findStructuresNearSlice(
  axis: SliceAxis,
  offset: number,
  structures: AtlasStructure[],
): AtlasStructure[] {
  if (axis === 'none') return [];
  const k = axis === 'sagittal' ? 0 : axis === 'axial' ? 1 : 2;
  const p = sliceOffsetToScene(axis, offset);
  const off = (s: AtlasStructure) => {
    const b = BOUNDS[s.meshNode];
    return Math.abs((b[k] + b[k + 3]) / 2 - p);
  };
  return structures
    .filter((s) => isCutByPlane(s.meshNode, axis, offset))
    .sort((a, b) => off(a) - off(b));
}
