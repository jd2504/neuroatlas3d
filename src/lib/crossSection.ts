import * as THREE from 'three';
import type { SliceAxis } from '../types/anatomy';
import { sliceOffsetToScene } from './sliceUtils';

/** Line segments [u1, v1, u2, v2, ...] where a slice plane cuts a surface, in the plane's two axes. */
export type Outline = Float32Array;

/** Scene axes: the one the slice moves along, then the two it spans. */
const AXES: Record<Exclude<SliceAxis, 'none'>, [number, number, number]> = {
  sagittal: [0, 1, 2],
  axial: [1, 2, 0],
  coronal: [2, 0, 1],
};

/** Plain scene coordinates of a geometry, whatever its storage format. Cached: shells never change. */
const coordinateCache = new WeakMap<THREE.BufferGeometry, Float32Array>();
function coordinates(geometry: THREE.BufferGeometry): Float32Array {
  let out = coordinateCache.get(geometry);
  if (!out) {
    const pos = geometry.attributes.position;
    out = new Float32Array(pos.count * 3);
    const v = new THREE.Vector3();
    for (let i = 0; i < pos.count; i++) v.fromBufferAttribute(pos, i).toArray(out, i * 3);
    coordinateCache.set(geometry, out);
  }
  return out;
}

/** Cuts a closed, indexed surface with a slice plane. */
export function crossSection(
  geometry: THREE.BufferGeometry,
  axis: SliceAxis,
  offset: number,
): Outline {
  if (axis === 'none') return new Float32Array();
  const plane = sliceOffsetToScene(axis, offset);
  const [k, ku, kv] = AXES[axis];
  const xyz = coordinates(geometry);
  const index = geometry.index!.array;
  const out: number[] = [];

  // Both triangles on an edge must compute exactly the same point, so always go from the lower index
  const cross = (a: number, b: number) => {
    const [p, q] = a < b ? [a * 3, b * 3] : [b * 3, a * 3];
    const t = (plane - xyz[p + k]) / (xyz[q + k] - xyz[p + k]);
    out.push(
      xyz[p + ku] + (xyz[q + ku] - xyz[p + ku]) * t,
      xyz[p + kv] + (xyz[q + kv] - xyz[p + kv]) * t,
    );
  };
  for (let i = 0; i < index.length; i += 3) {
    const a = index[i];
    const b = index[i + 1];
    const c = index[i + 2];
    const sa = xyz[a * 3 + k] >= plane;
    const sb = xyz[b * 3 + k] >= plane;
    const sc = xyz[c * 3 + k] >= plane;
    if (sa === sb && sb === sc) continue;
    if (sa !== sb) cross(a, b);
    if (sb !== sc) cross(b, c);
    if (sc !== sa) cross(c, a);
  }
  return new Float32Array(out);
}

/**
 * Fills `target` with one triangle per segment, all sharing one corner. A point lies inside the
 * outline when an odd number of them cover it, which the stencil buffer counts for free.
 */
export function outlineFan(
  target: THREE.BufferGeometry,
  outline: Outline,
  axis: SliceAxis,
  offset: number,
): void {
  if (axis === 'none') return;
  const plane = sliceOffsetToScene(axis, offset);
  const [k, ku, kv] = AXES[axis];
  const pos = new Float32Array((outline.length / 4) * 9);
  for (let i = 0, o = 0; i < outline.length; i += 4) {
    for (const j of [0, i, i + 2]) {
      pos[o + k] = plane;
      pos[o + ku] = outline[j];
      pos[o + kv] = outline[j + 1];
      o += 3;
    }
  }
  // A new attribute object each time: the number of segments changes with every slice position
  target.dispose();
  target.setAttribute('position', new THREE.BufferAttribute(pos, 3));
}

export function isInsideOutline(outline: Outline, axis: SliceAxis, point: THREE.Vector3): boolean {
  if (axis === 'none') return false;
  const u = point.getComponent(AXES[axis][1]);
  const v = point.getComponent(AXES[axis][2]);
  let inside = false;
  for (let i = 0; i < outline.length; i += 4) {
    const v1 = outline[i + 1];
    const v2 = outline[i + 3];
    if (v1 > v !== v2 > v && u < outline[i] + ((outline[i + 2] - outline[i]) * (v - v1)) / (v2 - v1)) {
      inside = !inside;
    }
  }
  return inside;
}
