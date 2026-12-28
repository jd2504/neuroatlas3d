import fs from 'node:fs';
import path from 'node:path';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { Document, NodeIO } from '@gltf-transform/core';
import { EXTMeshoptCompression, KHRMeshQuantization } from '@gltf-transform/extensions';
import { meshopt } from '@gltf-transform/functions';
import { MeshoptEncoder } from 'meshoptimizer';
import type { AtlasManifest, PackId, PackManifestEntry, PrimaryLayerId } from '../src/types/anatomy';

const OUT_DIR = path.resolve(process.cwd(), 'public/models');

/**
 * Deterministic multi-octave ridged cortical gyri/sulci displacement function.
 * Produces organic sulcal grooves and rounded gyral crowns without external noise libs.
 */
function corticalGyriRelief(x: number, y: number, z: number, seed = 0): number {
  const s = seed * 1.37;
  // Domain warp coordinates so folds meander organically instead of forming grid stripes
  const wx = x + 0.14 * Math.sin(y * 7.5 + z * 5.2 + s);
  const wy = y + 0.14 * Math.cos(z * 6.8 - x * 5.9 - s);
  const wz = z + 0.14 * Math.sin(x * 6.3 + y * 7.1 + s * 0.7);

  const f1 = Math.sin(wx * 15.5 + wy * 11.2) * Math.cos(wz * 13.8 - wy * 9.4);
  const f2 = Math.sin(wy * 21.0 - wz * 17.5 + wx * 12.0);
  const f3 = Math.cos(wx * 26.0 + wz * 22.0 - wy * 15.0);

  // Sharp sulcal valleys + rounded gyral domes
  const ridge1 = 1.0 - Math.abs(f1);
  const ridge2 = 1.0 - Math.abs(f2);
  const gyri = 0.62 * Math.pow(ridge1, 1.45) + 0.28 * Math.pow(ridge2, 1.6) + 0.1 * (f3 * 0.5 + 0.5);
  return (gyri - 0.52) * 0.038;
}

/**
 * Creates a smooth deformed organic ellipsoid/lobe with optional gyral folding
 * and optional flat medial wall (for cerebral hemispheres).
 */
function createOrganicLobe(opts: {
  radius: [number, number, number];
  center: [number, number, number];
  rotation?: [number, number, number];
  detail?: number;
  hemi?: -1 | 1 | 0;
  medialClipX?: number;
  gyriStrength?: number;
  gyriSeed?: number;
  taper?: (p: THREE.Vector3) => void;
}): THREE.BufferGeometry {
  const geo = new THREE.SphereGeometry(1, opts.detail ?? 44, opts.detail ?? 32);
  const pos = geo.attributes.position;
  const v = new THREE.Vector3();
  const rot = opts.rotation ? new THREE.Euler(...opts.rotation) : null;

  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    // Apply custom anatomical shaping in unit sphere space
    if (opts.taper) opts.taper(v);

    // Scale to lobe dimensions
    v.x *= opts.radius[0];
    v.y *= opts.radius[1];
    v.z *= opts.radius[2];

    if (rot) v.applyEuler(rot);

    // Translate to MNI position
    v.x += opts.center[0];
    v.y += opts.center[1];
    v.z += opts.center[2];

    // Flatten medial hemisphere face softly against the falx cerebri
    if (opts.hemi && opts.medialClipX !== undefined) {
      const signedX = v.x * opts.hemi;
      if (signedX < opts.medialClipX) {
        const excess = opts.medialClipX - signedX;
        v.x = opts.hemi * (opts.medialClipX - excess * 0.12);
      }
    }

    // Apply cortical gyri/sulci relief predominantly on outer convexity
    if (opts.gyriStrength && opts.gyriStrength > 0) {
      const dir = v.clone().sub(new THREE.Vector3(...opts.center)).normalize();
      const relief = corticalGyriRelief(v.x, v.y, v.z, opts.gyriSeed ?? 0) * opts.gyriStrength;
      v.addScaledVector(dir, relief);
    }

    pos.setXYZ(i, v.x, v.y, v.z);
  }

  geo.computeVertexNormals();
  return geo;
}

/**
 * Creates a smooth closed watertight tube along a 3D spline with variable radius
 * and rounded hemispherical endcaps (so 3D stencil slicing stays watertight).
 */
function createCappedTube(
  points: [number, number, number][],
  radiusAtT: (t: number) => number,
  tubularSegments = 48,
  radialSegments = 18,
): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)));
  const frames = curve.computeFrenetFrames(tubularSegments, false);
  const positions: number[] = [];
  const indices: number[] = [];

  // Ring vertices
  for (let i = 0; i <= tubularSegments; i++) {
    const t = i / tubularSegments;
    const center = curve.getPointAt(t);
    const N = frames.normals[i];
    const B = frames.binormals[i];
    const r = Math.max(0.004, radiusAtT(t));

    for (let j = 0; j < radialSegments; j++) {
      const theta = (j / radialSegments) * Math.PI * 2;
      const cos = Math.cos(theta);
      const sin = Math.sin(theta);
      const vx = center.x + r * (cos * N.x + sin * B.x);
      const vy = center.y + r * (cos * N.y + sin * B.y);
      const vz = center.z + r * (cos * N.z + sin * B.z);
      positions.push(vx, vy, vz);
    }
  }

  // Side faces
  for (let i = 0; i < tubularSegments; i++) {
    for (let j = 0; j < radialSegments; j++) {
      const jNext = (j + 1) % radialSegments;
      const a = i * radialSegments + j;
      const b = (i + 1) * radialSegments + j;
      const c = (i + 1) * radialSegments + jNext;
      const d = i * radialSegments + jNext;
      indices.push(a, b, d, b, c, d);
    }
  }

  // Start & end cap center vertices
  const startCenterIdx = positions.length / 3;
  const pStart = curve.getPointAt(0);
  const tStart = curve.getTangentAt(0);
  const rStart = Math.max(0.004, radiusAtT(0));
  positions.push(
    pStart.x - tStart.x * rStart * 0.45,
    pStart.y - tStart.y * rStart * 0.45,
    pStart.z - tStart.z * rStart * 0.45,
  );

  const endCenterIdx = positions.length / 3;
  const pEnd = curve.getPointAt(1);
  const tEnd = curve.getTangentAt(1);
  const rEnd = Math.max(0.004, radiusAtT(1));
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
  geo.computeVertexNormals();
  return geo;
}

function mergeClean(geos: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const nonIndexed = geos.map((g) => {
    const clean = g.index ? g.toNonIndexed() : g.clone();
    // Keep only position and normal so mergeGeometries never complains about mismatched attributes
    for (const key of Object.keys(clean.attributes)) {
      if (key !== 'position' && key !== 'normal') {
        clean.deleteAttribute(key);
      }
    }
    clean.computeVertexNormals();
    return clean;
  });
  const merged = mergeGeometries(nonIndexed, false);
  if (!merged) throw new Error('Failed to merge geometries');
  merged.computeVertexNormals();
  return merged;
}

// ============================================================================
// ANATOMICAL PACK BUILDERS
// ============================================================================

function buildCortexPack(): Record<string, THREE.BufferGeometry> {
  const meshes: Record<string, THREE.BufferGeometry> = {};

  for (const hemi of [-1, 1] as const) {
    const prefix = hemi === -1 ? 'L' : 'R';
    const seedOffset = hemi === -1 ? 0 : 1.9;

    // Frontal lobe: anterior-superior convexity + orbital floor
    meshes[`${prefix}_cortex_frontal`] = createOrganicLobe({
      radius: [0.34, 0.34, 0.43],
      center: [hemi * 0.31, 0.22, 0.37],
      rotation: [0.12, hemi * -0.08, hemi * -0.06],
      detail: 42,
      hemi,
      medialClipX: 0.03,
      gyriStrength: 1.0,
      gyriSeed: 0.3 + seedOffset,
      taper: (v) => {
        // Taper gently toward frontal pole (+z) and flatten orbital base (-y)
        if (v.z > 0) {
          const f = 1 - 0.24 * v.z * v.z;
          v.x *= f;
          v.y *= 1 - 0.18 * v.z * v.z;
        }
        if (v.y < -0.25) {
          v.y = -0.25 + (v.y + 0.25) * 0.55;
        }
      },
    });

    // Parietal lobe: superior-posterior dome behind central sulcus
    meshes[`${prefix}_cortex_parietal`] = createOrganicLobe({
      radius: [0.34, 0.31, 0.37],
      center: [hemi * 0.32, 0.31, -0.21],
      rotation: [-0.14, hemi * 0.06, hemi * -0.08],
      detail: 40,
      hemi,
      medialClipX: 0.03,
      gyriStrength: 1.0,
      gyriSeed: 2.7 + seedOffset,
      taper: (v) => {
        if (v.y > 0) v.x *= 1 - 0.14 * v.y;
      },
    });

    // Temporal lobe: inferior-lateral thumb projecting anteriorly beneath Sylvian fissure
    meshes[`${prefix}_cortex_temporal`] = createOrganicLobe({
      radius: [0.22, 0.20, 0.42],
      center: [hemi * 0.47, -0.06, 0.02],
      rotation: [-0.22, hemi * 0.16, hemi * 0.12],
      detail: 38,
      hemi,
      medialClipX: 0.14,
      gyriStrength: 0.95,
      gyriSeed: 5.1 + seedOffset,
      taper: (v) => {
        // Taper anterior temporal pole
        if (v.z > 0.1) {
          const t = (v.z - 0.1) / 0.9;
          v.x *= 1 - 0.32 * t * t;
          v.y *= 1 - 0.28 * t * t;
        }
      },
    });

    // Occipital lobe: posterior visual pole resting over tentorium cerebelli
    meshes[`${prefix}_cortex_occipital`] = createOrganicLobe({
      radius: [0.26, 0.25, 0.30],
      center: [hemi * 0.24, 0.05, -0.58],
      rotation: [-0.18, hemi * 0.12, 0],
      detail: 36,
      hemi,
      medialClipX: 0.03,
      gyriStrength: 0.95,
      gyriSeed: 7.4 + seedOffset,
      taper: (v) => {
        // Pointed occipital pole & slightly concave tentorial base
        if (v.z < 0) {
          const t = -v.z;
          v.x *= 1 - 0.34 * t * t;
          v.y *= 1 - 0.28 * t * t;
        }
        if (v.y < -0.2) {
          v.y = -0.2 + (v.y + 0.2) * 0.65;
        }
      },
    });

    // Insular cortex: buried triangular lobe deep inside Sylvian fissure
    meshes[`${prefix}_cortex_insula`] = createOrganicLobe({
      radius: [0.08, 0.14, 0.22],
      center: [hemi * 0.34, 0.03, 0.09],
      rotation: [0.1, hemi * -0.1, 0],
      detail: 28,
      gyriStrength: 0.55,
      gyriSeed: 9.2 + seedOffset,
    });
  }

  return meshes;
}

function buildMidbrainBrainstemPack(): Record<string, THREE.BufferGeometry> {
  // Midbrain tegmentum + paired flaring cerebral peduncles
  const tegmentumCore = createOrganicLobe({
    radius: [0.12, 0.10, 0.11],
    center: [0, -0.18, -0.12],
    rotation: [0.22, 0, 0],
    detail: 28,
  });
  const leftPeduncle = createCappedTube(
    [
      [-0.06, -0.25, -0.10],
      [-0.085, -0.17, -0.075],
      [-0.11, -0.09, -0.055],
    ],
    (t) => 0.052 + t * 0.014,
    24,
    14,
  );
  const rightPeduncle = createCappedTube(
    [
      [0.06, -0.25, -0.10],
      [0.085, -0.17, -0.075],
      [0.11, -0.09, -0.055],
    ],
    (t) => 0.052 + t * 0.014,
    24,
    14,
  );

  // Tectum: four colliculi on dorsal midbrain
  const colliculi = [
    createOrganicLobe({ radius: [0.042, 0.036, 0.04], center: [-0.04, -0.135, -0.205], detail: 18 }),
    createOrganicLobe({ radius: [0.042, 0.036, 0.04], center: [0.04, -0.135, -0.205], detail: 18 }),
    createOrganicLobe({ radius: [0.038, 0.032, 0.036], center: [-0.038, -0.195, -0.212], detail: 18 }),
    createOrganicLobe({ radius: [0.038, 0.032, 0.036], center: [0.038, -0.195, -0.212], detail: 18 }),
  ];

  // Substantia nigra: paired oblique crescent bands
  const snLeft = createOrganicLobe({
    radius: [0.052, 0.038, 0.022],
    center: [-0.062, -0.175, -0.082],
    rotation: [0.28, 0.35, -0.2],
    detail: 20,
  });
  const snRight = createOrganicLobe({
    radius: [0.052, 0.038, 0.022],
    center: [0.062, -0.175, -0.082],
    rotation: [0.28, -0.35, 0.2],
    detail: 20,
  });

  // Pons: bulging belly with subtle midline basilar groove
  const pons = createOrganicLobe({
    radius: [0.165, 0.115, 0.135],
    center: [0, -0.34, -0.125],
    rotation: [0.12, 0, 0],
    detail: 34,
    taper: (v) => {
      // Midline basilar sulcus indentation on anterior face (+z)
      if (v.z > 0.25) {
        const groove = Math.exp(-Math.pow(v.x / 0.24, 2)) * 0.14 * v.z;
        v.z -= groove;
      }
    },
  });

  // Medulla oblongata: tapering caudal brainstem with ventral pyramids
  const medulla = createCappedTube(
    [
      [0, -0.42, -0.15],
      [0, -0.54, -0.175],
      [0, -0.69, -0.195],
    ],
    (t) => 0.095 - t * 0.038,
    28,
    20,
  );

  // Cerebellum: paired folia-textured hemispheres + central vermis
  const buildCerebellarHemi = (hemi: -1 | 1) => {
    const geo = new THREE.SphereGeometry(1, 36, 28);
    const pos = geo.attributes.position;
    const v = new THREE.Vector3();
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i);
      v.x *= 0.24;
      v.y *= 0.155;
      v.z *= 0.21;
      // Horizontal cerebellar folia striations
      const folia = Math.sin(v.y * 125.0 + v.z * 22.0) * 0.008;
      const n = v.clone().normalize();
      v.addScaledVector(n, folia);
      v.x += hemi * 0.20;
      v.y += -0.37;
      v.z += -0.43;
      pos.setXYZ(i, v.x, v.y, v.z);
    }
    geo.computeVertexNormals();
    return geo;
  };
  const vermis = createOrganicLobe({
    radius: [0.085, 0.135, 0.17],
    center: [0, -0.36, -0.41],
    detail: 24,
  });

  // Oculomotor nerves (CN III) exiting interpeduncular fossa
  const cn3Left = createCappedTube(
    [
      [-0.025, -0.20, -0.075],
      [-0.048, -0.19, 0.01],
      [-0.075, -0.175, 0.115],
    ],
    () => 0.014,
    20,
    12,
  );
  const cn3Right = createCappedTube(
    [
      [0.025, -0.20, -0.075],
      [0.048, -0.19, 0.01],
      [0.075, -0.175, 0.115],
    ],
    () => 0.014,
    20,
    12,
  );

  return {
    M_midbrain_tegmentum: mergeClean([tegmentumCore, leftPeduncle, rightPeduncle]),
    M_midbrain_tectum: mergeClean(colliculi),
    M_midbrain_substantia_nigra: mergeClean([snLeft, snRight]),
    M_brainstem_pons: pons,
    M_brainstem_medulla: medulla,
    M_cerebellum: mergeClean([buildCerebellarHemi(-1), buildCerebellarHemi(1), vermis]),
    M_cranial_nerves_oculomotor: mergeClean([cn3Left, cn3Right]),
  };
}

function buildDeepNucleiPack(): Record<string, THREE.BufferGeometry> {
  // Bilateral ovoid thalami
  const leftThalamus = createOrganicLobe({
    radius: [0.095, 0.09, 0.155],
    center: [-0.105, 0.02, -0.065],
    rotation: [0.08, -0.12, 0],
    detail: 28,
  });
  const rightThalamus = createOrganicLobe({
    radius: [0.095, 0.09, 0.155],
    center: [0.105, 0.02, -0.065],
    rotation: [0.08, 0.12, 0],
    detail: 28,
  });

  // Hypothalamus + infundibular stalk + pituitary
  const hypothalamus = createOrganicLobe({
    radius: [0.075, 0.058, 0.082],
    center: [0, -0.068, 0.052],
    detail: 22,
  });
  const stalk = createCappedTube(
    [
      [0, -0.095, 0.065],
      [0, -0.145, 0.082],
      [0, -0.175, 0.09],
    ],
    (t) => 0.022 - t * 0.008,
    14,
    12,
  );
  const pituitary = createOrganicLobe({
    radius: [0.048, 0.036, 0.04],
    center: [0, -0.195, 0.095],
    detail: 20,
  });

  // Sweeping C-curved Hippocampus + Fornix arch (L & R)
  const buildHippocampus = (hemi: -1 | 1) =>
    createCappedTube(
      [
        [hemi * 0.21, -0.14, 0.03],
        [hemi * 0.26, -0.135, -0.09],
        [hemi * 0.23, -0.065, -0.21],
        [hemi * 0.13, 0.065, -0.20],
        [hemi * 0.055, 0.135, -0.06],
        [hemi * 0.045, 0.085, 0.075],
      ],
      (t) => {
        // Thick anterior pes hippocampi tapering into slender fornix arch
        if (t < 0.35) return 0.054 - t * 0.03;
        return Math.max(0.02, 0.042 - (t - 0.35) * 0.034);
      },
      48,
      16,
    );

  // Almond-shaped Amygdalae anterior to hippocampal head
  const leftAmygdala = createOrganicLobe({
    radius: [0.056, 0.048, 0.052],
    center: [-0.215, -0.132, 0.095],
    detail: 22,
  });
  const rightAmygdala = createOrganicLobe({
    radius: [0.056, 0.048, 0.052],
    center: [0.215, -0.132, 0.095],
    detail: 22,
  });

  // Left Caudate Nucleus (classic C-curve: large head, arching body, slender tail)
  const leftCaudate = createCappedTube(
    [
      [-0.125, 0.08, 0.22],
      [-0.145, 0.165, 0.08],
      [-0.165, 0.155, -0.11],
      [-0.215, 0.05, -0.22],
      [-0.255, -0.08, -0.13],
      [-0.245, -0.115, 0.02],
    ],
    (t) => {
      if (t < 0.22) return 0.068 - t * 0.05;
      return Math.max(0.016, 0.056 * Math.pow(1 - (t - 0.22) / 0.82, 1.35));
    },
    52,
    16,
  );

  // Left Lentiform Nucleus (Putamen + Globus Pallidus wedge)
  const leftPutamen = createOrganicLobe({
    radius: [0.068, 0.105, 0.175],
    center: [-0.265, 0.028, 0.045],
    rotation: [0.08, 0.12, -0.12],
    detail: 26,
  });
  const leftGlobusPallidus = createOrganicLobe({
    radius: [0.048, 0.072, 0.105],
    center: [-0.215, 0.015, 0.035],
    rotation: [0.05, 0.1, -0.1],
    detail: 22,
  });

  // Ventricular System: paired lateral ventricles + 3rd + aqueduct + 4th
  const buildLateralVentricle = (hemi: -1 | 1) => {
    const mainArch = createCappedTube(
      [
        [hemi * 0.08, 0.11, 0.29],
        [hemi * 0.095, 0.19, 0.06],
        [hemi * 0.14, 0.15, -0.19],
        [hemi * 0.21, -0.02, -0.21],
        [hemi * 0.24, -0.11, -0.02],
      ],
      (t) => (t < 0.15 ? 0.044 : t > 0.7 ? 0.026 : 0.048),
      44,
      14,
    );
    const occipitalHorn = createCappedTube(
      [
        [hemi * 0.14, 0.13, -0.20],
        [hemi * 0.15, 0.08, -0.35],
        [hemi * 0.13, 0.05, -0.45],
      ],
      (t) => 0.036 * (1 - 0.65 * t),
      18,
      12,
    );
    return mergeClean([mainArch, occipitalHorn]);
  };
  const thirdVentricle = createOrganicLobe({
    radius: [0.022, 0.075, 0.11],
    center: [0, 0.01, -0.03],
    detail: 18,
  });
  const aqueductAndFourth = createCappedTube(
    [
      [0, -0.04, -0.12],
      [0, -0.17, -0.175],
      [0, -0.34, -0.23],
      [0, -0.48, -0.22],
    ],
    (t) => (t > 0.45 && t < 0.85 ? 0.042 : 0.015),
    26,
    12,
  );

  return {
    L_deep_thalamus: leftThalamus,
    R_deep_thalamus: rightThalamus,
    M_deep_hypothalamus_pituitary: mergeClean([hypothalamus, stalk, pituitary]),
    L_deep_hippocampus: buildHippocampus(-1),
    R_deep_hippocampus: buildHippocampus(1),
    L_deep_amygdala: leftAmygdala,
    R_deep_amygdala: rightAmygdala,
    L_deep_caudate: leftCaudate,
    L_deep_lentiform: mergeClean([leftPutamen, leftGlobusPallidus]),
    M_deep_ventricles: mergeClean([
      buildLateralVentricle(-1),
      buildLateralVentricle(1),
      thirdVentricle,
      aqueductAndFourth,
    ]),
  };
}

function buildWhiteMatterPack(): Record<string, THREE.BufferGeometry> {
  // Corpus Callosum: wide commissural arch spanning L <-> R
  const callosalRibs: THREE.BufferGeometry[] = [];
  for (let i = -3; i <= 3; i++) {
    const x = i * 0.055;
    const archLift = 0.025 * Math.cos((i / 3) * Math.PI * 0.5);
    callosalRibs.push(
      createCappedTube(
        [
          [x, 0.11 + archLift, 0.29],
          [x, 0.21 + archLift, 0.32],
          [x, 0.265 + archLift, 0.08],
          [x, 0.235 + archLift, -0.18],
          [x, 0.165 + archLift, -0.29],
        ],
        (t) => (t < 0.2 || t > 0.8 ? 0.046 : 0.038),
        32,
        12,
      ),
    );
  }

  // Internal Capsule & Corticospinal Tract (Left): fanning corona radiata converging into crus cerebri
  const csStrands: THREE.BufferGeometry[] = [
    createCappedTube(
      [
        [-0.36, 0.44, 0.14],
        [-0.25, 0.24, 0.08],
        [-0.175, 0.03, 0.01],
        [-0.10, -0.17, -0.07],
        [-0.045, -0.38, -0.12],
        [-0.025, -0.58, -0.16],
      ],
      (t) => 0.032 - t * 0.012,
      36,
      12,
    ),
    createCappedTube(
      [
        [-0.24, 0.49, 0.05],
        [-0.19, 0.26, 0.03],
        [-0.165, 0.03, -0.01],
        [-0.095, -0.17, -0.075],
        [-0.042, -0.38, -0.125],
      ],
      (t) => 0.03 - t * 0.01,
      34,
      12,
    ),
    createCappedTube(
      [
        [-0.44, 0.32, 0.04],
        [-0.28, 0.17, 0.03],
        [-0.185, 0.02, 0.0],
        [-0.105, -0.17, -0.07],
      ],
      (t) => 0.028 - t * 0.008,
      30,
      12,
    ),
  ];

  return {
    M_wm_corpus_callosum: mergeClean(callosalRibs),
    L_wm_corticospinal: mergeClean(csStrands),
  };
}

function buildVasculaturePack(): Record<string, THREE.BufferGeometry> {
  const arteries: THREE.BufferGeometry[] = [];

  // Paired vertebral arteries uniting into basilar trunk along ventral pons
  for (const h of [-1, 1] as const) {
    arteries.push(
      createCappedTube(
        [
          [h * 0.075, -0.66, -0.15],
          [h * 0.045, -0.53, -0.11],
          [0, -0.43, -0.06],
        ],
        () => 0.016,
        18,
        10,
      ),
    );
  }
  // Basilar artery
  arteries.push(
    createCappedTube(
      [
        [0, -0.43, -0.06],
        [0, -0.31, -0.015],
        [0, -0.19, -0.025],
      ],
      () => 0.02,
      20,
      12,
    ),
  );

  // Circle of Willis ring + ACA, MCA, PCA branches
  for (const h of [-1, 1] as const) {
    // PCA sweeping around midbrain
    arteries.push(
      createCappedTube(
        [
          [0, -0.19, -0.025],
          [h * 0.09, -0.18, -0.06],
          [h * 0.16, -0.15, -0.19],
          [h * 0.14, -0.07, -0.42],
        ],
        (t) => 0.015 * (1 - 0.35 * t),
        24,
        10,
      ),
    );
    // PComm connecting PCA to ICA
    arteries.push(
      createCappedTube(
        [
          [h * 0.075, -0.18, -0.045],
          [h * 0.095, -0.165, 0.035],
          [h * 0.105, -0.145, 0.105],
        ],
        () => 0.011,
        14,
        10,
      ),
    );
    // Internal Carotid rising to bifurcation
    arteries.push(
      createCappedTube(
        [
          [h * 0.115, -0.29, 0.10],
          [h * 0.115, -0.20, 0.11],
          [h * 0.105, -0.145, 0.105],
        ],
        () => 0.019,
        16,
        10,
      ),
    );
    // MCA sweeping laterally into Sylvian fissure
    arteries.push(
      createCappedTube(
        [
          [h * 0.105, -0.145, 0.105],
          [h * 0.25, -0.115, 0.115],
          [h * 0.38, -0.03, 0.095],
          [h * 0.44, 0.08, -0.04],
        ],
        (t) => 0.017 * (1 - 0.38 * t),
        26,
        10,
      ),
    );
    // ACA sweeping anteriorly and over corpus callosum (pericallosal)
    arteries.push(
      createCappedTube(
        [
          [h * 0.105, -0.145, 0.105],
          [h * 0.03, -0.115, 0.20],
          [h * 0.022, 0.08, 0.35],
          [h * 0.022, 0.26, 0.24],
          [h * 0.022, 0.28, -0.06],
        ],
        (t) => 0.014 * (1 - 0.35 * t),
        28,
        10,
      ),
    );
  }

  // Anterior Communicating Artery (AComm)
  arteries.push(
    createCappedTube(
      [
        [-0.03, -0.115, 0.20],
        [0, -0.115, 0.205],
        [0.03, -0.115, 0.20],
      ],
      () => 0.011,
      8,
      10,
    ),
  );

  return {
    M_vasc_circle_of_willis: mergeClean(arteries),
  };
}

// ============================================================================
// GLB SERIALIZER WITH MESHOPT COMPRESSION
// ============================================================================

async function exportPackGlb(
  packId: PackId,
  label: string,
  primaryLayer: PrimaryLayerId,
  isOverlay: boolean,
  meshes: Record<string, THREE.BufferGeometry>,
): Promise<PackManifestEntry> {
  const doc = new Document();
  const buffer = doc.createBuffer();
  const scene = doc.createScene(packId);
  const material = doc
    .createMaterial(`${packId}_base_mat`)
    .setBaseColorFactor([0.82, 0.84, 0.88, 1])
    .setRoughnessFactor(0.58)
    .setMetallicFactor(0.02);

  let totalTriangles = 0;
  const meshNodes = Object.keys(meshes);

  for (const [nodeName, geo] of Object.entries(meshes)) {
    const posAttr = geo.attributes.position as THREE.BufferAttribute;
    const normAttr = geo.attributes.normal as THREE.BufferAttribute;

    const posArray = new Float32Array(posAttr.array);
    const normArray = new Float32Array(normAttr.array);

    const posAccessor = doc
      .createAccessor(`${nodeName}_pos`)
      .setType('VEC3')
      .setArray(posArray)
      .setBuffer(buffer);
    const normAccessor = doc
      .createAccessor(`${nodeName}_norm`)
      .setType('VEC3')
      .setArray(normArray)
      .setBuffer(buffer);

    const prim = doc
      .createPrimitive()
      .setAttribute('POSITION', posAccessor)
      .setAttribute('NORMAL', normAccessor)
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
      totalTriangles += geo.index.count / 3;
    } else {
      totalTriangles += posAttr.count / 3;
    }

    const mesh = doc.createMesh(nodeName).addPrimitive(prim);
    const node = doc.createNode(nodeName).setMesh(mesh);
    scene.addChild(node);
  }

  // Apply real Meshopt (EXT_meshopt_compression) quantization + compression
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
  const outPath = path.join(OUT_DIR, fileName);
  fs.writeFileSync(outPath, glbBytes);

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
  await MeshoptEncoder.ready;
  fs.mkdirSync(OUT_DIR, { recursive: true });

  const packs: PackManifestEntry[] = [
    await exportPackGlb('cortex', 'Cortical Lobes', 'cortical', false, buildCortexPack()),
    await exportPackGlb(
      'midbrain_brainstem',
      'Midbrain, Brainstem & Cerebellum',
      'midbrain',
      false,
      buildMidbrainBrainstemPack(),
    ),
    await exportPackGlb('deep_nuclei', 'Deep Subcortical Nuclei', 'deep', false, buildDeepNucleiPack()),
    await exportPackGlb('white_matter', 'White Matter Tracts', 'deep', true, buildWhiteMatterPack()),
    await exportPackGlb('vasculature', 'Cerebral Vasculature', 'deep', true, buildVasculaturePack()),
  ];

  const manifest: AtlasManifest = {
    schemaVersion: '1.0.0',
    coordinateSpace: 'MNI152_RAS_NORMALIZED',
    generatedAt: new Date().toISOString(),
    packs,
  };

  fs.writeFileSync(path.join(OUT_DIR, 'manifest.json'), JSON.stringify(manifest, null, 2));

  console.log('Generated modular Meshopt-compressed GLB packs:');
  for (const p of packs) {
    console.log(
      `  • ${p.id.padEnd(20)} ${String(p.meshNodes.length).padStart(2)} meshes | ${String(
        p.triangleCount,
      ).padStart(6)} tris | ${(p.byteSize / 1024).toFixed(1)} KB`,
    );
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
