/**
 * `xmas.moment`'s thrown present: after the finale over the tree, the gift-bringer raises the free arm with a present
 * in the mitten and tosses it; it leaves the hand where the sleigh really is at that frame, flies one continuous
 * ballistic arc (a short lift, then down; over the walls when thrown from outside), spinning, lands on a clear spot
 * beside the tree, bounces softly once and rests there with a small sparkle, fading out before the flight ends
 * (the day's pile is never changed). Pure functions of the flight's fraction `k` and of seconds since the release;
 * never with reduced motion or in Modo ahorro (the sleigh only hovers then), never without a tree.
 * World coordinates as sleigh-path.ts: y up, the room centred on the origin, the floor at y = 0.
 */
import { Vector3, type Bone, type SkinnedMesh } from "three";
import type { V3 } from "./sleigh-path";
import { SLEIGH_MS, type GiftSpot } from "./xmas";

/** The arm starts rising (after the wave clip and the star's flash). */
export const THROW_K = 0.47;
const WIND_UP_MS = 300;
const LOWER_MS = 300;
/** The present leaves the hand. */
export const RELEASE_K = THROW_K + WIND_UP_MS / SLEIGH_MS;

/**
 * The «wave» clip's time (s) that poses the throw at `k`: its rise (0 → 0.4 s, arm up, no side wave yet) until the
 * release, then its lowering (1.7 → 2 s, the same raised pose to rest). Undefined outside the throw.
 */
export function throwArmTime(k: number): number | undefined {
  if (k < THROW_K) return undefined;
  if (k < RELEASE_K) return (0.4 * (k - THROW_K)) / (RELEASE_K - THROW_K);
  const down = (k - RELEASE_K) / (LOWER_MS / SLEIGH_MS);
  return down < 1 ? 1.7 + 0.3 * down : undefined;
}

const SPOT_R = 0.7;
const SPOT_A = Math.PI / 2 - 0.086; // between two outer presents, towards the room's camera
/** Where it lands, tree-local (as giftLayout: the tree at 0,0, its +z towards the room's camera). */
export const THROW_SPOT = { x: Math.cos(SPOT_A) * SPOT_R, z: Math.sin(SPOT_A) * SPOT_R };
/** The thrown present (palette indexes as giftLayout: red paper, gold ribbon). */
export const THROWN_GIFT: GiftSpot = { ...THROW_SPOT, y: 0, w: 0.13, h: 0.1, d: 0.11, rot: 0.35, color: 0, ribbon: 0 };

/** A side wall of the room: x− / x+ (its length's ends), z− / z+ (its depth's ends). */
export type Side = "x-" | "x+" | "z-" | "z+";

export interface ThrowRoom {
  length: number;
  depth: number;
  height: number;
  /** walls cut away (faded out: the camera is beyond them); the present may come in through them at any height */
  open?: readonly Side[];
}

/** The walls the camera is beyond (the scene fades them out, as its cutaway does): the room is open on those sides. */
export function openSides(camera: V3, room: { length: number; depth: number }): Side[] {
  const out: Side[] = [];
  if (camera[0] > room.length / 2) out.push("x+");
  if (camera[0] < -room.length / 2) out.push("x-");
  if (camera[2] > room.depth / 2) out.push("z+");
  if (camera[2] < -room.depth / 2) out.push("z-");
  return out;
}

export interface GiftPose {
  pos: V3;
  /** Euler XYZ (radians); y is the extra turn about the vertical (0 at rest) */
  rot: V3;
  landed: boolean;
}

export interface GiftThrow {
  /** seconds from the release to the first touch of the floor */
  duration: number;
  at(s: number): GiftPose;
}

/** A toy's gravity (m/s²): the arc reads at the flight's pace (a real 9.8 is over in a blink). */
const G = 4.9;
/** It rises at least this much (m) above the hand before falling: it is tossed, not dropped. */
const LIFT = 0.2;
/** Over the walls' top by at least this (m) when entering the room from outside. */
const CLEAR = 0.1;
const MIN_S = 0.6;
const MAX_S = 3;
const BOUNCE_S = 0.32;
const BOUNCE_H = 0.05;
const SPIN_X = 2; // whole turns: it lands upright
const SPIN_Z = 1;
const SPIN_Y = 1.2;

/**
 * The toss from `from` (the hand) to `land` (floor point; it rests with its centre at `restY`): one ballistic arc
 * (straight and even over the floor, a parabola in height under `G`), the shortest that lifts at least LIFT over the
 * hand and, thrown from outside, enters the room above any standing wall (a cut-away one, faded out towards the
 * camera, is crossed at any height).
 */
export function planThrow(from: V3, land: V3, room: ThrowRoom, restY: number): GiftThrow {
  const [x0, y0, z0] = from;
  const inside = (x: number, z: number) => Math.abs(x) <= room.length / 2 && Math.abs(z) <= room.depth / 2;
  const open = new Set(room.open ?? []);
  /** the side crossed coming in from (x, z), outside: open when every wall it is beyond is cut away */
  const openFrom = (x: number, z: number) =>
    (Math.abs(x) <= room.length / 2 || open.has(x > 0 ? "x+" : "x-")) && (Math.abs(z) <= room.depth / 2 || open.has(z > 0 ? "z+" : "z-"));
  const top = room.height + CLEAR;
  const arc = (T: number) => {
    const a = (G * T * T) / 2;
    return (u: number) => y0 + (restY - y0) * u + a * u * (1 - u);
  };
  const fits = (T: number) => {
    const y = arc(T);
    let peak = y0;
    let px = x0;
    let pz = z0;
    for (let i = 1; i <= 200; i++) {
      const u = i / 200;
      peak = Math.max(peak, y(u));
      const x = x0 + (land[0] - x0) * u;
      const z = z0 + (land[2] - z0) * u;
      if (inside(x, z) && !inside(px, pz) && y(u) < top && !openFrom(px, pz)) return false;
      px = x;
      pz = z;
    }
    return peak >= y0 + LIFT;
  };
  let T = MIN_S;
  while (T < MAX_S && !fits(T)) T += 0.02;
  const y = arc(T);
  return {
    duration: T,
    at(s: number): GiftPose {
      if (s >= T) {
        const b = (s - T) / BOUNCE_S;
        const hop = b < 1 ? BOUNCE_H * 4 * b * (1 - b) : 0;
        const wobble = b < 1 ? 0.12 * Math.sin(b * Math.PI) * (1 - b) : 0;
        return { pos: [land[0], restY + hop, land[2]], rot: [0, 0, wobble], landed: true };
      }
      const u = Math.max(0, s / T);
      return {
        pos: [x0 + (land[0] - x0) * u, y(u), z0 + (land[2] - z0) * u],
        rot: [SPIN_X * 2 * Math.PI * u, SPIN_Y * (u - 1), SPIN_Z * 2 * Math.PI * u],
        landed: false,
      };
    },
  };
}

/**
 * The mitten on a skinned arm, in the bone's own space: the far end (from the shoulder, the bone's origin) of the
 * vertices skinned to `bone`, averaged over the last 15 %. World: `bone.localToWorld(offset)` with its pose current.
 */
export function handOffset(mesh: SkinnedMesh, bone: Bone): Vector3 | undefined {
  const i = mesh.skeleton.bones.indexOf(bone);
  const g = mesh.geometry;
  const pos = g.getAttribute("position");
  const idx = g.getAttribute("skinIndex");
  const wt = g.getAttribute("skinWeight");
  if (i < 0 || !pos || !idx || !wt) return undefined;
  const toBone = mesh.skeleton.boneInverses[i]!.clone().multiply(mesh.bindMatrix);
  const pts: Vector3[] = [];
  for (let v = 0; v < pos.count; v++)
    for (let c = 0; c < 4; c++)
      if (idx.getComponent(v, c) === i && wt.getComponent(v, c) > 0.5) {
        pts.push(new Vector3().fromBufferAttribute(pos, v).applyMatrix4(toBone));
        break;
      }
  if (!pts.length) return undefined;
  const far = Math.max(...pts.map((q) => q.length()));
  const end = pts.filter((q) => q.length() >= 0.85 * far);
  return end.reduce((a, q) => a.add(q), new Vector3()).divideScalar(end.length);
}

const FADE: [number, number] = [0.9, 0.98];
const SPARKLE_MS = 1200;

/**
 * The present at a fraction `k` of the flight, thrown at `launchK` (the first frame at or past RELEASE_K: the plan
 * starts at the hand of that very frame, so a late frame never makes it jump): sparkling as it lands, faded out by 0.98.
 */
export function giftAt(k: number, plan: GiftThrow, launchK = RELEASE_K): GiftPose & { visible: boolean; opacity: number; sparkle: number } {
  const s = ((k - launchK) * SLEIGH_MS) / 1000;
  const pose = plan.at(Math.max(0, s));
  const opacity = k < FADE[0] ? 1 : Math.max(0, 1 - (k - FADE[0]) / (FADE[1] - FADE[0]));
  const since = (s - plan.duration) * 1000;
  const sparkle = since >= 0 && since < SPARKLE_MS ? (1 - since / SPARKLE_MS) ** 1.5 : 0;
  return { ...pose, visible: s >= 0 && opacity > 0, opacity, sparkle };
}
