import { describe, expect, it } from "vitest";
import {
  approach,
  blendFocus,
  clearance,
  CloseCamera,
  closeBlocked,
  closeLimits,
  dirOf,
  entryPose,
  Follower,
  frontPose,
  pieces,
  sharpLevels,
  Sharpness,
  solve,
  toOrbit,
  type CloseEnv,
  type Orbit,
  type Other,
  type Solid,
} from "../src/close-up";
import type { Vec3 } from "../src/camera-path";

const PHONE = { fov: 52, aspect: 390 / 844 };
const WIDE = { fov: 40, aspect: 16 / 9 };
const deg = (a: number) => (a * Math.PI) / 180;
const len = (v: Vec3) => Math.hypot(...v);
const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const at = (f: Vec3, o: Orbit): Vec3 => {
  const d = dirOf(o.az, o.el);
  return [f[0] + d[0] * o.dist, f[1] + d[1] * o.dist, f[2] + d[2] * o.dist];
};
const inside = (p: Vec3, s: Solid) => p[0] > s[0] && p[0] < s[3] && p[1] > s[1] && p[1] < s[4] && p[2] > s[2] && p[2] < s[5];
/** a 6 × 5 m room, 2.5 m high, centred on the floor's middle */
const ROOM: Solid = [-3, 0, -2.5, 3, 2.5, 2.5];
const env = (solids: Solid[] = [], min = 0.25): CloseEnv => ({ room: ROOM, solids, min });

describe("close-up: how near and how far", () => {
  it("scales with the resident, whatever it is", () => {
    const a = closeLimits(0.5, PHONE.fov, PHONE.aspect);
    const b = closeLimits(0.25, PHONE.fov, PHONE.aspect);
    for (const k of ["min", "face", "body", "max"] as const) expect(b[k]).toBeCloseTo(a[k] / 2, 6);
    expect(b.wide).toEqual(a.wide.map((v) => v / 2));
  });

  it("the whole body fits the narrow side, and the face nearly fills it", () => {
    for (const { fov, aspect } of [PHONE, WIDE, { fov: 52, aspect: 1 }]) {
      const l = closeLimits(0.4, fov, aspect);
      const half = Math.min(deg(fov) / 2, Math.atan(Math.tan(deg(fov) / 2) * aspect));
      expect(Math.sin(half) * l.body).toBeGreaterThan(0.2); // half its longest side, with air
      expect(Math.sin(half) * l.face).toBeLessThan(0.14);
      expect(l.min).toBeLessThan(l.face);
      expect(l.face).toBeLessThan(l.body);
      expect(l.body).toBeLessThan(l.max);
      expect(l.min).toBeGreaterThan(0.4 * 0.4); // never inside it
    }
  });

  it("on a wide card there is room over it for ears and tail: more of it is above the middle of its body than below", () => {
    const half = (o: { fov: number; aspect: number }) => Math.min(deg(o.fov) / 2, Math.atan(Math.tan(deg(o.fov) / 2) * o.aspect));
    const air = (o: { fov: number; aspect: number }) => (Math.sin(half(o)) * closeLimits(0.4, o.fov, o.aspect).body) / 0.4;
    expect(air(WIDE)).toBeGreaterThan(0.7);
    expect(air({ fov: 52, aspect: 844 / 390 })).toBeGreaterThan(0.7);
    expect(air(PHONE)).toBeLessThan(0.62); // the height has room to spare there
  });

  it("looks at the body from afar and at the face from near, with no step between", () => {
    const l = closeLimits(0.5, PHONE.fov, PHONE.aspect);
    const body: Vec3 = [0, 0.2, 0], face: Vec3 = [0.2, 0.35, 0];
    expect(blendFocus(body, face, l.body, l)).toEqual(body);
    expect(blendFocus(body, face, l.max, l)).toEqual(body);
    expect(blendFocus(body, face, l.face, l)).toEqual(face);
    let last = blendFocus(body, face, l.body, l);
    for (let d = l.body; d > l.min; d -= 0.01) {
      const p = blendFocus(body, face, d, l);
      expect(len(sub(p, last))).toBeLessThan(0.01);
      last = p;
    }
  });

  it("orbit angles and offsets are the same thing", () => {
    for (const o of [{ az: 0.4, el: 0.3, dist: 1.2 }, { az: -2.5, el: 1.1, dist: 0.4 }]) {
      const back = toOrbit(at([0, 0, 0], o));
      expect(back.az).toBeCloseTo(o.az, 9);
      expect(back.el).toBeCloseTo(o.el, 9);
      expect(back.dist).toBeCloseTo(o.dist, 9);
    }
  });
});

describe("close-up: following", () => {
  const run = (path: (t: number) => Vec3, secs: number, fps = 60) => {
    const f = new Follower(path(0), 0.18);
    const out: Vec3[] = [[...f.at] as Vec3];
    for (let i = 1; i <= secs * fps; i++) out.push([...f.step(path(i / fps), 1 / fps)] as Vec3);
    return { f, out };
  };

  it("stays near a walking resident and comes to rest with it", () => {
    const { f, out } = run((t) => [Math.min(t, 2) * 0.55, 0.2, 0], 4);
    expect(Math.abs(out[100][0] - (100 / 60) * 0.55)).toBeLessThan(0.12);
    expect(f.at[0]).toBeCloseTo(1.1, 3);
    expect(f.still).toBe(true);
  });

  it("never jerks: a corner, a leap up and a stop change its speed little by little", () => {
    const path = (t: number): Vec3 => {
      const x = Math.min(t, 1) * 0.55, z = Math.max(0, Math.min(t - 1, 1)) * 0.55;
      const u = Math.max(0, Math.min(1, (t - 2) / 0.5));
      return [x, 0.2 + 0.5 * u + 0.6 * u * (1 - u), z + u * 0.7];
    };
    const { out } = run(path, 4);
    const v = out.slice(1).map((p, i) => sub(p, out[i]).map((q) => q * 60) as Vec3);
    const jump = Math.max(...v.slice(1).map((q, i) => len(sub(q, v[i]))));
    expect(jump).toBeLessThan(0.5); // m/s from one frame to the next; the resident itself changes by more than 2
  });

  it("does the same whatever the frame rate, and hurries when it is too far behind", () => {
    const path = (t: number): Vec3 => [t * 0.55, 0, 0];
    const a = run(path, 2, 60).f.at[0], b = run(path, 2, 30).f.at[0];
    expect(Math.abs(a - b)).toBeLessThan(0.01);
    // at 3 m/s (a leap) it hurries once it is too far behind
    const behind = (lag?: number) => {
      const f = new Follower([0, 0, 0], 0.18);
      for (let i = 1; i < 60; i++) f.step([i * 0.05, 0, 0], 1 / 60, lag);
      return 59 * 0.05 - f.at[0];
    };
    expect(behind(0.1)).toBeLessThan(behind() * 0.6);
    // but a pose that changes all of a sudden does not make it jump
    const g = new Follower([0, 0, 0], 0.18);
    expect(g.step([0.1, 0, 0], 1 / 60, 0.03)[0]).toBeLessThan(0.03);
  });

  it("goes there at once without motion", () => {
    const f = new Follower([0, 0, 0], 0.18);
    f.jump([2, 1, 0]);
    expect(f.at).toEqual([2, 1, 0]);
    expect(f.still).toBe(true);
  });
});

describe("close-up: walls, floor and furniture", () => {
  it("measures the free way to the walls and to a piece, with room for the camera", () => {
    expect(clearance([0, 0.3, 0], [1, 0, 0], 10, env())).toBeCloseTo(2.9, 1);
    const box: Solid = [1, 0, -1, 1.5, 1, 1];
    const d = clearance([0, 0.3, 0], [1, 0, 0], 10, env([box]));
    expect(d).toBeLessThan(1);
    expect(d).toBeGreaterThan(0.85);
    expect(clearance([0, 0.3, 0], [-1, 0, 0], 2, env([box]))).toBe(2);
  });

  it("what the resident is in or stands on does not count", () => {
    const seat: Solid = [-0.5, 0, -0.5, 0.5, 0.5, 0.5];
    expect(clearance([0, 0.7, 0], dirOf(0, deg(20)), 1.5, env([seat]))).toBe(1.5);
    // in the middle of the tree's box: out of it freely
    expect(clearance([0, 0.3, 0], [1, 0, 0], 1.5, env([seat]))).toBe(1.5);
  });

  it("things scattered over the floor are as many pieces, not the box round them all", () => {
    // two boxes 10 cm wide, 1.2 m apart, in one mesh; and a table top of two triangles
    const cube = (x: number, z: number, s = 0.05) => [[-1, 0, -1], [1, 0, -1], [1, 4, 1], [-1, 4, 1], [-1, 0, 1], [1, 4, -1]].map(([a, b, c]) => [x + a * s, b * s, z + c * s]).flat();
    const pos = [...cube(-0.75, -0.75), ...cube(0.75, 0.75)];
    const ps = pieces(pos);
    expect(ps).toHaveLength(2);
    for (const p of ps) expect(p[3] - p[0]).toBeLessThan(0.11);
    const inAny = (q: Vec3) => ps.some((p) => q.every((v, i) => v >= p[i] - 1e-9 && v <= p[i + 3] + 1e-9));
    for (let i = 0; i < pos.length; i += 3) expect(inAny([pos[i], pos[i + 1], pos[i + 2]])).toBe(true);
    // the way between them is clear
    expect(clearance([-1, 0.1, 1], dirOf(-Math.PI / 4, 0), 2.5, env(ps))).toBeCloseTo(2.5, 6);
    const top = pieces([-1, 0.7, -0.5, 1, 0.7, -0.5, 1, 0.7, 0.5, -1, 0.7, 0.5], [0, 1, 2, 0, 2, 3]);
    expect(Math.min(...top.map((p) => p[0]))).toBe(-1);
    expect(Math.max(...top.map((p) => p[3]))).toBe(1);
    expect(pieces([])).toEqual([]);
  });

  it("leaves a free view alone", () => {
    const want = { az: 0.5, el: 0.3, dist: 1.4 };
    expect(solve([0, 0.2, 0], want, env())).toEqual({ dAz: 0, dEl: 0, short: 0 });
  });

  const places: [string, Vec3, Solid[]][] = [
    ["in a corner", [2.7, 0.2, 2.2], []],
    ["on the sofa, its back behind and an arm beside", [0, 0.72, 2], [[-1, 0, 1.6, 1, 0.5, 2.5], [-1, 0.5, 2.25, 1, 0.95, 2.5], [-1.2, 0, 1.6, -0.4, 0.75, 2.5]]],
    ["on the ladder by the sofa", [-0.4, 0.5, 1.35], [[-1, 0, 1.6, 1, 0.5, 2.5], [-0.6, 0, 1.2, -0.2, 0.3, 1.5], [-0.9, 0, 1.2, -0.6, 0.42, 1.5]]],
    ["between two armchairs", [0, 0.2, 0], [[0.3, 0, -0.6, 1.1, 0.9, 0.6], [-1.1, 0, -0.6, -0.3, 0.9, 0.6]]],
  ];
  for (const [name, focus, solids] of places)
    it(`${name}: from every side the camera ends up in the open, with the resident in sight`, () => {
      const lim = closeLimits(0.5, PHONE.fov, PHONE.aspect);
      for (let a = -180; a < 180; a += 15)
        for (const dist of [lim.body, lim.face]) {
          const want = { az: deg(a), el: deg(15), dist };
          const e = env(solids, lim.min);
          const s = solve(focus, want, e);
          const o = { az: want.az + s.dAz, el: want.el + s.dEl, dist: dist - s.short };
          const cam = at(focus, o);
          expect(inside(cam, ROOM), `${a} ${dist}`).toBe(true);
          for (const b of solids) expect(inside(cam, b), `${a} ${dist}`).toBe(false);
          expect(o.dist).toBeGreaterThanOrEqual(lim.min - 1e-6);
          expect(clearance(focus, dirOf(o.az, o.el), o.dist, e)).toBeGreaterThan(o.dist - 1e-6);
          expect(o.el).toBeLessThan(deg(84));
        }
    });

  it("looks past a gap that would hide its sides, when there is a better place near", () => {
    // two chairs with a gap of 20 cm between them, straight ahead
    const chairs: Solid[] = [[0.5, 0, 0.1, 0.9, 0.95, 0.6], [0.5, 0, -0.6, 0.9, 0.95, -0.1]];
    const want = { az: 0, el: deg(16), dist: 1.4 };
    const e = { ...env(chairs), wide: 0.15 };
    const s = solve([0, 0.2, 0], want, e);
    expect(Math.hypot(s.dAz, s.dEl)).toBeGreaterThan(deg(15));
    for (const side of [-0.15, 0.15]) {
      const a = want.az + s.dAz;
      const from: Vec3 = [-Math.sin(a) * side, 0.2, Math.cos(a) * side];
      expect(clearance(from, dirOf(a, want.el + s.dEl), want.dist - s.short, e)).toBeGreaterThan(want.dist * 0.7);
    }
    // nowhere to see it whole: it is still seen
    const ring: Solid[] = [];
    for (let i = 0; i < 12; i++) ring.push([Math.cos(i * deg(30)) * 0.6 - 0.09, 0, Math.sin(i * deg(30)) * 0.6 - 0.09, Math.cos(i * deg(30)) * 0.6 + 0.09, 2.5, Math.sin(i * deg(30)) * 0.6 + 0.09]);
    const f = { ...env(ring), wide: 0.15 };
    const b = solve([0, 0.2, 0], want, f);
    expect(1.4 - b.short).toBeGreaterThan(0.25);
  });

  it("a chair beside it hides it even if a line passes between its legs", () => {
    // seat, back and four legs of a chair standing just to its right, seen from the front
    const chair: Solid[] = [[0.3, 0.4, 0.05, 0.7, 0.45, 0.45], [0.3, 0.45, 0.05, 0.34, 0.95, 0.45], [0.3, 0, 0.07, 0.34, 0.4, 0.11], [0.66, 0, 0.07, 0.7, 0.4, 0.11], [0.3, 0, 0.4, 0.34, 0.4, 0.44], [0.66, 0, 0.4, 0.7, 0.4, 0.44]];
    const e = { ...env(chair), wide: 0.21 };
    const s = solve([0, 0.2, 0], { az: 0, el: deg(16), dist: 1.4 }, e);
    expect(Math.hypot(s.dAz, s.dEl)).toBeGreaterThan(deg(10));
  });

  it("prefers the smallest change: a little higher rather than round to the other side", () => {
    const low: Solid = [0.4, 0, -2, 0.8, 0.45, 2];
    const s = solve([0, 0.2, 0], { az: 0, el: deg(10), dist: 1.4 }, env([low]));
    expect(Math.abs(s.dAz)).toBeLessThan(deg(1));
    expect(s.dEl).toBeGreaterThan(deg(5));
  });
});

describe("close-up: the whole camera", () => {
  const lim = closeLimits(0.5, PHONE.fov, PHONE.aspect);
  const body: Vec3 = [0, 0.2, 0], face: Vec3 = [0.18, 0.33, 0];

  it("keeps the user's own angle and distance while the resident goes and turns", () => {
    const c = new CloseCamera(body, face, lim);
    const want = { az: 1, el: 0.4, dist: 1.1 };
    let p = c.update(body, face, want, 1 / 60, env([], lim.min));
    for (let i = 1; i < 240; i++) {
      const x = Math.min(i / 60, 2) * 0.55, h = i / 20;
      const b: Vec3 = [x, 0.2, 0];
      p = c.update(b, [x + Math.cos(h) * 0.18, 0.33, Math.sin(h) * 0.18], want, 1 / 60, env([], lim.min));
      const o = toOrbit(sub(p.pos, p.target));
      expect(o.az).toBeCloseTo(1, 6);
      expect(o.el).toBeCloseTo(0.4, 6);
      expect(o.dist).toBeCloseTo(1.1, 6);
    }
  });

  it("walking behind a table the camera moves aside smoothly and comes back, then rests", () => {
    const table: Solid = [0.6, 0, 0.5, 1.6, 0.75, 0.9];
    const e = env([table], lim.min);
    const c = new CloseCamera(body, face, lim);
    const want = { az: Math.PI / 2, el: deg(12), dist: lim.body };
    let last: Vec3 | undefined;
    let worst = 0;
    let moved = false;
    let p = c.update(body, face, want, 1 / 60, e);
    for (let i = 1; i < 600; i++) {
      const x = Math.min(i / 60, 4.5) * 0.55;
      p = c.update([x, 0.2, 0], [x + 0.18, 0.33, 0], want, 1 / 60, e);
      expect(inside(p.pos, table), `${i}`).toBe(false);
      if (last) worst = Math.max(worst, len(sub(p.pos, last)));
      last = p.pos;
      const o = toOrbit(sub(p.pos, p.target));
      if (Math.hypot(o.az - want.az, o.el - want.el) > deg(8)) moved = true;
    }
    expect(moved).toBe(true);
    expect(worst).toBeLessThan(0.05); // m per frame
    const o = toOrbit(sub(p.pos, p.target));
    expect(o.el).toBeCloseTo(want.el, 2);
    expect(o.az).toBeCloseTo(want.az, 2);
    expect(o.dist).toBeCloseTo(want.dist, 2);
    expect(p.moving).toBe(false); // the loop may stop
  });

  it("pinching answers at once, and never ends inside the resident", () => {
    const c = new CloseCamera(body, face, lim);
    c.update(body, face, { az: 0, el: 0.3, dist: lim.body }, 1 / 60, env([], lim.min));
    const p = c.update(body, face, { az: 0, el: 0.3, dist: lim.face }, 1 / 60, env([], lim.min));
    expect(toOrbit(sub(p.pos, p.target)).dist).toBeCloseTo(lim.face, 6);
  });

  it("without motion it is there at once and still", () => {
    const c = new CloseCamera(body, face, lim);
    const want = { az: 0, el: 0.3, dist: lim.body };
    const p = c.update([2, 0.2, 0], [2.2, 0.3, 0], want, 1 / 60, env([], lim.min), true);
    expect(p.target).toEqual([2, 0.2, 0]);
    expect(p.moving).toBe(false);
  });
});

describe("close-up: its face, not its back", () => {
  const l = closeLimits(0.5, PHONE.fov, PHONE.aspect);
  const body: Vec3 = [0, 0.2, 0];
  const faceOf = (gaze: number, b = body): Vec3 => [b[0] + 0.15 * Math.cos(gaze), b[1] + 0.1, b[2] + 0.15 * Math.sin(gaze)];
  /** how far to the side of its face something is seen from (rad) */
  const side = (az: number, gaze: number) => Math.abs(Math.atan2(Math.sin(az - gaze), Math.cos(az - gaze)));
  const behind: Orbit = { az: Math.PI, el: 0.28, dist: l.body };
  /** frames beside a resident that looks towards `gaze`; `also`: what happens at each one */
  const run = (cam: CloseCamera, want: Orbit, n: number, o: { gaze?: (i: number) => number; settled?: (i: number) => boolean; e?: CloseEnv; also?: (i: number, w: Orbit) => Orbit } = {}) => {
    const seen: { az: number; pos: Vec3; target: Vec3; moving: boolean }[] = [];
    for (let i = 0; i < n; i++) {
      const gaze = o.gaze?.(i) ?? 0;
      const e = o.e ?? env();
      want = cam.turn(want, { gaze, settled: o.settled?.(i) ?? true }, 1 / 60, e);
      want = o.also?.(i, want) ?? want;
      const f = cam.update(body, faceOf(gaze), want, 1 / 60, e);
      seen.push({ az: toOrbit(sub(f.pos, f.target)).az, pos: f.pos, target: f.target, moving: f.moving });
    }
    return { want, seen, last: seen[n - 1] };
  };

  it("a view of its face is free of walls and furniture, or there is none", () => {
    for (const gaze of [0, 1.3, -2.4]) {
      const p = frontPose(body, faceOf(gaze), gaze, { ...behind, az: gaze + Math.PI }, env())!;
      expect(side(p.az, gaze)).toBeLessThan(deg(50));
      expect(p.dist).toBe(behind.dist);
    }
    // something tall right in front: from one side
    const tall: Solid = [0.5, 0, -0.35, 0.8, 1.8, 0.35];
    const p = frontPose(body, faceOf(0), 0, behind, { ...env([tall]), wide: 0.2 })!;
    expect(side(p.az, 0)).toBeLessThanOrEqual(deg(71));
    expect(clearance(body, dirOf(p.az, p.el), p.dist, env([tall]))).toBeGreaterThan(p.dist * 0.7);
    // its nose against the wall; shut in
    const nose: Vec3 = [2.75, 0.2, 0];
    const q = frontPose(nose, faceOf(0, nose), 0, behind, { ...env(), wide: 0.2 })!; // only from its side
    expect(q.el).toBeLessThan(deg(20));
    expect(clearance(nose, dirOf(q.az, q.el), q.dist, env())).toBeGreaterThan(q.dist * 0.7);
    expect(frontPose(body, faceOf(0), 0, behind, env([[-0.3, 0, -0.3, 0.3, 2.4, -0.25], [-0.3, 0, 0.25, 0.3, 2.4, 0.3], [0.25, 0, -0.3, 0.3, 2.4, 0.3], [-0.3, 0, -0.3, -0.25, 2.4, 0.3]]))).toBeUndefined();
  });

  it("once it settles with its back to the camera, this goes round to its face, slowly, and rests", () => {
    const { seen, last } = run(new CloseCamera(body, faceOf(0), l), behind, 720);
    expect(side(seen[15].az, 0)).toBeGreaterThan(deg(175)); // not at once
    expect(side(last.az, 0)).toBeLessThan(deg(50));
    expect(last.moving).toBe(false);
    let v = 0;
    for (let i = 1; i < seen.length; i++) {
      const now = len(sub(seen[i].pos, seen[i - 1].pos)) * 60;
      expect(now).toBeLessThan(2.6);
      expect(Math.abs(now - v)).toBeLessThan(0.25);
      v = now;
    }
  });

  it("a profile is not its face either: round to three quarters, if that is free", () => {
    const profile = { ...behind, az: deg(75) };
    expect(side(run(new CloseCamera(body, faceOf(0), l), profile, 600).last.az, 0)).toBeLessThan(deg(50));
    // three quarters are taken: a profile will do
    const front: Solid[] = [[0.3, 0, -0.9, 0.6, 2.4, 0.62], [-0.6, 0, -0.9, 0.6, 2.4, -0.4]];
    const kept = run(new CloseCamera(body, faceOf(0), l), profile, 600, { e: env(front) });
    expect(side(kept.want.az, 0)).toBeGreaterThan(deg(55));
    expect(kept.last.moving).toBe(false);
  });

  it("not while it walks or turns, and never after each turn of its head", () => {
    const walking = run(new CloseCamera(body, faceOf(0), l), behind, 300, { settled: () => false });
    expect(side(walking.last.az, 0)).toBeGreaterThan(deg(179));
    // its face is in sight: looking round and shaking its head move nothing
    const want = { ...behind, az: 0.5 };
    const idle = run(new CloseCamera(body, faceOf(0), l), want, 600, { gaze: (i) => Math.sin(i / 9) * 0.9 });
    expect(idle.want.az).toBeCloseTo(0.5, 6);
  });

  it("setting off half way through leaves it where it had got to, without a jolt", () => {
    const { seen } = run(new CloseCamera(body, faceOf(0), l), behind, 300, { settled: (i) => i < 90 });
    const v = seen.map((s, i) => (i ? len(sub(s.pos, seen[i - 1].pos)) * 60 : 0));
    v.forEach((x, i) => i && expect(Math.abs(x - v[i - 1])).toBeLessThan(0.25));
    expect(v[299]).toBeLessThan(0.02);
    expect(side(seen[299].az, 0)).toBeGreaterThan(deg(60));
  });

  it("the viewer's own angle wins until the next order; a pinch is not an angle", () => {
    const cam = new CloseCamera(body, faceOf(0), l);
    const turned = run(cam, behind, 400, { also: (i, w) => (i === 5 ? { ...w, az: w.az - 0.4 } : w) });
    expect(turned.want.az).toBeCloseTo(Math.PI - 0.4, 6);
    cam.order();
    expect(side(run(cam, turned.want, 500).last.az, 0)).toBeLessThan(deg(50));
    const pinched = run(new CloseCamera(body, faceOf(0), l), behind, 500, { also: (i, w) => (i === 5 ? { ...w, dist: w.dist * 0.8 } : w) });
    expect(side(pinched.last.az, 0)).toBeLessThan(deg(50));
    // a finger during the turn stops it there
    const caught = run(new CloseCamera(body, faceOf(0), l), behind, 500, { also: (i, w) => (i === 80 ? { ...w, az: w.az + 0.1 } : w) });
    expect(side(caught.last.az, 0)).toBeGreaterThan(deg(60));
  });

  it("from low, near its eyes; from above only when there is no low view left", () => {
    // something tall right before its face: from one side, still low
    const tree: Solid = [0.45, 0, -0.2, 0.9, 1.9, 0.15];
    const e = { ...env([tree]), wide: l.wide[0], need: 0.88 };
    for (const from of [{ ...behind, el: 0.9 }, { ...behind, az: 0.4 }]) {
      const p = frontPose(body, faceOf(0), 0, from, e)!;
      expect(p.el).toBeLessThan(deg(20));
      expect(side(p.az, 0)).toBeLessThan(deg(71));
      expect(p.dist).toBeGreaterThan(l.body * 0.85);
    }
    // low furniture all round its front: over it
    const wall: Solid[] = [[0.35, 0, -0.9, 0.6, 0.45, 0.9], [-0.6, 0, 0.35, 0.6, 0.45, 0.6], [-0.6, 0, -0.6, 0.6, 0.45, -0.35]];
    expect(frontPose(body, faceOf(0), 0, behind, { ...env(wall), wide: l.wide[0], need: 0.88 })!.el).toBeGreaterThan(deg(25));
    // in a corner of tall things, open only at its side: a low profile, not the top of its head
    const corner: Solid[] = [[0.3, 0, -1.5, 0.6, 2.4, 1.5], [-1.5, 0, 0.3, 0.6, 2.4, 0.6]];
    const c = entryPose(body, faceOf(0), 0, 0.4, { el: 0.2, dist: l.body }, { ...e, solids: corner });
    expect(c.el).toBeLessThan(deg(30));
    expect(side(c.az, 0)).toBeLessThan(deg(125));
    expect(entryPose(body, faceOf(0), 0, 0.4, { el: 0.2, dist: l.body }, e).el).toBeLessThan(deg(20));
  });

  it("left high up by a detour, it comes down once the resident settles, if there is a low view", () => {
    const high: Orbit = { az: 0.3, el: deg(48), dist: l.body };
    const { last, seen } = run(new CloseCamera(body, faceOf(0), l), high, 600);
    const el = Math.asin((last.pos[1] - last.target[1]) / len(sub(last.pos, last.target)));
    expect(el).toBeLessThan(deg(20));
    expect(last.moving).toBe(false);
    seen.forEach((s, i) => i && expect(len(sub(s.pos, seen[i - 1].pos)) * 60).toBeLessThan(2.6));
  });

  it("where there is no room for that distance it comes nearer, and goes back to it with the next order", () => {
    // tall furniture 45 cm in front of it and at its sides
    const box: Solid[] = [[0.45, 0, -0.8, 0.8, 2.4, 0.8], [-0.4, 0, 0.45, 0.8, 2.4, 0.8], [-0.4, 0, -0.8, 0.8, 2.4, -0.45]];
    const cam = new CloseCamera(body, faceOf(0), l);
    const near = run(cam, behind, 720, { e: env(box) });
    expect(side(near.last.az, 0)).toBeLessThan(deg(71));
    expect(near.want.dist).toBeLessThan(l.body * 0.8);
    expect(near.want.dist).toBeGreaterThanOrEqual(l.min);
    cam.order();
    expect(run(cam, near.want, 400, { settled: () => false }).want.dist).toBeCloseTo(l.body, 2);
    // unless they have pinched since
    const other = new CloseCamera(body, faceOf(0), l);
    const mine = run(other, run(other, behind, 720, { e: env(box) }).want, 10, { e: env(box), also: (i, w) => (i === 3 ? { ...w, dist: w.dist * 1.1 } : w) });
    other.order();
    expect(run(other, mine.want, 300, { settled: () => false }).want.dist).toBeCloseTo(mine.want.dist, 6);
  });

  it("with no free view of its face it stays, and the loop can stop", () => {
    const box: Solid[] = [[0.35, 0, -1, 0.6, 2.4, 1], [-0.1, 0, 0.35, 0.6, 2.4, 0.6], [-0.1, 0, -0.6, 0.6, 2.4, -0.35]];
    const { last } = run(new CloseCamera(body, faceOf(0), l), behind, 400, { e: env(box) });
    expect(side(last.az, 0)).toBeGreaterThan(deg(120));
    expect(last.moving).toBe(false);
  });
});

describe("close-up: the other residents", () => {
  const l = closeLimits(0.4, PHONE.fov, PHONE.aspect);
  const body: Vec3 = [0, 0.18, 0];
  const face: Vec3 = [0.12, 0.27, 0];
  /** another one, half a metre long, with its middle at x, z */
  const other = (x: number, z: number, settled = true): Other => ({ id: "o", boxes: [[x - 0.22, 0, z - 0.14, x + 0.22, 0.45, z + 0.14]], settled });
  const lies = (p: Vec3, o: Other) => inside(p, o.boxes[0]);
  const play = (n: number, at: (i: number) => Other | undefined, want: Orbit = { az: 0, el: 0.2, dist: l.body }) => {
    const cam = new CloseCamera(body, face, l);
    const seen: { pos: Vec3; o?: Other }[] = [];
    for (let i = 0; i < n; i++) {
      const o = at(i);
      const e: CloseEnv = { ...env(), others: o ? [o] : [] };
      want = cam.turn(want, { gaze: 0, settled: true }, 1 / 60, e);
      seen.push({ pos: cam.update(body, face, want, 1 / 60, e).pos, o });
    }
    return { seen, want };
  };
  const speed = (s: { pos: Vec3 }[]) => Math.max(...s.slice(1).map((p, i) => len(sub(p.pos, s[i].pos)) * 60));

  it("one that rests before it is gone round, from the start", () => {
    const o = other(0.55, 0);
    const e: CloseEnv = { ...env(), others: [o], wide: l.wide[0], need: 0.88 };
    const p = entryPose(body, face, 0, 0, { el: 0.2, dist: l.body }, e);
    const seenFrom = { ...env([o.boxes[0]]), wide: l.wide[0] };
    for (const y of [0, 0.1]) expect(clearance([0, 0.18 + y, 0], dirOf(p.az, p.el), p.dist, seenFrom)).toBeGreaterThan(p.dist * 0.8);
    expect(p.el).toBeLessThan(deg(20));
  });

  it("told to do something, it goes back to the distance it would have had with room", () => {
    const cam = new CloseCamera(body, face, l);
    cam.meant(l.body);
    const near: Orbit = { az: 0.3, el: 0.2, dist: l.body * 0.6 };
    let want = cam.turn(near, { gaze: 0, settled: false }, 1 / 60, env());
    expect(want.dist).toBeCloseTo(near.dist, 6);
    cam.order();
    for (let i = 0; i < 300; i++) want = cam.turn(want, { gaze: 0, settled: false }, 1 / 60, env());
    expect(want.dist).toBeCloseTo(l.body, 3);
  });

  it("one that comes and stays is gone round, slowly; one that passes by moves nothing", () => {
    const stays = play(700, (i) => other(0.6, Math.min(0, -2 + i / 90), i > 180));
    const end = stays.seen[699].pos;
    expect(clearance(body, dirOf(toOrbit(sub(end, body)).az, toOrbit(sub(end, body)).el), len(sub(end, body)), env([other(0.6, 0).boxes[0]]))).toBeGreaterThan(l.body * 0.7);
    expect(speed(stays.seen)).toBeLessThan(2.6);
    // walking across, half way to the camera
    const by = play(260, (i) => other(0.35, -2 + i / 60, false));
    expect(Math.max(...by.seen.map((s) => len(sub(s.pos, by.seen[0].pos))))).toBeLessThan(0.08);
  });

  it("the camera is never inside another one, not even one that walks through where it is", () => {
    const { seen } = play(420, (i) => other(l.body, -2 + i / 90, false));
    for (const s of seen) expect(lies(s.pos, s.o!)).toBe(false);
    expect(speed(seen)).toBeLessThan(3);
    const back = seen[419].pos;
    expect(len(sub(back, seen[0].pos))).toBeLessThan(0.1);
  });
});

describe("close-up: getting there", () => {
  it("starts in front of the resident, on the side the viewer is, or where there is room", () => {
    const f: Vec3 = [0, 0.2, 0];
    const lim = closeLimits(0.5, PHONE.fov, PHONE.aspect);
    // it looks to +x, the viewer is at +z: a bit to that side of its face
    const a = entryPose(f, [0.15, 0.3, 0], 0, deg(90), { el: 0.3, dist: lim.body }, env([], lim.min));
    expect(a.az).toBeGreaterThan(0);
    expect(a.az).toBeLessThan(deg(60));
    expect(a.el).toBeGreaterThan(0.1);
    expect(a.el).toBeLessThan(deg(20));
    // its nose to the wall, or to a chair with its fellow beside it: from where it is seen whole
    const w: Vec3 = [2.7, 0.2, 0];
    const chairs: Solid[] = [[0.15, 0, 0.12, 0.5, 0.95, 0.5], [0.15, 0, -0.5, 0.5, 0.95, -0.12]];
    for (const [at, e] of [[w, env([], lim.min)], [f, env(chairs, lim.min)]] as const) {
      const p = entryPose(at, [at[0] + 0.15, 0.3, 0], 0, deg(90), { el: 0.3, dist: lim.body }, { ...e, wide: lim.wide[0] });
      const free = [-1, 0, 1].map((side) => {
        const s = lim.wide[0] * side;
        return clearance([at[0] - Math.sin(p.az) * s, at[1], at[2] + Math.cos(p.az) * s], dirOf(p.az, p.el), lim.body, e) > lim.body * 0.7;
      });
      expect(free[1]).toBe(true);
      expect(free.filter(Boolean).length).toBeGreaterThan(1);
    }
  });

  it("flies in along the clear line of sight, from one pose exactly to the other", () => {
    const from = { pos: [0, 6, 9] as Vec3, target: [0, 1, 0] as Vec3, fov: 52 };
    const to = { pos: [1, 0.6, 0.5] as Vec3, target: [0.2, 0.25, 0] as Vec3, fov: 52 };
    expect(approach(from, to, 0).pos).toEqual(from.pos);
    const end = approach(from, to, 1);
    end.pos.forEach((v, i) => expect(v).toBeCloseTo(to.pos[i], 9));
    end.target.forEach((v, i) => expect(v).toBeCloseTo(to.target[i], 9));
    const near = approach(from, to, 0.93);
    const line = sub(to.pos, to.target), way = sub(near.pos, to.pos);
    expect((line[0] * way[0] + line[1] * way[1] + line[2] * way[2]) / (len(line) * len(way))).toBeGreaterThan(0.6);
    for (let t = 0; t <= 1; t += 0.05) expect(approach(from, to, t).pos[1]).toBeGreaterThan(0.5);
  });
});

describe("close-up: sharper while close", () => {
  it("only a touch screen that was held back gains, and Modo ahorro does not", () => {
    expect(sharpLevels({ dpr: 3, base: 1.5, coarse: true, saving: false })).toEqual([2.5, 2, 1.5]);
    expect(sharpLevels({ dpr: 2, base: 1.5, coarse: true, saving: false })).toEqual([2, 1.5]);
    expect(sharpLevels({ dpr: 1, base: 1, coarse: true, saving: false })).toEqual([1]);
    expect(sharpLevels({ dpr: 2, base: 2, coarse: false, saving: false })).toEqual([2]);
    expect(sharpLevels({ dpr: 3, base: 1.5, coarse: true, saving: true })).toEqual([1]);
  });
  const feed = (s: Sharpness, ms: number, n: number) => {
    for (let i = 0; i < n; i++) s.push(ms);
  };

  it("fast frames keep it; slow ones step it down until they are fast", () => {
    const s = new Sharpness([2.5, 2, 1.5]);
    feed(s, 16.7, 300);
    expect(s.ratio).toBe(2.5);
    // a phone that now needs 6 ms for each megapixel or so
    const seen = new Set<number>();
    for (let i = 0; i < 600; i++) {
      s.push(s.ratio ** 2 * 6.4);
      seen.add(s.ratio);
    }
    expect([...seen]).toEqual([2.5, 2, 1.5]);
    expect(s.ratio).toBe(1.5);
  });

  it("a step down that does not help (a phone held at 30 fps) is taken back, once", () => {
    const s = new Sharpness([2.5, 2, 1.5]);
    feed(s, 33.4, 400);
    expect(s.ratio).toBe(2.5);
  });

  it("a pause between frames is not a slow frame", () => {
    const s = new Sharpness([2.5, 2, 1.5]);
    for (let i = 0; i < 100; i++) {
      s.push(16.7);
      if (i % 5 === 0) s.push(4000);
    }
    expect(s.ratio).toBe(2.5);
  });
});

describe("close-up: when it is offered", () => {
  it("not while something else has the camera or the taps", () => {
    expect(closeBlocked({})).toBe(false);
    for (const k of ["replay", "sheet", "simon", "placing", "editing", "video"] as const) expect(closeBlocked({ [k]: true })).toBe(true);
  });
});
