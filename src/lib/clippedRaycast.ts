import * as THREE from 'three';

/** three.js raycasting ignores clipping planes, so drop hits on the part a slice has removed. */
export function raycastVisiblePart(
  mesh: THREE.Mesh,
  clipPlane: THREE.Plane | null,
  raycaster: THREE.Raycaster,
  intersects: THREE.Intersection[],
): void {
  const hits: THREE.Intersection[] = [];
  THREE.Mesh.prototype.raycast.call(mesh, raycaster, hits);
  for (const hit of hits) {
    if (!clipPlane || clipPlane.distanceToPoint(hit.point) >= 0) intersects.push(hit);
  }
}
