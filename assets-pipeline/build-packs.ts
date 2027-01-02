import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { Document, NodeIO } from '@gltf-transform/core';
import { EXTMeshoptCompression, KHRMeshQuantization } from '@gltf-transform/extensions';
import { meshopt } from '@gltf-transform/functions';
import { MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer';
import {
  DESIKAN_KILLIANY_35,
  ENIGMA_SCTX_LEFT_MAP,
  ENIGMA_SCTX_RIGHT_MAP,
  loadGiftiShape,
  loadGiftiSurface,
  mni305ToMni152,
  mniMmToScene,
} from './gifti';
import {
  type FieldName,
  type GeometryProvenance,
  fitCentreLine,
  loadDerivedMeshes,
  loadDistanceFields,
} from './derived';
import {
  type ShellName,
  loadFineCortex,
  regionFields,
  splitIntoRegions,
  thin,
  upsample,
} from './fine-cortex';
import { findOccludedTargets, loadPackMeshes } from './mesh-checks';
import type {
  AtlasManifest,
  CameraFocusPreset,
  PackId,
  PackManifestEntry,
  PrimaryLayerId,
} from '../src/types/anatomy';

const SOURCES_DIR = path.resolve(process.cwd(), 'assets-pipeline/sources');
const OUT_DIR = path.resolve(process.cwd(), 'public/models');
const FOCUS_OUT = path.resolve(process.cwd(), 'src/data/generatedCameraFocus.json');
const VERSION_OUT = path.resolve(process.cwd(), 'src/data/generatedModelVersion.json');
const SOURCE_OUT = path.resolve(process.cwd(), 'src/data/generatedGeometrySource.json');
const BOUNDS_OUT = path.resolve(process.cwd(), 'src/data/generatedBounds.json');
const OCCLUDED_OUT = path.resolve(process.cwd(), 'src/data/generatedOccludedTargets.json');

// ============================================================================
// ATLAS-DERIVED MESHES & ANATOMICAL PLACEMENT RULES
// ============================================================================

const derived = loadDerivedMeshes();
const distance = loadDistanceFields();
const provenance: Record<string, GeometryProvenance> = {};

type Vec3 = [number, number, number];

/** Meshes from published atlases or the MNI152 template, by node name. */
function takeDerived(names: string[]): Record<string, THREE.BufferGeometry> {
  return Object.fromEntries(
    names.map((name) => {
      const m = derived.get(name);
      if (!m) throw new Error(`No derived mesh for ${name}`);
      provenance[name] = { kind: m.kind, note: m.note };
      return [name, m.geometry];
    }),
  );
}

const fit = (field: FieldName, side: 'outside' | 'inside', clearanceMm: number) =>
  (points: Vec3[], pins: { pinStart?: boolean; pinEnd?: boolean } = {}) =>
    fitCentreLine(distance, points, { field, side, clearanceMm, ...pins });

/** Artery, sinus or nerve running in the subarachnoid space: kept out of brain tissue. */
const inCistern = (radiusMm: number) => fit('tissue', 'outside', radiusMm);
/** Fibre tract: kept inside white matter. */
const inWhiteMatter = fit('white', 'inside', 1.2);

/** Left and right copies of a midline-symmetric waypoint list; the left copy comes first. */
const mirrored = (points: Vec3[]): [Vec3[], Vec3[]] => [
  points.map(([x, y, z]) => [-x, y, z]),
  points,
];

// ============================================================================
// GEOMETRY UTILITIES (approx. MNI mm -> Three.js Y-up scene + Vertex AO Baking)
// ============================================================================

function ensureVertexColorAO(geo: THREE.BufferGeometry, aoFn?: (x: number, y: number, z: number) => number): THREE.BufferGeometry {
  const pos = geo.attributes.position as THREE.BufferAttribute;
  if (!geo.attributes.color) {
    const colors = new Float32Array(pos.count * 3);
    for (let i = 0; i < pos.count; i++) {
      const shade = aoFn ? aoFn(pos.getX(i), pos.getY(i), pos.getZ(i)) : 0.96;
      colors[i * 3] = shade;
      colors[i * 3 + 1] = shade;
      colors[i * 3 + 2] = shade;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  }
  return geo;
}

function mergeClean(geos: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const prepared = geos.map((g) => {
    const clean = g.index ? g.toNonIndexed() : g.clone();
    ensureVertexColorAO(clean);
    for (const key of Object.keys(clean.attributes)) {
      if (key !== 'position' && key !== 'normal' && key !== 'color') {
        clean.deleteAttribute(key);
      }
    }
    if (!clean.attributes.normal) clean.computeVertexNormals();
    return clean;
  });
  const merged = mergeGeometries(prepared, false);
  if (!merged) throw new Error('Failed to merge geometries');
  return merged;
}

/**
 * Builds a smooth ellipsoid in approximate MNI millimeter space (X=R, Y=A, Z=S) and maps to scene coordinates.
 */
function createMniEllipsoid(opts: {
  centerMm: [number, number, number];
  radiusMm: [number, number, number];
  rotation?: [number, number, number];
  detail?: number;
}): THREE.BufferGeometry {
  const geo = new THREE.SphereGeometry(1, opts.detail ?? 24, opts.detail ?? 18);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const colors = new Float32Array(pos.count * 3);
  const v = new THREE.Vector3();
  const rot = opts.rotation ? new THREE.Euler(...opts.rotation) : null;

  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    v.x *= opts.radiusMm[0];
    v.y *= opts.radiusMm[1];
    v.z *= opts.radiusMm[2];
    if (rot) v.applyEuler(rot);

    const mx = v.x + opts.centerMm[0];
    const my = v.y + opts.centerMm[1];
    const mz = v.z + opts.centerMm[2];

    const [sx, sy, sz] = mniMmToScene(mx, my, mz);
    const ao = 0.96;

    pos.setXYZ(i, sx, sy, sz);
    colors[i * 3] = ao;
    colors[i * 3 + 1] = ao;
    colors[i * 3 + 2] = ao;
  }

  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds a closed watertight tube along approximate MNI millimeter control points (X=R, Y=A, Z=S).
 */
function createMniTube(
  pointsMm: [number, number, number][],
  radiusMmFn: (t: number) => number,
  tubularSegments = 28,
  radialSegments = 12,
): THREE.BufferGeometry {
  const scenePts = pointsMm.map(([x, y, z]) => new THREE.Vector3(...mniMmToScene(x, y, z)));
  const curve = new THREE.CatmullRomCurve3(scenePts);
  const frames = curve.computeFrenetFrames(tubularSegments, false);
  const positions: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i <= tubularSegments; i++) {
    const t = i / tubularSegments;
    const center = curve.getPointAt(t);
    const N = frames.normals[i];
    const B = frames.binormals[i];
    const r = Math.max(0.0035, radiusMmFn(t) / 100);

    for (let j = 0; j < radialSegments; j++) {
      const theta = (j / radialSegments) * Math.PI * 2;
      const cos = Math.cos(theta);
      const sin = Math.sin(theta);
      positions.push(
        center.x + r * (cos * N.x + sin * B.x),
        center.y + r * (cos * N.y + sin * B.y),
        center.z + r * (cos * N.z + sin * B.z),
      );
    }
  }

  for (let i = 0; i < tubularSegments; i++) {
    for (let j = 0; j < radialSegments; j++) {
      const jNext = (j + 1) % radialSegments;
      const a = i * radialSegments + j;
      const b = (i + 1) * radialSegments + j;
      const c = (i + 1) * radialSegments + jNext;
      const d = i * radialSegments + jNext;
      indices.push(a, d, b, b, d, c); // counter-clockwise seen from outside
    }
  }

  const startCenterIdx = positions.length / 3;
  const pStart = curve.getPointAt(0);
  const tStart = curve.getTangentAt(0);
  const rStart = Math.max(0.0035, radiusMmFn(0) / 100);
  positions.push(
    pStart.x - tStart.x * rStart * 0.45,
    pStart.y - tStart.y * rStart * 0.45,
    pStart.z - tStart.z * rStart * 0.45,
  );

  const endCenterIdx = positions.length / 3;
  const pEnd = curve.getPointAt(1);
  const tEnd = curve.getTangentAt(1);
  const rEnd = Math.max(0.0035, radiusMmFn(1) / 100);
  positions.push(
    pEnd.x + tEnd.x * rEnd * 0.45,
    pEnd.y + tEnd.y * rEnd * 0.45,
    pEnd.z + tEnd.z * rEnd * 0.45,
  );

  for (let j = 0; j < radialSegments; j++) {
    const jNext = (j + 1) % radialSegments;
    indices.push(startCenterIdx, jNext, j);
    const lastRing = tubularSegments * radialSegments;
    indices.push(endCenterIdx, lastRing + j, lastRing + jNext);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  ensureVertexColorAO(geo, () => 0.96);
  geo.computeVertexNormals();
  return geo;
}

/** Sulcal depth as baked crevice shading: 0.54 deep in a sulcus, 1.0 on a gyral crown. */
function sulcalShade(sulc: Float32Array): Float32Array {
  const mean = sulc.reduce((a, b) => a + b, 0) / sulc.length;
  const std = Math.sqrt(sulc.reduce((a, b) => a + (b - mean) ** 2, 0) / sulc.length) || 1;
  // Positive FreeSurfer sulc = inward sulcal valley
  return sulc.map((v) => Math.min(1.0, Math.max(0.54, 0.86 - ((v - mean) / std) * 0.17)));
}

/**
 * Extracts labeled sub-meshes from a real GIFTI surface while computing continuous
 * normals across the full template surface first (so gyral boundaries stay seamless).
 */
function extractGiftiParcels(opts: {
  positionsMni305: Float32Array;
  indices: Int32Array;
  labels: number[];
  sulc?: Float32Array;
  labelToMeshNode: (label: number) => string | null;
}): Record<string, THREE.BufferGeometry> {
  const vCount = opts.positionsMni305.length / 3;
  const scenePos = new Float32Array(vCount * 3);
  for (let i = 0; i < vCount; i++) {
    const [sx, sy, sz] = mniMmToScene(
      ...mni305ToMni152(
        opts.positionsMni305[i * 3],
        opts.positionsMni305[i * 3 + 1],
        opts.positionsMni305[i * 3 + 2],
      ),
    );
    scenePos[i * 3] = sx;
    scenePos[i * 3 + 1] = sy;
    scenePos[i * 3 + 2] = sz;
  }

  // mniMmToScene is a pure rotation, so the source surface's outward winding is kept as is
  const triIndices = new Uint32Array(opts.indices);

  // Compute continuous smooth normals on the full hemisphere before splitting by parcel
  const fullGeo = new THREE.BufferGeometry();
  fullGeo.setAttribute('position', new THREE.BufferAttribute(scenePos, 3));
  fullGeo.setIndex(new THREE.BufferAttribute(triIndices, 1));
  fullGeo.computeVertexNormals();
  const fullNorm = fullGeo.attributes.normal.array as Float32Array;

  const vertexAO = opts.sulc ? sulcalShade(opts.sulc) : new Float32Array(vCount).fill(0.95);

  // Group triangles by majority vertex label
  const buckets = new Map<string, number[]>();
  for (let i = 0; i < triIndices.length; i += 3) {
    const a = triIndices[i];
    const b = triIndices[i + 1];
    const c = triIndices[i + 2];
    const la = opts.labels[a];
    const lb = opts.labels[b];
    const lc = opts.labels[c];
    const winner = la === lb || la === lc ? la : lb === lc ? lb : la;
    const nodeName = opts.labelToMeshNode(winner);
    if (!nodeName) continue;
    let list = buckets.get(nodeName);
    if (!list) {
      list = [];
      buckets.set(nodeName, list);
    }
    list.push(a, b, c);
  }

  const out: Record<string, THREE.BufferGeometry> = {};
  for (const [nodeName, triList] of buckets.entries()) {
    const remap = new Map<number, number>();
    const posArr: number[] = [];
    const normArr: number[] = [];
    const colArr: number[] = [];
    const idxArr: number[] = [];

    for (let k = 0; k < triList.length; k++) {
      const oldIdx = triList[k];
      let newIdx = remap.get(oldIdx);
      if (newIdx === undefined) {
        newIdx = remap.size;
        remap.set(oldIdx, newIdx);
        posArr.push(scenePos[oldIdx * 3], scenePos[oldIdx * 3 + 1], scenePos[oldIdx * 3 + 2]);
        normArr.push(fullNorm[oldIdx * 3], fullNorm[oldIdx * 3 + 1], fullNorm[oldIdx * 3 + 2]);
        const ao = vertexAO[oldIdx];
        colArr.push(ao, ao, ao);
      }
      idxArr.push(newIdx);
    }

    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(posArr, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(normArr, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(colArr, 3));
    g.setIndex(idxArr);
    out[nodeName] = g;
  }

  return out;
}

// ============================================================================
// PACK 1: CORTEX (68 DESIKAN-KILLIANY GYRI ON THE 41K FSAVERAGE SURFACE, WITH SULCAL AO)
// ============================================================================

const fineCortex = loadFineCortex();
/** Smoothing passes on region borders: enough to remove the sawtooth without moving any label. */
const BORDER_SMOOTHING = 4;
/** Largest shape error allowed when dropping triangles from cortical surfaces. */
const CORTEX_ERROR_MM = 0.1;

function buildCortexPack(): Record<string, THREE.BufferGeometry> {
  const aparc = fs
    .readFileSync(path.join(SOURCES_DIR, 'aparc_fsa5.csv'), 'utf8')
    .trim()
    .split(/\s+/)
    .map(Number);
  const { faces, parents, coarseVertices, shells } = fineCortex;
  const meshes: Record<string, THREE.BufferGeometry> = {};

  for (const [side, offset] of [['left', 0], ['right', 35]] as const) {
    const start = side === 'left' ? 0 : coarseVertices;
    // 1-35 per side; the medial wall and the callosum cutout are not gyri
    const labels = aparc.slice(start, start + coarseVertices).map((id) => {
      const local = id - offset;
      return local <= 0 || local === 4 || local > 35 ? 0 : local;
    });
    const sulc = upsample(loadGiftiShape(path.join(SOURCES_DIR, `sulc_${side}.gii.gz`)), parents);

    // Normals come from the whole hemisphere, so shading runs unbroken across region borders
    const whole = new THREE.BufferGeometry();
    whole.setAttribute('position', new THREE.BufferAttribute(shells[`pial_${side}`], 3));
    whole.setIndex(new THREE.BufferAttribute(faces, 1));
    whole.computeVertexNormals();

    const regions = splitIntoRegions(
      {
        position: shells[`pial_${side}`],
        normal: whole.attributes.normal.array as Float32Array,
        shade: sulcalShade(sulc),
      },
      faces,
      regionFields(labels, parents, faces, BORDER_SMOOTHING),
    );
    for (const [label, geometry] of regions) {
      if (label === 0) continue;
      const node = `${side === 'left' ? 'L' : 'R'}_ctx_${DESIKAN_KILLIANY_35[label - 1]}`;
      meshes[node] = thin(geometry, CORTEX_ERROR_MM);
    }
  }
  return meshes;
}

// ============================================================================
// PACK 2: MIDBRAIN, BRAINSTEM, CEREBELLUM & CRANIAL NERVES I-XII (31 STRUCTURES)
// ============================================================================

function buildMidbrainBrainstemPack(): Record<string, THREE.BufferGeometry> {
  /** Paired nerve root: first waypoint sits on the brainstem, the rest are kept in the cistern. */
  const nerve = (points: Vec3[], radiusMm: number, radius: (t: number) => number = () => radiusMm) =>
    mergeClean(
      mirrored(points).map((side) =>
        createMniTube(inCistern(radiusMm)(side, { pinStart: true }), radius, 24, 10),
      ),
    );

  return {
    ...takeDerived([
      'M_mb_tegmentum',
      'L_mb_peduncle',
      'R_mb_peduncle',
      'L_mb_sup_colliculus',
      'R_mb_sup_colliculus',
      'L_mb_inf_colliculus',
      'R_mb_inf_colliculus',
      'L_mb_substantia_nigra',
      'R_mb_substantia_nigra',
      'L_mb_red_nucleus',
      'R_mb_red_nucleus',
      'M_mb_pag',
      'M_bs_pons_ventral',
      'M_bs_pons_tegmentum',
      'M_bs_medulla_pyramids',
      'M_bs_medulla_dorsal',
      'L_cerebellum',
      'R_cerebellum',
      'M_cerebellum_vermis',
      'M_cn2_optic',
    ]),
    // Schematic roots. Exit levels follow the MNI152 brainstem: pons z -21 to -49, medulla below.
    M_cn1_olfactory: mergeClean(
      mirrored([[9, 14, -21], [7, 30, -27], [6, 46, -29]]).map((side) =>
        createMniTube(inCistern(1.6)(side), (t) => (t > 0.8 ? 2.4 : 1.2), 24, 10),
      ),
    ),
    M_cn3_oculomotor: nerve([[3, -15, -19], [6, -8, -21], [11, 2, -22]], 1.1),
    M_cn4_trochlear: nerve([[4, -38, -17], [15, -31, -19], [18, -20, -20], [14, -5, -22]], 0.6),
    M_cn5_trigeminal: nerve([[18, -25, -33], [20, -18, -34], [21, -12, -34], [22, -6, -34]], 1.8),
    M_cn6_abducens: nerve([[4, -22, -48], [6, -14, -44], [9, -7, -35]], 0.8),
    M_cn7_facial: nerve([[12, -33, -48], [19, -30, -46], [26, -28, -43]], 1.0),
    M_cn8_vestibulocochlear: nerve([[14, -36, -49], [21, -33, -47], [28, -30, -44]], 1.2),
    M_cn9_glossopharyngeal: nerve([[10, -39, -52], [17, -36, -52], [23, -33, -53]], 0.8),
    M_cn10_vagus: nerve([[10, -40, -55], [17, -37, -55], [23, -34, -56]], 1.0),
    M_cn11_accessory: nerve([[8, -43, -68], [13, -41, -63], [22, -36, -58]], 0.8),
    M_cn12_hypoglossal: nerve([[6, -34, -56], [11, -31, -58], [17, -28, -60]], 0.8),
  };
}

// ============================================================================
// PACK 3: REAL ENIGMA SUBCORTICAL MESHES (16) + MIDLINE DEEP NUCLEI (8) = 24
// ============================================================================

function buildDeepNucleiPack(): Record<string, THREE.BufferGeometry> {
  const sctxL = loadGiftiSurface(path.join(SOURCES_DIR, 'sctx_lh.gii'));
  const sctxR = loadGiftiSurface(path.join(SOURCES_DIR, 'sctx_rh.gii'));
  const aseg = fs
    .readFileSync(path.join(SOURCES_DIR, 'aparc_aseg_fsa5_with_sctx.csv'), 'utf8')
    .trim()
    .split(/\s+/)
    .map(Number);

  const nL = sctxL.positions.length / 3;
  const labelsL = aseg.slice(10242, 10242 + nL);
  const labelsR = aseg.slice(10242 + nL + 10242);

  const realLeft = extractGiftiParcels({
    positionsMni305: sctxL.positions,
    indices: sctxL.indices,
    labels: labelsL,
    labelToMeshNode: (id) => ENIGMA_SCTX_LEFT_MAP[id] ?? null,
  });

  const realRight = extractGiftiParcels({
    positionsMni305: sctxR.positions,
    indices: sctxR.indices,
    labels: labelsR,
    labelToMeshNode: (id) => ENIGMA_SCTX_RIGHT_MAP[id] ?? null,
  });

  const thalamic = ['av', 'va', 'vla', 'vlp', 'vpl', 'pulvinar', 'lgn', 'mgn', 'cm', 'md', 'habenula', 'mtt'];
  const midlineDeep: Record<string, THREE.BufferGeometry> = {
    ...takeDerived([
      ...['L', 'R'].flatMap((h) => thalamic.map((n) => `${h}_thal_${n}`)),
      'M_deep_hypothalamus',
      'M_deep_pituitary',
      'M_deep_subthalamic',
      'M_deep_third_ventricle',
      'M_deep_fourth_ventricle',
    ]),
    M_deep_pineal: createMniEllipsoid({ centerMm: [0, -30, 2], radiusMm: [2.6, 3.8, 2.4], detail: 16 }),
    M_deep_mammillary: mergeClean([
      createMniEllipsoid({ centerMm: [-2.6, -9, -15], radiusMm: [2.3, 2.3, 2.2], detail: 14 }),
      createMniEllipsoid({ centerMm: [2.6, -9, -15], radiusMm: [2.3, 2.3, 2.2], detail: 14 }),
    ]),
    // Fimbria on the hippocampus, crus, body under the callosum, column behind the anterior commissure, mammillary body
    M_deep_fornix: mergeClean(
      mirrored([[27, -33, -4], [20, -37, 5], [8, -33, 13], [2.4, -16, 18], [1.8, -3, 14], [1.8, 1, 3], [2.2, -4, -8], [2.6, -8.5, -14]]).map(
        (side) => createMniTube(side, (t) => (t > 0.3 && t < 0.7 ? 2.0 : 1.5), 40, 10),
      ),
    ),
  };

  const lighter = (parts: Record<string, THREE.BufferGeometry>) =>
    Object.fromEntries(Object.entries(parts).map(([k, g]) => [k, decimate(g, 0.42)]));
  return { ...lighter(realLeft), ...lighter(realRight), ...midlineDeep };
}

/** Quadric simplification that keeps the vertex normals computed on the full surface. */
function decimate(geo: THREE.BufferGeometry, ratio: number): THREE.BufferGeometry {
  const pos = geo.attributes.position.array as Float32Array;
  const source = new Uint32Array(geo.index!.array);
  const target = Math.floor((source.length * ratio) / 3) * 3;
  const [kept] = MeshoptSimplifier.simplify(source, pos, 3, target, 0.008);
  const remap = new Map<number, number>();
  const index = Array.from(kept, (v) => {
    if (!remap.has(v)) remap.set(v, remap.size);
    return remap.get(v)!;
  });
  const out = new THREE.BufferGeometry();
  for (const name of ['position', 'normal', 'color']) {
    const src = geo.attributes[name].array;
    const dst = new Float32Array(remap.size * 3);
    for (const [from, to] of remap) for (let k = 0; k < 3; k++) dst[to * 3 + k] = src[from * 3 + k];
    out.setAttribute(name, new THREE.BufferAttribute(dst, 3));
  }
  out.setIndex(index);
  return out;
}

// ============================================================================
// PACK 4: WHITE MATTER TRACTS (5 FROM THE MNI152 TEMPLATE, 11 SCHEMATIC)
// ============================================================================

function buildWhiteMatterPack(): Record<string, THREE.BufferGeometry> {
  const meshes: Record<string, THREE.BufferGeometry> = {
    ...takeDerived([
      'M_wm_cc_genu',
      'M_wm_cc_body',
      'M_wm_cc_splenium',
      'L_wm_internal_capsule',
      'R_wm_internal_capsule',
    ]),
    M_wm_anterior_commissure: createMniTube(
      [[-28, -5, -11], [-15, 1, -7], [0, 2, -4], [15, 1, -7], [28, -5, -11]],
      () => 1.9,
      28,
      10,
    ),
  };

  for (const [h, P] of [[0, 'L'], [1, 'R']] as const) {
    const tube = (points: Vec3[], radius: (t: number) => number) =>
      createMniTube(inWhiteMatter(mirrored(points)[h]), radius, 36, 10);
    // Hand area and leg area converge in the posterior limb, then crus, basis pontis and pyramid
    meshes[`${P}_wm_corticospinal`] = mergeClean([
      tube([[35, -22, 54], [27, -20, 34], [24, -18, 12], [16, -17, -10], [8, -22, -30], [4, -30, -46], [3, -37, -62]], (t) => 2.8 - t * 1.0),
      tube([[8, -30, 64], [20, -25, 42], [25, -22, 14], [17, -19, -9]], (t) => 2.3 - t * 0.6),
    ]);
    meshes[`${P}_wm_arcuate`] = tube([[45, 14, 14], [40, -6, 27], [38, -34, 27], [44, -46, 10], [50, -34, -6]], () => 2.8);
    meshes[`${P}_wm_optic_radiation`] = mergeClean([
      tube([[25, -26, -4], [35, -14, -14], [39, -32, -8], [31, -62, 0], [14, -84, 0]], () => 2.2),
      tube([[25, -26, -3], [33, -40, 8], [27, -66, 12], [14, -84, 6]], () => 2.2),
    ]);
    meshes[`${P}_wm_cingulum`] = tube([[7, 32, 2], [9, 30, 22], [10, 0, 35], [10, -36, 32], [14, -50, 10], [22, -36, -12], [24, -18, -22]], () => 2.1);
    meshes[`${P}_wm_uncinate`] = tube([[18, 34, -10], [27, 16, -9], [35, 2, -14], [35, 4, -28]], () => 2.1);
  }
  return meshes;
}

// ============================================================================
// PACK 5: CEREBRAL VASCULATURE (16 SCHEMATIC ARTERIES & VENOUS SINUSES)
// ============================================================================

function buildVasculaturePack(): Record<string, THREE.BufferGeometry> {
  const vessel = (points: Vec3[], mm: number, radius: (t: number) => number = () => mm, segments = 32) =>
    createMniTube(inCistern(mm * 0.8)(points), radius, segments, 10);

  // Shared junctions, so neighbouring vessels meet: basilar tip, carotid terminus, PCA P1/P2, A1/A2
  const BASILAR_TIP: Vec3 = [0, -12, -18];
  const VERTEBROBASILAR: Vec3 = [0, -20, -50];
  const CAROTID_T: Vec3 = [15, 2, -18];
  const A1_A2: Vec3 = [3, 13, -19];
  const P1_P2: Vec3 = [13, -13, -17];
  const CONFLUENCE: Vec3 = [0, -100, -8];

  const meshes: Record<string, THREE.BufferGeometry> = {
    M_vasc_vertebral: mergeClean(
      mirrored([[11, -36, -68], [8, -29, -59], VERTEBROBASILAR]).map((side) => vessel(side, 1.6)),
    ),
    M_vasc_basilar: vessel([VERTEBROBASILAR, [0, -13, -40], [0, -10, -28], BASILAR_TIP], 1.8),
    M_vasc_acomm: createMniTube([[-3, 13, -19], [0, 13.6, -19], [3, 13, -19]], () => 1.0, 8, 8),
    M_vasc_sup_sagittal_sinus: vessel(
      [[0, 70, 10], [0, 56, 46], [0, 12, 74], [0, -36, 80], [0, -82, 50], [0, -104, 14], CONFLUENCE],
      3.2,
      (t) => 1.8 + t * 2.0,
      48,
    ),
  };

  for (const [h, P] of [[0, 'L'], [1, 'R']] as const) {
    const m = (points: Vec3[]) => mirrored(points)[h];
    meshes[`${P}_vasc_ica`] = vessel(m([[22, -18, -46], [14, -8, -34], [13, 4, -28], CAROTID_T]), 2.0);
    meshes[`${P}_vasc_aca`] = vessel(
      m([CAROTID_T, [8, 9, -19], A1_A2, [2, 30, -8], [2, 40, 12], [2, 26, 30], [2, -10, 36], [2, -42, 30]]),
      1.3,
      (t) => 1.4 * (1 - 0.3 * t),
      48,
    );
    meshes[`${P}_vasc_mca`] = mergeClean([
      vessel(m([CAROTID_T, [28, 4, -18], [41, 2, -12], [46, -14, 6], [52, -32, 16], [58, -46, 24]]), 1.5, (t) => 1.7 * (1 - 0.35 * t), 40),
      vessel(m([[41, 2, -12], [44, 16, 2], [54, 12, 16], [56, 4, 32]]), 1.2, (t) => 1.3 * (1 - 0.25 * t), 28),
    ]);
    meshes[`${P}_vasc_pcomm`] = vessel(m([CAROTID_T, [13, -5, -19], P1_P2]), 0.9);
    meshes[`${P}_vasc_pca`] = vessel(
      m([BASILAR_TIP, P1_P2, [21, -22, -13], [17, -38, -6], [14, -60, 2], [10, -86, 6]]),
      1.3,
      (t) => 1.5 * (1 - 0.3 * t),
      40,
    );
    meshes[`${P}_vasc_transverse_sinus`] = vessel(
      m([CONFLUENCE, [24, -96, -16], [48, -76, -24], [58, -52, -28], [48, -42, -44], [32, -40, -52]]),
      2.6,
      () => 2.8,
      40,
    );
  }
  return meshes;
}

// ============================================================================
// CAMERA FOCUS GENERATOR & MESHOPT GLB EXPORTER
// ============================================================================

function computeCameraFocus(geo: THREE.BufferGeometry): CameraFocusPreset {
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  const center = new THREE.Vector3();
  geo.boundingBox!.getCenter(center);
  const radius = Math.max(0.08, geo.boundingSphere?.radius ?? 0.18);

  // Choose an outward viewing direction from brain center through structure centroid
  const dir = center.clone();
  if (dir.lengthSq() < 0.006) {
    dir.set(0.48, 0.24, 0.84);
  } else {
    // Keep inferior brainstem/medulla views angled gracefully rather than looking straight up from below
    dir.y = Math.max(-0.18, dir.y + 0.22);
    if (Math.abs(dir.x) < 0.14) dir.x = 0.36;
  }
  dir.normalize();
  const dist = Math.min(2.45, Math.max(1.22, radius * 4.2 + 0.72));
  const pos = center.clone().addScaledVector(dir, dist);

  return {
    target: [Number(center.x.toFixed(3)), Number(center.y.toFixed(3)), Number(center.z.toFixed(3))],
    position: [Number(pos.x.toFixed(3)), Number(pos.y.toFixed(3)), Number(pos.z.toFixed(3))],
  };
}

async function exportPackGlb(
  packId: PackId,
  label: string,
  primaryLayer: PrimaryLayerId,
  isOverlay: boolean,
  meshes: Record<string, THREE.BufferGeometry>,
  focusOut: Record<string, CameraFocusPreset>,
): Promise<PackManifestEntry> {
  const doc = new Document();
  const buffer = doc.createBuffer();
  const scene = doc.createScene(packId);
  const material = doc
    .createMaterial(`${packId}_base_mat`)
    .setBaseColorFactor([1, 1, 1, 1])
    .setRoughnessFactor(0.58)
    .setMetallicFactor(0.02);

  const meshNodes = Object.keys(meshes).sort();

  for (const nodeName of meshNodes) {
    const geo = meshes[nodeName];
    ensureVertexColorAO(geo);
    focusOut[nodeName] = computeCameraFocus(geo);

    const posAttr = geo.attributes.position as THREE.BufferAttribute;
    const normAttr = geo.attributes.normal as THREE.BufferAttribute;
    const colAttr = geo.attributes.color as THREE.BufferAttribute;

    const posAccessor = doc
      .createAccessor(`${nodeName}_pos`)
      .setType('VEC3')
      .setArray(new Float32Array(posAttr.array))
      .setBuffer(buffer);
    const normAccessor = doc
      .createAccessor(`${nodeName}_norm`)
      .setType('VEC3')
      .setArray(new Float32Array(normAttr.array))
      .setBuffer(buffer);
    const colAccessor = doc
      .createAccessor(`${nodeName}_col`)
      .setType('VEC3')
      .setArray(new Float32Array(colAttr.array))
      .setBuffer(buffer);

    const prim = doc
      .createPrimitive()
      .setAttribute('POSITION', posAccessor)
      .setAttribute('NORMAL', normAccessor)
      .setAttribute('COLOR_0', colAccessor)
      .setMaterial(material);

    if (geo.index) {
      const idxArray =
        posAttr.count > 65535
          ? new Uint32Array(geo.index.array)
          : new Uint16Array(geo.index.array);
      const idxAccessor = doc
        .createAccessor(`${nodeName}_idx`)
        .setType('SCALAR')
        .setArray(idxArray)
        .setBuffer(buffer);
      prim.setIndices(idxAccessor);
    }

    const mesh = doc.createMesh(nodeName).addPrimitive(prim);
    const node = doc.createNode(nodeName).setMesh(mesh);
    scene.addChild(node);
  }

  // Count triangles
  let totalTriangles = 0;
  for (const mesh of doc.getRoot().listMeshes()) {
    for (const prim of mesh.listPrimitives()) {
      const idx = prim.getIndices();
      if (idx) {
        totalTriangles += idx.getCount() / 3;
      } else {
        const pos = prim.getAttribute('POSITION');
        if (pos) totalTriangles += pos.getCount() / 3;
      }
    }
  }

  await doc.transform(
    meshopt({
      encoder: MeshoptEncoder,
      level: 'medium',
    }),
  );

  const io = new NodeIO()
    .registerExtensions([EXTMeshoptCompression, KHRMeshQuantization])
    .registerDependencies({
      'meshopt.encoder': MeshoptEncoder,
    });

  const glbBytes = await io.writeBinary(doc);
  const fileName = `${packId}.glb`;
  fs.writeFileSync(path.join(OUT_DIR, fileName), glbBytes);

  return {
    id: packId,
    label,
    file: `/models/${fileName}`,
    primaryLayer,
    isOverlay,
    meshNodes,
    triangleCount: Math.round(totalTriangles),
    byteSize: glbBytes.byteLength,
    compressed: true,
  };
}

/**
 * Exports the closed pial and white shells of each hemisphere. The app cuts them with the slice
 * plane to draw cortical grey and white matter.
 */
async function exportCortexCapsGlb(): Promise<number> {
  const doc = new Document();
  const buffer = doc.createBuffer();
  const scene = doc.createScene('cortex_caps');
  const material = doc.createMaterial('cortex_caps_mat').setBaseColorFactor([1, 1, 1, 1]);

  for (const name of ['pial_left', 'pial_right', 'white_left', 'white_right'] as ShellName[]) {
    const closed = new THREE.BufferGeometry();
    closed.setAttribute('position', new THREE.BufferAttribute(fineCortex.shells[name], 3));
    closed.setIndex(new THREE.BufferAttribute(fineCortex.faces, 1));
    const shell = thin(closed, CORTEX_ERROR_MM);
    const pos = new Float32Array(shell.attributes.position.array);

    const prim = doc
      .createPrimitive()
      .setAttribute(
        'POSITION',
        doc.createAccessor(`${name}_pos`).setType('VEC3').setArray(pos).setBuffer(buffer),
      )
      .setIndices(
        doc
          .createAccessor(`${name}_idx`)
          .setType('SCALAR')
          .setArray(new Uint16Array(shell.index!.array))
          .setBuffer(buffer),
      )
      .setMaterial(material);

    scene.addChild(doc.createNode(name).setMesh(doc.createMesh(name).addPrimitive(prim)));
  }

  await doc.transform(
    meshopt({
      encoder: MeshoptEncoder,
      level: 'medium',
    }),
  );

  const io = new NodeIO()
    .registerExtensions([EXTMeshoptCompression, KHRMeshQuantization])
    .registerDependencies({ 'meshopt.encoder': MeshoptEncoder });

  const glbBytes = await io.writeBinary(doc);
  fs.writeFileSync(path.join(OUT_DIR, 'cortex_caps.glb'), glbBytes);
  return glbBytes.byteLength;
}

async function main() {
  await Promise.all([MeshoptEncoder.ready, MeshoptSimplifier.ready]);
  fs.mkdirSync(OUT_DIR, { recursive: true });

  const focusMap: Record<string, CameraFocusPreset> = {};
  const packs: PackManifestEntry[] = [
    await exportPackGlb('cortex', 'Cortical Gyri (Desikan-Killiany)', 'cortical', false, buildCortexPack(), focusMap),
    await exportPackGlb(
      'midbrain_brainstem',
      'Midbrain, Brainstem, Cerebellum & CN I–XII',
      'midbrain',
      false,
      buildMidbrainBrainstemPack(),
      focusMap,
    ),
    await exportPackGlb(
      'deep_nuclei',
      'Deep Subcortical Nuclei & Ventricles',
      'deep',
      false,
      buildDeepNucleiPack(),
      focusMap,
    ),
    await exportPackGlb('white_matter', 'White Matter Tracts', 'deep', true, buildWhiteMatterPack(), focusMap),
    await exportPackGlb('vasculature', 'Cerebral Vasculature', 'deep', true, buildVasculaturePack(), focusMap),
  ];

  const capsBytes = await exportCortexCapsGlb();
  console.log(`Generated cortex_caps.glb (pial/white stencil shells): ${(capsBytes / 1024).toFixed(1)} KB`);

  const manifest: AtlasManifest = {
    schemaVersion: '2.0.0',
    coordinateSpace: 'MNI152_RAS_NORMALIZED',
    coordinateSpaceNote:
      'All structures share MNI152 (2009 nonlinear asymmetric) millimetres. fsaverage cortex and ENIGMA subcortical surfaces are moved from MNI305 with the FreeSurfer affine; THOMAS, ATAG and CerebrA labels are native to MNI152; schematic vessels, nerves and tracts are placed by hand and fitted to the template. Mapped via mniMmToScene (+X patient Left, +Y Superior, +Z Anterior; 1 unit = 100 mm).',
    generatedAt: new Date().toISOString(),
    packs,
  };

  fs.writeFileSync(path.join(OUT_DIR, 'manifest.json'), JSON.stringify(manifest, null, 2));
  fs.writeFileSync(FOCUS_OUT, JSON.stringify(focusMap, null, 2));

  // Content hash used in model URLs, so a rebuilt model is never served from an old cache
  const hash = createHash('sha256');
  for (const p of packs) hash.update(fs.readFileSync(path.join(OUT_DIR, `${p.id}.glb`)));
  hash.update(fs.readFileSync(path.join(OUT_DIR, 'cortex_caps.glb')));
  const version = hash.digest('hex').slice(0, 12);
  fs.writeFileSync(VERSION_OUT, `${JSON.stringify({ version }, null, 2)}\n`);

  // Where every shape came from, shown in the inspector
  for (const p of packs) {
    for (const node of p.meshNodes) {
      if (provenance[node]) continue;
      if (p.id === 'cortex') {
        provenance[node] = { kind: 'atlas', note: 'fsaverage cortical surface, Desikan-Killiany parcel (Desikan et al. 2006)' };
      } else if (p.id === 'deep_nuclei' && !node.startsWith('M_')) {
        provenance[node] = { kind: 'atlas', note: 'ENIGMA Toolbox subcortical surface (Larivi\u00e8re et al. 2021)' };
      } else {
        provenance[node] = { kind: 'schematic', note: '' };
      }
    }
  }
  const byName = <T,>(o: Record<string, T>) =>
    Object.fromEntries(Object.entries(o).sort(([a], [b]) => (a < b ? -1 : 1)));
  fs.writeFileSync(SOURCE_OUT, `${JSON.stringify(byName(provenance), null, 1)}\n`);

  const shipped = await loadPackMeshes(OUT_DIR);

  // Exact extents, so the slice panel can list everything a plane cuts, then volume over the longest
  // side: a mean cross-section that orders the cut faces
  const bounds: Record<string, number[]> = {};
  for (const m of shipped) {
    const lo = [Infinity, Infinity, Infinity];
    const hi = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < m.tris.length; i++) {
      lo[i % 3] = Math.min(lo[i % 3], m.tris[i]);
      hi[i % 3] = Math.max(hi[i % 3], m.tris[i]);
    }
    let volume = 0;
    for (let i = 0; i < m.tris.length; i += 9) {
      const [a, b, c] = [0, 3, 6].map((o) => new THREE.Vector3().fromArray(m.tris, i + o));
      volume += a.dot(b.cross(c)) / 6;
    }
    const thickness = Math.abs(volume) / Math.max(...hi.map((v, k) => v - lo[k]));
    bounds[m.name] = [...[...lo, ...hi].map((v) => Number(v.toFixed(4))), Number(thickness.toFixed(6))];
  }
  fs.writeFileSync(BOUNDS_OUT, `${JSON.stringify(byName(bounds))}\n`);

  // Structures that other anatomy blocks from their own focus camera (ghosted around in quizzes)
  const occluded = findOccludedTargets(shipped, focusMap);
  fs.writeFileSync(OCCLUDED_OUT, `${JSON.stringify(occluded, null, 2)}\n`);
  console.log(`Model version ${version}; ${occluded.length} quiz targets need ghosted surroundings`);

  let totalNodes = 0;
  let totalTris = 0;
  let totalBytes = 0;
  console.log('Generated Phase 1 clinical Meshopt-compressed GLB packs:');
  for (const p of packs) {
    totalNodes += p.meshNodes.length;
    totalTris += p.triangleCount;
    totalBytes += p.byteSize;
    console.log(
      `  • ${p.id.padEnd(20)} ${String(p.meshNodes.length).padStart(2)} meshes | ${String(
        p.triangleCount,
      ).padStart(6)} tris | ${(p.byteSize / 1024).toFixed(1)} KB`,
    );
  }
  console.log(
    `TOTAL: ${totalNodes} anatomical structures | ${totalTris} triangles | ${(totalBytes / 1024).toFixed(1)} KB`,
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
