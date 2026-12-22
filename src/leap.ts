/**
 * The leap of a resident onto a sofa and back down (room.climbs[].jump), as fractions of the whole: getting ready
 * up to LEAP_TAKE_OFF, in the air up to LEAP_LAND, landing up to 1. The walk (residents.ts) only carries the body
 * forward and along the gravity arc while it is in the air; what the body does is either the model's own clip
 * (`jump_up`, `jump_down`: made to these same fractions, see resident-clips.ts) or, without it, the pose given
 * here: it crouches, pushes off with the hind legs while the front ones reach out, and gives way as it lands.
 */

export const LEAP_TAKE_OFF = 0.3;
export const LEAP_LAND = 0.7;

/** How far along a leap a resident is (0..1), and which way it goes. */
export interface LeapAt {
  k: number;
  up: boolean;
}

/** A pose of the leap, for a model without a clip for it. */
export interface LeapPose {
  /** legs swung from the hip (radians): negative, the paw ahead of it; positive, behind */
  front: number;
  back: number;
  /** legs folded, 0 (straight) .. 1 */
  bendFront: number;
  bendBack: number;
  /** nose up (radians) */
  pitch: number;
  /** what it stands on and pitches about: 1 the hind paws, 0 the front ones */
  hind: number;
}

type Key = [k: number, front: number, back: number, bendFront: number, bendBack: number, pitch: number, hind: number];

const UP: Key[] = [
  [0, 0, 0, 0, 0, 0, 0.5],
  [0.16, -0.4, -0.55, 0.6, 1, 0, 0.5], // sitting back on its legs
  [0.21, -0.4, -0.5, 0.55, 1, 0.04, 0.7],
  [LEAP_TAKE_OFF, -0.8, 0.75, 0.45, 0, 0.42, 1], // the push
  [0.42, -1.1, 1, 0.1, 0.1, 0.34, 0.6], // stretched out
  [0.58, -0.75, 0.2, 0.05, 0.7, 0.12, 0.5], // the hind legs come under it
  [LEAP_LAND, -0.3, -0.25, 0.1, 0.3, 0, 0.5],
  [0.79, -0.3, -0.35, 0.8, 0.75, 0, 0.5], // giving way
  [1, 0, 0, 0, 0, 0, 0.5],
];

const DOWN: Key[] = [
  [0, 0, 0, 0, 0, 0, 0.5],
  [0.16, -0.35, -0.5, 0.9, 0.7, 0, 0.5], // nose over the edge
  [0.21, -0.35, -0.45, 0.85, 0.7, 0, 0.7],
  [LEAP_TAKE_OFF, -0.8, 0.65, 0.3, 0, 0.12, 1],
  [0.44, -1, 0.9, 0.1, 0.1, -0.1, 0.6],
  [0.6, -0.6, 0.6, 0, 0.35, -0.36, 0.3],
  [LEAP_LAND, -0.2, 0.25, 0, 0.45, -0.36, 0], // the front paws first
  [0.8, -0.3, -0.25, 0.8, 0.45, -0.08, 0],
  [0.87, -0.2, -0.3, 0.5, 0.75, 0, 0.5],
  [1, 0, 0, 0, 0, 0, 0.5],
];

const smooth = (x: number) => x * x * (3 - 2 * x);

/** The pose at `at` (eased between its key poses). */
export function leapPose(at: LeapAt): LeapPose {
  const keys = at.up ? UP : DOWN;
  const k = Math.min(1, Math.max(0, at.k));
  let i = 0;
  while (i < keys.length - 2 && k > keys[i + 1][0]) i++;
  const [a, b] = [keys[i], keys[i + 1]];
  const f = smooth((k - a[0]) / (b[0] - a[0]));
  const v = (n: number) => a[n] + (b[n] - a[n]) * f;
  return { front: v(1), back: v(2), bendFront: v(3), bendBack: v(4), pitch: v(5), hind: v(6) };
}

/** How far a body moves (m, ahead and up) when it pitches nose up by `pitch` about a point on the floor `ahead` (m) of its middle. */
export function leapRoot(pitch: number, ahead: number): { forward: number; lift: number } {
  return { forward: ahead * (1 - Math.cos(pitch)), lift: -ahead * Math.sin(pitch) };
}
