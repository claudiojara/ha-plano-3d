/**
 * How a resident moves along its way. A way is worked out whole when it sets out: where it turns in place (a big
 * change of direction, with small steps), where it goes round a bend, how fast it is at every point, and how many
 * steps that takes. Every part of it is even (or evenly faster or slower), so where the resident is at any moment is
 * only looked up (walkAt in residents.ts), by the scene and by whoever has to keep out of its way.
 *
 * The gait is a distance, not a time: the ground covered, counted more where its steps are short (starting, stopping).
 * A model that shows the frame of that distance, with steps that short, keeps its planted paws where they are.
 *
 * Pure: the furniture comes in as `clear`.
 */
export type XY = [number, number];
export type XYZ = [number, number, number];

/**
 * A way through `pts` (room x, y and height), each stretch taking `segMs[i]`. It may have leaps (`jumps`: the flights,
 * with getting ready before and landing after) and moments of standing still for somebody else to pass (`waits`).
 */
export interface Route {
  pts: XYZ[];
  segMs: number[];
  /** when each stretch starts (ms), and the end of the last one */
  at: number[];
  /** how fast it goes (or turns) at both ends of each stretch: only their proportion counts */
  pace: [number, number][];
  /** the way it faces at each point (radians, not wrapped: it turns from one to the next) */
  faces: number[];
  /** nose up at each point (radians) */
  pitch: number[];
  /** the gait at each point (m), how long its steps are there (0..1) and how much of each goes ahead (the rest turns it) */
  gait: number[];
  stride: number[];
  ahead: number[];
  /** the climb it is up on (room.climbs), stretch by stretch */
  on: (number | undefined)[];
  jumps?: number[];
  waits?: number[];
}

/** Walking on the floor (m/s): the pace of a short walk, and the most it hurries on a long one to be there in HURRY_MS. */
const PACE = 0.6;
const PACE_MAX = 0.85;
const HURRY_MS = 6000;
/** Speeding up and braking (m/s²). */
const ACCEL = 2;
/** Turning in place (rad/s, rad/s²) and, at most, while walking (rad/s). */
const TURN = 5;
const TURN_ACCEL = 22;
const BEND = 3.6;
/** A change of direction up to this (rad) is made walking; a bigger one starts (or ends) in place. */
const WALKING_TURN = 0.5;
/** Already walking, it can go into a bend this sharp (rad) without stopping. */
const RUNNING_TURN = 1;
/** A corner sharper than this (rad) is turned in place. */
const CORNER = 2.3;
/** How far along the way a turn made walking goes on (m), and how far from a corner its bend starts. */
const TURN_LENGTH = 0.5;
const CORNER_CUT = 0.25;
const LADDER_CUT = 0.06;
/** Its steps grow and fade over this much gait (m); never counted shorter than SHORTEST. Turning in place they are half as long. */
const GROW = 0.12;
const SHORTEST = 0.35;
const FINE = 0.02;
const TURN_STRIDE = 0.5;
/** Turning in place, the ground its paws cover (m per radian). */
export const TURN_GAIT = 0.08;
/** On a ladder it tips its nose over this much of the way (m), a little less than the slope. */
const TIP = 0.07;
const TIPPED = 0.7;

/** From heading `a` to heading `b`, the short way round (radians). */
export const turnOf = (a: number, b: number) => Math.atan2(Math.sin(b - a), Math.cos(b - a));

const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
const dist = (a: XYZ, b: XYZ) => Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
const mix = (a: XYZ, b: XYZ, k: number): XYZ => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
const flat = (a: XYZ, b: XYZ) => Math.hypot(b[0] - a[0], b[1] - a[1]);

/** How fast it walks `d` metres of floor (m/s). */
export function paceFor(d: number): number {
  const s = HURRY_MS / 1000;
  if (d / PACE + PACE / ACCEL <= s) return PACE;
  const inner = s * s - (4 * d) / ACCEL;
  return inner <= 0 ? PACE_MAX : clamp(((s - Math.sqrt(inner)) * ACCEL) / 2, PACE, PACE_MAX);
}

/** The time a walk of `d` metres takes, straight ahead from standing to standing (ms). */
export function walkTime(d: number): number {
  const v = paceFor(d);
  return 1000 * (d >= (v * v) / ACCEL ? d / v + v / ACCEL : 2 * Math.sqrt(d / ACCEL));
}

/** A stretch of a walk: to where, how fast at most, and up on which climb. */
export interface Stretch {
  to: XYZ;
  max: number;
  on?: number;
}

interface Node {
  p: XYZ;
  h: number;
  max: number;
  on?: number;
}

/** Puts a way together, piece by piece; `clear`: a point of the floor it may walk over. */
export class WayBuilder {
  private r: Route;
  private h: number;
  private v: number;
  /** what each stretch is */
  private kinds: ("walk" | "turn" | "still")[] = [];

  constructor(
    at: XYZ,
    heading: number,
    speed: number,
    private clear: (p: XY) => boolean,
  ) {
    this.h = heading;
    this.v = speed;
    this.r = { pts: [at], segMs: [], at: [0], pace: [], faces: [heading], pitch: [0], gait: [0], stride: [0], ahead: [0], on: [] };
  }

  /** Where it is now. */
  get at(): XYZ {
    return this.r.pts[this.r.pts.length - 1];
  }

  private add(kind: "walk" | "turn" | "still", p: XYZ, h: number, ms: number, pace: [number, number], on?: number, pitch = 0) {
    const r = this.r;
    h = this.h + turnOf(this.h, h); // on from the way it faces, not wrapped
    r.pts.push(p);
    r.segMs.push(ms);
    r.at.push(r.at[r.at.length - 1] + ms);
    r.pace.push(pace);
    r.faces.push(h);
    r.pitch.push(pitch);
    r.on.push(on);
    this.kinds.push(kind);
    this.h = h;
  }

  /** Stands still. */
  hold(ms: number, on?: number, waits = false) {
    if (waits) (this.r.waits ??= []).push(this.r.segMs.length);
    this.add("still", this.at, this.h, ms, [1, 1], on);
    this.v = 0;
  }

  /** Turns in place towards `to`, the short way round. */
  turn(to: number, on?: number) {
    const d = turnOf(this.h, to);
    const a = Math.abs(d);
    if (a < 1e-3) return;
    const h0 = this.h;
    const w = Math.min(TURN, Math.sqrt(a * TURN_ACCEL));
    const ramp = (w * w) / TURN_ACCEL / 2;
    const s = Math.sign(d);
    const ms = (w / TURN_ACCEL) * 1000;
    // (in halves: its steps grow and fade)
    const half = ramp / 4;
    this.add("turn", this.at, h0 + s * half, ms / 2, [0, 0.5], on);
    this.add("turn", this.at, h0 + s * ramp, ms / 2, [0.5, 1], on);
    if (a - 2 * ramp > 1e-6) this.add("turn", this.at, h0 + d - s * ramp, ((a - 2 * ramp) / w) * 1000, [1, 1], on);
    this.add("turn", this.at, h0 + d - s * half, ms / 2, [1, 0.5], on);
    this.add("turn", this.at, h0 + d, ms / 2, [0.5, 0], on);
    this.v = 0;
  }

  /** The flight of a leap to `q`, getting ready before and landing after. */
  leap(q: XYZ, ready: number, flight: number, land: number, before?: number, after?: number) {
    this.hold(ready, before);
    (this.r.jumps ??= []).push(this.r.segMs.length);
    this.add("still", q, this.h, flight, [1, 1]);
    this.hold(land, after);
  }

  /** Walking, it comes to a stop straight ahead (when there is room for it). */
  brake(on?: number) {
    if (this.v < 0.05) return void (this.v = 0);
    const d = (this.v * this.v) / (2 * ACCEL);
    const p = this.at;
    const q: XYZ = [p[0] + Math.cos(this.h) * d, p[1] + Math.sin(this.h) * d, p[2]];
    if (this.clear([q[0], q[1]])) this.run([{ p, h: this.h, max: this.v, on }, { p: mix(p, q, 0.5), h: this.h, max: this.v, on }, { p: q, h: this.h, max: this.v, on }]);
    this.v = 0;
  }

  /** Walks through `way`, facing where it goes, and ends facing `face`. */
  walk(way: readonly Stretch[], face: number) {
    const start = this.at;
    const list: Stretch[] = [];
    let last = start;
    for (const s of way) {
      if (dist(last, s.to) < 1e-3) continue;
      list.push(s);
      last = s.to;
    }
    const on = way[way.length - 1]?.on;
    if (!list.length) return this.turn(face, on);
    if (list.reduce((d, s, i) => d + dist(i ? list[i - 1].to : start, s.to), 0) < 0.1) return this.shift(list, face);
    // up or down a ladder's last bit, or straight up: it keeps the way it faces
    const dirs = list.map((s, i) => [i ? list[i - 1].to : start, s.to] as const).map(([a, b]) => (flat(a, b) > 1e-3 ? Math.atan2(b[1] - a[1], b[0] - a[0]) : undefined));
    let h = dirs.find((d) => d !== undefined) ?? this.h;
    const dir = dirs.map((d) => (h = d ?? h));

    const first = turnOf(this.h, dir[0]);
    const level = (i: number) => list[i].on === undefined && Math.abs((i ? list[i - 1].to : start)[2] - list[i].to[2]) < 0.01;
    const length = (i: number) => dist(i ? list[i - 1].to : start, list[i].to);
    let from = start;
    let lead = 0;
    if (this.v > 0.05 && Math.abs(first) > RUNNING_TURN) {
      this.brake();
      from = this.at;
      if (from !== start) dir[0] = flat(from, list[0].to) > 1e-3 ? Math.atan2(list[0].to[1] - from[1], list[0].to[0] - from[0]) : dir[0];
    }
    const off = turnOf(this.h, dir[0]);
    const bend = this.v > 0.05 ? off : clamp(off, -WALKING_TURN, WALKING_TURN);
    let nodes: Node[] = [];
    if (Math.abs(off) > 1e-3) {
      const m = Math.min(TURN_LENGTH, 0.48 * dist(from, list[0].to));
      const to = mix(from, list[0].to, m / dist(from, list[0].to));
      const curve = level(0) && m > 0.1 ? this.curve(from, dir[0] - bend, to, dir[0], list[0]) : undefined;
      if (curve) {
        this.turn(dir[0] - bend, list[0].on);
        nodes = curve;
        lead = m;
      } else {
        this.v = 0;
        this.turn(dir[0], list[0].on);
      }
    }
    if (!nodes.length) nodes = [{ p: from, h: dir[0], max: list[0].max, on: list[0].on }];

    for (let i = 0; i < list.length; i++) {
      const s = list[i];
      const a = i ? list[i - 1].to : from;
      const len = i ? length(i) : dist(from, s.to);
      const node = (p: XYZ): Node => ({ p, h: dir[i], max: s.max, on: s.on });
      const straight = (d0: number, d1: number) => {
        const n = Math.max(1, Math.ceil((d1 - d0) / 0.06));
        for (let k = 1; k <= n; k++) if (d1 - d0 > 1e-6) nodes.push(node(mix(a, s.to, (d0 + ((d1 - d0) * k) / n) / len)));
      };
      const done = i ? this.cut : lead;
      if (i === list.length - 1) {
        const rest = turnOf(dir[i], face);
        const m = Math.min(TURN_LENGTH, 0.48 * len, len - done);
        const e = dir[i] + clamp(rest, -WALKING_TURN, WALKING_TURN);
        const curve = level(i) && m > 0.1 && Math.abs(rest) > 1e-3 ? this.curve(mix(a, s.to, 1 - m / len), dir[i], s.to, e, s) : undefined;
        straight(done, curve ? len - m : len);
        if (curve) nodes.push(...curve.slice(1));
        break;
      }
      // the corner to the next stretch: rounded, as widely as there is room
      const t = turnOf(dir[i], dir[i + 1]);
      const onLadder = !level(i) || !level(i + 1);
      const next = list[i + 1];
      const far = length(i + 1);
      let c = Math.abs(t) < 1e-3 || Math.abs(t) > CORNER ? 0 : Math.min(onLadder ? LADDER_CUT : CORNER_CUT, 0.48 * len, 0.48 * far, len - done);
      let round: Node[] | undefined;
      for (; c > 0.03 && !round; c = round ? c : c / 2) round = this.corner(mix(a, s.to, 1 - c / len), s.to, mix(s.to, next.to, c / far), s, next, onLadder);
      if (round) {
        straight(done, len - c);
        nodes.push(...round.slice(1));
        this.cut = c;
      } else {
        straight(done, len);
        this.cut = 0;
        if (Math.abs(t) > 1e-3) {
          this.run(nodes);
          this.turn(dir[i + 1], next.on);
          nodes = [{ p: s.to, h: dir[i + 1], max: next.max, on: next.on }];
        }
      }
    }
    this.run(nodes);
    this.cut = 0;
    this.turn(face, on);
  }

  private cut = 0;

  /** A step or two aside, without facing that way. */
  private shift(list: readonly Stretch[], face: number) {
    const on = list[list.length - 1].on;
    const h0 = this.h;
    const from = this.at;
    const to = list[list.length - 1].to;
    const d = turnOf(h0, face);
    const ms = Math.max(walkTime(dist(from, to)), 1000 * 2 * Math.sqrt(Math.abs(d) / TURN_ACCEL), (Math.abs(d) / TURN) * 1000 + 230);
    this.add("walk", mix(from, to, 0.5), h0 + d / 2, ms / 2, [0, 1], on);
    this.add("walk", to, h0 + d, ms / 2, [1, 0], on);
    this.v = 0;
  }

  /** From `a` facing `ha` to `b` facing `hb`; undefined when there is something in the way. */
  private curve(a: XYZ, ha: number, b: XYZ, hb: number, s: Stretch): Node[] | undefined {
    const m = dist(a, b) / 3;
    const c: XYZ = [a[0] + Math.cos(ha) * m, a[1] + Math.sin(ha) * m, a[2]];
    const d: XYZ = [b[0] - Math.cos(hb) * m, b[1] - Math.sin(hb) * m, b[2]];
    const out: Node[] = [];
    const n = 10;
    let h = ha;
    for (let i = 0; i <= n; i++) {
      const k = i / n;
      const q = 1 - k;
      const at = (j: 0 | 1) => q * q * q * a[j] + 3 * q * q * k * c[j] + 3 * q * k * k * d[j] + k * k * k * b[j];
      const dv = (j: 0 | 1) => q * q * (c[j] - a[j]) + 2 * q * k * (d[j] - c[j]) + k * k * (b[j] - d[j]);
      const p: XYZ = i === n ? b : i ? [at(0), at(1), a[2] + (b[2] - a[2]) * k] : a;
      if (i && i < n && !this.clear([p[0], p[1]])) return undefined;
      h += turnOf(h, Math.atan2(dv(1), dv(0)));
      out.push({ p, h, max: s.max, on: s.on });
    }
    return out;
  }

  /** Round the corner `c`, from `a` to `b`; undefined when that is too close to something. */
  private corner(a: XYZ, c: XYZ, b: XYZ, s: Stretch, next: Stretch, onLadder: boolean): Node[] | undefined {
    const out: Node[] = [];
    const n = 8;
    let h = Math.atan2(c[1] - a[1], c[0] - a[0]);
    for (let i = 0; i <= n; i++) {
      const k = i / n;
      const p = mix(mix(a, c, k), mix(c, b, k), k);
      if (i && i < n && !onLadder && !this.clear([p[0], p[1]])) return undefined;
      const [u, w] = [mix(a, c, k), mix(c, b, k)];
      h += turnOf(h, Math.atan2(w[1] - u[1], w[0] - u[0]));
      const e = k < 0.5 ? s : next;
      out.push({ p, h, max: e.max, on: e.on });
    }
    return out;
  }

  /** Walks through `nodes` from the speed it has to a stop, as fast as each stretch, the bends and its legs allow. */
  private run(nodes: readonly Node[]) {
    if (nodes.length < 2) return;
    nodes = this.finer(nodes);
    if (nodes.length < 2) return;
    const n = nodes.length;
    const d = nodes.slice(1).map((q, i) => dist(nodes[i].p, q.p));
    const v = nodes.map((q) => q.max);
    for (let i = 0; i < n - 1; i++) {
      const bend = Math.abs(turnOf(nodes[i].h, nodes[i + 1].h));
      const most = Math.min(nodes[i + 1].max, bend > 1e-6 ? (BEND * d[i]) / bend : Infinity);
      v[i] = Math.min(v[i], most);
      v[i + 1] = Math.min(v[i + 1], most);
    }
    v[0] = this.v;
    v[n - 1] = 0;
    for (let i = 1; i < n; i++) v[i] = Math.min(v[i], Math.sqrt(v[i - 1] ** 2 + 2 * ACCEL * d[i - 1]));
    for (let i = n - 2; i > 0; i--) v[i] = Math.min(v[i], Math.sqrt(v[i + 1] ** 2 + 2 * ACCEL * d[i]));
    // how steep it is about each point
    const along = [0];
    for (const x of d) along.push(along[along.length - 1] + x);
    const steep = nodes.some((q) => Math.abs(q.p[2] - nodes[0].p[2]) > 1e-3);
    const height = (s: number) => {
      let i = 1;
      while (i < n - 1 && along[i] < s) i++;
      const k = clamp((s - along[i - 1]) / (d[i - 1] || 1), 0, 1);
      return mix(nodes[i - 1].p, nodes[i].p, k);
    };
    for (let i = 1; i < n; i++) {
      let pitch = 0;
      if (steep && i < n - 1) {
        const [a, b] = [height(along[i] - TIP), height(along[i] + TIP)];
        pitch = Math.atan2(b[2] - a[2], Math.max(2 * TIP * 0.3, flat(a, b))) * TIPPED;
      }
      this.add("walk", nodes[i].p, nodes[i].h, (2000 * d[i - 1]) / Math.max(v[i - 1] + v[i], 1e-3), [v[i - 1], v[i]], nodes[i].on, pitch);
    }
    this.v = 0;
  }

  /** The same points, close together near both ends, where its steps grow and fade. */
  private finer(nodes: readonly Node[]): Node[] {
    nodes = nodes.filter((q, i) => !i || dist(nodes[i - 1].p, q.p) > 1e-4); // (a bend starts where a straight ends)
    const total = nodes.slice(1).reduce((s, q, i) => s + dist(nodes[i].p, q.p), 0);
    const out = [nodes[0]];
    let s = 0;
    for (let i = 1; i < nodes.length; i++) {
      const [a, b] = [nodes[i - 1], nodes[i]];
      const d = dist(a.p, b.p);
      const n = s < GROW || s + d > total - GROW ? Math.max(nodes.length === 2 ? 2 : 1, Math.ceil(d / FINE)) : 1;
      for (let k = 1; k < n; k++) out.push({ ...b, p: mix(a.p, b.p, k / n), h: a.h + turnOf(a.h, b.h) * (k / n) });
      out.push(b);
      s += d;
    }
    return out;
  }

  /** The whole way, with its steps. `speed`: how fast it was going when it set out. */
  build(speed: number): Route {
    const r = this.r;
    const n = r.segMs.length;
    const moved = this.kinds.map((k, i) => (k === "still" ? 0 : k === "turn" ? Math.abs(r.faces[i + 1] - r.faces[i]) * TURN_GAIT : dist(r.pts[i], r.pts[i + 1])));
    const most = (i: number) => (i < 0 || i >= n || this.kinds[i] === "still" ? 0 : this.kinds[i] === "turn" ? TURN_STRIDE : 1);
    const s = r.pts.map((_, i) => Math.min(most(i - 1), most(i)));
    if (n && speed > 0.05) s[0] = most(0) && Math.min(most(0), Math.max(SHORTEST, speed / PACE));
    for (let i = 1; i <= n; i++) s[i] = Math.min(s[i], s[i - 1] + moved[i - 1] / GROW);
    for (let i = n - 1; i >= 0; i--) if (i || speed <= 0.05) s[i] = Math.min(s[i], s[i + 1] + moved[i] / GROW);
    r.stride = s;
    r.gait = [0];
    const part: number[] = [];
    for (let i = 0; i < n; i++) {
      const g = moved[i] / Math.max(SHORTEST, (s[i] + s[i + 1]) / 2);
      r.gait.push(r.gait[i] + g);
      part.push(this.kinds[i] === "walk" && g > 0 ? moved[i] / g : 0);
    }
    r.ahead = s.map((x, i) => (x === 0 ? 0 : ((part[i - 1] ?? part[i]) + (part[i] ?? part[i - 1])) / 2));
    return r;
  }
}
