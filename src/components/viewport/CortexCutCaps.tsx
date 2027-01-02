import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { useThree } from '@react-three/fiber';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'meshoptimizer';
import { STRUCTURE_BY_ID } from '../../data/atlasCatalog';
import { sliceOffsetToScene } from '../../lib/sliceUtils';
import { isPinnedMode, needsGhostedSurroundings } from '../../lib/studyLogic';
import { useAtlasStore } from '../../store/useAtlasStore';
import type { ShadingMode, SliceAxis } from '../../types/anatomy';

interface CapMeshData {
  geometry: THREE.BufferGeometry;
  box: THREE.Box3;
}

type CapName = 'pial_left' | 'pial_right' | 'white_left' | 'white_right';
type LoadedCaps = Partial<Record<CapName, CapMeshData>>;

let capsCache: LoadedCaps | null = null;
let meshoptReadyPromise: Promise<void> | null = null;

const CAP_GEOMETRY = new THREE.PlaneGeometry(1, 1);
const noopRaycast = () => null;

const CAP_ROTATION: Record<Exclude<SliceAxis, 'none'>, [number, number, number]> = {
  sagittal: [0, Math.PI / 2, 0],
  axial: [-Math.PI / 2, 0, 0],
  coronal: [0, 0, 0],
};

const CORTEX_CUT_COLORS: Record<ShadingMode, { grey: string; white: string }> = {
  atlas: { grey: '#647080', white: '#dce3ec' },
  tissue: { grey: '#a99286', white: '#ebe2d3' },
  colorblind: { grey: '#6e7782', white: '#e4e8ee' },
};

function computeCapPose(box: THREE.Box3, axis: SliceAxis, offset: number) {
  if (axis === 'none') return null;
  const p = sliceOffsetToScene(axis, offset);
  const k = axis === 'sagittal' ? 0 : axis === 'axial' ? 1 : 2;
  const lo = box.min.getComponent(k);
  const hi = box.max.getComponent(k);
  if (p < lo || p > hi) return null;

  const size = [0, 1, 2].map((i) => box.max.getComponent(i) - box.min.getComponent(i) + 0.01);
  const position = [0, 1, 2].map((i) => (box.min.getComponent(i) + box.max.getComponent(i)) / 2) as [
    number,
    number,
    number,
  ];
  position[k] = p;
  const scale: [number, number, number] =
    axis === 'sagittal'
      ? [size[2], size[1], 1]
      : axis === 'axial'
        ? [size[0], size[2], 1]
        : [size[0], size[1], 1];
  return { position, rotation: CAP_ROTATION[axis], scale };
}

interface CapMaterials {
  stencilBack: THREE.MeshBasicMaterial;
  stencilFront: THREE.MeshBasicMaterial;
  cap: THREE.MeshStandardMaterial;
}

function createCapMaterials(colorHex: string, offsetUnits: number): CapMaterials {
  return {
    stencilBack: new THREE.MeshBasicMaterial({
      colorWrite: false,
      depthWrite: false,
      side: THREE.BackSide,
      stencilWrite: true,
      stencilRef: 0,
      stencilFunc: THREE.AlwaysStencilFunc,
      stencilFail: THREE.IncrementWrapStencilOp,
      stencilZFail: THREE.IncrementWrapStencilOp,
      stencilZPass: THREE.IncrementWrapStencilOp,
    }),
    stencilFront: new THREE.MeshBasicMaterial({
      colorWrite: false,
      depthWrite: false,
      side: THREE.FrontSide,
      stencilWrite: true,
      stencilRef: 0,
      stencilFunc: THREE.AlwaysStencilFunc,
      stencilFail: THREE.DecrementWrapStencilOp,
      stencilZFail: THREE.DecrementWrapStencilOp,
      stencilZPass: THREE.DecrementWrapStencilOp,
    }),
    cap: new THREE.MeshStandardMaterial({
      color: new THREE.Color(colorHex),
      roughness: 0.92,
      metalness: 0,
      side: THREE.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: 0,
      // Positive offsets nudge cortical ribbon behind closed deep/brainstem/tract caps (units <= 0)
      polygonOffsetUnits: offsetUnits,
      stencilWrite: true,
      stencilRef: 0,
      stencilFunc: THREE.NotEqualStencilFunc,
      stencilFail: THREE.ZeroStencilOp,
      stencilZFail: THREE.ZeroStencilOp,
      stencilZPass: THREE.ZeroStencilOp,
    }),
  };
}

function ShellCutCap({
  data,
  colorHex,
  offsetUnits,
  renderOrderBase,
  clipPlane,
  sliceAxis,
  sliceOffset,
}: {
  data: CapMeshData;
  colorHex: string;
  offsetUnits: number;
  renderOrderBase: number;
  clipPlane: THREE.Plane;
  sliceAxis: SliceAxis;
  sliceOffset: number;
}) {
  const { invalidate } = useThree();
  const [mats] = useState<CapMaterials>(() => createCapMaterials(colorHex, offsetUnits));
  const matsRef = useRef(mats);

  useEffect(() => {
    const bundle = matsRef.current;
    bundle.cap.color.set(colorHex);
    const planes = [clipPlane];
    bundle.stencilBack.clippingPlanes = planes;
    bundle.stencilFront.clippingPlanes = planes;
    invalidate();
  }, [colorHex, clipPlane, invalidate]);

  useEffect(() => {
    const bundle = matsRef.current;
    return () => {
      bundle.stencilBack.dispose();
      bundle.stencilFront.dispose();
      bundle.cap.dispose();
    };
  }, []);

  const pose = computeCapPose(data.box, sliceAxis, sliceOffset);
  if (!pose) return null;

  return (
    <group>
      <mesh
        geometry={data.geometry}
        material={mats.stencilBack}
        renderOrder={renderOrderBase}
        raycast={noopRaycast}
      />
      <mesh
        geometry={data.geometry}
        material={mats.stencilFront}
        renderOrder={renderOrderBase}
        raycast={noopRaycast}
      />
      <mesh
        geometry={CAP_GEOMETRY}
        material={mats.cap}
        position={pose.position}
        rotation={pose.rotation}
        scale={pose.scale}
        renderOrder={renderOrderBase + 1}
        raycast={noopRaycast}
      />
    </group>
  );
}

/**
 * Renders nested cortical grey-matter (pial) and white-matter cut faces when slicing a solid
 * cortical hemisphere. Loaded lazily from cortex_caps.glb on first slice.
 */
export function CortexCutCaps({
  fileUrl,
  clipPlane,
  sliceAxis,
  sliceOffset,
}: {
  fileUrl: string;
  clipPlane: THREE.Plane | null;
  sliceAxis: SliceAxis;
  sliceOffset: number;
}) {
  const [caps, setCaps] = useState<LoadedCaps>(() => capsCache ?? {});
  const { invalidate } = useThree();

  const layers = useAtlasStore((s) => s.layers);
  const systems = useAtlasStore((s) => s.systems);
  const hemispheres = useAtlasStore((s) => s.hemispheres);
  const isolatedId = useAtlasStore((s) => s.isolatedId);
  const hiddenStructureIds = useAtlasStore((s) => s.hiddenStructureIds);
  const shadingMode = useAtlasStore((s) => s.shadingMode);
  const studyOpen = useAtlasStore((s) => s.studyOpen);
  const studyMode = useAtlasStore((s) => s.studyMode);
  const studyTargetId = useAtlasStore((s) => s.studyTargetId);

  const pinnedId = studyOpen && isPinnedMode(studyMode) ? studyTargetId : null;
  const ghostAroundPin = pinnedId !== null && needsGhostedSurroundings(pinnedId);

  const showCaps =
    clipPlane !== null &&
    sliceAxis !== 'none' &&
    layers.cortical === 'solid' &&
    systems.cortex_lobe &&
    !isolatedId &&
    !ghostAroundPin;

  const hiddenCorticalSide = useMemo(() => {
    const hidden = { left: false, right: false };
    for (const id of hiddenStructureIds) {
      const s = STRUCTURE_BY_ID[id];
      if (s?.pack === 'cortex' && (s.hemisphere === 'left' || s.hemisphere === 'right')) {
        hidden[s.hemisphere] = true;
      }
    }
    return hidden;
  }, [hiddenStructureIds]);

  useEffect(() => {
    if (!showCaps) return;
    if (capsCache) {
      invalidate();
      return;
    }

    let cancelled = false;
    (async () => {
      if (!meshoptReadyPromise) meshoptReadyPromise = MeshoptDecoder.ready;
      await meshoptReadyPromise;
      if (cancelled) return;
      const loader = new GLTFLoader();
      loader.setMeshoptDecoder(MeshoptDecoder);
      loader.load(
        fileUrl,
        (gltf) => {
          if (cancelled) return;
          gltf.scene.updateMatrixWorld(true);
          const loaded: LoadedCaps = {};
          gltf.scene.traverse((obj) => {
            if ((obj as THREE.Mesh).isMesh) {
              const mesh = obj as THREE.Mesh;
              if (
                mesh.name === 'pial_left' ||
                mesh.name === 'pial_right' ||
                mesh.name === 'white_left' ||
                mesh.name === 'white_right'
              ) {
                const geometry = mesh.geometry.clone();
                geometry.applyMatrix4(mesh.matrixWorld);
                geometry.computeBoundingBox();
                loaded[mesh.name] = {
                  geometry,
                  box: geometry.boundingBox!.clone(),
                };
              }
            }
          });
          capsCache = loaded;
          setCaps(loaded);
          invalidate();
        },
        undefined,
        (err) => {
          console.error('Failed to load cortex_caps.glb:', err);
        },
      );
    })();

    return () => {
      cancelled = true;
    };
  }, [showCaps, fileUrl, invalidate]);

  if (!showCaps || !clipPlane) return null;

  const palette = CORTEX_CUT_COLORS[shadingMode];

  return (
    <group name="cortex_cut_caps">
      {hemispheres.left && !hiddenCorticalSide.left && caps.pial_left && caps.white_left && (
        <>
          <ShellCutCap
            data={caps.pial_left}
            colorHex={palette.grey}
            offsetUnits={12}
            renderOrderBase={2}
            clipPlane={clipPlane}
            sliceAxis={sliceAxis}
            sliceOffset={sliceOffset}
          />
          <ShellCutCap
            data={caps.white_left}
            colorHex={palette.white}
            offsetUnits={6}
            renderOrderBase={4}
            clipPlane={clipPlane}
            sliceAxis={sliceAxis}
            sliceOffset={sliceOffset}
          />
        </>
      )}
      {hemispheres.right && !hiddenCorticalSide.right && caps.pial_right && caps.white_right && (
        <>
          <ShellCutCap
            data={caps.pial_right}
            colorHex={palette.grey}
            offsetUnits={12}
            renderOrderBase={6}
            clipPlane={clipPlane}
            sliceAxis={sliceAxis}
            sliceOffset={sliceOffset}
          />
          <ShellCutCap
            data={caps.white_right}
            colorHex={palette.white}
            offsetUnits={6}
            renderOrderBase={8}
            clipPlane={clipPlane}
            sliceAxis={sliceAxis}
            sliceOffset={sliceOffset}
          />
        </>
      )}
    </group>
  );
}
