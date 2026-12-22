/**
 * Residents (`residents:`): the household's pets living in the 3D room and reacting to the real states.
 * They sit in front of the TV while it is on, sleep curled up when every light is off, go to the
 * occupied presence zone, and otherwise rest at home (where the Modo vivo pets sit). They only move when
 * what they react to changes (a short walk), then stay still: no idle animation, nothing redrawn at rest.
 *
 * Pure parts: the config, what a resident does for a set of states, where that is on the floor (clear of
 * furniture) and the walk there. The looks are the Modo vivo pets' (live-events.ts), tinted by `color`.
 */
import { LEAP_LAND, LEAP_TAKE_OFF, type LeapAt } from "./leap";
import type { RoomSpec } from "./room";
import { PET_MODELS, type LiveConfig, type PetModel } from "./live-mode";
import { zoneHighlighted, type PresenceSensor, type Zone } from "./presence";
import type { HassEntity, Rgb } from "./types";

export interface Resident {
  id: string;
  model: PetModel;
  name?: string;
  /** main fur colour (the model's own when omitted) */
  color?: Rgb;
  /** its own 3D model (a .glb/.gltf the browser can fetch, e.g. /local/plano-3d/haru.glb); `model` is drawn until it loads */
  glb?: string;
  /** the own model's longest side in metres (default per `model`) */
  size?: number;
  /** degrees to turn the own model if it does not face forward (0 when it faces glTF's front, +z) */
  turn?: number;
}

/** Default longest side (m) of an own model, by the look it stands in for. */
export const GLB_SIZE: Record<PetModel, number> = { cat: 0.42, dog: 0.32, puppy: 0.24 };
const GLB_URL = /^(https?:\/\/|\/)[^\s"'<>]+\.(glb|gltf)(\?[^\s"'<>]*)?$/i;

export const MAX_RESIDENTS = 4;

const obj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);

/** "#c8904a", "c8904a" or [200, 144, 74] -> rgb; undefined when invalid. */
export function parseColor(v: unknown): Rgb | undefined {
  if (Array.isArray(v) && v.length === 3 && v.every((n) => typeof n === "number" && n >= 0 && n <= 255)) return [Math.round(v[0]), Math.round(v[1]), Math.round(v[2])];
  if (typeof v === "string" && /^#?[0-9a-f]{6}$/i.test(v.trim())) {
    const h = v.trim().replace("#", "");
    return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
  }
  return undefined;
}

/**
 * `residents:` from the YAML: omitted or false = none; `true` = the Modo vivo pets (`live.pets`) live in the
 * room; or a list of `{ name?, model, color?, id?, glb?, size?, turn? }` (at most 4). Throws on invalid input.
 */
export function resolveResidents(v: unknown, live: LiveConfig): Resident[] {
  if (v === undefined || v === null || v === false) return [];
  if (v === true) return live.pets.slice(0, MAX_RESIDENTS).map((p) => ({ id: p.id, model: p.model, ...(p.name ? { name: p.name } : {}) }));
  if (!Array.isArray(v)) throw new Error("`residents` must be true, false or a list of { name, model, color }");
  if (v.length > MAX_RESIDENTS) throw new Error(`\`residents\` has room for at most ${MAX_RESIDENTS}`);
  const seen = new Set<string>();
  return v.map((r, i): Resident => {
    const at = `residents[${i}]`;
    if (!obj(r)) throw new Error(`${at} must be { name, model, color }`);
    if (!PET_MODELS.includes(r.model as PetModel)) throw new Error(`${at}.model must be one of ${PET_MODELS.join(", ")}`);
    if (r.name !== undefined && (typeof r.name !== "string" || !r.name.trim())) throw new Error(`${at}.name must be a text`);
    let color: Rgb | undefined;
    if (r.color !== undefined) {
      color = parseColor(r.color);
      if (!color) throw new Error(`${at}.color must be a colour like "#c8904a" or [200, 144, 74]`);
    }
    if (r.id !== undefined && (typeof r.id !== "string" || !/^[a-z0-9_]+$/.test(r.id))) throw new Error(`${at}.id must be a lowercase word (a-z, 0-9, _)`);
    if (r.glb !== undefined && (typeof r.glb !== "string" || !GLB_URL.test(r.glb.trim()))) throw new Error(`${at}.glb must be the address of a .glb or .gltf file, like /local/plano-3d/haru.glb`);
    if (r.size !== undefined && (typeof r.size !== "number" || !(r.size >= 0.05 && r.size <= 1.5))) throw new Error(`${at}.size must be a length in metres between 0.05 and 1.5`);
    if (r.turn !== undefined && (typeof r.turn !== "number" || !(r.turn >= -360 && r.turn <= 360))) throw new Error(`${at}.turn must be degrees between -360 and 360`);
    const id = (r.id as string | undefined) ?? `resident_${i + 1}`;
    if (seen.has(id)) throw new Error(`${at}.id "${id}" is already used`);
    seen.add(id);
    return {
      id,
      model: r.model as PetModel,
      ...(r.name !== undefined ? { name: (r.name as string).trim() } : {}),
      ...(color ? { color } : {}),
      ...(r.glb !== undefined ? { glb: (r.glb as string).trim() } : {}),
      ...(r.size !== undefined ? { size: r.size as number } : {}),
      ...(r.turn !== undefined ? { turn: r.turn as number } : {}),
    };
  });
}

// ---------- what they do ----------

export type Activity = "tv" | "sleep" | "zone" | "home";

export interface ResidentInput {
  /** the real TV is on/playing (or the 3D TV shows something) and the room has a TV */
  tvOn: boolean;
  /** the card's light entities (their states decide "every light is off") */
  lights: readonly string[];
  presence: readonly PresenceSensor[];
  states: Record<string, HassEntity>;
}

export interface Goal {
  activity: Activity;
  /** the occupied zone (activity "zone") */
  zone?: Zone;
}

const area = (z: Zone) => (z.area[1] - z.area[0]) * (z.area[3] - z.area[2]);

/**
 * Every light is off: at least one light reports a state and none is on (unavailable ones are not counted;
 * a card with no lights, or only unavailable ones, is never "dark").
 */
export function allLightsOff(lights: readonly string[], states: Record<string, HassEntity>): boolean {
  const known = lights.map((id) => states[id]?.state).filter((s) => s === "on" || s === "off");
  return known.length > 0 && known.every((s) => s === "off");
}

/**
 * What the residents do now, in this order: the TV is on -> watch it (a film in the dark too); every light
 * off -> sleep; someone in a presence zone -> go there (the smallest occupied zone; while `prev` is still
 * occupied they stay in it); otherwise rest at home.
 */
export function residentGoal(input: ResidentInput, prev?: string): Goal {
  if (input.tvOn) return { activity: "tv" };
  if (allLightsOff(input.lights, input.states)) return { activity: "sleep" };
  const on = input.presence.flatMap((s) => s.zones).filter((z) => zoneHighlighted(input.states[z.entity]?.state));
  if (on.length) {
    const keep = prev ? on.find((z) => z.entity === prev) : undefined;
    const zone = keep ?? [...on].sort((a, b) => area(a) - area(b))[0];
    return { activity: "zone", zone };
  }
  return { activity: "home" };
}

// ---------- where on the floor ----------

export type XY = [number, number];

/** How a resident rests at its spot. */
export type Pose = "sit" | "sleep";

export interface Spot {
  x: number;
  y: number;
  /** direction it faces in the room's x/y plane (radians; 0 = +x) */
  heading: number;
  pose: Pose;
  /** up high (room.climbs): the climb it is on and its height there (m); on the floor when omitted */
  climb?: number;
  z?: number;
}

/** Clearance around a pet (m) and the height under which furniture blocks it. */
const PET_R = 0.16;
const BLOCK_Z = 0.3;
const WALL_MARGIN = 0.22;

/** Furniture footprints a pet cannot stand in: boxes reaching the floor (not rugs, not table tops above its head). */
export function obstacles(room: RoomSpec): [number, number, number, number][] {
  const out: [number, number, number, number][] = [];
  for (const f of room.furniture) {
    if (f.finish === "rug") continue;
    for (const b of f.boxes) if (b[4] < BLOCK_Z && b[5] > 0.03) out.push([b[0], b[1], b[2], b[3]]);
  }
  return out;
}

const inside = (room: RoomSpec, [x, y]: XY) => x >= WALL_MARGIN && x <= room.size.length - WALL_MARGIN && y >= WALL_MARGIN && y <= room.size.depth - WALL_MARGIN;

/** A point is free: inside the room (off the walls) and clear of every obstacle by the pet's radius. */
export function isFree(room: RoomSpec, p: XY, obs = obstacles(room), r = PET_R): boolean {
  if (!inside(room, p)) return false;
  return !obs.some(([x0, x1, y0, y1]) => p[0] > x0 - r && p[0] < x1 + r && p[1] > y0 - r && p[1] < y1 + r);
}

/** The free point nearest to `p` (rings of 10 cm, up to 3 m); `p` clamped into the room when none. */
export function freeSpot(room: RoomSpec, p: XY, obs = obstacles(room)): XY {
  if (isFree(room, p, obs)) return p;
  for (let ring = 1; ring <= 30; ring++) {
    const d = ring * 0.1;
    const n = 8 + ring * 2;
    let best: XY | null = null;
    for (let k = 0; k < n; k++) {
      const a = (k / n) * Math.PI * 2;
      const q: XY = [p[0] + Math.cos(a) * d, p[1] + Math.sin(a) * d];
      if (isFree(room, q, obs)) {
        best = q;
        break;
      }
    }
    if (best) return [Math.round(best[0] * 100) / 100, Math.round(best[1] * 100) / 100];
  }
  return [Math.min(room.size.length - WALL_MARGIN, Math.max(WALL_MARGIN, p[0])), Math.min(room.size.depth - WALL_MARGIN, Math.max(WALL_MARGIN, p[1]))];
}

/** Where the residents rest at home: where the Modo vivo pets sit (the end of their path), else the room's centre. */
export function homePoint(room: RoomSpec): XY {
  const path = room.petPath;
  if (path && path.length) return path[path.length - 1];
  return [room.size.length / 2, room.size.depth / 2];
}

/** Side offsets so several residents do not overlap (the first one at the spot itself). */
const OFFSETS: XY[] = [
  [0, 0],
  [0.38, 0.05],
  [-0.38, 0.05],
  [0, 0.4],
];

/**
 * The spot for resident number `index` doing `goal`: the TV -> 1.3 m in front of the screen, facing it;
 * a zone -> its centre; sleep and home -> the home point. Always nudged to a free floor point. `size`: its own
 * model's (Resident.size), if it has one.
 */
export function spotFor(goal: Goal, room: RoomSpec, index: number, size?: number): Spot {
  const obs = obstacles(room);
  let base: XY;
  let heading: number | null = null;
  if (goal.activity === "tv" && room.tv) {
    const [sx, sy] = room.tv.screen;
    base = [sx, sy + 1.3];
    heading = -Math.PI / 2; // towards the screen (the TV faces +y)
  } else if (goal.activity === "zone" && goal.zone) {
    const [x0, x1, y0, y1] = goal.zone.area;
    base = [(x0 + x1) / 2, (y0 + y1) / 2];
  } else base = homePoint(room);
  return restSpot(room, base, index, heading, goal.activity === "sleep" ? "sleep" : "sit", size, obs);
}

/**
 * Where resident number `index` rests near `base`: offset per resident, nudged to a free floor point, facing
 * `heading` or (null) the room's centre, a little turned per resident.
 */
export function restSpot(room: RoomSpec, base: XY, index: number, heading: number | null, pose: Pose, size?: number, obs = obstacles(room)): Spot {
  const off = OFFSETS[index % OFFSETS.length];
  // a model longer than the biggest default needs more room beside the others
  const k = Math.max(1, (size ?? 0) / GLB_SIZE.cat);
  const p = freeSpot(room, [base[0] + off[0] * k, base[1] + off[1] * k], obs);
  if (heading === null) {
    // facing the room's centre (towards the people / the middle), a little turned per resident
    const c: XY = [room.size.length / 2, room.size.depth / 2];
    heading = Math.atan2(c[1] - p[1], c[0] - p[0]) + index * 0.5;
    if (Math.hypot(c[0] - p[0], c[1] - p[1]) < 0.3) heading = Math.PI / 2 + index * 0.5;
  }
  return { x: p[0], y: p[1], heading, pose };
}

// ---------- the walk ----------

/** The segment a→b stays clear of furniture (sampled every 5 cm). */
export function segmentClear(room: RoomSpec, a: XY, b: XY, obs = obstacles(room)): boolean {
  const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.05));
  for (let i = 1; i < n; i++) {
    const k = i / n;
    // a smaller clearance on the way: a pet brushes past a sofa leg
    if (!isFree(room, [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k], obs, PET_R * 0.6)) return false;
  }
  return true;
}

const pointSegment = (p: XY, a: XY, b: XY): number => {
  const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
  const l = dx * dx + dy * dy;
  const k = l ? Math.min(1, Math.max(0, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l)) : 0;
  return Math.hypot(p[0] - a[0] - dx * k, p[1] - a[1] - dy * k);
};

/** The distance between two segments of the floor plan (0 when they cross). */
export function segmentGap(a: XY, b: XY, c: XY, d: XY): number {
  const side = (p: XY, q: XY, r: XY) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
  if (side(a, b, c) * side(a, b, d) < 0 && side(c, d, a) * side(c, d, b) < 0) return 0;
  return Math.min(pointSegment(a, c, d), pointSegment(b, c, d), pointSegment(c, a, b), pointSegment(d, a, b));
}

/** Which stretches of a room are clear of its furniture, as they are asked for (a room never changes: a new one is resolved). */
const CLEAR_WAYS = new WeakMap<RoomSpec, Map<string, boolean>>();
function knownClear(room: RoomSpec): Map<string, boolean> {
  let m = CLEAR_WAYS.get(room);
  if (!m) CLEAR_WAYS.set(room, (m = new Map()));
  return m;
}

/** Somebody at rest on the floor: keep `r` metres off the line a-b. */
export interface Avoid {
  a: XY;
  b: XY;
  r: number;
}

/**
 * Waypoints from `a` to `b`: straight when clear, else through one or two free detour points (the shortest
 * found), else straight anyway (it is a drawing). `avoid`: whoever is in the way is walked round too, when there is
 * a way round.
 */
export function walkPath(room: RoomSpec, a: XY, b: XY, avoid: readonly Avoid[] = []): XY[] {
  const obs = obstacles(room);
  // already closer than that at one end: at least no closer on the way
  const off = avoid.map((v) => ({ ...v, r: Math.min(v.r, pointSegment(a, v.a, v.b) - 0.005, pointSegment(b, v.a, v.b) - 0.005) }));
  const known = knownClear(room);
  const furniture = (p: XY, q: XY) => {
    const key = `${p[0]},${p[1]},${q[0]},${q[1]}`;
    let ok = known.get(key);
    if (ok === undefined) {
      if (known.size > 40000) known.clear();
      known.set(key, (ok = segmentClear(room, p, q, obs)));
    }
    return ok;
  };
  const clear = (p: XY, q: XY) => off.every((v) => segmentGap(p, q, v.a, v.b) >= v.r) && furniture(p, q);
  if (clear(a, b)) return [a, b];
  const len = (p: XY[]) => p.slice(1).reduce((s, q, i) => s + Math.hypot(q[0] - p[i][0], q[1] - p[i][1]), 0);
  const cands: XY[] = [];
  for (let x = WALL_MARGIN; x <= room.size.length - WALL_MARGIN; x += 0.25)
    for (let y = WALL_MARGIN; y <= room.size.depth - WALL_MARGIN; y += 0.25) if (isFree(room, [x, y], obs)) cands.push([Math.round(x * 100) / 100, Math.round(y * 100) / 100]);
  // close round whoever is in the way
  for (const v of avoid)
    for (let k = 0; k < 16; k++) {
      const d = v.r + Math.hypot(v.b[0] - v.a[0], v.b[1] - v.a[1]) / 2 + 0.03;
      const q: XY = [(v.a[0] + v.b[0]) / 2 + Math.cos((k * Math.PI) / 8) * d, (v.a[1] + v.b[1]) / 2 + Math.sin((k * Math.PI) / 8) * d];
      if (isFree(room, q, obs)) cands.push(q);
    }
  let best: XY[] | null = null;
  for (const c of cands) {
    if (!clear(a, c) || !clear(c, b)) continue;
    const p: XY[] = [a, c, b];
    if (!best || len(p) < len(best)) best = p;
  }
  if (best) return best;
  // two detour points (a sofa between): from the points reachable from a to those that reach b
  const near = (p: XY) => (c: XY, d: XY) => Math.hypot(c[0] - p[0], c[1] - p[1]) - Math.hypot(d[0] - p[0], d[1] - p[1]);
  const fromA = cands.filter((c) => clear(a, c)).sort(near(b)).slice(0, 40);
  const toB = cands.filter((c) => clear(c, b)).sort(near(a)).slice(0, 40);
  for (const c of fromA)
    for (const d of toB) {
      if (!clear(c, d)) continue;
      const p: XY[] = [a, c, d, b];
      if (!best || len(p) < len(best)) best = p;
    }
  if (best || !avoid.length) return best ?? [a, b];
  // round the furniture and somebody too: through as many points as it takes
  return throughPoints(a, b, cands, clear) ?? walkPath(room, a, b);
}

/** The shortest way from `a` to `b` through `points`, each stretch `clear` (A*); undefined when there is none. */
function throughPoints(a: XY, b: XY, points: readonly XY[], clear: (p: XY, q: XY) => boolean): XY[] | undefined {
  const all = [a, ...points, b];
  const dist = (p: XY, q: XY) => Math.hypot(q[0] - p[0], q[1] - p[1]);
  const cost = all.map(() => Infinity);
  const from = all.map(() => -1);
  const done = all.map(() => false);
  cost[0] = 0;
  for (;;) {
    let i = -1;
    for (let k = 0; k < all.length; k++) if (!done[k] && cost[k] < Infinity && (i < 0 || cost[k] + dist(all[k], b) < cost[i] + dist(all[i], b))) i = k;
    if (i < 0) return undefined;
    if (i === all.length - 1) break;
    done[i] = true;
    for (let k = 1; k < all.length; k++) {
      const c = cost[i] + dist(all[i], all[k]);
      if (done[k] || c >= cost[k] || !clear(all[i], all[k])) continue;
      cost[k] = c;
      from[k] = i;
    }
  }
  const way: XY[] = [];
  for (let i = all.length - 1; i >= 0; i = from[i]) way.unshift(all[i]);
  return way;
}

/** Walking speed (m/s) and the time a walk takes (at least 0.8 s, at most 6 s). */
export const WALK_SPEED = 0.55;
export const MAX_WALK_MS = 6000;
export function walkMs(path: XY[]): number {
  const d = path.slice(1).reduce((s, q, i) => s + Math.hypot(q[0] - path[i][0], q[1] - path[i][1]), 0);
  return Math.round(Math.min(MAX_WALK_MS, Math.max(800, (d / WALK_SPEED) * 1000)));
}

export type XYZ = [number, number, number];

/** Up and down a pet ladder (m/s along the slope): slower than on the floor. */
export const CLIMB_SPEED = 0.32;

/** A leap (room.climbs[].jump): how far above the higher end it flies (m), and how long it gets ready before and lands after (ms). */
export const JUMP_CLEARANCE = 0.15;
const PREP_MS = 360;
const LAND_MS = 360;
/** Turning round in place before and after a leap (rad/s), at least TURN_MIN_MS. */
const TURN_SPEED = 4.5;
const TURN_MIN_MS = 160;
/** On a way with a leap, a bend sharper than this (rad) is turned in place; a gentler one while walking. */
const TURN_IN_PLACE = 0.6;
/** On a way with a leap, its steps grow and fade over this long (ms) at both ends of each walk. */
const STRIDE_MS = 180;
const G = 9.8;

/** The top of a leap between heights `z0` and `z1`, and the time up to it and down from it (s), as gravity has it. */
function leap(z0: number, z1: number): { apex: number; up: number; down: number } {
  const apex = Math.max(z0, z1) + JUMP_CLEARANCE;
  return { apex, up: Math.sqrt((2 * (apex - z0)) / G), down: Math.sqrt((2 * (apex - z1)) / G) };
}

/**
 * A way through `pts` (room x, y and height), each stretch taking `segMs[i]`. A way with leaps also says which
 * stretches they are (`jumps`: the flights, with getting ready before and landing after), which ones only turn round
 * in place (`turns`), the way it faces at both ends of each one (`faces`, radians) and the climb it is up on (`on`).
 */
export interface Route {
  pts: XYZ[];
  segMs: number[];
  jumps?: number[];
  turns?: number[];
  faces?: [number, number][];
  on?: (number | undefined)[];
  /** stretches that only stand and wait (for somebody else to pass) */
  waits?: number[];
}

/** In company (resident-company.ts): another part of the seat to leap down from or up to (shifts of the climb's path), and whom to walk round. */
export interface Ways {
  down?: XY;
  up?: XY;
  avoid?: readonly Avoid[];
}

/** From heading `a` to heading `b`, the short way round (radians). */
const turnOf = (a: number, b: number) => Math.atan2(Math.sin(b - a), Math.cos(b - a));
const turnMs = (d: number) => Math.max(TURN_MIN_MS, (Math.abs(d) / TURN_SPEED) * 1000);

/** The same way, facing somewhere at every moment: it turns in place towards each leap, at sharp bends and at the end. */
function facing(r: Route, from: number, to: Spot): Route {
  const pts = [r.pts[0]];
  const segMs: number[] = [];
  const jumps: number[] = [];
  const turns: number[] = [];
  const faces: [number, number][] = [];
  const on: (number | undefined)[] = [];
  let h = from;
  const add = (q: XYZ, ms: number, next: number, up: number | undefined) => {
    pts.push(q);
    segMs.push(ms);
    faces.push([h, next]);
    on.push(up);
    h = next;
  };
  const turnTo = (dir: number, up: number | undefined) => {
    const d = turnOf(h, dir);
    if (Math.abs(d) < 0.01) return;
    turns.push(segMs.length);
    add(pts[pts.length - 1], turnMs(d), h + d, up);
  };
  r.segMs.forEach((ms, i) => {
    const up = r.on?.[i];
    const leaps = !!r.jumps?.includes(i + 1); // getting ready: already facing where it leaps
    const [p, q] = leaps ? [r.pts[i + 1], r.pts[i + 2]] : [r.pts[i], r.pts[i + 1]];
    const moves = Math.hypot(q[0] - p[0], q[1] - p[1]) > 1e-3;
    const dir = moves ? Math.atan2(q[1] - p[1], q[0] - p[0]) : h;
    if (leaps || Math.abs(turnOf(h, dir)) > TURN_IN_PLACE) turnTo(dir, up);
    if (r.jumps?.includes(i)) jumps.push(segMs.length);
    add(r.pts[i + 1], ms, h + turnOf(h, dir), up);
  });
  turnTo(to.heading, to.climb);
  return { pts, segMs, jumps, turns, faces, on };
}

/**
 * The way from `from` to `to` (room x, y and height), each stretch with its time (ms): down its ladder first when it
 * is up high somewhere else, across the floor (round the furniture), and up the ladder of `to` when that is up
 * high. On the same place up high: straight there. A climb with `jump` is one leap instead of a ladder: it turns
 * towards it, gets ready, flies and lands (leap.ts). `turning`: it faces its way smoothly although it does not leap.
 * `ways`: how it keeps out of the others' way, if there are any.
 */
export function route(room: RoomSpec, from: Spot, to: Spot, turning = false, ways: Ways = {}): Route {
  const climbs = room.climbs ?? [];
  const at = (c: number | undefined) => (c !== undefined ? climbs[c] : undefined);
  const pts: XYZ[] = [[from.x, from.y, from.z ?? 0]];
  const segMs: number[] = [];
  const jumps: number[] = [];
  const on: (number | undefined)[] = [];
  const done = (): Route => (jumps.length || turning ? facing({ pts, segMs, jumps, on }, from.heading, to) : { pts, segMs });
  const climbTo = (q: XYZ, up?: number) => {
    const p = pts[pts.length - 1];
    const d = Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]);
    if (d < 1e-3) return;
    pts.push(q);
    segMs.push((d / CLIMB_SPEED) * 1000);
    on.push(up);
  };
  const jumpTo = (q: XYZ, before?: number, after?: number) => {
    const p = pts[pts.length - 1];
    const l = leap(p[2], q[2]);
    pts.push(p, q, q);
    jumps.push(segMs.length + 1);
    segMs.push(PREP_MS, (l.up + l.down) * 1000, LAND_MS);
    on.push(before, undefined, after);
  };
  if (from.climb !== undefined && from.climb === to.climb) {
    climbTo([to.x, to.y, to.z ?? 0], to.climb);
    return done();
  }
  const beside = (q: XYZ, s?: XY): XYZ => (s ? [q[0] + s[0], q[1] + s[1], q[2]] : q);
  const down = at(from.climb);
  if (down?.jump) {
    climbTo(beside(down.path[down.path.length - 1], ways.down), from.climb);
    jumpTo(beside(down.path[0], ways.down), from.climb);
  } else if (down) for (const q of [...down.path].reverse()) climbTo(q);
  const up = at(to.climb);
  const foot = up && beside(up.path[0], up.jump ? ways.up : undefined);
  const floorEnd: XY = foot ? [foot[0], foot[1]] : [to.x, to.y];
  const last = pts[pts.length - 1];
  const floor = walkPath(room, [last[0], last[1]], floorEnd, ways.avoid);
  const floorLen = floor.slice(1).reduce((s, q, i) => s + Math.hypot(q[0] - floor[i][0], q[1] - floor[i][1]), 0);
  if (floorLen > 1e-3) {
    const ms = walkMs(floor);
    floor.slice(1).forEach((q, i) => {
      pts.push([q[0], q[1], 0]);
      segMs.push((ms * Math.hypot(q[0] - floor[i][0], q[1] - floor[i][1])) / floorLen);
      on.push(undefined);
    });
  }
  if (up) {
    if (up.jump) jumpTo(beside(up.path[up.path.length - 1], ways.up), undefined, to.climb);
    else for (const q of up.path) climbTo(q);
    climbTo([to.x, to.y, to.z ?? 0], to.climb);
  }
  return done();
}

/** The flight of the leap that stretch `seg` of `r` belongs to (getting ready, flying or landing). */
const flightOf = (r: Route, seg: number) => [seg, seg + 1, seg - 1].find((i) => r.jumps?.includes(i));

/** Where the leap at stretch `seg` of `r` ends. */
export function landing(r: Route, seg: number): Spot {
  const j = flightOf(r, seg)!;
  const [x, y, z] = r.pts[j + 1];
  const climb = r.on?.[j + 1];
  return { x, y, heading: r.faces![j][1], pose: "sit", ...(z > 1e-3 ? { z } : {}), ...(climb !== undefined ? { climb } : {}) };
}

/**
 * A new destination in the middle of a leap (stretch `seg` of `r`): the same way up to its landing, then (`wait` ms
 * later) on to `to`.
 */
export function afterLeap(room: RoomSpec, r: Route, seg: number, to: Spot, ways?: Ways, wait = 0): Route {
  const n = flightOf(r, seg)! + 2; // the stretches that stay
  const land = landing(r, seg);
  const next = route(room, land, to, true, ways);
  if (wait > 0) {
    next.pts.unshift(next.pts[0]);
    next.segMs.unshift(wait);
    next.faces!.unshift([land.heading, land.heading]);
    next.on!.unshift(land.climb);
    for (const k of ["jumps", "turns"] as const) next[k] = next[k]?.map((i) => i + 1);
    next.waits = [0];
  }
  const past = (list: number[] | undefined, more: number[] | undefined) => [...(list ?? []).filter((i) => i < n), ...(more ?? []).map((i) => i + n)];
  return {
    pts: [...r.pts.slice(0, n + 1), ...next.pts.slice(1)],
    segMs: [...r.segMs.slice(0, n), ...next.segMs],
    jumps: past(r.jumps, next.jumps),
    turns: past(r.turns, next.turns),
    ...(r.waits || next.waits ? { waits: past(r.waits, next.waits) } : {}),
    faces: [...r.faces!.slice(0, n), ...next.faces!],
    on: [...r.on!.slice(0, n), ...next.on!],
  };
}

const smooth = (x: number) => x * x * (3 - 2 * x);

/** Where a resident is on its way. */
export interface WayPoint {
  x: number;
  y: number;
  z: number;
  /** the way it faces (radians); undefined while it has not moved yet */
  heading?: number;
  /** nose up (radians) */
  pitch: number;
  /** the stretch it is on */
  seg: number;
  /** flying in a leap */
  air: boolean;
  /** getting ready to leap, flying or landing (leap.ts) */
  leap?: LeapAt;
  /** on a way with leaps: how long its steps are (0..1) */
  stride?: number;
  /** on a way with leaps: the climb it is up on */
  climb?: number;
  /** standing there until somebody else has passed */
  waiting?: boolean;
}

/**
 * The point of route `r` at `ms` from its start. Eased at both ends of the whole way; with leaps, at both ends of
 * each walk and turn between them (a leap keeps its own time: evenly forward, up and down as gravity has it).
 */
export function walkAt(r: Route, ms: number): WayPoint {
  const n = r.segMs.length;
  const isJump = (i: number) => !!r.jumps?.includes(i);
  const isHold = (i: number) => isJump(i - 1) || isJump(i + 1); // getting ready and landing
  const isWait = (i: number) => !!r.waits?.includes(i);
  const alone = (i: number) => isJump(i) || isHold(i) || isWait(i) || !!r.turns?.includes(i);
  // the stretches eased together: [i0, i1)
  let i0 = 0;
  let t = Math.max(0, ms);
  let stride = 0;
  for (;;) {
    let i1 = n;
    if (r.jumps) {
      i1 = i0 + 1;
      if (!alone(i0)) while (i1 < n && !alone(i1)) i1++;
    }
    const len = r.segMs.slice(i0, i1).reduce((a, b) => a + b, 0);
    if (t <= len || i1 >= n) {
      t = Math.min(t, len);
      stride = isJump(i0) || isHold(i0) || isWait(i0) ? 0 : smooth(Math.min(1, t / STRIDE_MS, (len - t) / STRIDE_MS));
      if (!isJump(i0) && !isHold(i0)) t = smooth(t / (len || 1)) * len;
      break;
    }
    t -= len;
    i0 = i1;
  }
  let i = i0;
  while (i < n - 1 && t > r.segMs[i]) t -= r.segMs[i++];
  const f = r.segMs[i] ? Math.min(1, t / r.segMs[i]) : 1;
  const [a, b] = [r.pts[i], r.pts[i + 1]];
  let heading: number | undefined;
  if (r.faces) {
    const [h0, h1] = r.faces[i];
    const k = r.turns?.includes(i) ? f : smooth(Math.min(1, (f * r.segMs[i]) / turnMs(h1 - h0)));
    heading = h0 + (h1 - h0) * k;
  }
  // facing the way it goes
  for (let k = i; k >= 0 && heading === undefined; k--) {
    const [p, q] = [r.pts[k], r.pts[k + 1]];
    if (Math.hypot(q[0] - p[0], q[1] - p[1]) > 1e-3) heading = Math.atan2(q[1] - p[1], q[0] - p[0]);
  }
  const flat = Math.hypot(b[0] - a[0], b[1] - a[1]);
  let z = a[2] + (b[2] - a[2]) * f;
  // nose up (or down) the ladder, a little less than the slope
  let pitch = Math.atan2(b[2] - a[2], Math.max(flat, 1e-3)) * 0.7;
  if (isJump(i)) {
    const l = leap(a[2], b[2]);
    const s = f * (l.up + l.down) - l.up; // seconds from the top
    z = l.apex - (G * s * s) / 2;
    pitch = 0; // the leap's own pose has it
  }
  const way = { x: a[0] + (b[0] - a[0]) * f, y: a[1] + (b[1] - a[1]) * f, z, heading, pitch, seg: i, air: isJump(i) && f < 1 };
  if (!r.jumps) return way;
  const j = flightOf(r, i);
  const k = j === undefined ? 0 : i < j ? LEAP_TAKE_OFF * f : i === j ? LEAP_TAKE_OFF + (LEAP_LAND - LEAP_TAKE_OFF) * f : LEAP_LAND + (1 - LEAP_LAND) * f;
  return { ...way, stride, climb: r.on?.[i], ...(isWait(i) ? { waiting: true } : {}), ...(j !== undefined ? { leap: { k, up: r.pts[j + 1][2] > r.pts[j][2] } } : {}) };
}
