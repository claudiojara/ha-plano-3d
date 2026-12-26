/**
 * «Ver de cerca»: the camera beside a resident, following it. Pure maths in world coordinates (y up); scene.ts applies
 * it and the resident only says where its body and its face are.
 *
 * - How near and how far depends on the resident's own size and the card's field of view (closeLimits): from the whole
 *   body to the face, looking at one or the other as the viewer pinches (blendFocus).
 * - The viewer's angle and distance (`want`) are theirs: they never turn with the resident. The camera follows where
 *   it is, a little behind, so corners and leaps do not jerk it (Follower).
 * - It starts before its face, near the height of its eyes, and goes round to it, slowly, when the resident settles with its back turned (frontPose,
 *   CloseCamera.turn), unless the viewer has turned the camera since the last order.
 * - When a wall or a piece of furniture is in the way the camera comes nearer, or looks from a bit higher or from
 *   another side (solve), smoothly, and goes back when the way is clear. So does another resident that stays there;
 *   one that only passes by does not, but it never walks through the camera.
 * - Sharpness: more pixels while close, given back when the frames get slow.
 */
import { easeInOutCubic, type CameraPose, type Vec3 } from "./camera-path";

/** A box in the way: min x, y, z, max x, y, z. */
export type Solid = readonly [number, number, number, number, number, number];

/** Where the camera is from what it looks at: round it (rad, from +x towards +z), up (rad) and how far (m). */
export interface Orbit {
  az: number;
  el: number;
  dist: number;
}

export interface CloseEnv {
  /** the inside of the room */
  room: Solid;
  solids: readonly Solid[];
  /** the camera is never nearer than this (m) */
  min: number;
  /** half the width of what has to be in sight (m); omitted: a point */
  wide?: number;
  /** the part of the distance below which too much of it is out of the picture (NEAR_ENOUGH when omitted) */
  need?: number;
  /** the other residents */
  others?: readonly Other[];
}

/** Another resident: in the way once it stays somewhere. */
export interface Other {
  id: string;
  /** its body, in a few boxes along it */
  boxes: readonly Solid[];
  /** not on its way anywhere */
  settled: boolean;
}

const add = (a: Vec3, b: Vec3, k = 1): Vec3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const len = (v: Vec3) => Math.hypot(v[0], v[1], v[2]);
const mix = (a: Vec3, b: Vec3, t: number): Vec3 => (t <= 0 ? [...a] : t >= 1 ? [...b] : add(a, sub(b, a), t));
const RAD = Math.PI / 180;

export const dirOf = (az: number, el: number): Vec3 => [Math.cos(el) * Math.cos(az), Math.sin(el), Math.cos(el) * Math.sin(az)];

export function toOrbit(off: Vec3): Orbit {
  return { az: Math.atan2(off[2], off[0]), el: Math.atan2(off[1], Math.hypot(off[0], off[2])), dist: len(off) };
}

// ---------- how near and how far ----------

export interface CloseLimits {
  min: number;
  /** its face fills the narrow side of the card */
  face: number;
  /** its whole body fits there */
  body: number;
  max: number;
  /** half of what has to be in sight across, looking at the body and at the face (m) */
  wide: [number, number];
  /** half the narrow side of what is seen, for each metre of distance */
  view: number;
}

/** Radii of the body and of the face, as parts of a resident's longest side, with air round them. */
const BODY_R = 0.6;
/** On a card wider than it is high: ears and tail go further up from the middle of the body than its length goes sideways. */
const BODY_TALL_R = 0.74;
const FACE_R = 0.25;

/** Distances for a resident of longest side `size` (m) seen with a vertical field of view of `fov` degrees. */
export function closeLimits(size: number, fov: number, aspect: number): CloseLimits {
  const v = (fov * RAD) / 2;
  const half = Math.min(v, Math.atan(Math.tan(v) * (aspect > 0 && Number.isFinite(aspect) ? aspect : 1)));
  const fit = (r: number) => (r * size) / Math.sin(half);
  const body = fit(aspect >= 1 ? BODY_TALL_R : BODY_R);
  const face = Math.min(fit(FACE_R), body * 0.6);
  return { min: Math.max(face * 0.85, size * 0.42), face: Math.max(face, size * 0.5), body, max: body * 2.2, wide: [size * 0.42, size * 0.16], view: Math.tan(half) };
}

/** What the camera looks at from `dist`: the body from afar, the face from near. */
export function blendFocus(body: Vec3, face: Vec3, dist: number, l: CloseLimits): Vec3 {
  return mix(body, face, nearness(dist, l));
}

/** 0: looking at the whole body; 1: at the face. */
function nearness(dist: number, l: CloseLimits): number {
  const k = Math.max(0, Math.min(1, (l.body - dist) / (l.body - l.face)));
  return k * k * (3 - 2 * k);
}

// ---------- following ----------

/** Slower than this (m/s) and nearer than half a millimetre: it has arrived. */
const STILL_V = 0.004;
const STILL_D = 0.0005;

/** A point that follows another like a well damped spring: the same at any frame rate, no overshoot. */
export class Follower {
  at: Vec3;
  still = true;
  v: Vec3 = [0, 0, 0];

  /** `time` (s): about how far behind it is */
  constructor(
    at: Vec3,
    private readonly time: number,
  ) {
    this.at = [...at];
  }

  jump(to: Vec3) {
    this.at = [...to];
    this.v = [0, 0, 0];
    this.still = true;
  }

  /** `maxLag` (m): further behind than that it hurries (it does not jump: a model may change its pose from one frame to the next). */
  step(to: Vec3, dt: number, maxLag = Infinity, time = this.time): Vec3 {
    const gap = len(sub(this.at, to));
    const w = (2 / time) * Math.max(1, Math.min(4, gap / maxLag));
    const e = Math.exp(-w * dt);
    const out: Vec3 = [0, 0, 0];
    for (let i = 0; i < 3; i++) {
      const d = this.at[i] - to[i];
      const t = (this.v[i] + w * d) * dt;
      this.v[i] = (this.v[i] - w * t) * e;
      out[i] = to[i] + (d + t) * e;
    }
    this.at = out;
    this.still = len(sub(out, to)) < STILL_D && len(this.v) < STILL_V;
    if (this.still) this.jump(to);
    return this.at;
  }
}

// ---------- what is in the way ----------

/** Room kept between the camera and what is in the way (m). */
const PAD = 0.07;

/** Where a ray gets into and out of a box, or undefined when it misses it. */
function slab(p: Vec3, d: Vec3, b: Solid, pad: number): [number, number] | undefined {
  let t0 = -Infinity;
  let t1 = Infinity;
  for (let i = 0; i < 3; i++) {
    const lo = b[i] - pad;
    const hi = b[i + 3] + pad;
    if (Math.abs(d[i]) < 1e-9) {
      if (p[i] <= lo || p[i] >= hi) return undefined;
      continue;
    }
    const a = (lo - p[i]) / d[i];
    const c = (hi - p[i]) / d[i];
    t0 = Math.max(t0, Math.min(a, c));
    t1 = Math.min(t1, Math.max(a, c));
  }
  return t0 < t1 ? [t0, t1] : undefined;
}

/** How far (m, up to `max`) the camera can go from `from` along `dir` before a wall or a piece of furniture. */
export function clearance(from: Vec3, dir: Vec3, max: number, env: CloseEnv): number {
  let free = Math.min(max, wallAt(from, dir, env.room));
  for (const b of env.solids) {
    let hit = slab(from, dir, b, PAD);
    if (!hit || hit[1] <= 0 || hit[0] >= free) continue;
    if (hit[0] <= 0) {
      // right beside it: only the piece itself counts; and what the resident is in does not
      hit = slab(from, dir, b, 0);
      if (!hit || hit[0] <= 0) continue;
      hit[0] = Math.max(0, hit[0] - PAD);
    }
    free = Math.min(free, hit[0]);
  }
  return Math.max(0, free);
}

/** Whether the camera itself would be in a piece of furniture there. */
function shutIn(p: Vec3, solids: readonly Solid[]): boolean {
  const pad = PAD * 0.5;
  return solids.some((b) => p[0] > b[0] - pad && p[0] < b[3] + pad && p[1] > b[1] - pad && p[1] < b[4] + pad && p[2] > b[2] - pad && p[2] < b[5] + pad);
}

/** How far the inside of the room goes from `from` along `dir` (it changes little by little: a room has no holes). */
function wallAt(from: Vec3, dir: Vec3, room: Solid): number {
  const out = slab(from, dir, room, -PAD) ?? slab(from, dir, room, 0);
  return out && out[1] > 0 ? out[1] : 0;
}

/** A piece of something big is about this wide (m). */
const PIECE = 0.3;

/**
 * What a mesh takes up, in pieces: the things merged in it (the gifts round a tree) may be few and far apart, and the
 * box round them all, empty. `pos`: its vertices in the world, x y z; each triangle goes with the ones near it.
 */
export function pieces(pos: ArrayLike<number>, index?: ArrayLike<number>): Solid[] {
  const cells = new Map<string, number[]>();
  const n = index ? index.length : pos.length / 3;
  for (let i = 0; i + 2 < n; i += 3) {
    const v = [i, i + 1, i + 2].map((k) => (index ? index[k] : k) * 3);
    const mid = [0, 1, 2].map((a) => (pos[v[0] + a] + pos[v[1] + a] + pos[v[2] + a]) / 3);
    const key = mid.map((m) => Math.floor(m / PIECE)).join();
    let b = cells.get(key);
    if (!b) cells.set(key, (b = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity]));
    for (const k of v)
      for (let a = 0; a < 3; a++) {
        b[a] = Math.min(b[a], pos[k + a]);
        b[a + 3] = Math.max(b[a + 3], pos[k + a]);
      }
  }
  return [...cells.values()] as unknown as Solid[];
}

/** How the camera leaves the viewer's own pose so as to see the resident: turned, raised and nearer. */
export interface Detour {
  dAz: number;
  dEl: number;
  /** nearer by this much (m) */
  short: number;
}

/** Coming nearer down to this part of the distance is better than looking from elsewhere. */
const NEAR_ENOUGH = 0.72;
/** Looking at the whole body: nearer than this, part of it is out of the picture. */
const WHOLE = 0.88;
/** and that costs this, for as near as NEAR_ENOUGH (less if less) */
const CROP_COST = 1.3;

/** The others that stay are like furniture. */
function among(env: CloseEnv, stays: (o: Other) => boolean = (o) => o.settled): CloseEnv {
  if (!env.others?.length) return env;
  return { ...env, solids: [...env.solids, ...env.others.filter(stays).flatMap((o) => o.boxes.map(soft))] };
}

/** Fur gives way: seen past it with no room to spare (clearance adds PAD). */
function soft(b: Solid): Solid {
  const [x, z] = [Math.min(PAD, (b[3] - b[0]) / 2.5), Math.min(PAD, (b[5] - b[2]) / 2.5)];
  return [b[0] + x, b[1], b[2] + z, b[3] - x, b[4] - PAD, b[5] - z];
}

/** What coming as near as `f` costs, wanting `dist`: nothing down to `need`, a crop below, and hidden beyond that. */
function nearCost(f: number, dist: number, env: CloseEnv): number {
  const need = Math.min(dist, Math.max(env.min, dist * (env.need ?? NEAR_ENOUGH)));
  if (f >= need) return 0;
  const least = Math.min(need, Math.max(env.min, dist * NEAR_ENOUGH));
  return f >= least ? (CROP_COST * (need - f)) / Math.max(1e-6, need - least) : CROP_COST + HIDDEN_COST * (1 + (least - f) / least);
}

/** What each thing is worth, in radians turned: the resident hidden, a part of it hidden (there are PARTS), passing through a piece on the way. */
const HIDDEN_COST = 5;
/** Points of it that should be in sight as well as its middle: across and up, in halves of its width. */
const PARTS = [[1, 0.3], [-1, 0.3], [0.5, -0.4], [-0.5, -0.4], [0, 0.9]] as const;
const SIDE_COST = 0.7;
const THROUGH_COST = 2.2;
/** Looking from higher costs less than from another side: it clears most furniture, and nothing is in the way there. */
const UP_COST = 0.85;
const AROUND_COST = 1.1;
/** Another place has to be better than this one by more than what it takes to get there. */
const MOVE_COST = 0.3;
const EL_MAX = 78 * RAD;
const STEP = 10 * RAD;

/**
 * The detour that serves best: the least change to the viewer's pose with the resident in sight, now and at the places
 * `ahead` where it will be in a moment, and with a way there that does not go through the furniture. `now`: the detour
 * the camera is on.
 */
export function solve(focus: Vec3, want: Orbit, env: CloseEnv, o: { now?: Detour; ahead?: readonly Vec3[] } = {}): Detour {
  const need = Math.min(want.dist, Math.max(env.min, want.dist * (env.need ?? NEAR_ENOUGH)));
  const ahead = o.ahead ?? [];
  const now = o.now ?? { dAz: 0, dEl: 0, short: 0 };
  const away = Math.abs(now.dAz) > 0.02 || Math.abs(now.dEl) > 0.02;
  const top = Math.max(0, EL_MAX - want.el);
  let best: Detour = now;
  let cost = Infinity;
  /** a candidate, given up as soon as it cannot be the best */
  const look = (dAz: number, dEl: number) => {
    const move = Math.abs(dAz - now.dAz) + Math.abs(dEl - now.dEl);
    let c = Math.abs(dAz) * AROUND_COST + dEl * UP_COST + (away ? move * MOVE_COST : 0);
    if (c >= cost) return;
    const az = want.az + dAz;
    const dir = dirOf(az, want.el + dEl);
    const f = clearance(focus, dir, want.dist, env);
    c += nearCost(f, want.dist, env);
    if (c >= cost) return;
    const sides = (at: Vec3, w: number) => {
      const h = env.wide;
      if (h) for (const [x, y] of PARTS) if (c < cost && clearance([at[0] - Math.sin(az) * x * h, at[1] + y * h, at[2] + Math.cos(az) * x * h], dir, need, env) < need) c += w;
    };
    sides(focus, SIDE_COST);
    ahead.forEach((p, i) => {
      if (c >= cost) return;
      const w = 0.7 - i * 0.2;
      if (clearance(p, dir, want.dist, env) < need) c += HIDDEN_COST * w;
      else sides(p, SIDE_COST * w);
    });
    if (c >= cost) return;
    // the way there, while the resident goes on
    if (o.now && move > STEP * 0.5)
      for (const k of [0.25, 0.5, 0.75]) {
        const at = ahead.length ? mix(focus, ahead[0], k) : focus;
        const d = want.dist - now.short + (now.short - (want.dist - Math.max(f, env.min))) * k;
        if (shutIn(add(at, dirOf(want.az + now.dAz + (dAz - now.dAz) * k, want.el + now.dEl + (dEl - now.dEl) * k), d), env.solids)) c += THROUGH_COST;
      }
    if (c >= cost) return;
    cost = c;
    best = { dAz, dEl, short: want.dist - Math.max(Math.min(f, want.dist), Math.min(want.dist, env.min)) };
  };
  look(0, 0);
  if (cost === 0) return best;
  if (away) look(now.dAz, Math.max(0, Math.min(top, now.dEl)));
  for (let i = 0; i * STEP < top + STEP; i++)
    for (let j = 0; j <= 18; j++) {
      look(j * STEP, Math.min(top, i * STEP));
      if (j && j < 18) look(-j * STEP, Math.min(top, i * STEP));
    }
  return best;
}

// ---------- its face ----------

/** Seen from further to the side of its face than this, it is worth going round; and only to where it is seen better by this much. */
const FACE_OUT = 58 * RAD;
const FACE_GAIN = 18 * RAD;
/** A view of the face is at most this far to its side; up to FACE_FULL all are as good. Beyond, a low one is still better than one from above. */
const FACE_SIDE = 70 * RAD;
const SIDE_MORE_COST = 1;
const FACE_FULL = 35 * RAD;
/** Near the height of its eyes; from there up to FACE_LOW all is as good, and what is higher costs. */
const FACE_EL = 8 * RAD;
const FACE_LOW = 18 * RAD;
/** A detour that has left the camera higher than this is worth undoing. */
const FACE_HIGH = 27 * RAD;
/** What each thing is worth, in radians to the side of the face: turning, going higher, a part of it hidden, a piece on the way. */
const TURN_COST = 0.2;
const HIGHER_COST = 3;
const PART_COST = 0.8;
const PASS_COST = 0.5;
const NEARER_COST = 8;

/** How far (rad) a camera at `o` is from being right in front of a face that looks towards `gaze`. */
const offFace = (o: { az: number; el: number }, gaze: number) => Math.acos(Math.max(-1, Math.min(1, Math.cos(o.el) * Math.cos(o.az - gaze))));

/**
 * The view of its face, from the front or three quarters (or else from its side), that is free of walls and furniture and nearest to `from`
 * (az goes on from there, so it says which way round), from a bit nearer if there is no room; undefined when there is
 * none. `gaze`: the way it looks.
 */
export function frontPose(focus: Vec3, face: Vec3, gaze: number, from: Orbit, all: CloseEnv): Orbit | undefined {
  const env = among(all);
  let best: { pose: Orbit; cost: number } | undefined;
  for (const k of NEARER) {
    const dist = Math.max(Math.min(env.min, from.dist), from.dist * k);
    best = frontAt(focus, face, gaze, { ...from, dist }, { ...env, wide: env.wide && env.wide * k, need: k < 1 ? NEAR_ENOUGH : env.need }, (1 - k) * NEARER_COST, best?.cost) ?? best;
  }
  return best?.pose;
}

/** The best one at a distance, if it costs less than `cost` (it starts at `more`). */
function frontAt(focus: Vec3, face: Vec3, gaze: number, from: Orbit, env: CloseEnv, more: number, cost = Infinity): { pose: Orbit; cost: number } | undefined {
  const { dist } = from;
  const need = Math.min(dist, Math.max(env.min, dist * (env.need ?? NEAR_ENOUGH)));
  let best: Orbit | undefined;
  for (let i = 0; i <= 5; i++)
    for (let j = -12; j <= 12; j++) {
      const off = j * STEP;
      const el = FACE_EL + i * STEP;
      const near = wrap(gaze + off - from.az);
      const base = more + Math.max(0, Math.abs(off) - FACE_FULL) + Math.max(0, Math.abs(off) - FACE_SIDE) * SIDE_MORE_COST + Math.max(0, el - FACE_LOW) * HIGHER_COST;
      if (base + Math.abs(near) * TURN_COST >= cost) continue;
      const az = gaze + off;
      const dir = dirOf(az, el);
      if (clearance(focus, dir, need, env) < need || clearance(face, dir, need, env) < need) continue;
      const h = env.wide;
      const hidden = h ? PARTS.filter(([x, y]) => clearance([focus[0] - Math.sin(az) * x * h, focus[1] + y * h, focus[2] + Math.cos(az) * x * h], dir, need, env) < need).length : 0;
      if (hidden > 2) continue;
      const seen = base + hidden * PART_COST;
      for (const turn of [near, near - Math.sign(near || 1) * 2 * Math.PI]) {
        let c = seen + Math.abs(turn) * TURN_COST;
        const n = Math.ceil(Math.abs(turn) / (2 * STEP));
        for (let k = 1; k < n && c < cost; k++) if (shutIn(add(focus, dirOf(from.az + (turn * k) / n, from.el + ((el - from.el) * k) / n), dist), env.solids)) c += PASS_COST;
        if (c >= cost) continue;
        cost = c;
        best = { az: from.az + turn, el, dist };
      }
    }
  return best && { pose: best, cost };
}

/** What the camera has to know to look for its face. */
export interface Facing {
  /** the way its face looks (rad, from +x towards +z) */
  gaze: number;
  /** it is not on its way anywhere nor turning round */
  settled: boolean;
}

/** Its back has been to the camera, and its head quiet, for this long (s); or its back for that long, quiet or not. */
const BACK_FOR = 0.7;
const BACK_MOST = 2;
/** A head that has turned less than this is quiet (rad). */
const QUIET = 14 * RAD;
/** its head swings: which way it looks is taken in slowly (s) */
const GAZE_S = 1.3;
/** With no room for a view of its face from where the viewer has the camera, from nearer: these parts of the distance. */
const NEARER = [1, 0.75, 0.55];
const NEARER_S = 0.7;
/** the time to go round to its face: a bit for any turn, and more the further (s, s/rad) */
const TURN_S = 0.8;
const TURN_FAR_S = 0.4;
/** The viewer's angle has changed by more than what rounding does (rad). */
const TOUCHED = 0.002;

// ---------- the whole camera ----------

export interface CloseFrame {
  pos: Vec3;
  target: Vec3;
  /** something is still on its way (the render loop goes on) */
  moving: boolean;
}

const FOLLOW_S = 0.18;
/** its head swings when it looks round, walks or cuddles: the camera takes that in slowly */
const FACE_S = 0.32;
/** neither falls further behind than this part of the half of the picture */
const LAG = 0.4;
/** taking a detour, and coming back from it (no hurry) */
const ASIDE_S = 0.5;
const BACK_S = 1;
/** how often it looks for a better place while it is not where the viewer wants it (frames) */
const LOOK_EVERY = 4;
/** It looks this far ahead of a resident on the move (s). */
const AHEAD_S = 0.6;
/** Another resident that has been this long in one place stays there (s). */
const STAYS_S = 0.8;

/** Over a resident that walks through where the camera is: it rises before it comes, and comes down behind it. */
const RISE_M = 0.35;
function riseAt(p: Vec3, env: CloseEnv): number {
  let y = p[1];
  for (const b of (env.others ?? []).flatMap((o) => o.boxes)) {
    const r = Math.hypot(b[3] - b[0], b[5] - b[2]) / 2 + PAD * 3;
    const k = Math.min(1, 1 - (Math.hypot(p[0] - (b[0] + b[3]) / 2, p[2] - (b[2] + b[5]) / 2) - r) / RISE_M);
    if (k > 0) y = Math.max(y, p[1] + Math.max(0, b[4] + PAD * 2 - p[1]) * k * k * (3 - 2 * k));
  }
  return Math.min(y, env.room[4] - PAD) - p[1];
}

export class CloseCamera {
  private body: Follower;
  private face: Follower;
  /** the detour it is on: turned, raised, nearer */
  private way = new Follower([0, 0, 0], ASIDE_S);
  private goal: Detour = { dAz: 0, dEl: 0, short: 0 };
  private count = 0;
  /** how much higher it is, over a resident that walks by */
  private rise = new Follower([0, 0, 0], FOLLOW_S);
  private fresh = true;
  /** the way its face looks, taken in slowly (cos, sin) */
  private gaze?: Follower;
  /** going round to its face: the viewer's angle, moved for them */
  private round?: { at: Follower; to: Vec3; time: number };
  /** and the distance, with the one to go back to: theirs */
  private zoom?: { at: Follower; to: Vec3 };
  private full?: number;
  /** the angle and distance it left the viewer with: others are theirs */
  private left?: Orbit;
  /** they have turned the camera since the last order: that is how they want to see it */
  private theirs = false;
  /** how long its back has been to the camera (s), and which way it looked then */
  private back = { s: 0, quiet: 0, gaze: 0 };
  /** how long each of the others has been where it is (s) */
  private stay = new Map<string, number>();
  /** there was no view of its face from here */
  private none?: { gaze: number; focus: Vec3 };

  constructor(
    body: Vec3,
    face: Vec3,
    public limits: CloseLimits,
  ) {
    this.body = new Follower(body, FOLLOW_S);
    this.face = new Follower(sub(face, body), FACE_S);
  }

  /** The resident has been told to do something: from now on the camera may go round to its face again. */
  order() {
    this.theirs = false;
    this.none = undefined;
    if (this.full && this.left) this.zoomTo(this.left.dist, this.full);
    this.full = undefined;
  }

  /** It starts nearer than this for want of room: that is the distance to go back to. */
  meant(dist: number) {
    this.full = dist;
  }

  private zoomTo(from: number, to: number) {
    this.zoom = { at: new Follower([from, 0, 0], NEARER_S), to: [to, 0, 0] };
  }

  /**
   * The viewer's angle for this frame: theirs (`want`), except when the resident has settled with its back to the
   * camera and they have not turned it since the last order: then it goes round slowly to where its face is seen. It
   * is asked once a frame, before update().
   */
  turn(want: Orbit, f: Facing, dt: number, all: CloseEnv): Orbit {
    const dirs: Vec3 = [Math.cos(f.gaze), Math.sin(f.gaze), 0];
    this.gaze ??= new Follower(dirs, GAZE_S);
    if (f.settled) this.gaze.step(dirs, dt);
    else this.gaze.jump(dirs);
    if (this.left && Math.abs(want.dist - this.left.dist) > TOUCHED * want.dist) this.zoom = this.full = undefined;
    if (this.zoom) {
      want = { ...want, dist: this.zoom.at.step(this.zoom.to, dt)[0] };
      if (this.zoom.at.still) this.zoom = undefined;
    }
    if (this.left && (Math.abs(wrap(want.az - this.left.az)) > TOUCHED || Math.abs(want.el - this.left.el) > TOUCHED)) {
      this.theirs = true;
      this.round = undefined;
    }
    const out = this.goRound(want, f, dt) ?? this.lookRound(want, f, dt, all) ?? want;
    this.left = out;
    return out;
  }

  private goRound(want: Orbit, f: Facing, dt: number): Orbit | undefined {
    const r = this.round;
    if (!r) return undefined;
    // it is off again: no further than the way it had on it
    if (!f.settled && r.time !== FOLLOW_S * 2) {
      r.time = FOLLOW_S * 2;
      r.to = add(r.at.at, r.at.v, r.time / 2);
    }
    const [az, el] = r.at.step(r.to, dt, Infinity, r.time);
    if (r.at.still) this.round = undefined;
    return { az, el, dist: want.dist };
  }

  private lookRound(want: Orbit, f: Facing, dt: number, all: CloseEnv): Orbit | undefined {
    const [x, y] = this.gaze!.at;
    const gaze = Math.atan2(y, x);
    const way = this.way.at;
    const shown = { az: want.az + way[0], el: want.el + way[1], dist: want.dist };
    const b = this.back;
    const high = shown.el > FACE_HIGH;
    if (this.theirs || !f.settled || (offFace(shown, gaze) < FACE_OUT && !high)) {
      b.s = b.quiet = 0;
      return undefined;
    }
    const focus = this.focus(want.dist);
    if (this.none && Math.abs(wrap(gaze - this.none.gaze)) < QUIET && len(sub(focus, this.none.focus)) < 0.1) return undefined;
    if (!b.s || Math.abs(wrap(gaze - b.gaze)) > QUIET) {
      b.quiet = 0;
      b.gaze = gaze;
    }
    b.s += dt;
    b.quiet += dt;
    if (b.quiet < BACK_FOR && b.s < BACK_MOST) return undefined;
    b.s = b.quiet = 0;
    const full = this.full ?? want.dist;
    const seen = offFace(shown, gaze);
    let to = frontPose(focus, add(this.body.at, this.face.at), gaze, { ...shown, dist: full }, this.near(focus, full, all));
    const better = to && offFace(to, gaze) < Math.min(seen - FACE_GAIN, FACE_SIDE + 0.1);
    if (!better && !(to && high && to.el < shown.el - FACE_GAIN * 0.6)) to = undefined;
    this.none = to ? undefined : { gaze, focus };
    if (!to) return undefined;
    if (Math.abs(to.dist - want.dist) > TOUCHED) this.zoomTo(want.dist, to.dist);
    this.full = to.dist < full ? full : undefined;
    // from where the camera is now, detour and all
    this.way.at = [0, 0, way[2]];
    this.way.v = [0, 0, this.way.v[2]];
    this.goal = { dAz: 0, dEl: 0, short: this.goal.short };
    this.round = { at: new Follower([shown.az, shown.el, 0], TURN_S), to: [to.az, to.el, 0], time: TURN_S + TURN_FAR_S * Math.abs(to.az - shown.az) };
    return shown;
  }

  /** What it looks at now, from `dist`. */
  focus(dist: number): Vec3 {
    return blendFocus(this.body.at, add(this.body.at, this.face.at), dist, this.limits);
  }

  /**
   * One frame: the resident's body and face now, the viewer's own angle and distance, the time since the last frame
   * (s). `still`: no motion wanted, straight there. `ahead`: where its body will be in a moment (guessed when omitted).
   */
  update(body: Vec3, face: Vec3, want: Orbit, dt: number, all: CloseEnv, still = false, ahead?: readonly Vec3[]): CloseFrame {
    if (still) {
      this.body.jump(body);
      this.face.jump(sub(face, body));
    } else {
      // on its way, the camera aims a little ahead: beside it, not behind it
      const lead = ahead?.length ? Math.min(1, FOLLOW_S / 0.4) : 0;
      const lag = LAG * want.dist * this.limits.view;
      this.body.step(lead ? mix(body, ahead![0], lead) : body, dt, lag);
      this.face.step(sub(face, body), dt);
    }
    const target = this.focus(want.dist);
    for (const o of all.others ?? []) this.stay.set(o.id, o.settled ? (this.stay.get(o.id) ?? (this.fresh ? STAYS_S : 0)) + dt : 0);
    const env = this.near(target, want.dist, all);
    const [dAz, dEl, short] = this.way.at;
    const going = this.body.still ? [] : (ahead?.map((p) => add(target, sub(p, body))) ?? [add(target, this.body.v, AHEAD_S)]);
    if (still || this.fresh || this.count++ % LOOK_EVERY === 0 || (this.way.still && !going.length)) this.goal = solve(target, want, env, { now: this.fresh || still ? undefined : { dAz, dEl, short }, ahead: going });
    const goal = this.goal;
    const to: Vec3 = [dAz + wrap(goal.dAz - dAz), goal.dEl, goal.short];
    if (still || this.fresh) this.way.jump(to);
    else {
      // half way round the resident takes longer than a step aside
      const far = Math.max(1, Math.min(2.2, Math.hypot(to[0] - dAz, to[1] - dEl) / 0.9));
      this.way.step(to, dt, Infinity, far * (Math.abs(to[0]) + to[1] < Math.abs(dAz) + dEl ? BACK_S : ASIDE_S));
    }
    this.fresh = false;
    const way = this.way.at;
    const dir = dirOf(want.az + way[0], want.el + way[1]);
    // never beyond a wall; nor, whatever happens, in the resident
    const dist = Math.max(Math.min(want.dist, env.min) * 0.6, nearer(Math.max(want.dist - way[2], Math.min(want.dist, env.min)), wallAt(target, dir, env.room)));
    const pos = add(target, dir, dist);
    const rise: Vec3 = [Math.max(0, riseAt(pos, all)), 0, 0];
    if (still || this.count <= 1) this.rise.jump(rise);
    else this.rise.step(rise, dt);
    pos[1] += this.rise.at[0];
    return { pos, target, moving: !this.way.still || !this.rise.still || !this.body.still || !this.face.still || !!this.round || !!this.zoom || this.back.s > 0 || this.gaze?.still === false };
  }

  /** What is near enough to matter, and how much of the resident has to be in sight from there. */
  private near(target: Vec3, dist: number, all: CloseEnv): CloseEnv {
    const [w0, w1] = this.limits.wide;
    const far = dist + 0.5;
    const close = nearness(dist, this.limits);
    const env = among(all, (o) => (this.stay.get(o.id) ?? 0) >= STAYS_S);
    return { ...env, wide: w0 + (w1 - w0) * close, need: WHOLE + (NEAR_ENOUGH - WHOLE) * close, solids: env.solids.filter((b) => target.every((v, i) => b[i] < v + far && b[i + 3] > v - far)) };
  }
}

/** The lesser of two distances, with the corner where one takes over from the other rounded off. */
const nearer = (a: number, b: number) => Math.min(a, b) - Math.max(0, 0.12 - Math.abs(a - b)) ** 2 / 0.48;

const wrap = (a: number) => a - 2 * Math.PI * Math.round(a / (2 * Math.PI));

// ---------- getting there and back ----------

/** How far to the side of its nose the camera starts. */
const ENTRY_SIDE = 32 * RAD;

/**
 * Where the camera starts beside the resident: before its face (`gaze`: the way it looks), on the side `viewer` (the
 * angle it is seen from now) is; or where its face is seen best; or, with none of that free, where it is seen whole.
 */
export function entryPose(focus: Vec3, face: Vec3, gaze: number, viewer: number, o: { el: number; dist: number }, env: CloseEnv): Orbit {
  const az = gaze + Math.max(-ENTRY_SIDE, Math.min(ENTRY_SIDE, wrap(viewer - gaze)));
  const front = frontPose(focus, face, gaze, { az, ...o }, env);
  if (front) return { ...front, az: wrap(front.az) };
  const d = solve(focus, { az, ...o }, among(env));
  return { az: wrap(az + d.dAz), el: o.el + d.dEl, dist: o.dist };
}

/**
 * The camera at `t` (0..1, linear time) on its way to a close pose `to` (or back from it, run the other way): it comes
 * in along its own line of sight, which is clear, and from above, so it does not cut through the furniture.
 */
export function approach(from: CameraPose, to: CameraPose, t: number): CameraPose {
  if (t <= 0) return { pos: [...from.pos], target: [...from.target], fov: from.fov };
  const e = easeInOutCubic(t);
  const way = len(sub(from.pos, to.pos));
  const sight = sub(to.pos, to.target);
  const k = (0.45 * way) / (len(sight) || 1);
  const bend: Vec3 = [to.pos[0] + sight[0] * k, to.pos[1] + Math.max(sight[1] * k, 0.3 * way), to.pos[2] + sight[2] * k];
  const u = 1 - e;
  return {
    pos: [0, 1, 2].map((i) => u * u * from.pos[i] + 2 * u * e * bend[i] + e * e * to.pos[i]) as Vec3,
    target: mix(from.target, to.target, easeInOutCubic(Math.min(1, t * 1.25))),
    fov: from.fov + (to.fov - from.fov) * e,
  };
}

// ---------- sharpness ----------

/** The most a phone draws while close (a resident fills the picture, and most of the room is out of it). */
const SHARPEST = 2.5;

/** Pixel ratios to use while close, the sharpest first and the usual one (`base`) last. */
export function sharpLevels(o: { dpr: number; base: number; coarse: boolean; saving: boolean }): number[] {
  if (o.saving) return [1];
  const top = Math.min(o.dpr, SHARPEST);
  if (!o.coarse || top <= o.base) return [o.base];
  return [top, ...(top > 2 ? [2] : []), o.base];
}

/** Frames looked at before deciding, after a few that do not count (a new size, a model just drawn). */
const WARM = 10;
const LOOK = 20;
/** Slower than this on average (ms, ~42 a second): fewer pixels. */
const SLOW = 24;
/** Longer than this, nothing was being drawn. */
const PAUSE = 250;

/**
 * The pixel ratio while close: one step down when the frames get slow. A step that does not make them faster (a phone
 * in low power mode draws 30 a second whatever the size) is taken back, and that is the end of it.
 */
export class Sharpness {
  private i = 0;
  private n = 0;
  private sum = 0;
  /** the last look was slow too (one alone may be half a pause) */
  private slow = false;
  private before?: number;
  private done = false;

  constructor(private levels: readonly number[]) {}

  get ratio(): number {
    return this.levels[this.i];
  }

  /** The time a frame took (ms). True when the ratio changed. */
  push(ms: number): boolean {
    if (this.done || ms > PAUSE || ms <= 0) return false;
    this.n++;
    if (this.n <= WARM) return false;
    this.sum += ms;
    if (this.n < WARM + LOOK) return false;
    const mean = this.sum / LOOK;
    this.n = WARM;
    this.sum = 0;
    const was = this.before;
    this.before = undefined;
    if (was !== undefined && mean > was * 0.9) {
      this.done = true;
      this.i--;
    } else {
      const again = this.slow;
      this.slow = mean > SLOW;
      if (!again || !this.slow || this.i >= this.levels.length - 1) return false;
      this.before = mean;
      this.i++;
    }
    this.slow = false;
    this.n = 0;
    return true;
  }
}

// ---------- when ----------

/** What else has the camera or the taps: «Ver de cerca» is not offered then, and ends if one of them starts. */
export interface CloseRivals {
  /** replaying or recording a day */
  replay?: boolean;
  /** the roulette's sheet */
  sheet?: boolean;
  simon?: boolean;
  /** placing a light */
  placing?: boolean;
  /** the dashboard is being edited */
  editing?: boolean;
  /** the video mode */
  video?: boolean;
}

export const closeBlocked = (r: CloseRivals): boolean => !!(r.replay || r.sheet || r.simon || r.placing || r.editing || r.video);
