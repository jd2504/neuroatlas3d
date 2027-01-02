import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import * as THREE from 'three';
import { mniMmToScene } from './gifti';

/** Loads the outputs of derive_atlas_geometry.py (see that file for sources and method). */
const DERIVED_DIR = path.resolve(process.cwd(), 'assets-pipeline/sources/derived');

export type GeometryKind = 'atlas' | 'template' | 'schematic';
export interface GeometryProvenance {
  kind: GeometryKind;
  note: string;
}

type Vec3 = [number, number, number];

interface DerivedMesh extends GeometryProvenance {
  positions: string;
  indices: string;
}

export function readGz<T>(file: string): T {
  return JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(DERIVED_DIR, file))).toString('utf8')) as T;
}

/** Copies out of Node's shared buffer pool, whose offsets are not aligned for 16-bit views. */
export function decode(b64: string): ArrayBuffer {
  return new Uint8Array(Buffer.from(b64, 'base64')).buffer;
}

export function loadDerivedMeshes(): Map<string, { geometry: THREE.BufferGeometry } & GeometryProvenance> {
  const out = new Map<string, { geometry: THREE.BufferGeometry } & GeometryProvenance>();
  for (const [name, m] of Object.entries(readGz<Record<string, DerivedMesh>>('meshes.json.gz'))) {
    const mm = new Int16Array(decode(m.positions));
    const pos = new Float32Array(mm.length);
    for (let i = 0; i < mm.length; i += 3) {
      pos.set(mniMmToScene(mm[i] / 100, mm[i + 1] / 100, mm[i + 2] / 100), i);
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geometry.setIndex(new THREE.BufferAttribute(new Uint16Array(decode(m.indices)), 1));
    geometry.computeVertexNormals();
    out.set(name, { geometry, kind: m.kind, note: m.note });
  }
  return out;
}

interface Fields {
  originMm: Vec3;
  stepMm: number;
  scale: number;
  dims: Vec3;
  tissue: string;
  white: string;
}

export type FieldName = 'tissue' | 'white';

/** Signed distance in mm (positive outside) to brain tissue or to white matter, MNI152 space. */
export function loadDistanceFields(): (field: FieldName, p: Vec3) => number {
  const f = readGz<Fields>('fields.json.gz');
  const data = { tissue: new Int8Array(decode(f.tissue)), white: new Int8Array(decode(f.white)) };
  const [nx, ny, nz] = f.dims;
  const at = (d: Int8Array, i: number, j: number, k: number) => {
    const c = (v: number, n: number) => Math.min(n - 1, Math.max(0, v));
    return d[(c(i, nx) * ny + c(j, ny)) * nz + c(k, nz)] / f.scale;
  };
  return (field, p) => {
    const g = p.map((v, k) => (v - f.originMm[k]) / f.stepMm);
    const b = g.map(Math.floor);
    const t = g.map((v, k) => v - b[k]);
    let sum = 0;
    for (let c = 0; c < 8; c++) {
      const o = [c & 1, (c >> 1) & 1, (c >> 2) & 1];
      const w = o.reduce((acc, bit, k) => acc * (bit ? t[k] : 1 - t[k]), 1);
      if (w > 0) sum += w * at(data[field], b[0] + o[0], b[1] + o[1], b[2] + o[2]);
    }
    return sum;
  };
}

/**
 * Nudges a hand-placed centre line until it obeys the anatomy it must respect: vessels and nerves
 * run outside brain tissue, tracts run inside white matter. The result is still schematic.
 */
export function fitCentreLine(
  distance: (field: FieldName, p: Vec3) => number,
  waypoints: Vec3[],
  rule: { field: FieldName; side: 'outside' | 'inside'; clearanceMm: number; pinStart?: boolean; pinEnd?: boolean },
  samples = 28,
): Vec3[] {
  const curve = new THREE.CatmullRomCurve3(waypoints.map((w) => new THREE.Vector3(...w)));
  let pts = curve.getSpacedPoints(samples - 1).map((v): Vec3 => [v.x, v.y, v.z]);
  const sign = rule.side === 'outside' ? 1 : -1;
  const pinned = (i: number) => (i === 0 && rule.pinStart) || (i === pts.length - 1 && rule.pinEnd);

  for (let step = 0; step < 160; step++) {
    pts = pts.map((p, i) => {
      if (pinned(i)) return p;
      if (sign * distance(rule.field, p) >= rule.clearanceMm) return p;
      const grad = [0, 1, 2].map((k) => {
        const hi: Vec3 = [...p];
        const lo: Vec3 = [...p];
        hi[k] += 1.5;
        lo[k] -= 1.5;
        return sign * (distance(rule.field, hi) - distance(rule.field, lo));
      });
      const len = Math.hypot(...grad);
      if (len < 1e-4) return p;
      return p.map((v, k) => v + (grad[k] / len) * 0.4) as Vec3;
    });
    // Smoothing fades out so the last steps settle on the constraint
    const w = step < 130 ? 0.25 : 0.06;
    pts = pts.map((p, i) =>
      i === 0 || i === pts.length - 1
        ? p
        : (p.map((v, k) => v * (1 - w) + ((pts[i - 1][k] + pts[i + 1][k]) / 2) * w) as Vec3),
    );
  }
  return pts;
}
