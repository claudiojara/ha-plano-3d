/**
 * `xmas.moment`'s flight, in three acts and framed from the camera of the moment it launches (any view, the top one
 * included): it shows up as a far spark at the upper left of the screen, comes down in a curve to pass close by
 * over the roof (slowing down), then leaves climbing and speeding up towards the upper right.
 * Pure math in world coordinates (three.js frame: y up, the room centred on the origin, the floor at y = 0).
 */
import { CatmullRomCurve3, Vector3 } from "three";
import { SLEIGH_MS } from "./xmas";

export type V3 = [number, number, number];

/** The camera when the sleigh launches. */
export interface FlightView {
  camera: V3;
  target: V3;
  /** the camera's right on screen (world), e.g. its matrix's first column */
  right: V3;
  /** vertical field of view (degrees) */
  fov: number;
  /** canvas width / height */
  aspect: number;
}

export interface FlightRoom {
  length: number;
  depth: number;
  height: number;
}

export interface FlightPose {
  pos: V3;
  /** unit direction of travel */
  tangent: V3;
  /** turn around world up (the model flies towards its +x) */
  yaw: number;
  /** nose up (radians) */
  pitch: number;
  /** bank into the turns (around the nose; negative lowers the left side) */
  roll: number;
  /** speed against the flight's average (drives the trot) */
  speed: number;
}

export interface Flight {
  pose(t: number): FlightPose;
  /** nearest distance to the camera (m), for sizing the team at the close pass */
  closest: number;
}

/** Clearance over the roof (m), over the house and a margin around it; further away it may fly lower. */
const CLEAR = 0.4;
const MARGIN = 0.5;
/** The steepest nose up or down (radians). */
const MAX_PITCH = 0.4;
const RAMP = 1.5;
/**
 * The path's control points as [screen x, screen y (-1..1, the frame's edges), how much nearer the camera than the
 * view's target (fraction of its distance; negative: further), extra height (m)].
 */
const ACTS: [number, number, number, number][] = [
  [-1.05, 0.85, -1.6, 1.2], // act 1: a far spark at the upper left
  [-0.7, 0.5, -0.6, 0.6],
  [-0.2, 0.05, 0.35, 0], // act 2: the close pass
  [0.25, 0.1, 0.3, 0],
  [0.55, 0.3, 0.05, 0.4],
  [0.78, 0.6, -0.5, 1.2], // act 3: climbing out to the upper right
  [1.15, 1.05, -1.4, 2.6],
];

const smooth = (a: number, b: number, x: number) => {
  const k = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return k * k * (3 - 2 * k);
};
/** Speed along the path over time (any unit): slower at the close pass, faster and faster on the way out. */
const pace = (t: number) => 1 - 0.5 * Math.exp(-(((t - 0.45) / 0.15) ** 2)) + 1.4 * smooth(0.65, 1, t);

const STEPS = 400;
const TABLE = (() => {
  const acc = new Float64Array(STEPS + 1);
  for (let i = 1; i <= STEPS; i++) acc[i] = acc[i - 1]! + (pace((i - 1) / STEPS) + pace(i / STEPS)) / 2 / STEPS;
  return acc;
})();
const TOTAL = TABLE[STEPS]!;

/** How far along the path (0..1) the sleigh is at a fraction `t` of the flight's time. */
export function flightProgress(t: number): number {
  if (t <= 0) return 0;
  if (t >= 1) return 1;
  const x = t * STEPS;
  const i = Math.floor(x);
  return (TABLE[i]! + (TABLE[i + 1]! - TABLE[i]!) * (x - i)) / TOTAL;
}

/** The path's speed at time `t` against its average. */
export function flightSpeed(t: number): number {
  return pace(Math.min(1, Math.max(0, t))) / TOTAL;
}

const v3 = (a: V3) => new Vector3(a[0], a[1], a[2]);
const arr = (v: Vector3): V3 => [v.x, v.y, v.z];

/** The flight path for this camera and room. */
export function makeFlight(view: FlightView, room: FlightRoom): Flight {
  const cam = v3(view.camera);
  const f = v3(view.target).sub(cam);
  const dist = Math.max(0.5, f.length());
  f.normalize();
  const r = v3(view.right);
  r.addScaledVector(f, -r.dot(f));
  if (r.lengthSq() < 1e-8) r.set(1, 0, 0);
  r.normalize();
  const u = new Vector3().crossVectors(r, f).normalize();
  const halfH = Math.tan(((view.fov / 2) * Math.PI) / 180);
  const halfW = halfH * view.aspect;
  const top = room.height + CLEAR;
  const low = room.height * 0.5;
  /** The lowest the sleigh may fly here: over the roof on the house and around it, lower further out. */
  const floorAt = (x: number, z: number) => {
    const out = Math.max(Math.abs(x) - room.length / 2, Math.abs(z) - room.depth / 2) - MARGIN;
    return out <= 0 ? top : top - (top - low) * smooth(0, RAMP, out);
  };

  const points = ACTS.map(([sx, sy, near, lift]) => {
    const dir = f.clone().addScaledVector(r, sx * halfW).addScaledVector(u, sy * halfH);
    const p = cam.clone().addScaledVector(dir, dist * (1 - near));
    p.y += lift;
    // too low: slide along the same line of sight (it keeps its place on screen) up to the lowest allowed there
    const slide = (y: number) => p.copy(cam).addScaledVector(dir, (y - cam.y) / dir.y);
    if (p.y < floorAt(p.x, p.z) && dir.y < 0) {
      slide(low);
      if (floorAt(p.x, p.z) > low + 1e-6) slide(top);
    }
    p.y = Math.max(p.y, floorAt(p.x, p.z));
    return p;
  });
  const curve = new CatmullRomCurve3(points, false, "centripetal");
  /** The path actually flown: the curve, lifted wherever it would cut through the house. */
  const at = (s: number) => {
    const p = curve.getPoint(Math.min(1, Math.max(0, s)));
    p.y = Math.max(p.y, floorAt(p.x, p.z));
    return p;
  };
  const tangentAt = (s: number) => {
    const a = Math.max(0, s - 0.002);
    const b = Math.min(1, s + 0.002);
    return at(b).sub(at(a)).normalize();
  };

  let closest = Infinity;
  for (let k = 0; k <= 200; k++) closest = Math.min(closest, at(k / 200).distanceTo(cam));

  const yawAt = (s: number) => {
    const tg = curve.getTangent(Math.min(1, Math.max(0, s)));
    return Math.atan2(-tg.z, tg.x);
  };
  const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

  return {
    closest,
    pose(t: number): FlightPose {
      const k = Math.min(1, Math.max(0, t));
      const s = flightProgress(k);
      const tg = tangentAt(s);
      const flat = Math.hypot(tg.x, tg.z);
      const turn = wrap(yawAt(s + 0.01) - yawAt(s - 0.01)) / 0.02; // yaw per unit of path
      return {
        pos: arr(at(s)),
        tangent: arr(tg),
        yaw: Math.atan2(-tg.z, tg.x),
        pitch: Math.max(-MAX_PITCH, Math.min(MAX_PITCH, Math.atan2(tg.y, flat))), // a steep line of sight reads as a dive
        roll: Math.max(-0.5, Math.min(0.5, -turn * 0.12)),
        speed: flightSpeed(k),
      };
    },
  };
}

/** The team's scale so that, at `dist`, its `length` fills `share` of the frame's width (0.35: over a quarter). */
export function sleighScale(dist: number, fov: number, aspect: number, length: number, share = 0.35): number {
  const width = 2 * dist * Math.tan(((fov / 2) * Math.PI) / 180) * aspect;
  return Math.min(4, Math.max(0.15, (share * width) / Math.max(0.01, length)));
}

/**
 * The gold light and soft shadow the sleigh casts on the floor: right under it, kept inside the walls, fading as
 * it flies higher or away from the room.
 */
export function groundGlow(pos: V3, room: FlightRoom): { x: number; z: number; strength: number; radius: number } {
  const hl = room.length / 2;
  const hd = room.depth / 2;
  const out = Math.hypot(Math.max(0, Math.abs(pos[0]) - hl), Math.max(0, Math.abs(pos[2]) - hd));
  const high = Math.max(0, pos[1] - room.height);
  const strength = Math.max(0, 1 - out / 1.2) * Math.min(1, Math.max(0, 1 - high / 4));
  return {
    x: Math.max(-hl, Math.min(hl, pos[0])),
    z: Math.max(-hd, Math.min(hd, pos[2])),
    strength,
    radius: 0.9 + 0.25 * high,
  };
}

const GOLD: V3 = [1, 0.78, 0.35];

/**
 * The trail ribbon: a strip through where the sleigh was over the last `seconds` (from the same path, so it keeps
 * no state), facing the camera, narrowing and fading from gold at the sleigh to nothing (additive: black is
 * invisible). Two vertices per segment.
 */
export function ribbonStrip(
  flight: Flight,
  t: number,
  camera: V3,
  o: { segments: number; seconds: number; width: number },
): { positions: Float32Array; colors: Float32Array } {
  const n = o.segments;
  const positions = new Float32Array(n * 6);
  const colors = new Float32Array(n * 6);
  const back = (o.seconds * 1000) / SLEIGH_MS;
  const cam = v3(camera);
  const side = new Vector3();
  for (let i = 0; i < n; i++) {
    const f = i / (n - 1);
    const p = flight.pose(Math.max(0, t - back * f));
    const at = v3(p.pos);
    side.crossVectors(v3(p.tangent), cam.clone().sub(at));
    if (side.lengthSq() < 1e-8) side.set(0, 1, 0);
    side.normalize().multiplyScalar((o.width / 2) * (1 - f));
    positions.set([at.x + side.x, at.y + side.y, at.z + side.z, at.x - side.x, at.y - side.y, at.z - side.z], i * 6);
    const fade = (1 - f) ** 1.5;
    colors.set([GOLD[0] * fade, GOLD[1] * fade, GOLD[2] * fade, GOLD[0] * fade, GOLD[1] * fade, GOLD[2] * fade], i * 6);
  }
  return { positions, colors };
}

/** How many dust motes fall from the sleigh: half on wall tablets (a coarse pointer on a large screen). */
export function dustCount(device: { coarse: boolean; minSide: number }): number {
  return device.coarse && device.minSide >= 600 ? 90 : 180;
}
