import { useCallback, useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { useThree, type ThreeEvent } from '@react-three/fiber';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'meshoptimizer';
import { STRUCTURE_BY_MESH_NODE } from '../../data/atlasCatalog';
import { resolveStructureColor } from '../../lib/colorPalettes';
import { triggerSelectionHaptic } from '../../lib/haptics';
import { isPinnedMode, needsGhostedSurroundings } from '../../lib/studyLogic';
import { raycastVisiblePart } from '../../lib/clippedRaycast';
import { CAP_ORDER, getCapPose, isCutByPlane } from '../../lib/sliceUtils';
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
 * artifacts on deeply folded fsaverage5 cortical gyri/sulci while preserving landmarks.
 */
function createGhostMaterial(colorHex: string): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.FrontSide,
    uniforms: {
      uColor: { value: new THREE.Color(colorHex) },
      uOpacity: { value: 0.25 },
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
        float fresnel = pow(1.0 - ndotv, 2.2);
        vec3 rimTint = mix(uColor, vec3(0.76, 0.92, 0.98), 0.52);
        float alpha = clamp(0.05 + fresnel * uOpacity * 1.95, 0.035, 0.44);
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
  /** Where to draw the cut face, or null when the slice plane misses this structure. */
  capPose: ReturnType<typeof getCapPose>;
}

interface MaterialBundle {
  cap: THREE.MeshStandardMaterial;
  solid: THREE.MeshStandardMaterial;
  stencilBack: THREE.MeshBasicMaterial;
  stencilFront: THREE.MeshBasicMaterial;
  ghost: THREE.ShaderMaterial;
}

function createMaterialBundle(
  colorHex: string,
  structure: AtlasStructure,
  hasVertexColors: boolean,
): MaterialBundle {
  const isCorticalPatch = structure.pack === 'cortex';
  return {
    solid: new THREE.MeshStandardMaterial({
      color: new THREE.Color(colorHex),
      vertexColors: hasVertexColors,
      roughness:
        structure.system === 'vasculature'
          ? 0.32
          : structure.system === 'ventricles'
            ? 0.24
            : isCorticalPatch
              ? 0.56
              : 0.62,
      metalness: 0.04,
      // DoubleSide on cortical parcellation shells prevents open-back artifacts during 3D slicing
      side: isCorticalPatch ? THREE.DoubleSide : THREE.FrontSide,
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
    // Fills this structure's own cut face in its own colour, then clears the stencil for the next one
    // Coplanar faces of different sizes round to slightly different depths, so each is nudged forward
    // by its paint order to keep the later one on top without striping
    cap: new THREE.MeshStandardMaterial({
      color: new THREE.Color(colorHex),
      roughness: 0.9,
      metalness: 0,
      side: THREE.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: 0,
      polygonOffsetUnits: -4 * (CAP_ORDER[structure.meshNode] ?? 0),
      stencilWrite: true,
      stencilRef: 0,
      stencilFunc: THREE.NotEqualStencilFunc,
      stencilFail: THREE.ZeroStencilOp,
      stencilZFail: THREE.ZeroStencilOp,
      stencilZPass: THREE.ZeroStencilOp,
    }),
    ghost: createGhostMaterial(colorHex),
  };
}

const CAP_GEOMETRY = new THREE.PlaneGeometry(1, 1);

function SingleAnatomyMesh({
  entry,
  effectiveMode,
  isSelected,
  isHovered,
  isStudyPinned,
  clipPlane,
  capPose,
}: SingleAnatomyMeshProps) {
  const { structure, geometry } = entry;
  const shadingMode = useAtlasStore((s) => s.shadingMode);
  const ghostOpacity = useAtlasStore((s) => s.ghostOpacity);
  const selectStructure = useAtlasStore((s) => s.selectStructure);
  const focusStructure = useAtlasStore((s) => s.focusStructure);
  const setHoveredId = useAtlasStore((s) => s.setHoveredId);
  const { invalidate } = useThree();

  const baseColor = resolveStructureColor(structure, shadingMode);
  const hasVertexColors = Boolean(geometry.attributes.color);

  const [materials] = useState<MaterialBundle>(() =>
    createMaterialBundle(baseColor, structure, hasVertexColors),
  );
  const matsRef = useRef<MaterialBundle>(materials);

  useEffect(() => {
    const bundle = matsRef.current;
    bundle.solid.color.set(baseColor);
    bundle.cap.color.set(baseColor);
    if (isStudyPinned) {
      bundle.solid.emissive.set('#2dd4bf');
      bundle.solid.emissiveIntensity = 0.52;
    } else if (isSelected) {
      bundle.solid.emissive.set('#38bdf8');
      bundle.solid.emissiveIntensity = 0.36;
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
    bundle.ghost.uniforms.uOpacity.value = ghostOpacity;
    bundle.ghost.uniforms.uUseClip.value = clipPlane ? 1.0 : 0.0;
    if (clipPlane) {
      bundle.ghost.uniforms.uClipNormal.value.copy(clipPlane.normal);
      bundle.ghost.uniforms.uClipConstant.value = clipPlane.constant;
    }
    invalidate();
  }, [baseColor, ghostOpacity, isSelected, isHovered, isStudyPinned, clipPlane, invalidate]);

  useEffect(() => {
    const bundle = matsRef.current;
    return () => {
      bundle.solid.dispose();
      bundle.cap.dispose();
      bundle.stencilBack.dispose();
      bundle.stencilFront.dispose();
      bundle.ghost.dispose();
    };
  }, []);

  const solidRaycast = useCallback(
    function (this: THREE.Mesh, raycaster: THREE.Raycaster, intersects: THREE.Intersection[]) {
      raycastVisiblePart(this, clipPlane, raycaster, intersects);
    },
    [clipPlane],
  );

  if (effectiveMode === 'hidden') return null;

  if (effectiveMode === 'ghost') {
    return (
      <mesh
        name={structure.meshNode}
        geometry={geometry}
        material={materials.ghost}
        renderOrder={10}
        raycast={noopRaycast}
      />
    );
  }

  const handleClick = (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation();
    void triggerSelectionHaptic();
    selectStructure(structure.id);
  };

  const handleDoubleClick = (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation();
    void triggerSelectionHaptic();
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

  const capOrder = 20 + (CAP_ORDER[structure.meshNode] ?? 0) * 3;

  return (
    <group>
      <mesh
        name={structure.meshNode}
        geometry={geometry}
        material={materials.solid}
        raycast={solidRaycast}
        castShadow
        receiveShadow
        onClick={handleClick}
        onDoubleClick={handleDoubleClick}
        onPointerOver={handlePointerOver}
        onPointerOut={handlePointerOut}
      />
      {/* Closed shapes get a solid cut face; cortical parcels are open patches and cannot be capped */}
      {capPose && structure.pack !== 'cortex' && (
        <>
          <mesh
            geometry={geometry}
            material={materials.stencilBack}
            renderOrder={capOrder}
            raycast={noopRaycast}
          />
          <mesh
            geometry={geometry}
            material={materials.stencilFront}
            renderOrder={capOrder}
            raycast={noopRaycast}
          />
          <mesh
            geometry={CAP_GEOMETRY}
            material={materials.cap}
            position={capPose.position}
            rotation={capPose.rotation}
            scale={capPose.scale}
            renderOrder={capOrder + 1}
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
  const sliceAxis = useAtlasStore((s) => s.sliceAxis);
  const sliceOffset = useAtlasStore((s) => s.sliceOffset);
  const hiddenStructureIds = useAtlasStore((s) => s.hiddenStructureIds);
  const selectedId = useAtlasStore((s) => s.selectedId);
  const hoveredId = useAtlasStore((s) => s.hoveredId);
  const studyOpen = useAtlasStore((s) => s.studyOpen);
  const studyMode = useAtlasStore((s) => s.studyMode);
  const studyTargetId = useAtlasStore((s) => s.studyTargetId);
  const setPackLoading = useAtlasStore((s) => s.setPackLoading);
  const markPackLoaded = useAtlasStore((s) => s.markPackLoaded);

  useEffect(() => {
    mountedRef.current = true;
    if (packGeometryCache.has(packId)) {
      markPackLoaded(packId);
      invalidate();
      return;
    }

    let cancelled = false;
    setPackLoading(packId, true);
    (async () => {
      await ensureMeshoptReady();
      if (cancelled) return;
      const loader = new GLTFLoader();
      loader.setMeshoptDecoder(MeshoptDecoder);
      loader.load(
        fileUrl,
        (gltf) => {
          if (cancelled || !mountedRef.current) return;
          gltf.scene.updateMatrixWorld(true);
          const loaded: LoadedMeshEntry[] = [];
          gltf.scene.traverse((obj) => {
            if ((obj as THREE.Mesh).isMesh) {
              const mesh = obj as THREE.Mesh;
              const struct = STRUCTURE_BY_MESH_NODE[mesh.name];
              if (struct) {
                const worldGeo = mesh.geometry.clone();
                worldGeo.applyMatrix4(mesh.matrixWorld);
                if (!worldGeo.attributes.normal) {
                  worldGeo.computeVertexNormals();
                }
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
          setPackLoading(packId, false);
        },
      );
    })();

    return () => {
      cancelled = true;
      mountedRef.current = false;
    };
  }, [packId, fileUrl, setPackLoading, markPackLoaded, invalidate]);

  const pinnedId = studyOpen && isPinnedMode(studyMode) ? studyTargetId : null;
  const ghostAroundPin = pinnedId !== null && needsGhostedSurroundings(pinnedId);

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
          if (structure.id === isolatedId) effectiveMode = 'solid';
          else if (effectiveMode !== 'hidden') effectiveMode = 'ghost';
        }
        // The nuclei fill the thalamus, so its outer surface steps back when they are switched on
        if (
          systems.thalamic_nuclei &&
          !studyOpen &&
          effectiveMode === 'solid' &&
          structure.id.endsWith('_deep_thalamus') &&
          isolatedId !== structure.id
        ) {
          effectiveMode = 'ghost';
        }

        const isStudyPinned = pinnedId === structure.id;
        if (isStudyPinned) {
          effectiveMode = 'solid';
        } else if (ghostAroundPin && effectiveMode === 'solid') {
          effectiveMode = 'ghost';
        }

        return (
          <SingleAnatomyMesh
            key={structure.id}
            entry={entry}
            effectiveMode={effectiveMode}
            isSelected={selectedId === structure.id}
            isHovered={hoveredId === structure.id}
            isStudyPinned={isStudyPinned}
            clipPlane={clipPlane}
            capPose={
              isCutByPlane(structure.meshNode, sliceAxis, sliceOffset)
                ? getCapPose(structure.meshNode, sliceAxis, sliceOffset)
                : null
            }
          />
        );
      })}
    </group>
  );
}
