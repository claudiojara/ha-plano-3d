/**
 * A resident with its own 3D model (`residents[].glb`): the file is fetched once per page (shared by every card
 * and every resident using it) and, until it arrives or if it never does, the built-in look of `model` stands in.
 * It is scaled to `size` (its longest side), stood on the floor and turned to face where the resident heads.
 * A still model (no animations) hops a little while walking; one with animations (resident-clips.ts) walks,
 * fidgets at rest and lies down to sleep with them. A leap onto a sofa is its own clip when it brings one; else the
 * whole model crouches, pitches and gives way on landing (leap.ts). Nothing in it is pickable.
 */
import { AnimationMixer, Box3, Group, Matrix4, Vector3, type AnimationClip, type Bone, type Material, type Mesh, type Object3D, type SkinnedMesh } from "three";
import { buildPet, type PetModel3D, type PetPoseIn } from "./live-events";
import { leapPose, leapRoot } from "./leap";
import { softLit } from "./watch-light";
import { ClipPlayer, hasResidentClips, type ClipState } from "./resident-clips";
import { GLB_SIZE, type Resident } from "./residents";
import { ModelCache } from "./sleigh-model";

type World = (x: number, y: number, z: number) => [number, number, number];

interface Loaded {
  scene: Object3D;
  animations: AnimationClip[];
}

/** A resident's 3D model; `tick`/`busy`/`wakeAt` only when its own model brings animations. */
export interface ResidentModel3D extends PetModel3D {
  /** advances its animation to `now` (ms); true when a frame is wanted */
  tick?(now: number, motion: boolean): boolean;
  readonly busy?: boolean;
  readonly wakeAt?: number;
  /** an order from the panel: plays one of its clips now (false when it does not have it, or has not loaded) */
  perform?(clip: string, o?: { loops?: number; ms?: number }): boolean;
  /** rest sitting or standing */
  setSitting?(on: boolean): void;
  /** how long it takes to get up (ms) if it is lying down now */
  readonly riseMs?: number;
  /** an order, lying down or getting up is under way */
  readonly acting?: boolean;
  /** the clips its own model brings (empty until it loads, and for the built-in looks) */
  readonly clips?: string[];
  /** gives its materials the soft light of «Ver de cerca», off until the uniform says so */
  softLight?(k: { value: number }): void;
}

const MODELS = new Map<string, ModelCache<Loaded>>();

function modelFor(url: string): ModelCache<Loaded> {
  let m = MODELS.get(url);
  if (!m) {
    m = new ModelCache(async () => {
      const { GLTFLoader } = await import("three/addons/loaders/GLTFLoader.js");
      const g = await new GLTFLoader().loadAsync(url);
      return { scene: g.scene, animations: g.animations };
    }, 30_000);
    MODELS.set(url, m);
  }
  return m;
}

/** The gait phase (radians) of a still model for each metre walked. */
const HOPS = 16;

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

/**
 * Finds the head of a rigged model: the bone called head (however it is written) and the middle of what it moves. The
 * function returned puts where that is now, in the world, in `out`, and in `gaze` the way its face looks; undefined
 * without such a bone. `front`: the way the model looks in the pose it is in now, in its own axes.
 */
export function headOf(model: Object3D, front = new Vector3(0, 0, 1)): ((out: Vector3, gaze?: Vector3) => Vector3) | undefined {
  let found: { mesh: SkinnedMesh; bone: Bone; i: number } | undefined;
  model.traverse((o) => {
    const mesh = o as SkinnedMesh;
    if (!mesh.isSkinnedMesh || found) return;
    const names = mesh.skeleton.bones.map((b) => b.name);
    let i = names.findIndex((n) => n.toLowerCase() === "head");
    if (i < 0) i = names.findIndex((n) => /(^|[^a-z])head([^a-z]|$)|[a-z]Head([^a-z]|$)/.test(n) || /^head/i.test(n));
    if (i >= 0) found = { mesh, bone: mesh.skeleton.bones[i], i };
  });
  if (!found) return undefined;
  const { mesh, bone, i } = found;
  const { position, skinIndex, skinWeight } = mesh.geometry.attributes;
  const mid = new Vector3();
  const v = new Vector3();
  let n = 0;
  if (position && skinIndex && skinWeight)
    for (let k = 0; k < position.count; k++)
      for (let c = 0; c < 4; c++)
        if (skinIndex.getComponent(k, c) === i && skinWeight.getComponent(k, c) > 0.5) {
          mid.add(v.fromBufferAttribute(position, k));
          n++;
        }
  // (no part of the mesh follows it alone: the joint itself)
  if (n) mid.divideScalar(n).applyMatrix4(mesh.bindMatrix).applyMatrix4(mesh.skeleton.boneInverses[i]);
  model.updateMatrixWorld(true);
  const ahead = front.clone().transformDirection(model.matrixWorld).transformDirection(new Matrix4().copy(bone.matrixWorld).invert());
  return (out, gaze) => {
    bone.updateWorldMatrix(true, false);
    gaze?.copy(ahead).transformDirection(bone.matrixWorld);
    return out.copy(mid).applyMatrix4(bone.matrixWorld);
  };
}

const eachMaterial = (o: Object3D, f: (m: Material) => void) => {
  const m = (o as Mesh).material;
  if (m) (Array.isArray(m) ? m : [m]).forEach(f);
};

/** What `ask` says of a model standing as its `idle` clip starts (its bones may have been saved in another pose); the model is left as it was. */
export function standing<T>(model: Object3D, clips: readonly AnimationClip[], ask: () => T): T {
  const idle = clips.find((c) => c.name === "idle");
  if (!idle) return ask();
  const mixer = new AnimationMixer(model);
  mixer.clipAction(idle).play();
  mixer.update(0);
  const said = ask();
  mixer.stopAllAction();
  mixer.uncacheRoot(model);
  return said;
}

/** `onReady` is called when the own model replaces the stand-in (the scene draws a frame). */
export function buildResidentPet(r: Resident, world: World, onReady: () => void): ResidentModel3D {
  if (!r.glb) {
    const pet: ResidentModel3D = buildPet(r.model, world, r.color);
    pet.softLight = (k) => pet.root.traverse((o) => eachMaterial(o, (m) => softLit(m, k)));
    return pet;
  }
  const root = new Group();
  let fallback: PetModel3D | undefined = buildPet(r.model, world, r.color);
  root.add(fallback.root);
  const size = r.size ?? GLB_SIZE[r.model];
  const turn = ((r.turn ?? 0) * Math.PI) / 180;
  let own: Group | undefined;
  let last: { p: PetPoseIn; t?: number } | undefined;
  let gone = false;
  let player: ClipPlayer | undefined;
  let sitting = false;
  let clipNames: string[] = [];
  let soft: { value: number } | undefined;
  /** its own copies of the model's materials (the model is shared by every resident and card that uses it) */
  const mats = new Map<Material, Material>();
  const giveLight = () => {
    if (soft) (own ?? fallback?.root)?.traverse((o) => eachMaterial(o, (m) => softLit(m, soft!)));
  };
  let head: ReturnType<typeof headOf>;
  const stateOf = (p: PetPoseIn): ClipState => (p.state === "walk" ? "walk" : p.state === "sleep" ? "sleep" : "rest");

  const place = (p: PetPoseIn, t?: number) => {
    last = { p, t };
    if (!own) return fallback?.place(p, t);
    player?.setState(stateOf(p));
    player?.setGait(p.walked, p.stride);
    player?.setLeap(p.leap);
    const hop = p.state === "walk" && !p.leap && !player?.has("walk") ? hopHeight(size, p.walked === undefined ? p.gait : p.walked * HOPS) * (p.stride ?? 1) : 0;
    // without a clip for this leap: a softer one, of the whole model
    const l = p.leap && !player?.leapClip(p.leap.up) ? leapPose(p.leap) : undefined;
    const bend = l ? (l.bendFront + l.bendBack) / 2 : 0;
    const pitch = l ? l.pitch * 0.8 + (l.bendBack - l.bendFront) * 0.12 : (p.pitch ?? 0);
    const about = l ? leapRoot(pitch, size * 0.3 * (1 - 2 * l.hind)) : { forward: 0, lift: 0 };
    own.scale.y = 1 - 0.2 * bend;
    own.position.set(...world(p.x + Math.cos(p.heading) * about.forward, p.y + Math.sin(p.heading) * about.forward, 0.012 + (p.z ?? 0) + hop + about.lift));
    // room heading (x/y plane) -> rotation about world y; the model faces +z (glTF's front, like the built-in
    // pets and Tripo's models), turned by the resident's own `turn` when it does not; then the nose up the
    // ladder (about its own x: yaw first, YXZ)
    own.rotation.order = "YXZ";
    own.rotation.y = Math.atan2(Math.cos(p.heading), Math.sin(p.heading));
    own.rotation.x = -pitch;
  };

  const url = r.glb;
  void modelFor(url)
    .request()
    .then(async (loaded) => {
      if (!loaded || gone) return;
      const animated = hasResidentClips(loaded.animations);
      // a rigged model needs its own skeleton per copy: Object3D.clone() would share the bones
      const copy = animated ? (await import("three/addons/utils/SkeletonUtils.js")).clone(loaded.scene) : loaded.scene.clone(true);
      if (gone) return;
      // a skinned mesh is measured with its bones: they need their matrices before the first frame
      copy.updateMatrixWorld(true);
      copy.traverse((o) => (o as { skeleton?: { update(): void } }).skeleton?.update());
      const box = new Box3().setFromObject(copy);
      const { scale, offset } = fitModel(box.min.toArray() as [number, number, number], box.max.toArray() as [number, number, number], size);
      copy.scale.setScalar(scale);
      copy.position.copy(new Vector3(...offset));
      copy.traverse((o) => {
        (o as { raycast?: unknown }).raycast = () => {};
        const mesh = o as Mesh;
        if (mesh.isMesh) {
          const mine = (m: Material) => mats.get(m) ?? (mats.set(m, m.clone()), mats.get(m)!);
          mesh.material = Array.isArray(mesh.material) ? mesh.material.map(mine) : mine(mesh.material);
          mesh.castShadow = mesh.receiveShadow = false;
          // a skinned mesh moves outside its rest bounds: never culled by them
          if ((mesh as { isSkinnedMesh?: boolean }).isSkinnedMesh) mesh.frustumCulled = false;
        }
      });
      // (standing, it looks to where `turn` says)
      head = standing(copy, loaded.animations, () => headOf(copy, new Vector3(-Math.sin(turn), 0, Math.cos(turn))));
      if (animated) {
        player = new ClipPlayer(copy, loaded.animations);
        player.setSitting(sitting);
        clipNames = loaded.animations.map((c) => c.name).filter((n) => player!.has(n));
      }
      own = new Group();
      // the model's own turn inside: `own` faces +z, so its pitch is about its x
      const turned = new Group();
      turned.rotation.y = turn;
      turned.add(copy);
      own.add(turned);
      root.add(own);
      if (fallback) {
        root.remove(fallback.root);
        fallback.dispose();
        fallback = undefined;
      }
      giveLight();
      if (last) place(last.p, last.t);
      onReady();
    });

  return {
    root,
    place,
    head: (out, gaze) => (own ? head?.(out, gaze) : fallback?.head?.(out, gaze)),
    softLight: (k) => {
      soft = k;
      giveLight();
    },
    tick: (now, motion) => player?.tick(now, motion) ?? false,
    get busy() {
      return player?.busy ?? false;
    },
    get wakeAt() {
      return player?.wakeAt;
    },
    perform: (clip, o) => player?.perform(clip, o) ?? false,
    setSitting: (on) => {
      sitting = on;
      player?.setSitting(on);
    },
    get riseMs() {
      return player?.riseMs ?? 0;
    },
    get acting() {
      return player?.acting ?? false;
    },
    get clips() {
      return clipNames;
    },
    // the model's geometry and textures are shared through the page cache: only the stand-in (and the
    // animation mixer) is freed
    dispose: () => {
      gone = true;
      player?.dispose();
      fallback?.dispose();
      for (const m of mats.values()) m.dispose();
    },
  };
}
