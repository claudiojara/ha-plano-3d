/**
 * What a tap lands on. Everything that can be tapped has a hit shape a little bigger than itself (a finger is
 * thick), so shapes overlap: a tap on the visible body of a resident is always that resident, whatever hit shape
 * lies in front of it; one on something drawn in front of a resident is that thing. Otherwise the nearest hit shape.
 */
import { Object3D, Vector3, type Intersection, type Mesh, type Raycaster, type SkinnedMesh } from "three";

/** Meshes as drawn, of something that can be tapped (`entity`) or just stands in the way (furniture). */
export interface DrawnThing {
  entity?: string;
  meshes: Mesh[];
}

/** A resident: its hit shape (userData.entity: its pick id), its model and how far from the shape's centre that reaches (m). */
export interface PickResident {
  hit: Mesh;
  body: Object3D;
  reach: number;
}

/** The meshes drawn under `root`: no halos (sprites, points), nothing hidden nor almost clear. */
export function drawnMeshes(root: Object3D): Mesh[] {
  const out: Mesh[] = [];
  root.traverseVisible((o) => {
    const m = o as Mesh;
    if (!m.isMesh) return;
    const mat = Array.isArray(m.material) ? m.material[0] : m.material;
    if (mat.visible && !(mat.transparent && mat.opacity < 0.5)) out.push(m);
  });
  return out;
}

/** The nearest point where the ray meets the meshes themselves (they opt out of the scene's raycasts: their class's own is used). */
function nearest(ray: Raycaster, meshes: Mesh[]): number {
  const found: Intersection[] = [];
  for (const m of meshes) {
    const skin = m as unknown as SkinnedMesh;
    if (skin.isSkinnedMesh) {
      // its bounds follow the pose it has now
      skin.boundingBox = null as unknown as SkinnedMesh["boundingBox"];
      skin.computeBoundingSphere();
    }
    (Object.getPrototypeOf(m) as Mesh).raycast.call(m, ray, found);
  }
  return found.reduce((d, h) => Math.min(d, h.distance), Infinity);
}

/** The entity (or resident's pick id) a tap along `ray` lands on. `drawn` is only asked for when a resident is near the ray. */
export function pickEntity(ray: Raycaster, hits: Mesh[], residents: PickResident[], drawn: () => DrawnThing[]): string | undefined {
  const near = residents.filter((r) => ray.ray.distanceToPoint(r.hit.getWorldPosition(new Vector3())) < r.reach);
  const under = ray.intersectObjects(hits.concat(residents.map((r) => r.hit)), false);
  const first = under[0]?.object.userData.entity as string | undefined;
  if (!near.length) return first;
  let body: { id: string; d: number } | undefined;
  for (const r of near) {
    const d = nearest(ray, drawnMeshes(r.body));
    if (d < (body?.d ?? Infinity)) body = { id: r.hit.userData.entity as string, d };
  }
  const isResident = residents.some((r) => r.hit === under[0]?.object);
  if (!body && !isResident) return first;
  let front: { entity?: string; d: number } = { d: Infinity };
  for (const t of drawn()) {
    const d = nearest(ray, t.meshes);
    if (d < front.d) front = { entity: t.entity, d };
  }
  if (body && body.d < front.d) return body.id;
  // only a resident's margin is under the finger, or it is hidden: what is drawn there wins
  return isResident && front.entity ? front.entity : first;
}
