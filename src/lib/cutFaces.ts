import * as THREE from 'three';
import { STRUCTURE_BY_ID } from '../data/atlasCatalog';
import type {
  AnatomicalSystemId,
  AtlasStructure,
  LayerVisibilityMode,
  PrimaryLayerId,
  SliceAxis,
  StudyMode,
} from '../types/anatomy';
import { isCutByPlane } from './sliceUtils';
import { isPinnedMode, needsGhostedSurroundings } from './studyLogic';

/**
 * Stencil layout for cut faces. The low bits count surfaces crossed by one structure and are cleared
 * after each face; the high bit stays set wherever a cortical cut face was painted this frame.
 */
export const STENCIL_COUNT_MASK = 0x7f;
export const STENCIL_CORTEX_BIT = 0x80;

interface CutViewState {
  layers: Record<PrimaryLayerId, LayerVisibilityMode>;
  systems: Record<AnatomicalSystemId, boolean>;
  hemispheres: { left: boolean; right: boolean };
  isolatedId: string | null;
  hiddenStructureIds: string[];
  sliceAxis: SliceAxis;
  sliceOffset: number;
  studyOpen: boolean;
  studyMode: StudyMode;
  studyTargetId: string | null;
}

/**
 * Whether the grey and white matter cut face is drawn on one side. A hidden gyrus removes the face
 * only while the slice passes through that gyrus.
 */
export function showsCorticalCut(state: CutViewState, side: 'left' | 'right'): boolean {
  if (state.sliceAxis === 'none' || state.layers.cortical !== 'solid') return false;
  if (!state.systems.cortex_lobe || !state.hemispheres[side] || state.isolatedId) return false;
  if (
    state.studyOpen &&
    isPinnedMode(state.studyMode) &&
    state.studyTargetId !== null &&
    needsGhostedSurroundings(state.studyTargetId)
  ) {
    return false;
  }
  return !state.hiddenStructureIds.some((id) => {
    const s = STRUCTURE_BY_ID[id];
    return (
      s?.pack === 'cortex' &&
      s.hemisphere === side &&
      isCutByPlane(s.meshNode, state.sliceAxis, state.sliceOffset)
    );
  });
}

/**
 * Nuclei, ventricles and brainstem leave a gap in the white matter when they are not shown, so the
 * cut never presents them as white matter. Tracts are white matter, and the thalamic nuclei lie
 * inside the thalamus, which marks the gap for them.
 */
export function leavesGapInWhiteMatter(structure: Pick<AtlasStructure, 'pack' | 'system'>): boolean {
  return (
    (structure.pack === 'deep_nuclei' && structure.system !== 'thalamic_nuclei') ||
    (structure.pack === 'midbrain_brainstem' && structure.system !== 'cranial_nerves')
  );
}

const PROBE = new THREE.Vector3(0.5773, 0.6131, 0.5393).normalize();

/** True when a point lies inside a closed surface: the same crossing count the stencil passes use. */
export function isInsideClosedSurface(geometry: THREE.BufferGeometry, point: THREE.Vector3): boolean {
  const pos = geometry.attributes.position;
  const index = geometry.index;
  const count = index ? index.count : pos.count;
  const ray = new THREE.Ray(point, PROBE);
  const [a, b, c, hit] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  let crossings = 0;
  for (let i = 0; i < count; i += 3) {
    a.fromBufferAttribute(pos, index ? index.getX(i) : i);
    b.fromBufferAttribute(pos, index ? index.getX(i + 1) : i + 1);
    c.fromBufferAttribute(pos, index ? index.getX(i + 2) : i + 2);
    if (ray.intersectTriangle(a, b, c, true, hit)) crossings -= 1;
    else if (ray.intersectTriangle(c, b, a, true, hit)) crossings += 1;
  }
  return crossings !== 0;
}

/** The entry whose surface has the vertex closest to a point, or null when there are none. */
export function nearestSurface<T extends { geometry: THREE.BufferGeometry }>(
  entries: T[],
  point: THREE.Vector3,
): T | null {
  let best: T | null = null;
  let bestDistance = Infinity;
  const v = new THREE.Vector3();
  for (const entry of entries) {
    const pos = entry.geometry.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const d = v.fromBufferAttribute(pos, i).distanceToSquared(point);
      if (d < bestDistance) {
        bestDistance = d;
        best = entry;
      }
    }
  }
  return best;
}

/**
 * Raycasts a cut face: the quad counts as hit only inside the structure's own outline. All faces lie
 * in one plane, so `paintOrder` moves later-painted faces a hair closer and the visible one wins.
 */
export function raycastCutFace(
  quad: THREE.Mesh,
  surface: THREE.BufferGeometry,
  paintOrder: number,
  raycaster: THREE.Raycaster,
  intersects: THREE.Intersection[],
): void {
  const hits: THREE.Intersection[] = [];
  THREE.Mesh.prototype.raycast.call(quad, raycaster, hits);
  const hit = hits[0];
  if (!hit || !isInsideClosedSurface(surface, hit.point)) return;
  hit.distance -= paintOrder * 1e-6;
  intersects.push(hit);
}
