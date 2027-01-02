import fs from 'node:fs';
import path from 'node:path';
import { NodeIO } from '@gltf-transform/core';
import { EXTMeshoptCompression, KHRMeshQuantization } from '@gltf-transform/extensions';
import { MeshoptDecoder } from 'meshoptimizer';
import type { CameraFocusPreset, PackId } from '../src/types/anatomy';

export interface CheckMesh {
  name: string;
  pack: PackId;
  /** World-space triangles, 9 numbers each */
  tris: Float64Array;
  center: [number, number, number];
  radius: number;
}

const PACK_IDS: PackId[] = [
  'cortex',
  'midbrain_brainstem',
  'deep_nuclei',
  'white_matter',
  'vasculature',
];

/** Decodes the shipped GLB files into plain world-space triangles. */
export async function loadPackMeshes(modelDir: string): Promise<CheckMesh[]> {
  await MeshoptDecoder.ready;
  const io = new NodeIO()
    .registerExtensions([EXTMeshoptCompression, KHRMeshQuantization])
    .registerDependencies({ 'meshopt.decoder': MeshoptDecoder });
  const out: CheckMesh[] = [];

  for (const pack of PACK_IDS) {
    const doc = await io.readBinary(
      new Uint8Array(fs.readFileSync(path.join(modelDir, `${pack}.glb`))),
    );
    for (const node of doc.getRoot().listNodes()) {
      const prim = node.getMesh()?.listPrimitives()[0];
      const pos = prim?.getAttribute('POSITION');
      if (!prim || !pos) continue;
      const m = node.getWorldMatrix();
      const idx = prim.getIndices();
      const count = idx ? idx.getCount() : pos.getCount();
      const tris = new Float64Array(count * 3);
      const min = [Infinity, Infinity, Infinity];
      const max = [-Infinity, -Infinity, -Infinity];
      const v = [0, 0, 0];
      for (let i = 0; i < count; i++) {
        pos.getElement(idx ? idx.getScalar(i) : i, v);
        for (let k = 0; k < 3; k++) {
          const w = m[k] * v[0] + m[4 + k] * v[1] + m[8 + k] * v[2] + m[12 + k];
          tris[i * 3 + k] = w;
          min[k] = Math.min(min[k], w);
          max[k] = Math.max(max[k], w);
        }
      }
      const center = min.map((lo, k) => (lo + max[k]) / 2) as [number, number, number];
      let radius = 0;
      for (let i = 0; i < tris.length; i += 3) {
        radius = Math.max(
          radius,
          Math.hypot(tris[i] - center[0], tris[i + 1] - center[1], tris[i + 2] - center[2]),
        );
      }
      out.push({ name: node.getName(), pack, tris, center, radius });
    }
  }
  return out;
}

/** Positive when faces point outward; negative when a closed mesh is inside-out. */
export function signedVolume(mesh: CheckMesh): number {
  const t = mesh.tris;
  let sum = 0;
  for (let i = 0; i < t.length; i += 9) {
    sum +=
      t[i] * (t[i + 4] * t[i + 8] - t[i + 5] * t[i + 7]) +
      t[i + 1] * (t[i + 5] * t[i + 6] - t[i + 3] * t[i + 8]) +
      t[i + 2] * (t[i + 3] * t[i + 7] - t[i + 4] * t[i + 6]);
  }
  return sum / 6;
}

/** True when the mesh blocks the segment from `o` along unit `d` before distance `maxDist`. */
function blocks(mesh: CheckMesh, o: number[], d: number[], maxDist: number): boolean {
  const lx = mesh.center[0] - o[0];
  const ly = mesh.center[1] - o[1];
  const lz = mesh.center[2] - o[2];
  const along = lx * d[0] + ly * d[1] + lz * d[2];
  if (lx * lx + ly * ly + lz * lz - along * along > mesh.radius * mesh.radius) return false;
  if (along - mesh.radius > maxDist) return false;

  const t = mesh.tris;
  for (let i = 0; i < t.length; i += 9) {
    const ax = t[i + 3] - t[i];
    const ay = t[i + 4] - t[i + 1];
    const az = t[i + 5] - t[i + 2];
    const bx = t[i + 6] - t[i];
    const by = t[i + 7] - t[i + 1];
    const bz = t[i + 8] - t[i + 2];
    const px = d[1] * bz - d[2] * by;
    const py = d[2] * bx - d[0] * bz;
    const pz = d[0] * by - d[1] * bx;
    const det = ax * px + ay * py + az * pz;
    if (Math.abs(det) < 1e-14) continue;
    const sx = o[0] - t[i];
    const sy = o[1] - t[i + 1];
    const sz = o[2] - t[i + 2];
    const u = (sx * px + sy * py + sz * pz) / det;
    if (u < 0 || u > 1) continue;
    const qx = sy * az - sz * ay;
    const qy = sz * ax - sx * az;
    const qz = sx * ay - sy * ax;
    const w = (d[0] * qx + d[1] * qy + d[2] * qz) / det;
    if (w < 0 || u + w > 1) continue;
    const dist = (bx * qx + by * qy + bz * qz) / det;
    if (dist > 0.08 && dist < maxDist) return true;
  }
  return false;
}

/** Share of a structure's near surface that is not blocked by `others`, from 0 to 1. */
export function visibleFraction(
  target: CheckMesh,
  others: CheckMesh[],
  camera: [number, number, number],
  samples = 80,
): number {
  const triCount = target.tris.length / 9;
  const step = Math.max(1, Math.floor(triCount / samples));
  let near = 0;
  let clear = 0;
  for (let i = 0; i < triCount; i += step) {
    const t = target.tris.subarray(i * 9, i * 9 + 9);
    const d = [0, 1, 2].map((k) => (t[k] + t[3 + k] + t[6 + k]) / 3 - camera[k]);
    const dist = Math.hypot(d[0], d[1], d[2]);
    for (let k = 0; k < 3; k++) d[k] /= dist;
    if (blocks(target, camera, d, dist - 0.002)) continue; // far side of the target itself
    near += 1;
    if (!others.some((m) => blocks(m, camera, d, dist - 0.002))) clear += 1;
  }
  return near > 0 ? clear / near : 0;
}

/** Below this share, a quiz target counts as hidden and its surroundings are ghosted. */
export const MIN_VISIBLE_FRACTION = 0.4;

/** Everything that can be drawn solid around a quiz target (cortex is ghosted for deep targets). */
export function quizSurroundings(target: CheckMesh, all: CheckMesh[]): CheckMesh[] {
  return all.filter((m) => m !== target && (target.pack === 'cortex' || m.pack !== 'cortex'));
}

/**
 * Targets whose surroundings are ghosted in a quiz. Left and right twins are treated alike, so a
 * borderline view angle on one side cannot make the two sides behave differently.
 */
export function findOccludedTargets(
  meshes: CheckMesh[],
  focus: Record<string, CameraFocusPreset>,
): string[] {
  const names = new Set(meshes.map((m) => m.name));
  const occluded = new Set<string>();
  for (const m of meshes) {
    const visible = visibleFraction(m, quizSurroundings(m, meshes), focus[m.name].position);
    if (visible >= MIN_VISIBLE_FRACTION) continue;
    occluded.add(m.name);
    const twin = m.name.replace(/^[LR]_/, (side) => (side === 'L_' ? 'R_' : 'L_'));
    if (names.has(twin)) occluded.add(twin);
  }
  return [...occluded].sort();
}
