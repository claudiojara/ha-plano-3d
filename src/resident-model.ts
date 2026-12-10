/**
 * A resident with its own 3D model (`residents[].glb`): the file is fetched once per page (shared by every card
 * and every resident using it) and, until it arrives or if it never does, the built-in look of `model` stands in.
 * The model is a still pose (no rig): it is scaled to `size` (its longest side), stood on the floor and turned to
 * face where the resident heads; while walking it hops a little. Nothing in it is pickable.
 */
import { Box3, Group, Vector3, type Mesh, type Object3D } from "three";
import { buildPet, type PetModel3D, type PetPoseIn } from "./live-events";
import { GLB_SIZE, type Resident } from "./residents";
import { ModelCache } from "./sleigh-model";

type World = (x: number, y: number, z: number) => [number, number, number];

const MODELS = new Map<string, ModelCache<Object3D>>();

function modelFor(url: string): ModelCache<Object3D> {
  let m = MODELS.get(url);
  if (!m) {
    m = new ModelCache(async () => {
      const { GLTFLoader } = await import("three/addons/loaders/GLTFLoader.js");
      return (await new GLTFLoader().loadAsync(url)).scene;
    }, 30_000);
    MODELS.set(url, m);
  }
  return m;
}

/** How far up (m) a walking resident of longest side `size` is at gait phase `gait`: small hops, two per stride. */
export function hopHeight(size: number, gait: number): number {
  return Math.abs(Math.sin(gait)) * size * 0.07;
}

/** The scale and offset that stand a model of bounds `min`/`max` on the floor, centred, with its longest side `size`. */
export function fitModel(min: [number, number, number], max: [number, number, number], size: number): { scale: number; offset: [number, number, number] } {
  const longest = Math.max(max[0] - min[0], max[1] - min[1], max[2] - min[2]) || 1;
  const scale = size / longest;
  return { scale, offset: [(-(min[0] + max[0]) / 2) * scale, -min[1] * scale, (-(min[2] + max[2]) / 2) * scale] };
}

/** `onReady` is called when the own model replaces the stand-in (the scene draws a frame). */
export function buildResidentPet(r: Resident, world: World, onReady: () => void): PetModel3D {
  if (!r.glb) return buildPet(r.model, world, r.color);
  const root = new Group();
  let fallback: PetModel3D | undefined = buildPet(r.model, world, r.color);
  root.add(fallback.root);
  const size = r.size ?? GLB_SIZE[r.model];
  const turn = ((r.turn ?? 0) * Math.PI) / 180;
  let own: Group | undefined;
  let last: { p: PetPoseIn; t?: number } | undefined;
  let gone = false;

  const place = (p: PetPoseIn, t?: number) => {
    last = { p, t };
    if (!own) return fallback?.place(p, t);
    own.position.set(...world(p.x, p.y, 0.012 + (p.state === "walk" ? hopHeight(size, p.gait) : 0)));
    // room heading (x/y plane) -> rotation about world y; the model faces +z (glTF's front, like the built-in
    // pets and Tripo's models), turned by the resident's own `turn` when it does not
    own.rotation.y = Math.atan2(Math.cos(p.heading), Math.sin(p.heading)) + turn;
  };

  const url = r.glb;
  void modelFor(url)
    .request()
    .then((scene) => {
      if (!scene || gone) return;
      const copy = scene.clone(true);
      const box = new Box3().setFromObject(copy);
      const { scale, offset } = fitModel(box.min.toArray() as [number, number, number], box.max.toArray() as [number, number, number], size);
      copy.scale.setScalar(scale);
      copy.position.copy(new Vector3(...offset));
      copy.traverse((o) => {
        (o as { raycast?: unknown }).raycast = () => {};
        const mesh = o as Mesh;
        if (mesh.isMesh) mesh.castShadow = mesh.receiveShadow = false;
      });
      own = new Group();
      own.add(copy);
      root.add(own);
      if (fallback) {
        root.remove(fallback.root);
        fallback.dispose();
        fallback = undefined;
      }
      if (last) place(last.p, last.t);
      onReady();
    });

  return {
    root,
    place,
    // the model's geometry and textures are shared through the page cache: only the stand-in is freed
    dispose: () => {
      gone = true;
      fallback?.dispose();
    },
  };
}
