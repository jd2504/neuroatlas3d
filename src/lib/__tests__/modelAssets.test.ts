import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import * as THREE from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { loadDistanceFields } from '../../../assets-pipeline/derived';
import { mni305ToMni152, mniMmToScene } from '../../../assets-pipeline/gifti';
import {
  type CheckMesh,
  MIN_VISIBLE_FRACTION,
  loadPackMeshes,
  quizSurroundings,
  signedVolume,
  visibleFraction,
} from '../../../assets-pipeline/mesh-checks';
import { ATLAS_STRUCTURES } from '../../data/atlasCatalog';
import modelVersion from '../../data/generatedModelVersion.json';
import { ORIENTATION_PRESETS } from '../../store/useAtlasStore';
import { migrateMirroredView } from '../bookmarksDb';
import { raycastVisiblePart } from '../clippedRaycast';
import { CURATED_VIEWS } from '../../data/curatedViews';
import { CAP_ORDER, findStructuresNearSlice, getCapPose } from '../sliceUtils';
import { needsGhostedSurroundings } from '../studyLogic';

const MODEL_DIR = path.resolve(process.cwd(), 'public/models');
let meshes: CheckMesh[] = [];
const mesh = (name: string) => meshes.find((m) => m.name === name)!;

beforeAll(async () => {
  meshes = await loadPackMeshes(MODEL_DIR);
});

/** Horizontal screen position of a structure from an orientation button; larger is further right. */
function screenX(view: keyof typeof ORIENTATION_PRESETS, name: string): number {
  const { position, target } = ORIENTATION_PRESETS[view];
  const eye = new THREE.Vector3(...position);
  const forward = new THREE.Vector3(...target).sub(eye).normalize();
  const right = forward.clone().cross(new THREE.Vector3(0, 1, 0)).normalize();
  return new THREE.Vector3(...mesh(name).center).sub(eye).dot(right);
}

describe('Model orientation', () => {
  it('maps patient space to the scene without a reflection', () => {
    const o = new THREE.Vector3(...mniMmToScene(0, 0, 0));
    const axis = (x: number, y: number, z: number) =>
      new THREE.Vector3(...mniMmToScene(x, y, z)).sub(o);
    const handedness = axis(100, 0, 0).cross(axis(0, 100, 0)).dot(axis(0, 0, 100));
    expect(handedness).toBeCloseTo(1);
  });

  it('shows the front of the brain on the correct side in both lateral views', () => {
    expect(screenX('L', 'L_ctx_frontalpole')).toBeLessThan(screenX('L', 'L_ctx_lateraloccipital'));
    expect(screenX('R', 'R_ctx_frontalpole')).toBeGreaterThan(
      screenX('R', 'R_ctx_lateraloccipital'),
    );
  });

  it('shows the patient left hemisphere on the viewer right from the front, and left from behind', () => {
    expect(screenX('A', 'L_ctx_precentral')).toBeGreaterThan(screenX('A', 'R_ctx_precentral'));
    expect(screenX('P', 'L_ctx_precentral')).toBeLessThan(screenX('P', 'R_ctx_precentral'));
  });

  it('lists structures from the side named by a sagittal slice', () => {
    const near = findStructuresNearSlice('sagittal', 0.35, ATLAS_STRUCTURES); // X = +35 mm, right
    expect(near.length).toBeGreaterThan(0);
    expect(near.every((s) => s.hemisphere !== 'left')).toBe(true);
  });

  it('looks at the exposed left medial surface in the medial sagittal view', () => {
    const view = CURATED_VIEWS.find((v) => v.id === 'preset_medial_sagittal')!;
    expect(view.hemispheres).toEqual({ left: true, right: false });
    expect(Math.sign(view.camera.position[0])).toBe(-Math.sign(mesh('L_ctx_precentral').center[0]));
  });

  it('reframes views saved on the mirrored model without touching their other settings', () => {
    const old = { ...CURATED_VIEWS[0], camera: { position: [1, 2, 3], target: [0.5, 0, 0] } };
    const moved = migrateMirroredView(old as (typeof CURATED_VIEWS)[number]);
    expect(moved.camera).toEqual({ position: [-1, 2, 3], target: [-0.5, 0, 0] });
    expect(moved.hemispheres).toEqual(old.hemispheres);
  });
});

describe('Model surfaces', () => {
  it('has outward-facing surfaces on every closed structure', () => {
    // Cortical parcels are open patches of one surface, so each hemisphere is checked as a whole
    const closed = meshes.filter((m) => m.pack !== 'cortex');
    expect(closed).toHaveLength(111);
    expect(closed.filter((m) => signedVolume(m) <= 0).map((m) => m.name)).toEqual([]);
    for (const side of ['L_', 'R_']) {
      const parts = meshes.filter((m) => m.pack === 'cortex' && m.name.startsWith(side));
      const [cx, cy, cz] = mesh(`${side}ctx_insula`).center;
      const volume = parts.reduce(
        (sum, m) => sum + signedVolume({ ...m, tris: m.tris.map((v, i) => v - [cx, cy, cz][i % 3]) }),
        0,
      );
      expect(volume).toBeGreaterThan(0);
    }
  });

  it('records the content hash of the shipped models, so caches cannot serve old ones', () => {
    const hash = createHash('sha256');
    for (const pack of [
      'cortex',
      'midbrain_brainstem',
      'deep_nuclei',
      'white_matter',
      'vasculature',
      'cortex_caps',
    ]) {
      hash.update(fs.readFileSync(path.join(MODEL_DIR, `${pack}.glb`)));
    }
    expect(hash.digest('hex').slice(0, 12)).toBe(modelVersion.version);
  });

  it('ships watertight outward-facing pial and white shells for cortical grey/white cut contrast', async () => {
    const { NodeIO } = await import('@gltf-transform/core');
    const { EXTMeshoptCompression, KHRMeshQuantization } = await import('@gltf-transform/extensions');
    const { MeshoptDecoder } = await import('meshoptimizer');
    await MeshoptDecoder.ready;
    const io = new NodeIO()
      .registerExtensions([EXTMeshoptCompression, KHRMeshQuantization])
      .registerDependencies({ 'meshopt.decoder': MeshoptDecoder });
    const doc = await io.read(path.join(MODEL_DIR, 'cortex_caps.glb'));
    const volumes: Record<string, number> = {};
    for (const node of doc.getRoot().listNodes()) {
      const prim = node.getMesh()!.listPrimitives()[0];
      const pos = prim.getAttribute('POSITION')!.getArray()!;
      const idx = prim.getIndices()!.getArray()!;
      const tris = new Float32Array(idx.length * 3);
      const edgeCount = new Map<string, number>();
      for (let i = 0; i < idx.length; i += 3) {
        const a = idx[i];
        const b = idx[i + 1];
        const c = idx[i + 2];
        for (let k = 0; k < 3; k++) {
          tris[i * 3 + k] = pos[a * 3 + k];
          tris[i * 3 + 3 + k] = pos[b * 3 + k];
          tris[i * 3 + 6 + k] = pos[c * 3 + k];
        }
        for (const [u, w] of [[a, b], [b, c], [c, a]]) {
          const key = u < w ? `${u}:${w}` : `${w}:${u}`;
          edgeCount.set(key, (edgeCount.get(key) ?? 0) + 1);
        }
      }
      expect([...edgeCount.values()].filter((n) => n !== 2), node.getName()).toHaveLength(0);
      const vol = signedVolume({ name: node.getName(), pack: 'cortex', tris, center: [0, 0, 0] });
      expect(vol, node.getName()).toBeGreaterThan(0);
      volumes[node.getName()] = vol;
    }
    expect(Object.keys(volumes).sort()).toEqual(['pial_left', 'pial_right', 'white_left', 'white_right']);
    expect(volumes.white_left).toBeLessThan(volumes.pial_left);
    expect(volumes.white_right).toBeLessThan(volumes.pial_right);
  });

  it('keeps every highlighted quiz target in view, ghosting its surroundings where needed', () => {
    const hidden = ATLAS_STRUCTURES.filter((s) => {
      if (needsGhostedSurroundings(s.id)) return false; // nothing solid is drawn around these
      const m = mesh(s.meshNode);
      return (
        visibleFraction(m, quizSurroundings(m, meshes), s.cameraFocus.position) <
        MIN_VISIBLE_FRACTION
      );
    });
    expect(hidden.map((s) => s.id)).toEqual([]);
    for (const id of ['L_mb_substantia_nigra', 'L_mb_red_nucleus', 'M_deep_subthalamic']) {
      expect(needsGhostedSurroundings(id)).toBe(true);
    }
  }, 30_000);
});

describe('Anatomical placement in MNI152', () => {
  const toMm = (t: ArrayLike<number>, i: number): [number, number, number] => [
    -t[i] * 100,
    t[i + 2] * 100 - 18,
    t[i + 1] * 100 + 10,
  ];
  const share = (m: CheckMesh, test: (p: [number, number, number]) => boolean) => {
    let hit = 0;
    for (let i = 0; i < m.tris.length; i += 9) if (test(toMm(m.tris, i))) hit += 1;
    return hit / (m.tris.length / 9);
  };

  it('matches the worked example for the FreeSurfer MNI305 to MNI152 transform', () => {
    const [x, y, z] = mni305ToMni152(10, -20, 35);
    expect(x).toBeCloseTo(10.695, 1);
    expect(y).toBeCloseTo(-18.409, 1);
    expect(z).toBeCloseTo(36.137, 1);
  });

  it('keeps vessels and nerves out of brain tissue and tracts in white matter', () => {
    const distance = loadDistanceFields();
    const bad: string[] = [];
    for (const m of meshes) {
      const outside = m.name.includes('_vasc_') || (m.name.includes('_cn') && m.name !== 'M_cn2_optic');
      const tract = /_wm_(corticospinal|arcuate|optic_radiation|cingulum|uncinate)/.test(m.name);
      // the trigeminal root is counted from its attachment inside the pons, hence the 30% allowance
      if (outside && share(m, (p) => distance('tissue', p) < -1) > 0.3) bad.push(m.name);
      if (tract && share(m, (p) => distance('white', p) < 1) < 0.8) bad.push(m.name);
    }
    expect(bad).toEqual([]);
  });

  it('places nuclei at their atlas or published MNI coordinates', () => {
    const at: Record<string, [number, number, number]> = {
      L_mb_red_nucleus: [-4.2, -18.3, -8.2],
      R_mb_red_nucleus: [5.5, -18, -8.2],
      L_thal_lgn: [-23.6, -25.3, -5.8],
      R_thal_md: [5.9, -16.6, 7],
      M_wm_anterior_commissure: [0, -1.5, -7.5],
    };
    for (const [id, mm] of Object.entries(at)) {
      const [x, y, z] = toMm(mesh(id).center, 0);
      expect(Math.hypot(x - mm[0], y - mm[1], z - mm[2]), id).toBeLessThan(3);
    }
  });
});

describe('Cut faces and quiz ghosting', () => {
  it('ghosts left and right twins alike, including every thalamic nucleus', () => {
    for (const s of ATLAS_STRUCTURES) {
      const twin = s.id.replace(/^[LR]_/, (side) => (side === 'L_' ? 'R_' : 'L_'));
      expect(needsGhostedSurroundings(s.id), s.id).toBe(needsGhostedSurroundings(twin));
      if (s.system === 'thalamic_nuclei') expect(needsGhostedSurroundings(s.id), s.id).toBe(true);
    }
  });

  it('paints tracts and nuclei on top of the structures they run through', () => {
    const over = (inner: string, outer: string) =>
      expect(CAP_ORDER[inner], `${inner} over ${outer}`).toBeGreaterThan(CAP_ORDER[outer]);
    for (const outer of ['M_bs_pons_ventral', 'M_bs_medulla_pyramids', 'L_mb_peduncle', 'L_wm_internal_capsule']) {
      over('L_wm_corticospinal', outer);
    }
    over('L_mb_red_nucleus', 'M_mb_tegmentum');
    for (const s of ATLAS_STRUCTURES.filter((x) => x.id.startsWith('L_thal_'))) over(s.id, 'L_deep_thalamus');
  });

  it('covers the whole cut with a face no larger than the structure needs', () => {
    for (const [axis, k] of [['sagittal', 0], ['axial', 1], ['coronal', 2]] as const) {
      const pons = mesh('M_bs_pons_ventral');
      const lo = [Infinity, Infinity, Infinity];
      const hi = [-Infinity, -Infinity, -Infinity];
      pons.tris.forEach((v, i) => {
        lo[i % 3] = Math.min(lo[i % 3], v);
        hi[i % 3] = Math.max(hi[i % 3], v);
      });
      const middle = (lo[k] + hi[k]) / 2;
      const pose = getCapPose(pons.name, axis, axis === 'sagittal' ? -middle : middle)!;
      const corner = (sx: number, sy: number) =>
        new THREE.Vector3(sx * pose.scale[0], sy * pose.scale[1], 0)
          .applyEuler(new THREE.Euler(...pose.rotation))
          .add(new THREE.Vector3(...pose.position));
      const box = new THREE.Box3().setFromPoints([corner(0.5, 0.5), corner(-0.5, -0.5)]);
      for (let j = 0; j < 3; j++) {
        if (j === k) {
          expect(box.min.getComponent(j)).toBeCloseTo(middle, 5);
          continue;
        }
        expect(box.min.getComponent(j)).toBeLessThan(lo[j]);
        expect(box.max.getComponent(j)).toBeGreaterThan(hi[j]);
        expect(box.max.getComponent(j) - hi[j]).toBeLessThan(0.02);
      }
    }
  });
});

describe('Tapping a sliced model', () => {
  it('ignores the part removed by the slice', () => {
    const box = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1));
    const ray = new THREE.Raycaster(new THREE.Vector3(0, 5, 0), new THREE.Vector3(0, -1, 0));
    const whole: THREE.Intersection[] = [];
    raycastVisiblePart(box, null, ray, whole);
    expect(whole.length).toBeGreaterThan(0);

    const keepBelowZero = new THREE.Plane(new THREE.Vector3(0, -1, 0), 0);
    const sliced: THREE.Intersection[] = [];
    raycastVisiblePart(box, keepBelowZero, ray, sliced); // the top face at y = 0.5 is cut away
    expect(sliced).toEqual([]);
  });
});
