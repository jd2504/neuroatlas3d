import * as THREE from 'three';
import { MeshoptSimplifier } from 'meshoptimizer';
import { decode, readGz } from './derived';
import { mni305ToMni152, mniMmToScene } from './gifti';

/** Cortical surfaces with 40,962 vertices per hemisphere, built by derive_fine_cortex.py. */
interface FineCortexFile {
  stepMm: number;
  coarseVertices: number;
  faces: string;
  parents: string;
  pial_left: string;
  pial_right: string;
  white_left: string;
  white_right: string;
}

export type ShellName = 'pial_left' | 'pial_right' | 'white_left' | 'white_right';

export interface FineCortex {
  /** Triangles shared by all four shells. */
  faces: Uint32Array;
  /** The two fsaverage5 vertices each fine vertex lies between; coarse vertices are their own. */
  parents: Uint32Array;
  coarseVertices: number;
  /** Scene-space positions of each shell. */
  shells: Record<ShellName, Float32Array>;
}

export function loadFineCortex(): FineCortex {
  const f = readGz<FineCortexFile>('cortex_41k.json.gz');
  const shell = (name: ShellName) => {
    const q = new Int16Array(decode(f[name]));
    const out = new Float32Array(q.length);
    for (let i = 0; i < q.length; i += 3) {
      const mm = mni305ToMni152(q[i] * f.stepMm, q[i + 1] * f.stepMm, q[i + 2] * f.stepMm);
      out.set(mniMmToScene(...mm), i);
    }
    return out;
  };
  const added = new Uint16Array(decode(f.parents));
  const parents = new Uint32Array(f.coarseVertices * 2 + added.length);
  for (let v = 0; v < f.coarseVertices; v++) parents.fill(v, v * 2, v * 2 + 2);
  parents.set(added, f.coarseVertices * 2);
  return {
    faces: new Uint32Array(new Uint16Array(decode(f.faces))),
    parents,
    coarseVertices: f.coarseVertices,
    shells: {
      pial_left: shell('pial_left'),
      pial_right: shell('pial_right'),
      white_left: shell('white_left'),
      white_right: shell('white_right'),
    },
  };
}

/** Carries a per-vertex value from fsaverage5 to the finer surface. */
export function upsample(values: ArrayLike<number>, parents: Uint32Array): Float32Array {
  const out = new Float32Array(parents.length / 2);
  for (let v = 0; v < out.length; v++) out[v] = (values[parents[v * 2]] + values[parents[v * 2 + 1]]) / 2;
  return out;
}

/** One pass of neighbour averaging, half weight on the vertex itself. */
function smoothOnce(values: Float32Array, faces: Uint32Array, degree: Float32Array): Float32Array {
  const sum = new Float32Array(values.length);
  for (let i = 0; i < faces.length; i += 3) {
    const [a, b, c] = [faces[i], faces[i + 1], faces[i + 2]];
    sum[a] += values[b] + values[c];
    sum[b] += values[c] + values[a];
    sum[c] += values[a] + values[b];
  }
  return values.map((v, i) => v * 0.5 + (sum[i] / degree[i]) * 0.5);
}

/** How strongly each region claims each vertex. Region borders run where two claims are equal. */
export function regionFields(
  labels: ArrayLike<number>,
  parents: Uint32Array,
  faces: Uint32Array,
  passes: number,
): Map<number, Float32Array> {
  const degree = new Float32Array(parents.length / 2);
  for (const v of faces) degree[v] += 2;
  const fields = new Map<number, Float32Array>();
  for (const label of new Set(Array.from(labels))) {
    let field = upsample(Array.from(labels, (l) => (l === label ? 1 : 0)), parents);
    for (let p = 0; p < passes; p++) field = smoothOnce(field, faces, degree);
    fields.set(label, field);
  }
  return fields;
}

type Corner = [number, number, number]; // barycentric weights in the source triangle

/** The part of a triangle where `claim` is at least zero; claims are given at its three corners. */
function clip(polygon: Corner[], claim: Corner): Corner[] {
  const at = (p: Corner) => p[0] * claim[0] + p[1] * claim[1] + p[2] * claim[2];
  const out: Corner[] = [];
  for (let i = 0; i < polygon.length; i++) {
    const p = polygon[i];
    const q = polygon[(i + 1) % polygon.length];
    const [dp, dq] = [at(p), at(q)];
    if (dp >= 0) out.push(p);
    if (dp >= 0 !== dq >= 0) {
      const t = dp / (dp - dq);
      out.push([0, 1, 2].map((k) => p[k] + (q[k] - p[k]) * t) as Corner);
    }
  }
  return out;
}

/**
 * Cuts a closed surface into one mesh per region. Triangles on a border are split along it, so
 * borders are smooth lines rather than a sawtooth of whole triangles, and regions meet exactly.
 */
export function splitIntoRegions(
  attributes: { position: Float32Array; normal: Float32Array; shade: Float32Array },
  faces: Uint32Array,
  fields: Map<number, Float32Array>,
): Map<number, THREE.BufferGeometry> {
  const labels = [...fields.keys()];
  const columns = [...fields.values()];
  const builders = new Map<number, { ids: Map<string, number>; pos: number[]; nor: number[]; col: number[]; idx: number[] }>();

  const emit = (label: number, tri: [number, number, number], corners: Corner[]) => {
    let b = builders.get(label);
    if (!b) builders.set(label, (b = { ids: new Map(), pos: [], nor: [], col: [], idx: [] }));
    const ids = corners.map((w) => {
      // Corners and points on a shared edge get the same key from both neighbouring triangles
      const key = tri
        .map((v, k) => [v, Math.round(w[k] * 1e5)])
        .filter(([, q]) => q > 0)
        .sort((x, y) => x[0] - y[0])
        .map(([v, q]) => `${v}:${q}`)
        .join('|');
      let id = b.ids.get(key);
      if (id === undefined) {
        id = b.ids.size;
        b.ids.set(key, id);
        const mix = (src: Float32Array, k: number) =>
          src[tri[0] * 3 + k] * w[0] + src[tri[1] * 3 + k] * w[1] + src[tri[2] * 3 + k] * w[2];
        b.pos.push(mix(attributes.position, 0), mix(attributes.position, 1), mix(attributes.position, 2));
        const n = new THREE.Vector3(mix(attributes.normal, 0), mix(attributes.normal, 1), mix(attributes.normal, 2)).normalize();
        b.nor.push(n.x, n.y, n.z);
        const shade = tri.reduce((sum, v, k) => sum + attributes.shade[v] * w[k], 0);
        b.col.push(shade, shade, shade);
      }
      return id;
    });
    for (let i = 1; i + 1 < ids.length; i++) {
      if (ids[0] !== ids[i] && ids[i] !== ids[i + 1] && ids[0] !== ids[i + 1]) b.idx.push(ids[0], ids[i], ids[i + 1]);
    }
  };

  const whole: Corner[] = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
  for (let i = 0; i < faces.length; i += 3) {
    const tri: [number, number, number] = [faces[i], faces[i + 1], faces[i + 2]];
    const claims: { label: number; at: Corner }[] = [];
    columns.forEach((f, k) => {
      const at: Corner = [f[tri[0]], f[tri[1]], f[tri[2]]];
      if (at[0] > 0 || at[1] > 0 || at[2] > 0) claims.push({ label: labels[k], at });
    });
    for (const mine of claims) {
      let polygon = whole;
      for (const other of claims) {
        if (other === mine || polygon.length < 3) continue;
        polygon = clip(polygon, mine.at.map((v, k) => v - other.at[k]) as Corner);
      }
      if (polygon.length >= 3) emit(mine.label, tri, polygon);
    }
  }

  const out = new Map<number, THREE.BufferGeometry>();
  for (const [label, b] of builders) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(b.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(b.nor, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(b.col, 3));
    g.setIndex(b.idx);
    out.set(label, g);
  }
  return out;
}

/**
 * Drops triangles wherever the surface stays within `errorMm` of the original. Open edges do not
 * move, so neighbouring regions still meet.
 */
export function thin(geometry: THREE.BufferGeometry, errorMm: number): THREE.BufferGeometry {
  const pos = geometry.attributes.position.array as Float32Array;
  const [kept] = MeshoptSimplifier.simplify(
    new Uint32Array(geometry.index!.array),
    pos,
    3,
    0,
    errorMm / 100, // scene units are 100 mm
    ['LockBorder', 'ErrorAbsolute'],
  );
  const remap = new Map<number, number>();
  const index = Array.from(kept, (v) => {
    let id = remap.get(v);
    if (id === undefined) remap.set(v, (id = remap.size));
    return id;
  });
  const out = new THREE.BufferGeometry();
  for (const [name, attribute] of Object.entries(geometry.attributes)) {
    const src = attribute.array;
    const dst = new Float32Array(remap.size * 3);
    for (const [from, to] of remap) for (let k = 0; k < 3; k++) dst[to * 3 + k] = src[from * 3 + k];
    out.setAttribute(name, new THREE.BufferAttribute(dst, 3));
  }
  out.setIndex(index);
  return out;
}
