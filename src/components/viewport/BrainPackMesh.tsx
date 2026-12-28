import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { useThree, type ThreeEvent } from '@react-three/fiber';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'meshoptimizer';
import { STRUCTURE_BY_MESH_NODE } from '../../data/atlasCatalog';
import { useAtlasStore } from '../../store/useAtlasStore';
import type { AtlasStructure, LayerVisibilityMode, PackId } from '../../types/anatomy';

interface LoadedMeshEntry {
  nodeName: string;
  geometry: THREE.BufferGeometry;
  structure: AtlasStructure;
}

const packGeometryCache = new Map<PackId, LoadedMeshEntry[]>();
let meshoptReadyPromise: Promise<void> | null = null;

function ensureMeshoptReady(): Promise<void> {
  if (!meshoptReadyPromise) {
    meshoptReadyPromise = MeshoptDecoder.ready;
  }
  return meshoptReadyPromise;
}

/**
 * Fresnel rim + subtle translucent X-Ray shader for Ghost mode.
 * Depth-write disabled with view-angle rim shading eliminates alpha-sorting
 * artifacts on deeply folded cortical gyri/sulci while preserving anatomical landmarks.
 */
function createGhostMaterial(colorHex: string): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.FrontSide,
    uniforms: {
      uColor: { value: new THREE.Color(colorHex) },
      uOpacity: { value: 0.24 },
      uUseClip: { value: 0.0 },
      uClipNormal: { value: new THREE.Vector3(0, 1, 0) },
      uClipConstant: { value: 0.0 },
    },
    vertexShader: /* glsl */ `
      varying vec3 vNormalWorld;
      varying vec3 vViewDir;
      varying vec3 vWorldPos;
      void main() {
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        vWorldPos = worldPos.xyz;
        vNormalWorld = normalize(mat3(modelMatrix) * normal);
        vViewDir = normalize(cameraPosition - worldPos.xyz);
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uOpacity;
      uniform float uUseClip;
      uniform vec3 uClipNormal;
      uniform float uClipConstant;
      varying vec3 vNormalWorld;
      varying vec3 vViewDir;
      varying vec3 vWorldPos;
      void main() {
        if (uUseClip > 0.5 && dot(vWorldPos, uClipNormal) + uClipConstant < 0.0) {
          discard;
        }
        float ndotv = clamp(abs(dot(normalize(vNormalWorld), normalize(vViewDir))), 0.0, 1.0);
        float fresnel = pow(1.0 - ndotv, 2.35);
        vec3 rimTint = mix(uColor, vec3(0.75, 0.92, 0.98), 0.55);
        float alpha = clamp(0.055 + fresnel * uOpacity * 1.9, 0.04, 0.42);
        gl_FragColor = vec4(rimTint, alpha);
      }
    `,
  });
}

const noopRaycast = () => null;

interface SingleAnatomyMeshProps {
  entry: LoadedMeshEntry;
  effectiveMode: LayerVisibilityMode;
  isSelected: boolean;
  isHovered: boolean;
  isStudyPinned: boolean;
  clipPlane: THREE.Plane | null;
}

interface MaterialBundle {
  solid: THREE.MeshStandardMaterial;
  stencilBack: THREE.MeshBasicMaterial;
  stencilFront: THREE.MeshBasicMaterial;
  ghost: THREE.ShaderMaterial;
}

function createMaterialBundle(colorHex: string, system: AtlasStructure['system']): MaterialBundle {
  return {
    solid: new THREE.MeshStandardMaterial({
      color: new THREE.Color(colorHex),
      roughness: system === 'vasculature' ? 0.34 : system === 'ventricles' ? 0.25 : 0.62,
      metalness: 0.04,
      side: THREE.FrontSide,
    }),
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
    ghost: createGhostMaterial(colorHex),
  };
}

function SingleAnatomyMesh({
  entry,
  effectiveMode,
  isSelected,
  isHovered,
  isStudyPinned,
  clipPlane,
}: SingleAnatomyMeshProps) {
  const { structure, geometry } = entry;
  const shadingMode = useAtlasStore((s) => s.shadingMode);
  const selectStructure = useAtlasStore((s) => s.selectStructure);
  const focusStructure = useAtlasStore((s) => s.focusStructure);
  const setHoveredId = useAtlasStore((s) => s.setHoveredId);
  const { invalidate } = useThree();

  const baseColor = shadingMode === 'tissue' ? structure.tissueColor : structure.atlasColor;

  const [materials] = useState<MaterialBundle>(() =>
    createMaterialBundle(baseColor, structure.system),
  );
  const matsRef = useRef<MaterialBundle>(materials);

  useEffect(() => {
    const bundle = matsRef.current;
    bundle.solid.color.set(baseColor);
    if (isStudyPinned) {
      bundle.solid.emissive.set('#2dd4bf');
      bundle.solid.emissiveIntensity = 0.55;
    } else if (isSelected) {
      bundle.solid.emissive.set('#38bdf8');
      bundle.solid.emissiveIntensity = 0.38;
    } else if (isHovered) {
      bundle.solid.emissive.set('#94a3b8');
      bundle.solid.emissiveIntensity = 0.16;
    } else {
      bundle.solid.emissive.set('#000000');
      bundle.solid.emissiveIntensity = 0;
    }

    const planes = clipPlane ? [clipPlane] : [];
    bundle.solid.clippingPlanes = planes;
    bundle.stencilBack.clippingPlanes = planes;
    bundle.stencilFront.clippingPlanes = planes;
    bundle.solid.needsUpdate = true;

    bundle.ghost.uniforms.uColor.value.set(baseColor);
    bundle.ghost.uniforms.uUseClip.value = clipPlane ? 1.0 : 0.0;
    if (clipPlane) {
      bundle.ghost.uniforms.uClipNormal.value.copy(clipPlane.normal);
      bundle.ghost.uniforms.uClipConstant.value = clipPlane.constant;
    }
    invalidate();
  }, [baseColor, isSelected, isHovered, isStudyPinned, clipPlane, invalidate]);

  useEffect(() => {
    const bundle = matsRef.current;
    return () => {
      bundle.solid.dispose();
      bundle.stencilBack.dispose();
      bundle.stencilFront.dispose();
      bundle.ghost.dispose();
    };
  }, []);

  if (effectiveMode === 'hidden') return null;

  if (effectiveMode === 'ghost') {
    return (
      <mesh
        name={structure.meshNode}
        geometry={geometry}
        material={materials.ghost}
        renderOrder={10}
        // Pass-through raycasting: ghosted meshes never block taps to underlying opaque structures
        raycast={noopRaycast}
      />
    );
  }

  const handleClick = (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation();
    selectStructure(structure.id);
  };

  const handleDoubleClick = (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation();
    selectStructure(structure.id);
    focusStructure(structure.id);
  };

  const handlePointerOver = (e: ThreeEvent<PointerEvent>) => {
    e.stopPropagation();
    setHoveredId(structure.id);
    document.body.style.cursor = 'pointer';
  };

  const handlePointerOut = (e: ThreeEvent<PointerEvent>) => {
    e.stopPropagation();
    if (useAtlasStore.getState().hoveredId === structure.id) {
      setHoveredId(null);
      document.body.style.cursor = 'auto';
    }
  };

  return (
    <group>
      <mesh
        name={structure.meshNode}
        geometry={geometry}
        material={materials.solid}
        castShadow
        receiveShadow
        onClick={handleClick}
        onDoubleClick={handleDoubleClick}
        onPointerOver={handlePointerOver}
        onPointerOut={handlePointerOut}
      />
      {clipPlane && (
        <>
          <mesh
            geometry={geometry}
            material={materials.stencilBack}
            renderOrder={1}
            raycast={noopRaycast}
          />
          <mesh
            geometry={geometry}
            material={materials.stencilFront}
            renderOrder={1}
            raycast={noopRaycast}
          />
        </>
      )}
    </group>
  );
}

interface BrainPackMeshProps {
  packId: PackId;
  fileUrl: string;
  clipPlane: THREE.Plane | null;
}

export function BrainPackMesh({ packId, fileUrl, clipPlane }: BrainPackMeshProps) {
  const [entries, setEntries] = useState<LoadedMeshEntry[]>(() => packGeometryCache.get(packId) ?? []);
  const mountedRef = useRef(true);
  const { invalidate } = useThree();

  const layers = useAtlasStore((s) => s.layers);
  const systems = useAtlasStore((s) => s.systems);
  const hemispheres = useAtlasStore((s) => s.hemispheres);
  const isolatedId = useAtlasStore((s) => s.isolatedId);
  const hiddenStructureIds = useAtlasStore((s) => s.hiddenStructureIds);
  const selectedId = useAtlasStore((s) => s.selectedId);
  const hoveredId = useAtlasStore((s) => s.hoveredId);
  const studyOpen = useAtlasStore((s) => s.studyOpen);
  const studyMode = useAtlasStore((s) => s.studyMode);
  const studyTargetId = useAtlasStore((s) => s.studyTargetId);
  const markPackLoaded = useAtlasStore((s) => s.markPackLoaded);

  useEffect(() => {
    mountedRef.current = true;
    if (packGeometryCache.has(packId)) {
      markPackLoaded(packId);
      invalidate();
      return;
    }

    let cancelled = false;
    (async () => {
      await ensureMeshoptReady();
      if (cancelled) return;
      const loader = new GLTFLoader();
      loader.setMeshoptDecoder(MeshoptDecoder);
      loader.load(
        fileUrl,
        (gltf) => {
          if (cancelled || !mountedRef.current) return;
          // Apply node matrixWorld so KHR_mesh_quantization scale & translation restore true MNI coordinates
          gltf.scene.updateMatrixWorld(true);
          const loaded: LoadedMeshEntry[] = [];
          gltf.scene.traverse((obj) => {
            if ((obj as THREE.Mesh).isMesh) {
              const mesh = obj as THREE.Mesh;
              const struct = STRUCTURE_BY_MESH_NODE[mesh.name];
              if (struct) {
                const worldGeo = mesh.geometry.clone();
                worldGeo.applyMatrix4(mesh.matrixWorld);
                worldGeo.computeVertexNormals();
                worldGeo.computeBoundingSphere();
                loaded.push({
                  nodeName: mesh.name,
                  geometry: worldGeo,
                  structure: struct,
                });
              }
            }
          });
          packGeometryCache.set(packId, loaded);
          setEntries(loaded);
          markPackLoaded(packId);
          invalidate();
        },
        undefined,
        (err) => {
          console.error(`Failed to load pack ${packId}:`, err);
        },
      );
    })();

    return () => {
      cancelled = true;
      mountedRef.current = false;
    };
  }, [packId, fileUrl, markPackLoaded, invalidate]);

  return (
    <group name={`pack_${packId}`}>
      {entries.map((entry) => {
        const { structure } = entry;
        let effectiveMode: LayerVisibilityMode = layers[structure.layer];

        if (!systems[structure.system]) {
          effectiveMode = 'hidden';
        }
        if (structure.hemisphere === 'left' && !hemispheres.left) {
          effectiveMode = 'hidden';
        }
        if (structure.hemisphere === 'right' && !hemispheres.right) {
          effectiveMode = 'hidden';
        }
        if (hiddenStructureIds.includes(structure.id)) {
          effectiveMode = 'hidden';
        }
        if (isolatedId) {
          effectiveMode = structure.id === isolatedId ? 'solid' : 'ghost';
        }

        const isStudyPinned =
          studyOpen &&
          (studyMode === 'pin_identify' || studyMode === 'flashcards') &&
          studyTargetId === structure.id;

        return (
          <SingleAnatomyMesh
            key={structure.id}
            entry={entry}
            effectiveMode={effectiveMode}
            isSelected={selectedId === structure.id}
            isHovered={hoveredId === structure.id}
            isStudyPinned={isStudyPinned}
            clipPlane={clipPlane}
          />
        );
      })}
    </group>
  );
}
