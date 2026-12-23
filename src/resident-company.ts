/**
 * Residents in company: how each one keeps out of the others' way. Every way is fixed when it sets out (a Route from
 * a start time), so the one told to go somewhere knows where all the others will be at every moment: it picks, among a
 * few ways there, the first one to arrive that touches nobody: straight, round the ones at rest, up or down another
 * part of the same seat, or a moment later. Waits are bounded and an order always gets a way (the one that touches
 * least when none is clear), so nobody waits for somebody who is waiting for it.
 *
 * Pure: the layer (residents-scene.ts) hands in the others as tracks. On its own, a resident never comes here.
 */
import { walkTime } from "./resident-motion";
import { afterLeap, freeSpot, isFree, landing, obstacles, route, segmentGap, walkAt, walkPath, type Avoid, type Pose, type Route, type Spot, type Ways, type XY } from "./residents";
import type { RoomSpec } from "./room";

/** A resident's body somewhere: a capsule on the floor plan, as long and wide as its size and pose ask. */
export interface Body {
  x: number;
  y: number;
  z: number;
  heading: number;
  lying: boolean;
  /** its longest side (m) */
  size: number;
  /** flying in a leap: whatever is under it is in its way too */
  air?: boolean;
}

/** Where a resident is from now on. */
export interface Track {
  size: number;
  /** it rests from then on (ms, the layer's clock) */
  end: number;
  body(t: number): Body;
}

/** Half its length, and half its width standing or sitting and lying down (as parts of its size). */
const HALF = 0.58;
const WIDE = 0.26;
const WIDE_LYING = 0.34;
const HIGH = 0.9;
const HIGH_LYING = 0.45;
/** What must be left between two bodies (m): on the way, and at rest. */
const CLEAR = 0.05;
const CLEAR_REST = 0.06;

const halfLength = (size: number) => HALF * size;
const halfWidth = (size: number, lying: boolean) => (lying ? WIDE_LYING : WIDE) * size;

/** The body's spine and how far it reaches round it. */
function capsule(b: Body): { a: XY; b: XY; r: number } {
  const r = halfWidth(b.size, b.lying);
  const h = Math.max(0, halfLength(b.size) - r);
  const [cx, cy] = [Math.cos(b.heading) * h, Math.sin(b.heading) * h];
  return { a: [b.x - cx, b.y - cy], b: [b.x + cx, b.y + cy], r };
}

const over = (a: Body, b: Body) => {
  const low = (q: Body) => (q.air ? 0 : q.z);
  const high = (q: Body) => q.z + (q.lying ? HIGH_LYING : HIGH) * q.size;
  return low(a) >= high(b) || low(b) >= high(a);
};

/** The room left between two bodies (m; negative: one is inside the other); Infinity when one is above the other. */
export function bodyGap(a: Body, b: Body): number {
  if (over(a, b)) return Infinity;
  const [p, q] = [capsule(a), capsule(b)];
  return segmentGap(p.a, p.b, q.a, q.b) - p.r - q.r;
}

/**
 * Room for both to rest side by side in any pose, turning round on the spot at the same time; `tight`: one at a time,
 * for a seat with no more room than that.
 */
function roomy(at: { x: number; y: number; z?: number; heading: number }, size: number, o: Body, tight = false): boolean {
  const own: Body = { x: at.x, y: at.y, z: at.z ?? 0, heading: at.heading, lying: true, size };
  if (over({ ...own, lying: false }, { ...o, lying: false })) return true;
  const [l, m] = [halfLength(size), halfLength(o.size)];
  const need = tight ? Math.max(l + halfWidth(o.size, true), m + halfWidth(size, true)) + CLEAR_REST : l + m + 0.02;
  return Math.hypot(own.x - o.x, own.y - o.y) >= need - 1e-6 && bodyGap(own, { ...o, lying: true }) >= Math.min(CLEAR_REST, need - l - m) - 1e-6;
}

const rests = (others: readonly Track[]) => others.map((o) => o.body(o.end));

// ---------- the seat ----------

/** The highest thing over a point, a crack between two cushions closed. */
function heightAt(room: RoomSpec, [x, y]: XY): number {
  const e = 0.025;
  let z = 0;
  for (const f of room.furniture) {
    if (f.finish === "rug") continue;
    for (const b of f.boxes) if (x > b[0] - e && x < b[1] + e && y > b[2] - e && y < b[3] + e) z = Math.max(z, b[5]);
  }
  return z;
}

/**
 * The parallel ways up a seat that is leapt on (`climbs[].jump`), as shifts of its path: its own one first ([0, 0]),
 * then those beside it, nearest first. A shift is good when all along the leap and under the whole body things are as
 * high as on its own path: off the arms, not over the edge.
 */
export function seatLanes(room: RoomSpec, climb: number, size: number): XY[] {
  let known = LANES.get(room);
  if (!known) LANES.set(room, (known = new Map()));
  const key = `${climb}|${size}`;
  let lanes = known.get(key);
  if (!lanes) known.set(key, (lanes = findLanes(room, climb, size)));
  return lanes;
}

const LANES = new WeakMap<RoomSpec, Map<string, XY[]>>();

function findLanes(room: RoomSpec, climb: number, size: number): XY[] {
  const own: XY[] = [[0, 0]];
  const c = room.climbs?.[climb];
  if (!c?.jump) return own;
  const foot = c.path[0];
  const top = c.path[c.path.length - 1];
  const d = Math.hypot(top[0] - foot[0], top[1] - foot[1]);
  if (d < 1e-3 || Math.abs(heightAt(room, [top[0], top[1]]) - top[2]) > 0.15) return own;
  const [fx, fy] = [(top[0] - foot[0]) / d, (top[1] - foot[1]) / d]; // forwards
  const [sx, sy] = [-fy, fx]; // sideways
  const w = halfWidth(size, true);
  const probes: XY[] = [];
  for (const side of [-w, 0, w]) {
    for (const k of [0, 0.2, 0.4, 0.6, 0.8, 1]) probes.push([foot[0] + (top[0] - foot[0]) * k + sx * side, foot[1] + (top[1] - foot[1]) * k + sy * side]);
    for (const along of [-w, w]) probes.push([top[0] + fx * along + sx * side, top[1] + fy * along + sy * side]);
  }
  const base = probes.map((p) => heightAt(room, p));
  const obs = obstacles(room);
  const good = (s: number) => isFree(room, [foot[0] + sx * s, foot[1] + sy * s], obs) && probes.every((p, i) => Math.abs(heightAt(room, [p[0] + sx * s, p[1] + sy * s]) - base[i]) < 0.06);
  const shifts: number[] = [];
  for (const dir of [1, -1]) for (let s = 0.1; s < 3 && good(dir * s); s += 0.1) shifts.push(dir * s);
  shifts.sort((a, b) => Math.abs(a) - Math.abs(b));
  return [...own, ...shifts.map((s): XY => [sx * s, sy * s])];
}

// ---------- where it ends up ----------

/** The free floor point nearest to `at` with room beside everybody's resting place. */
function beside(room: RoomSpec, at: XY, heading: number, size: number, resting: readonly Body[]): XY {
  const obs = obstacles(room);
  const ok = (p: XY) => isFree(room, p, obs) && resting.every((o) => roomy({ x: p[0], y: p[1], heading }, size, o));
  if (resting.every((o) => roomy({ x: at[0], y: at[1], heading }, size, o))) return at;
  for (let ring = 1; ring <= 40; ring++) {
    const n = 12 + ring * 4;
    for (let k = 0; k < n; k++) {
      const a = (k / n) * Math.PI * 2;
      const p: XY = [at[0] + Math.cos(a) * ring * 0.05, at[1] + Math.sin(a) * ring * 0.05];
      if (ok(p)) return [Math.round(p[0] * 1000) / 1000, Math.round(p[1] * 1000) / 1000];
    }
  }
  return freeSpot(room, at, obs);
}

/** Other free floor points round `at` that will do (`ok`), one on each side of it (up to 1.6 m away): for when the nearest one is behind somebody. */
function around(room: RoomSpec, at: XY, heading: number, size: number, resting: readonly Body[], ok: (p: XY) => boolean): XY[] {
  const obs = obstacles(room);
  const out: XY[] = [];
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * Math.PI * 2;
    for (let d = 0.1; d < 1.65; d += 0.1) {
      const p: XY = [at[0] + Math.cos(a) * d, at[1] + Math.sin(a) * d];
      if (!isFree(room, p, obs) || !resting.every((o) => roomy({ x: p[0], y: p[1], heading }, size, o)) || !ok(p)) continue;
      out.push([Math.round(p[0] * 1000) / 1000, Math.round(p[1] * 1000) / 1000]);
      break;
    }
  }
  return out;
}

const near = (a: { x: number; y: number }, b: { x: number; y: number }, d = 0.05) => Math.hypot(a.x - b.x, a.y - b.y) < d;

interface Goal {
  to: Spot;
  ways: Ways;
  /** how far from what was asked (m) */
  off: number;
}

const topOf = (room: RoomSpec, climb: number) => room.climbs![climb].path[room.climbs![climb].path.length - 1];
const footOf = (room: RoomSpec, climb: number) => room.climbs![climb].path[0];

/** The places that will do for `to`, best first; none when a place up high is full. */
function goals(room: RoomSpec, size: number, from: Spot | undefined, to: Spot, others: readonly Track[]): Goal[] {
  const resting = rests(others);
  if (to.climb !== undefined) {
    const top = topOf(room, to.climb);
    // already up there and told to go there: it stays on its side
    const want = from?.climb === to.climb && near(to, { x: top[0], y: top[1] }, 0.01) ? from : to;
    const lanes = seatLanes(room, to.climb, size);
    const all = (lanes.length > 1 ? lanes.map((s) => ({ s, x: top[0] + s[0], y: top[1] + s[1] })) : []).map((l) => ({ ...l, off: Math.hypot(l.x - want.x, l.y - want.y) }));
    all.push({ s: [want.x - top[0], want.y - top[1]], x: want.x, y: want.y, off: 0 });
    if (lanes.length < 2) all[0].s = [0, 0];
    const fits = (tight: boolean) => all.filter((l) => resting.every((o) => roomy({ x: l.x, y: l.y, z: to.z, heading: to.heading }, size, o, tight)));
    const wide = fits(false);
    return (wide.length ? wide : fits(true))
      .sort((a, b) => a.off - b.off)
      .map((l) => ({ to: { ...to, x: l.x, y: l.y }, ways: { up: l.s }, off: l.off }));
  }
  const spot = (p: XY): Spot => ({ ...to, x: p[0], y: p[1] });
  if (from?.climb === undefined || !room.climbs?.[from.climb]?.jump) return [{ to: spot(beside(room, [to.x, to.y], to.heading, size, resting)), ways: {}, off: 0 }];
  // down from a seat: from the side it is on, or along the seat to another one
  const top = topOf(room, from.climb);
  const foot = footOf(room, from.climb);
  const down = seatLanes(room, from.climb, size)
    .map((s) => ({ s, off: Math.hypot(top[0] + s[0] - from.x, top[1] + s[1] - from.y) }))
    .sort((a, b) => a.off - b.off);
  const toFoot = near(to, { x: foot[0], y: foot[1] }, 0.01);
  return down.map(({ s, off }) => ({ to: spot(beside(room, toFoot ? [foot[0] + s[0], foot[1] + s[1]] : [to.x, to.y], to.heading, size, resting)), ways: { down: s }, off }));
}

/** Where it rests when it appears at `to` at once: there, or beside whoever has it. */
export function settleSpot(room: RoomSpec, size: number, to: Spot, others: readonly Track[]): Spot {
  const g = goals(room, size, undefined, to, others)[0];
  return g ? g.to : floorNear(room, size, to, others);
}

/** The floor by the foot of a place up high that is full. */
function floorNear(room: RoomSpec, size: number, to: Spot, others: readonly Track[]): Spot {
  const foot = footOf(room, to.climb!);
  const p = beside(room, [foot[0], foot[1]], to.heading, size, rests(others));
  return { x: p[0], y: p[1], heading: to.heading, pose: to.pose };
}

/** A place up high has no room left for one more. */
export const isFull = (room: RoomSpec, size: number, from: Spot, to: Spot, others: readonly Track[]) => to.climb !== undefined && goals(room, size, from, to, others).length === 0;

/** Where the one up there goes to leave `to` to another of `size`: the floor, clear of the foot of the way up. */
export function asideSpot(room: RoomSpec, own: number, size: number, to: Spot, others: readonly Track[]): Spot {
  const [x, y] = footOf(room, to.climb!);
  const guest: Track = { size, end: 0, body: () => ({ x, y, z: 0, heading: to.heading, lying: false, size }) };
  return { ...floorNear(room, own, to, [...others, guest]), pose: "sit" };
}

// ---------- the way there ----------

/** A resident at rest, then on its way, then at rest at its end. */
export function trackOf(size: number, at: Spot, walk?: { way: Route; start: number; to: Spot }, spin?: { end: number; heading(t: number): number }): Track {
  const rest = (s: Spot): Body => ({ x: s.x, y: s.y, z: s.z ?? 0, heading: s.heading, lying: s.pose === ("sleep" as Pose), size });
  if (!walk) return { size, end: spin?.end ?? -Infinity, body: (t) => (spin && t < spin.end ? { ...rest(at), heading: spin.heading(t) } : rest(at)) };
  const { way, start, to } = walk;
  const end = start + way.at[way.segMs.length];
  return {
    size,
    end,
    body(t) {
      if (t >= end) return rest(to);
      if (t < start) return rest(at);
      const p = walkAt(way, t - start);
      return { x: p.x, y: p.y, z: p.z, heading: p.heading, lying: false, size, air: p.air };
    },
  };
}

const STEP_MS = 60;

/** How much a track gets into the others from `now` on (metres × ms short of CLEAR); stops counting at `enough`. */
export function meets(own: Track, others: readonly Track[], now: number, enough = Infinity): number {
  let sum = 0;
  const end = Math.max(own.end, ...others.map((o) => o.end));
  const last = Number.isFinite(end) ? Math.max(now, end) : now;
  for (let t = now; ; t += STEP_MS) {
    const b = own.body(t);
    for (const o of others) {
      const c = o.body(t);
      // far from each other: nothing to work out
      if (Math.hypot(b.x - c.x, b.y - c.y) > halfLength(b.size) + halfLength(c.size) + CLEAR) continue;
      const short = CLEAR - bodyGap(b, c);
      if (short > 0) sum += short * STEP_MS;
    }
    if (sum >= enough || t >= last) return sum;
  }
}

/** The same track, each moment `meets` looks at from `now` on worked out once. */
function remembered(track: Track, now: number): Track {
  const known: Body[] = [];
  return { ...track, body: (t) => (known[Math.round((t - now) / STEP_MS)] ??= track.body(t)) };
}

/** What to walk round: everybody's resting body (or where they all are now), by the width of the one walking (`half`). */
const avoiding = (size: number, others: readonly Track[], bodies = rests(others), half = halfWidth(size, false)): Avoid[] =>
  bodies
    .filter((b) => b.z < HIGH * size)
    .map((b) => {
      const c = capsule(b);
      return { a: c.a, b: c.b, r: c.r + half + CLEAR + 0.04 };
    });

export interface Plan {
  way: Route;
  start: number;
  /** it stays as it is until then (ms, the layer's clock) */
  leave: number;
  to: Spot;
  /** how much it still gets into somebody (0: a clear way) */
  meets: number;
}

export interface PlanInput {
  room: RoomSpec;
  size: number;
  from: Spot;
  to: Spot;
  now: number;
  /** getting up takes this long before it sets out (ms) */
  rise: number;
  others: readonly Track[];
  /** in the middle of a leap (stretch `seg` of `way`): it lands first */
  leaping?: { way: Route; seg: number; start: number };
}

/** A metre further from what was asked is worth this wait (ms). */
const OFF_MS = 2500;
/** (in whole steps of `meets`) */
const WAIT_STEP_MS = 300;
const MAX_WAITS = 20;

/** The way to `to` in company: the first one to arrive that touches nobody, else the one that touches least. */
export function plan(o: PlanInput): Plan {
  const { room, size, from, others, leaping } = o;
  const start = leaping ? landing(leaping.way, leaping.seg) : from;
  let list = goals(room, size, start, o.to, others);
  if (!list.length) list = goals(room, size, start, floorNear(room, size, o.to, others), others);
  const best = firstClear(o, start, list);
  if (o.to.climb !== undefined || (!best.meets && !shutIn(o, start, best))) return best;
  // no clear way there, or none back: the nearest place this side of whoever is in the way
  const other = around(room, [o.to.x, o.to.y], o.to.heading, size, rests(others), (p) => !behind(o, start, p));
  const more = other.flatMap(([x, y]) => list.slice(0, 3).map((g) => ({ ...g, to: { ...g.to, x, y }, off: g.off + Math.hypot(x - o.to.x, y - o.to.y) })));
  const beside = more.length ? firstClear(o, start, more) : best;
  // (they may be too close to each other already: then none is quite clear)
  return beside.meets > best.meets / 2 ? best : beside;
}

/** It gets there before somebody who will then rest in the only way out. */
function shutIn(o: PlanInput, start: Spot, p: Plan): boolean {
  const resting = o.others.map((t): Track => ({ size: t.size, end: -Infinity, body: () => t.body(t.end) }));
  return meets(trackOf(o.size, o.from, p), resting, o.now, 1) > 0 && behind(o, start, [p.to.x, p.to.y]);
}

/** Once everybody is at rest there is no way between where it starts and `p`. */
function behind({ room, size, others }: PlanInput, start: Spot, p: XY): boolean {
  const [x, y] = start.climb === undefined ? [start.x, start.y] : footOf(room, start.climb);
  // (whoever takes the place it leaves does not shut it in)
  const avoid = avoiding(size, others).filter((v) => segmentGap([x, y], [x, y], v.a, v.b) >= v.r);
  if (!avoid.length) return false;
  const way = walkPath(room, p, [x, y], avoid);
  return way.slice(1).some((q, i) => avoid.some((v) => segmentGap(way[i], q, v.a, v.b) < v.r - 0.08));
}

/** The first of the places to be reached without touching anybody, else the one reached touching least. */
function firstClear(o: PlanInput, start: Spot, list: readonly Goal[]): Plan {
  const first = findClear(o, start, list, false);
  if (!first.meets) return first;
  // its tail or nose may touch while it turns at a corner: with room to turn all the way round
  const wide = findClear(o, start, list, true);
  return wide.meets < first.meets ? wide : first;
}

function findClear(o: PlanInput, start: Spot, list: readonly Goal[], wide: boolean): Plan {
  const { room, size, from, now, leaping } = o;
  const others = o.others.map((t) => remembered(t, now));
  const avoid = avoiding(size, others, undefined, wide ? halfLength(size) : undefined);
  // face to face with somebody about to go: round where that one is now
  const close = others.filter((t) => t.end > now).map((t) => t.body(now)).filter((b) => Math.hypot(b.x - start.x, b.y - start.y) < 1.2);
  const round = close.length ? [...avoid, ...avoiding(size, others, close)] : undefined;
  const length = (w: Route) => w.at[w.segMs.length];
  // on its way it brakes, or lands, and stands there while it waits; at rest it just sets out later
  const going = !leaping && (from.speed ?? 0) > 0.05;
  const wayTo = (g: Goal, ways: Ways, wait = 0) => (leaping ? afterLeap(room, leaping.way, leaping.seg, g.to, { ...ways, wait }) : route(room, from, g.to, { ...ways, wait }));
  // each place straight, and round whoever is at rest; worked out only when needed (`atLeast`: no way there is shorter)
  const options = list
    .flatMap((g) => {
      const extra = g.off * OFF_MS;
      const atLeast = extra + Math.max(0, walkTime(Math.hypot(g.to.x - start.x, g.to.y - start.y)) - (going ? 300 : 0));
      return [...(wide ? [] : [g.ways]), { ...g.ways, avoid }, ...(round && !wide ? [{ ...g.ways, avoid: round }] : [])].map((ways) => ({ g, ways, extra, atLeast, way: undefined as Route | undefined, track: undefined as Track | undefined }));
    })
    .sort((a, b) => a.atLeast - b.atLeast);
  const moving = Math.max(0, ...others.map((t) => t.end - now));
  const step = Math.ceil(Math.max(WAIT_STEP_MS, moving / MAX_WAITS) / STEP_MS) * STEP_MS;
  let clear: (Plan & { cost: number }) | undefined;
  let least: Plan | undefined;
  for (let wait = 0; wait <= (moving ? moving + step : 0); wait += step) {
    if (clear && wait + options[0].atLeast >= clear.cost) break;
    for (const x of options) {
      if (clear && wait + x.atLeast >= clear.cost) continue;
      x.way ??= wayTo(x.g, x.ways);
      const cost = wait + length(x.way) + x.extra;
      if (clear && cost >= clear.cost) continue;
      const inWay = wait > 0 && (leaping || going);
      const way = inWay ? wayTo(x.g, x.ways, wait) : x.way;
      const p = leaping ? { way, start: leaping.start, leave: leaping.start, to: x.g.to } : { way, start: now + (inWay ? 0 : wait) + o.rise, leave: now + (inWay ? 0 : wait), to: x.g.to };
      const own = trackOf(size, from, p);
      // setting out later is the same track, later
      if (!inWay && !leaping) x.track ??= remembered(trackOf(size, from, { ...p, start: now + o.rise }), now);
      const m = meets(inWay || leaping ? own : { ...own, body: (t) => x.track!.body(Math.max(now, t - wait)) }, others, now, least?.meets);
      if (m === 0) clear = { ...p, meets: 0, cost };
      else if (!least || m < least.meets) least = { ...p, meets: m };
    }
  }
  return clear ?? least!;
}
