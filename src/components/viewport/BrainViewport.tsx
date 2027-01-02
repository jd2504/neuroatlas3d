import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import { ATLAS_STRUCTURES } from '../../data/atlasCatalog';
import { leavesGapInWhiteMatter, showsCorticalCut } from '../../lib/cutFaces';
import { DEFAULT_CAMERA, useAtlasStore } from '../../store/useAtlasStore';
import modelVersion from '../../data/generatedModelVersion.json';
import type { AtlasManifest, PackId } from '../../types/anatomy';
import { BrainPackMesh } from './BrainPackMesh';
import { CortexCutCaps } from './CortexCutCaps';

/** The content hash changes with the models, so caches can never pair old models with new code. */
const versionedUrl = (file: string) => `${file}?v=${modelVersion.version}`;

const FALLBACK_PACKS: { id: PackId; file: string }[] = [
  { id: 'cortex', file: '/models/cortex.glb' },
  { id: 'midbrain_brainstem', file: '/models/midbrain_brainstem.glb' },
  { id: 'deep_nuclei', file: '/models/deep_nuclei.glb' },
  { id: 'white_matter', file: '/models/white_matter.glb' },
  { id: 'vasculature', file: '/models/vasculature.glb' },
];

/**
 * Smooth animated camera controller with frameloop="demand" invalidation.
 * Yields immediately if the user grabs the viewport to orbit/zoom manually.
 */
function CameraRig() {
  const controlsRef = useRef<OrbitControlsImpl | null>(null);
  const { camera, invalidate } = useThree();
  const cameraRequest = useAtlasStore((s) => s.cameraRequest);

  const animRef = useRef<{
    active: boolean;
    goalPos: THREE.Vector3;
    goalTarget: THREE.Vector3;
  }>({
    active: false,
    goalPos: new THREE.Vector3(...DEFAULT_CAMERA.position),
    goalTarget: new THREE.Vector3(...DEFAULT_CAMERA.target),
  });

  useEffect(() => {
    if (!cameraRequest) return;
    animRef.current.goalPos.set(...cameraRequest.position);
    animRef.current.goalTarget.set(...cameraRequest.target);
    animRef.current.active = true;
    invalidate();
  }, [cameraRequest, invalidate]);

  const setLiveCamera = useAtlasStore((s) => s.setLiveCamera);

  const syncCameraToStore = () => {
    const controls = controlsRef.current;
    if (!controls) return;
    setLiveCamera({
      position: [
        Number(camera.position.x.toFixed(3)),
        Number(camera.position.y.toFixed(3)),
        Number(camera.position.z.toFixed(3)),
      ],
      target: [
        Number(controls.target.x.toFixed(3)),
        Number(controls.target.y.toFixed(3)),
        Number(controls.target.z.toFixed(3)),
      ],
    });
  };

  useFrame((_, delta) => {
    const controls = controlsRef.current;
    if (!controls) return;

    if (animRef.current.active) {
      const alpha = 1 - Math.exp(-delta * 7.5);
      camera.position.lerp(animRef.current.goalPos, alpha);
      controls.target.lerp(animRef.current.goalTarget, alpha);
      controls.update();

      const posDist = camera.position.distanceTo(animRef.current.goalPos);
      const tgtDist = controls.target.distanceTo(animRef.current.goalTarget);
      if (posDist < 0.008 && tgtDist < 0.008) {
        camera.position.copy(animRef.current.goalPos);
        controls.target.copy(animRef.current.goalTarget);
        controls.update();
        animRef.current.active = false;
        syncCameraToStore();
      } else {
        invalidate();
      }
    }
  });

  return (
    <OrbitControls
      ref={controlsRef}
      makeDefault
      enableDamping
      dampingFactor={0.08}
      rotateSpeed={0.85}
      zoomSpeed={0.95}
      panSpeed={0.75}
      minDistance={0.62}
      maxDistance={4.8}
      target={DEFAULT_CAMERA.target}
      onStart={() => {
        animRef.current.active = false;
      }}
      onEnd={() => {
        syncCameraToStore();
      }}
      onChange={() => {
        invalidate();
      }}
    />
  );
}

/**
 * Outlines the active slicing plane. Each structure draws its own cut face (see BrainPackMesh).
 */
function SlicePlaneFrame({ plane }: { plane: THREE.Plane | null }) {
  const { invalidate } = useThree();

  const { position, quaternion } = useMemo(() => {
    if (!plane) {
      return {
        position: new THREE.Vector3(),
        quaternion: new THREE.Quaternion(),
      };
    }
    const pos = plane.normal.clone().multiplyScalar(-plane.constant);
    const quat = new THREE.Quaternion().setFromUnitVectors(
      new THREE.Vector3(0, 0, 1),
      plane.normal.clone().normalize(),
    );
    return { position: pos, quaternion: quat };
  }, [plane]);

  useEffect(() => {
    invalidate();
  }, [plane, invalidate]);

  if (!plane) return null;

  return (
    <group position={position} quaternion={quaternion}>
      {/* Subtle anatomical slice plane perimeter reticle */}
      <lineSegments renderOrder={12} raycast={() => null}>
        <edgesGeometry args={[new THREE.PlaneGeometry(1.85, 1.85)]} />
        <lineBasicMaterial color="#38bdf8" transparent opacity={0.35} />
      </lineSegments>
    </group>
  );
}

function BrainScene() {
  const manifest = useAtlasStore((s) => s.manifest);
  const layers = useAtlasStore((s) => s.layers);
  const systems = useAtlasStore((s) => s.systems);
  const sliceAxis = useAtlasStore((s) => s.sliceAxis);
  const sliceOffset = useAtlasStore((s) => s.sliceOffset);
  const sliceFlip = useAtlasStore((s) => s.sliceFlip);
  const selectStructure = useAtlasStore((s) => s.selectStructure);
  const { invalidate } = useThree();

  const clipPlane = useMemo(() => {
    if (sliceAxis === 'none') return null;
    const sign = sliceFlip ? -1 : 1;
    const normal =
      sliceAxis === 'axial'
        ? new THREE.Vector3(0, -sign, 0)
        : sliceAxis === 'coronal'
          ? new THREE.Vector3(0, 0, -sign)
          : new THREE.Vector3(sign, 0, 0); // scene +X is patient left
    return new THREE.Plane(normal, sign * sliceOffset);
  }, [sliceAxis, sliceOffset, sliceFlip]);

  useEffect(() => {
    invalidate();
  }, [layers, systems, clipPlane, invalidate]);

  const corticalCutShown = useAtlasStore(
    (s) => showsCorticalCut(s, 'left') || showsCorticalCut(s, 'right'),
  );

  const packsToMount = useMemo(() => {
    const entries = manifest?.packs ?? FALLBACK_PACKS;
    return entries.filter((pack) => {
      // Mount pack only when at least one structure in that pack is requested (true on-demand lazy loading)
      const structuresInPack = ATLAS_STRUCTURES.filter((s) => s.pack === pack.id);
      return structuresInPack.some(
        (s) =>
          (layers[s.layer] !== 'hidden' && systems[s.system]) ||
          // A hidden nucleus still marks its place in the white matter
          (corticalCutShown && leavesGapInWhiteMatter(s)),
      );
    });
  }, [manifest, layers, systems, corticalCutShown]);

  return (
    <>
      <color attach="background" args={['#0a0e14']} />

      {/* Three-point medical studio lighting for crisp sulcal depth & contrast */}
      <hemisphereLight args={['#dce8f5', '#1a2230', 0.85]} />
      <directionalLight position={[3.2, 4.0, 3.6]} intensity={1.35} color="#fff9f2" />
      <directionalLight position={[-3.6, 1.8, -2.5]} intensity={0.72} color="#b8d8f0" />
      <directionalLight position={[0.4, -3.0, 1.5]} intensity={0.42} color="#c2d4e8" />

      <group
        onPointerMissed={() => {
          selectStructure(null);
        }}
      >
        {packsToMount.map((pack) => (
          <BrainPackMesh
            key={pack.id}
            packId={pack.id}
            fileUrl={versionedUrl(pack.file)}
            clipPlane={clipPlane}
          />
        ))}
      </group>

      <CortexCutCaps
        fileUrl={versionedUrl('/models/cortex_caps.glb')}
        clipPlane={clipPlane}
        sliceAxis={sliceAxis}
        sliceOffset={sliceOffset}
      />
      <SlicePlaneFrame plane={clipPlane} />
      <CameraRig />
    </>
  );
}

export function BrainViewport() {
  const setManifest = useAtlasStore((s) => s.setManifest);

  useEffect(() => {
    fetch(versionedUrl('/models/manifest.json'))
      .then((r) => (r.ok ? r.json() : null))
      .then((data: AtlasManifest | null) => {
        if (data) setManifest(data);
      })
      .catch(() => {
        // Fallback pack paths remain active
      });
  }, [setManifest]);

  return (
    <div className="viewport-canvas-wrap" id="brain-viewport" aria-label="Interactive 3D Brain Viewport">
      <Canvas
        frameloop="demand"
        dpr={[1, 2]}
        camera={{
          position: DEFAULT_CAMERA.position,
          fov: 38,
          near: 0.08,
          far: 40,
        }}
        gl={{
          antialias: true,
          stencil: true,
          localClippingEnabled: true,
          powerPreference: 'high-performance',
        }}
      >
        <BrainScene />
      </Canvas>
    </div>
  );
}
