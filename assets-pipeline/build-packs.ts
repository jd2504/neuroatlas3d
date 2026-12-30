import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { Document, NodeIO } from '@gltf-transform/core';
import { EXTMeshoptCompression, KHRMeshQuantization } from '@gltf-transform/extensions';
import { meshopt, simplify } from '@gltf-transform/functions';
import { MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer';
import {
  DESIKAN_KILLIANY_35,
  ENIGMA_SCTX_LEFT_MAP,
  ENIGMA_SCTX_RIGHT_MAP,
  loadGiftiShape,
  loadGiftiSurface,
  mniMmToScene,
} from './gifti';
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
const OCCLUDED_OUT = path.resolve(process.cwd(), 'src/data/generatedOccludedTargets.json');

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
  folia?: boolean;
  taper?: (v: THREE.Vector3) => void;
}): THREE.BufferGeometry {
  const geo = new THREE.SphereGeometry(1, opts.detail ?? 24, opts.detail ?? 18);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const colors = new Float32Array(pos.count * 3);
  const v = new THREE.Vector3();
  const rot = opts.rotation ? new THREE.Euler(...opts.rotation) : null;

  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    if (opts.taper) opts.taper(v);

    v.x *= opts.radiusMm[0];
    v.y *= opts.radiusMm[1];
    v.z *= opts.radiusMm[2];
    if (rot) v.applyEuler(rot);

    const mx = v.x + opts.centerMm[0];
    const my = v.y + opts.centerMm[1];
    const mz = v.z + opts.centerMm[2];

    let [sx, sy, sz] = mniMmToScene(mx, my, mz);
    let ao = 0.96;

    if (opts.folia) {
      const wave = Math.sin(sy * 145 + sz * 22);
      const len = Math.hypot(v.x, v.y, v.z) || 1;
      const disp = wave * 0.0065;
      sx -= (v.x / len) * disp; // scene X is patient left, so it runs opposite to MNI X
      sy += (v.z / len) * disp;
      sz += (v.y / len) * disp;
      ao = 0.78 + 0.22 * (wave * 0.5 + 0.5);
    }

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

/**
 * Extracts labeled sub-meshes from a real GIFTI surface while computing continuous
 * normals across the full template surface first (so gyral boundaries stay seamless).
 */
function extractGiftiParcels(opts: {
  positionsMni: Float32Array;
  indices: Int32Array;
  labels: number[];
  sulc?: Float32Array;
  labelToMeshNode: (label: number) => string | null;
}): Record<string, THREE.BufferGeometry> {
  const vCount = opts.positionsMni.length / 3;
  const scenePos = new Float32Array(vCount * 3);
  for (let i = 0; i < vCount; i++) {
    const [sx, sy, sz] = mniMmToScene(
      opts.positionsMni[i * 3],
      opts.positionsMni[i * 3 + 1],
      opts.positionsMni[i * 3 + 2],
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

  // Normalize sulcal depth into realistic crevice ambient occlusion (0.54 deep sulcus -> 1.0 gyral crown)
  const vertexAO = new Float32Array(vCount);
  if (opts.sulc && opts.sulc.length === vCount) {
    let mean = 0;
    for (let i = 0; i < vCount; i++) mean += opts.sulc[i];
    mean /= vCount;
    let variance = 0;
    for (let i = 0; i < vCount; i++) {
      const d = opts.sulc[i] - mean;
      variance += d * d;
    }
    const std = Math.sqrt(variance / vCount) || 1;
    for (let i = 0; i < vCount; i++) {
      const z = (opts.sulc[i] - mean) / std;
      // Positive FreeSurfer sulc = inward sulcal valley -> darken crevice smoothly
      vertexAO[i] = Math.min(1.0, Math.max(0.54, 0.86 - z * 0.17));
    }
  } else {
    vertexAO.fill(0.95);
  }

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
// PACK 1: REAL FSAVERAGE5 CORTEX (68 DESIKAN-KILLIANY GYRI WITH SULCAL AO)
// ============================================================================

function buildCortexPack(): Record<string, THREE.BufferGeometry> {
  const pialL = loadGiftiSurface(path.join(SOURCES_DIR, 'pial_left.gii.gz'));
  const pialR = loadGiftiSurface(path.join(SOURCES_DIR, 'pial_right.gii.gz'));
  const sulcL = loadGiftiShape(path.join(SOURCES_DIR, 'sulc_left.gii.gz'));
  const sulcR = loadGiftiShape(path.join(SOURCES_DIR, 'sulc_right.gii.gz'));
  const aparc = fs
    .readFileSync(path.join(SOURCES_DIR, 'aparc_fsa5.csv'), 'utf8')
    .trim()
    .split(/\s+/)
    .map(Number);

  const leftMeshes = extractGiftiParcels({
    positionsMni: pialL.positions,
    indices: pialL.indices,
    labels: aparc.slice(0, 10242),
    sulc: sulcL,
    labelToMeshNode: (id) => {
      if (id <= 0 || id === 4 || id > 35) return null;
      return `L_ctx_${DESIKAN_KILLIANY_35[id - 1]}`;
    },
  });

  const rightMeshes = extractGiftiParcels({
    positionsMni: pialR.positions,
    indices: pialR.indices,
    labels: aparc.slice(10242, 20484),
    sulc: sulcR,
    labelToMeshNode: (id) => {
      const localId = id - 35;
      if (localId <= 0 || localId === 4 || localId > 35) return null;
      return `R_ctx_${DESIKAN_KILLIANY_35[localId - 1]}`;
    },
  });

  return { ...leftMeshes, ...rightMeshes };
}

// ============================================================================
// PACK 2: MIDBRAIN, BRAINSTEM, CEREBELLUM & CRANIAL NERVES I-XII (31 STRUCTURES)
// ============================================================================

function buildMidbrainBrainstemPack(): Record<string, THREE.BufferGeometry> {
  // Schematic coordinates in approx. MNI mm (X=Right, Y=Anterior, Z=Superior) co-registered to fsaverage5 (MNI305) & ENIGMA sctx
  const meshes: Record<string, THREE.BufferGeometry> = {
    // Midbrain (12)
    M_mb_tegmentum: createMniEllipsoid({ centerMm: [0, -24, -10], radiusMm: [11, 9, 10], detail: 22 }),
    L_mb_peduncle: createMniTube([[-6, -22, -17], [-9, -18, -10], [-12, -15, -3]], (t) => 5.4 + t * 1.6, 18, 12),
    R_mb_peduncle: createMniTube([[6, -22, -17], [9, -18, -10], [12, -15, -3]], (t) => 5.4 + t * 1.6, 18, 12),
    L_mb_sup_colliculus: createMniEllipsoid({ centerMm: [-4.2, -32.5, -5.5], radiusMm: [4.2, 3.8, 3.6], detail: 16 }),
    R_mb_sup_colliculus: createMniEllipsoid({ centerMm: [4.2, -32.5, -5.5], radiusMm: [4.2, 3.8, 3.6], detail: 16 }),
    L_mb_inf_colliculus: createMniEllipsoid({ centerMm: [-4.0, -33.5, -12.0], radiusMm: [3.8, 3.4, 3.3], detail: 16 }),
    R_mb_inf_colliculus: createMniEllipsoid({ centerMm: [4.0, -33.5, -12.0], radiusMm: [3.8, 3.4, 3.3], detail: 16 }),
    L_mb_substantia_nigra: createMniEllipsoid({ centerMm: [-6.8, -19.5, -10.5], radiusMm: [5.0, 2.4, 4.2], rotation: [0.2, 0.35, -0.2], detail: 16 }),
    R_mb_substantia_nigra: createMniEllipsoid({ centerMm: [6.8, -19.5, -10.5], radiusMm: [5.0, 2.4, 4.2], rotation: [0.2, -0.35, 0.2], detail: 16 }),
    L_mb_red_nucleus: createMniEllipsoid({ centerMm: [-4.5, -22.5, -8.5], radiusMm: [3.4, 3.4, 4.0], detail: 14 }),
    R_mb_red_nucleus: createMniEllipsoid({ centerMm: [4.5, -22.5, -8.5], radiusMm: [3.4, 3.4, 4.0], detail: 14 }),
    M_mb_pag: createMniTube([[0, -28.5, -4], [0, -29.5, -10], [0, -31.0, -16]], () => 3.2, 14, 10),

    // Pons & Medulla (4)
    M_bs_pons_ventral: createMniEllipsoid({
      centerMm: [0, -24.5, -28.5],
      radiusMm: [16.5, 11.5, 12.5],
      detail: 28,
      taper: (v) => {
        if (v.y > 0.25) v.y -= Math.exp(-Math.pow(v.x / 0.26, 2)) * 0.14 * v.y;
      },
    }),
    M_bs_pons_tegmentum: createMniEllipsoid({ centerMm: [0, -33.5, -28.0], radiusMm: [12.0, 6.5, 11.0], detail: 20 }),
    M_bs_medulla_pyramids: createMniTube([[0, -30.5, -40], [0, -33.5, -52], [0, -35.5, -65]], (t) => 9.0 - t * 3.2, 20, 14),
    M_bs_medulla_dorsal: createMniTube([[0, -36.0, -40], [0, -38.5, -52], [0, -39.5, -63]], (t) => 7.2 - t * 2.4, 18, 12),

    // Cerebellum (3) — nestled neatly beneath real occipital tentorium
    L_cerebellum: createMniEllipsoid({ centerMm: [-23, -58, -36], radiusMm: [24, 22, 17], detail: 30, folia: true }),
    R_cerebellum: createMniEllipsoid({ centerMm: [23, -58, -36], radiusMm: [24, 22, 17], detail: 30, folia: true }),
    M_cerebellum_vermis: createMniEllipsoid({ centerMm: [0, -56, -34], radiusMm: [8.5, 18, 15], detail: 22, folia: true }),

    // Cranial Nerves I - XII (12 paired roots)
    M_cn1_olfactory: mergeClean([
      createMniTube([[-7, 12, -16], [-7, 32, -18], [-7, 50, -17]], (t) => (t > 0.8 ? 3.2 : 1.4), 16, 8),
      createMniTube([[7, 12, -16], [7, 32, -18], [7, 50, -17]], (t) => (t > 0.8 ? 3.2 : 1.4), 16, 8),
    ]),
    M_cn2_optic: mergeClean([
      createMniTube([[-16, -20, -6], [-8, -6, -11], [0, 3, -13], [-12, 18, -14]], () => 2.1, 18, 10),
      createMniTube([[16, -20, -6], [8, -6, -11], [0, 3, -13], [12, 18, -14]], () => 2.1, 18, 10),
    ]),
    M_cn3_oculomotor: mergeClean([
      createMniTube([[-2.5, -17, -14], [-5.5, -8, -13], [-9, 4, -12]], () => 1.5, 14, 8),
      createMniTube([[2.5, -17, -14], [5.5, -8, -13], [9, 4, -12]], () => 1.5, 14, 8),
    ]),
    M_cn4_trochlear: mergeClean([
      createMniTube([[-3, -34, -15], [-12, -26, -16], [-11, -10, -15]], () => 1.0, 16, 8),
      createMniTube([[3, -34, -15], [12, -26, -16], [11, -10, -15]], () => 1.0, 16, 8),
    ]),
    M_cn5_trigeminal: mergeClean([
      createMniTube([[-14, -24, -27], [-20, -16, -26], [-24, -8, -25]], () => 2.5, 14, 10),
      createMniTube([[14, -24, -27], [20, -16, -26], [24, -8, -25]], () => 2.5, 14, 10),
    ]),
    M_cn6_abducens: mergeClean([
      createMniTube([[-4, -26, -38], [-6, -18, -36], [-8, -10, -33]], () => 1.2, 12, 8),
      createMniTube([[4, -26, -38], [6, -18, -36], [8, -10, -33]], () => 1.2, 12, 8),
    ]),
    M_cn7_facial: mergeClean([
      createMniTube([[-11, -30, -38], [-19, -27, -37], [-25, -24, -36]], () => 1.3, 12, 8),
      createMniTube([[11, -30, -38], [19, -27, -37], [25, -24, -36]], () => 1.3, 12, 8),
    ]),
    M_cn8_vestibulocochlear: mergeClean([
      createMniTube([[-13, -32, -39], [-21, -29, -38], [-27, -26, -37]], () => 1.5, 12, 8),
      createMniTube([[13, -32, -39], [21, -29, -38], [27, -26, -37]], () => 1.5, 12, 8),
    ]),
    M_cn9_glossopharyngeal: mergeClean([
      createMniTube([[-9, -33, -44], [-17, -31, -44], [-22, -29, -45]], () => 1.2, 10, 8),
      createMniTube([[9, -33, -44], [17, -31, -44], [22, -29, -45]], () => 1.2, 10, 8),
    ]),
    M_cn10_vagus: mergeClean([
      createMniTube([[-9, -34, -48], [-17, -32, -49], [-23, -30, -51]], () => 1.4, 12, 8),
      createMniTube([[9, -34, -48], [17, -32, -49], [23, -30, -51]], () => 1.4, 12, 8),
    ]),
    M_cn11_accessory: mergeClean([
      createMniTube([[-8, -36, -61], [-12, -35, -54], [-19, -33, -52]], () => 1.1, 14, 8),
      createMniTube([[8, -36, -61], [12, -35, -54], [19, -33, -52]], () => 1.1, 14, 8),
    ]),
    M_cn12_hypoglossal: mergeClean([
      createMniTube([[-4, -29, -48], [-10, -24, -49], [-15, -19, -50]], () => 1.2, 12, 8),
      createMniTube([[4, -29, -48], [10, -24, -49], [15, -19, -50]], () => 1.2, 12, 8),
    ]),
  };

  return meshes;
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
    positionsMni: sctxL.positions,
    indices: sctxL.indices,
    labels: labelsL,
    labelToMeshNode: (id) => ENIGMA_SCTX_LEFT_MAP[id] ?? null,
  });

  const realRight = extractGiftiParcels({
    positionsMni: sctxR.positions,
    indices: sctxR.indices,
    labels: labelsR,
    labelToMeshNode: (id) => ENIGMA_SCTX_RIGHT_MAP[id] ?? null,
  });

  // 8 midline & companion deep diencephalic / limbic / ventricular structures co-registered in MNI mm
  const midlineDeep: Record<string, THREE.BufferGeometry> = {
    M_deep_hypothalamus: createMniEllipsoid({ centerMm: [0, -3, -9], radiusMm: [6.5, 7.5, 6.0], detail: 18 }),
    M_deep_pituitary: mergeClean([
      createMniTube([[0, -2, -13], [0, 1, -20], [0, 2, -24]], (t) => 1.8 - t * 0.4, 12, 10),
      createMniEllipsoid({ centerMm: [0, 2.5, -26.5], radiusMm: [5.5, 4.2, 3.8], detail: 16 }),
    ]),
    M_deep_pineal: createMniEllipsoid({ centerMm: [0, -34, 1.5], radiusMm: [3.2, 4.2, 3.0], detail: 14 }),
    M_deep_mammillary: mergeClean([
      createMniEllipsoid({ centerMm: [-3.2, -10.5, -13.5], radiusMm: [2.8, 2.8, 2.6], detail: 14 }),
      createMniEllipsoid({ centerMm: [3.2, -10.5, -13.5], radiusMm: [2.8, 2.8, 2.6], detail: 14 }),
    ]),
    M_deep_subthalamic: mergeClean([
      createMniEllipsoid({ centerMm: [-11.0, -14.5, -5.5], radiusMm: [4.2, 3.2, 2.4], detail: 14 }),
      createMniEllipsoid({ centerMm: [11.0, -14.5, -5.5], radiusMm: [4.2, 3.2, 2.4], detail: 14 }),
    ]),
    M_deep_fornix: mergeClean([
      createMniTube([[-19, -31, -6], [-11, -29, 10], [-3, -15, 17], [-2.5, 0, 8], [-3.2, -10, -12]], (t) => (t > 0.25 && t < 0.7 ? 2.6 : 1.9), 26, 10),
      createMniTube([[19, -31, -6], [11, -29, 10], [3, -15, 17], [2.5, 0, 8], [3.2, -10, -12]], (t) => (t > 0.25 && t < 0.7 ? 2.6 : 1.9), 26, 10),
    ]),
    M_deep_third_ventricle: createMniEllipsoid({ centerMm: [0, -15, 2], radiusMm: [2.2, 11.5, 8.5], detail: 16 }),
    M_deep_fourth_ventricle: createMniTube([[0, -25, -3], [0, -31, -13], [0, -39, -29], [0, -40, -43]], (t) => (t > 0.48 && t < 0.85 ? 5.8 : 1.6), 20, 10),
  };

  return { ...realLeft, ...realRight, ...midlineDeep };
}

// ============================================================================
// PACK 4: WHITE MATTER TRACTS (16 SCHEMATIC STRUCTURES IN approx. MNI mm)
// ============================================================================

function buildWhiteMatterPack(): Record<string, THREE.BufferGeometry> {
  const buildCallosumPart = (yPts: [number, number][]) =>
    mergeClean(
      [-14, -7, 0, 7, 14].map((x) =>
        createMniTube(
          yPts.map(([y, z]) => [x, y, z + (1 - Math.abs(x) / 18) * 1.5] as [number, number, number]),
          () => 4.4,
          16,
          10,
        ),
      ),
    );

  const meshes: Record<string, THREE.BufferGeometry> = {
    M_wm_cc_genu: buildCallosumPart([[14, 14], [25, 16], [28, 22], [18, 26]]),
    M_wm_cc_body: buildCallosumPart([[18, 26], [2, 28], [-15, 27], [-30, 24]]),
    M_wm_cc_splenium: buildCallosumPart([[-30, 24], [-40, 20], [-45, 14], [-38, 11]]),
    M_wm_anterior_commissure: createMniTube([[-28, -4, -12], [-14, 2, -5], [0, 3, -3], [14, 2, -5], [28, -4, -12]], () => 2.2, 24, 10),
  };

  for (const h of [-1, 1] as const) {
    const P = h === -1 ? 'L' : 'R';
    meshes[`${P}_wm_internal_capsule`] = createMniEllipsoid({
      centerMm: [h * 20, -8, 6],
      radiusMm: [4.2, 16, 13],
      rotation: [0, 0, h * 0.22],
      detail: 18,
    });
    meshes[`${P}_wm_corticospinal`] = mergeClean([
      createMniTube([[h * 34, -16, 56], [h * 25, -15, 32], [h * 20, -16, 6], [h * 11, -18, -12], [h * 5, -27, -30], [h * 3, -32, -54]], (t) => 3.2 - t * 1.1, 28, 10),
      createMniTube([[h * 20, -20, 62], [h * 19, -18, 34], [h * 18, -17, 6], [h * 10, -19, -12]], (t) => 2.8 - t * 0.8, 22, 8),
    ]);
    meshes[`${P}_wm_arcuate`] = createMniTube(
      [[h * 45, 18, 12], [h * 44, -8, 28], [h * 45, -36, 26], [h * 48, -46, 6], [h * 46, -26, -8]],
      () => 3.4,
      26,
      10,
    );
    meshes[`${P}_wm_optic_radiation`] = mergeClean([
      createMniTube([[h * 21, -24, -4], [h * 34, -18, -12], [h * 35, -45, -8], [h * 22, -72, 2], [h * 11, -84, 5]], () => 2.6, 24, 8),
      createMniTube([[h * 21, -24, -4], [h * 32, -40, 8], [h * 20, -70, 8], [h * 11, -84, 6]], () => 2.4, 22, 8),
    ]);
    meshes[`${P}_wm_cingulum`] = createMniTube(
      [[h * 7, 34, 8], [h * 7, 24, 30], [h * 8, -12, 34], [h * 9, -46, 22], [h * 20, -38, -14], [h * 22, -16, -24]],
      () => 2.6,
      28,
      10,
    );
    meshes[`${P}_wm_uncinate`] = createMniTube(
      [[h * 22, 30, -14], [h * 28, 14, -14], [h * 32, 4, -22], [h * 30, 8, -32]],
      () => 2.5,
      18,
      8,
    );
  }

  return meshes;
}

// ============================================================================
// PACK 5: CEREBRAL VASCULATURE (16 CIRCLE OF WILLIS & VENOUS SINUSES)
// ============================================================================

function buildVasculaturePack(): Record<string, THREE.BufferGeometry> {
  const meshes: Record<string, THREE.BufferGeometry> = {
    M_vasc_vertebral: mergeClean([
      createMniTube([[-9, -30, -64], [-6, -26, -48], [0, -21, -38]], () => 1.7, 16, 8),
      createMniTube([[9, -30, -64], [6, -26, -48], [0, -21, -38]], () => 1.7, 16, 8),
    ]),
    M_vasc_basilar: createMniTube([[0, -21, -38], [0, -15, -26], [0, -16, -14]], () => 2.2, 16, 10),
    M_vasc_acomm: createMniTube([[-4, 10, -10], [0, 11, -10], [4, 10, -10]], () => 1.2, 8, 8),
    M_vasc_sup_sagittal_sinus: createMniTube(
      [[0, 62, 12], [0, 48, 48], [0, 12, 74], [0, -34, 75], [0, -76, 48], [0, -94, 4]],
      (t) => 2.2 + t * 2.4,
      32,
      10,
    ),
  };

  for (const h of [-1, 1] as const) {
    const P = h === -1 ? 'L' : 'R';
    meshes[`${P}_vasc_ica`] = createMniTube(
      [[h * 14, -2, -32], [h * 13, 0, -20], [h * 12, 0, -12]],
      () => 2.2,
      14,
      10,
    );
    meshes[`${P}_vasc_aca`] = createMniTube(
      [[h * 12, 0, -12], [h * 4, 10, -10], [h * 3, 30, 14], [h * 3, 24, 34], [h * 3, -12, 34], [h * 3, -44, 24]],
      (t) => 1.6 * (1 - 0.3 * t),
      26,
      8,
    );
    meshes[`${P}_vasc_mca`] = mergeClean([
      createMniTube([[h * 12, 0, -12], [h * 28, 2, -10], [h * 42, 4, -2], [h * 52, -14, 14], [h * 50, -38, 24]], (t) => 1.9 * (1 - 0.35 * t), 24, 8),
      createMniTube([[h * 42, 4, -2], [h * 48, 16, 18], [h * 44, 8, 38]], (t) => 1.3 * (1 - 0.25 * t), 16, 8),
    ]);
    meshes[`${P}_vasc_pcomm`] = createMniTube(
      [[h * 12, 0, -12], [h * 10, -8, -13], [h * 8, -15, -14]],
      () => 1.1,
      12,
      8,
    );
    meshes[`${P}_vasc_pca`] = createMniTube(
      [[0, -16, -14], [h * 11, -18, -14], [h * 18, -32, -11], [h * 16, -58, -4], [h * 12, -80, 4]],
      (t) => 1.6 * (1 - 0.3 * t),
      24,
      8,
    );
    meshes[`${P}_vasc_transverse_sinus`] = createMniTube(
      [[0, -94, 4], [h * 28, -86, -4], [h * 46, -66, -12], [h * 42, -48, -28], [h * 36, -38, -44]],
      () => 3.0,
      20,
      10,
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
  simplifyRatio?: number,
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

  // Optional Meshopt simplification for dense subcortical neuroimaging meshes
  if (simplifyRatio && simplifyRatio < 1.0) {
    await doc.transform(
      simplify({
        simplifier: MeshoptSimplifier,
        ratio: simplifyRatio,
        error: 0.008,
      }),
    );
  }

  // Count triangles after optional simplification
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
      0.42, // Keep real ENIGMA subcortical surfaces silky smooth at mobile polygon budget
    ),
    await exportPackGlb('white_matter', 'White Matter Tracts', 'deep', true, buildWhiteMatterPack(), focusMap),
    await exportPackGlb('vasculature', 'Cerebral Vasculature', 'deep', true, buildVasculaturePack(), focusMap),
  ];

  const manifest: AtlasManifest = {
    schemaVersion: '2.0.0',
    coordinateSpace: 'MNI152_RAS_NORMALIZED',
    coordinateSpaceNote:
      'Mixed atlas space: fsaverage5 cortical surface uses MNI305 (GIFTI NIFTI_XFORM_TALAIRACH); ENIGMA sctx template surfaces omit an explicit transform header; 71 schematic shapes are placed in approximate MNI mm. Mapped via mniMmToScene (+X patient Left, +Y Superior, +Z Anterior; 1 unit = 100 mm).',
    generatedAt: new Date().toISOString(),
    packs,
  };

  fs.writeFileSync(path.join(OUT_DIR, 'manifest.json'), JSON.stringify(manifest, null, 2));
  fs.writeFileSync(FOCUS_OUT, JSON.stringify(focusMap, null, 2));

  // Content hash used in model URLs, so a rebuilt model is never served from an old cache
  const hash = createHash('sha256');
  for (const p of packs) hash.update(fs.readFileSync(path.join(OUT_DIR, `${p.id}.glb`)));
  const version = hash.digest('hex').slice(0, 12);
  fs.writeFileSync(VERSION_OUT, `${JSON.stringify({ version }, null, 2)}\n`);

  // Structures that other anatomy blocks from their own focus camera (ghosted around in quizzes)
  const occluded = findOccludedTargets(await loadPackMeshes(OUT_DIR), focusMap);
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
