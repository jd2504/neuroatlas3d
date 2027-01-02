import type * as THREE from 'three';
import type { AtlasStructure, PackId } from '../../types/anatomy';

export interface LoadedMeshEntry {
  nodeName: string;
  geometry: THREE.BufferGeometry;
  structure: AtlasStructure;
}

/** Decoded meshes of every pack loaded so far, shared by the 3D view and cut-face picking. */
export const packGeometryCache = new Map<PackId, LoadedMeshEntry[]>();
