/**
 * Camera moves for "Vistas", modelled on the transitions of halloween.dev ("The Last Deploy"):
 * ease-in-out cubic timing, duration that grows with the distance, a crane-like arc instead of a
 * straight line, the look-at turning ahead of the body, a slight FOV widening mid-flight and, once
 * there, a faint handheld "breathing" sway that fades out by itself. Pure math in world coordinates
 * (y up); the scene applies it.
 */
export type Vec3 = [number, number, number];

export interface CameraPose {
  pos: Vec3;
  target: Vec3;
  fov: number;
}

const clamp01 = (t: number) => Math.max(0, Math.min(1, t));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const lerp3 = (a: Vec3, b: Vec3, t: number): Vec3 => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
const smoothstep = (e0: number, e1: number, x: number) => {
  const t = clamp01((x - e0) / (e1 - e0));
  return t * t * (3 - 2 * t);
};

export function easeInOutCubic(t: number): number {
  const x = clamp01(t);
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
}

/** Move length in ms: a base plus a little per metre beyond the first 1.5 m, capped. */
export function flyDuration(distance: number, reducedMotion = false): number {
  if (reducedMotion) return 400;
  return Math.round(1100 + Math.max(0, Math.min(900, (distance - 1.5) * 120)));
}

/**
 * Point at t (0..1) on a quadratic Bezier from a to b whose control point is pushed away from the
 * room center (horizontally) and lifted, so the camera swings around the room instead of cutting
 * through it. The bend scales with the distance, so short moves stay almost straight.
 */
export function arcPoint(a: Vec3, b: Vec3, center: Vec3, t: number): Vec3 {
  const d = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  const mid: Vec3 = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];
  let ox = mid[0] - center[0];
  let oz = mid[2] - center[2];
  let len = Math.hypot(ox, oz);
  if (len < 0.25) {
    // the chord passes over the center: bend sideways (perpendicular to the travel direction)
    ox = -(b[2] - a[2]);
    oz = b[0] - a[0];
    len = Math.hypot(ox, oz) || 1;
  }
  const out = d * 0.3;
  const c: Vec3 = [mid[0] + (ox / len) * out, mid[1] + d * 0.15, mid[2] + (oz / len) * out];
  const u = 1 - t;
  return [0, 1, 2].map((i) => u * u * a[i] + 2 * u * t * c[i] + t * t * b[i]) as Vec3;
}

/** Extra degrees of field of view at the middle of a move (a soft dolly breath). */
const FOV_BUMP = 6;
/** The look-at runs this much faster than the position, so the camera turns first. */
const LOOK_LEAD = 1.35;

/** Camera pose at t (0..1, linear time) of a move between two poses. */
export function viewFrame(from: CameraPose, to: CameraPose, center: Vec3, t: number, reducedMotion = false): CameraPose {
  const e = easeInOutCubic(t);
  if (reducedMotion) return { pos: lerp3(from.pos, to.pos, e), target: lerp3(from.target, to.target, e), fov: lerp(from.fov, to.fov, e) };
  return {
    pos: arcPoint(from.pos, to.pos, center, e),
    target: lerp3(from.target, to.target, easeInOutCubic(t * LOOK_LEAD)),
    fov: lerp(from.fov, to.fov, e) + Math.sin(Math.PI * e) * FOV_BUMP,
  };
}

/** Handheld sway (metres) from time in seconds: incommensurate slow sines, a few centimetres at most. */
export function swayOffset(t: number): { pos: Vec3; target: Vec3 } {
  return {
    pos: [Math.sin(t * 0.37) * 0.035 + Math.sin(t * 1.3) * 0.006, Math.sin(t * 0.51 + 1) * 0.02, Math.sin(t * 0.29 + 0.5) * 0.025],
    target: [Math.sin(t * 0.23 + 2) * 0.05, Math.sin(t * 0.41) * 0.015, Math.sin(t * 0.19 + 1) * 0.03],
  };
}

/** Sway lifetime in seconds after arriving: fades in, holds, fades out, then the render loop can stop. */
export const SWAY_SECONDS = 24;

export function swayEnvelope(t: number): number {
  if (t <= 0 || t >= SWAY_SECONDS) return 0;
  return smoothstep(0, 1.5, t) * (1 - smoothstep(SWAY_SECONDS - 3, SWAY_SECONDS, t));
}

/** A video shot (the video mode, video/): the home framing turned and tilted, and pulled toward a point. */
export interface ShotInput {
  /** degrees around the room's vertical axis (positive turns the camera counter-clockwise seen from above) */
  angle?: number;
  /** degrees up (positive) or down from the home framing's elevation; kept between 8° and 80° above the floor */
  tilt?: number;
  /** 0 = the home framing, 1 = close on `focus` (at `minDistance`) */
  zoom?: number;
}

/**
 * The camera for a shot: the home offset (home position − home target) turned by `angle` and tilted by `tilt`, its
 * look-at moved toward `focus` (lowered a little, never under 0.4 m) and its distance eased from the home one to
 * `minDistance` with `zoom`. Without a focus the zoom still moves closer to the home target. Pure: same input, same
 * pose, whatever was drawn before.
 */
export function shotPose(homePos: Vec3, homeTarget: Vec3, focus: Vec3 | null, s: ShotInput, minDistance = 3.2): { pos: Vec3; target: Vec3 } {
  const off: Vec3 = [homePos[0] - homeTarget[0], homePos[1] - homeTarget[1], homePos[2] - homeTarget[2]];
  const dist = Math.hypot(off[0], off[1], off[2]) || 1;
  const flat = Math.hypot(off[0], off[2]);
  const deg = Math.PI / 180;
  const elev = Math.max(8 * deg, Math.min(80 * deg, Math.atan2(off[1], flat || 1e-6) + (s.tilt ?? 0) * deg));
  const az = Math.atan2(off[2], off[0]) - (s.angle ?? 0) * deg;
  const dir: Vec3 = [Math.cos(elev) * Math.cos(az), Math.sin(elev), Math.cos(elev) * Math.sin(az)];
  const z = clamp01(s.zoom ?? 0);
  const f: Vec3 | null = focus ? [focus[0], Math.max(0.4, focus[1] * 0.7), focus[2]] : null;
  const target = f ? lerp3(homeTarget, f, z) : homeTarget;
  const d = lerp(dist, Math.min(dist, minDistance), z);
  return { pos: [target[0] + dir[0] * d, target[1] + dir[1] * d, target[2] + dir[2] * d], target: [...target] as Vec3 };
}
