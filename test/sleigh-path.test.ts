import { describe, expect, it } from "vitest";
import { dustCount, flightProgress, flightSpeed, groundGlow, makeFlight, ribbonStrip, sleighScale, type FlightView } from "../src/sleigh-path";

const room = { length: 7.8, depth: 3.3, height: 2.4 };
// the default framing: from the south (+z in the world) and above, looking at the middle of the room
const home: FlightView = { camera: [0, 6.5, 8.5], target: [0, 0.8, 0], right: [1, 0, 0], fov: 42, aspect: 1.6 };
const phone: FlightView = { ...home, camera: [0, 8, 11], aspect: 0.8 };
const top: FlightView = { camera: [0, 12, 0.001], target: [0, 0, 0], right: [1, 0, 0], fov: 42, aspect: 1.6 };

const sub = (a: number[], b: number[]) => a.map((v, i) => v - b[i]!);
const dot = (a: number[], b: number[]) => a.reduce((s, v, i) => s + v * b[i]!, 0);
const len = (a: number[]) => Math.hypot(...a);
const norm = (a: number[]) => a.map((v) => v / len(a));
const cross = (a: number[], b: number[]) => [a[1]! * b[2]! - a[2]! * b[1]!, a[2]! * b[0]! - a[0]! * b[2]!, a[0]! * b[1]! - a[1]! * b[0]!];

/** Where a point lands on the screen: x and y from -1 to 1 (beyond: off screen). */
function screen(v: FlightView, p: number[]) {
  const f = norm(sub(v.target, v.camera));
  const r = norm(v.right);
  const u = cross(r, f);
  const d = sub(p, v.camera);
  const depth = dot(d, f);
  const half = Math.tan(((v.fov / 2) * Math.PI) / 180);
  return { x: dot(d, r) / depth / (half * v.aspect), y: dot(d, u) / depth / half, depth };
}

describe("flightProgress", () => {
  it("runs from 0 to 1, never backwards", () => {
    expect(flightProgress(0)).toBe(0);
    expect(flightProgress(1)).toBeCloseTo(1, 6);
    let prev = -1;
    for (let k = 0; k <= 100; k++) {
      const u = flightProgress(k / 100);
      expect(u).toBeGreaterThan(prev);
      prev = u;
    }
    expect(flightProgress(-1)).toBe(0);
    expect(flightProgress(2)).toBeCloseTo(1, 6);
  });
  it("slows down for the close pass and speeds up on the way out", () => {
    expect(flightSpeed(0.45)).toBeLessThan(flightSpeed(0.1));
    expect(flightSpeed(0.95)).toBeGreaterThan(flightSpeed(0.1) * 1.8);
  });
});

describe("makeFlight", () => {
  for (const [name, v] of [["home", home], ["phone", phone], ["top", top]] as const) {
    it(`${name}: starts far away at the upper left of the screen and leaves rising to the upper right`, () => {
      const f = makeFlight(v, room);
      const a = screen(v, f.pose(0).pos);
      const b = screen(v, f.pose(1).pos);
      expect(a.x).toBeLessThan(-0.8);
      expect(a.y).toBeGreaterThan(0.3);
      expect(b.x).toBeGreaterThan(1);
      expect(b.y).toBeGreaterThan(0.3);
      // it climbs (world up) on the way out; looking straight down it leaves along the clearance level instead
      if (name !== "top") expect(f.pose(1).pos[1]).toBeGreaterThan(f.pose(0.8).pos[1]);
    });
    it(`${name}: passes closest to the camera in the middle act, well inside the frame`, () => {
      const f = makeFlight(v, room);
      let best = { t: 0, d: Infinity };
      for (let k = 0; k <= 200; k++) {
        const d = len(sub(f.pose(k / 200).pos, v.camera));
        if (d < best.d) best = { t: k / 200, d };
      }
      expect(best.t).toBeGreaterThan(0.2);
      expect(best.t).toBeLessThan(0.7);
      expect(len(sub(f.pose(0).pos, v.camera))).toBeGreaterThan(best.d * 1.4);
      const s = screen(v, f.pose(best.t).pos);
      expect(Math.abs(s.x)).toBeLessThan(0.7);
      expect(Math.abs(s.y)).toBeLessThan(0.8);
      expect(f.closest).toBeCloseTo(best.d, 0);
    });
  }
  it("never goes through the house: over the room (and a margin around it) it stays above the roof", () => {
    for (const v of [home, phone, top]) {
      const f = makeFlight(v, room);
      for (let k = 0; k <= 400; k++) {
        const [x, y, z] = f.pose(k / 400).pos;
        if (Math.abs(x) <= room.length / 2 + 0.3 && Math.abs(z) <= room.depth / 2 + 0.3) expect(y).toBeGreaterThan(room.height + 0.3);
        expect(y).toBeGreaterThan(0.5);
      }
    }
  });
  it("comes from far away even with a camera looking down (it may fly lower than the roof outside the house)", () => {
    // the harness's default framing: lower and from the south-east
    const low: FlightView = { camera: [4.78, 5.59, 6.64], target: [-0.2, 0.5, 0], right: [0.8, 0, -0.6], fov: 40, aspect: 1.96 };
    const f = makeFlight(low, room);
    const a = screen(low, f.pose(0).pos);
    expect(a.x).toBeLessThan(-0.8);
    expect(a.y).toBeGreaterThan(0.3);
    expect(len(sub(f.pose(0).pos, low.camera))).toBeGreaterThan(f.closest * 1.8);
  });
  it("the tangent follows the path actually flown", () => {
    const f = makeFlight(home, room);
    for (const t of [0.1, 0.3, 0.5, 0.7, 0.9]) {
      const d = norm(sub(f.pose(t + 0.002).pos, f.pose(t - 0.002).pos));
      expect(dot(d, f.pose(t).tangent)).toBeGreaterThan(0.98);
    }
  });
  it("heads along the path: yaw from the tangent, nose up while climbing out, banking into the turns", () => {
    const f = makeFlight(home, room);
    for (const t of [0.1, 0.4, 0.6, 0.9]) {
      const p = f.pose(t);
      // the model's nose (+x) turned by yaw around +y lines up with the horizontal tangent
      const nose = [Math.cos(p.yaw), 0, -Math.sin(p.yaw)];
      const flat = norm([p.tangent[0], 0, p.tangent[2]]);
      expect(dot(nose, flat)).toBeGreaterThan(0.99);
      expect(Math.abs(p.roll)).toBeLessThanOrEqual(0.5);
    }
    expect(f.pose(0.95).pitch).toBeGreaterThan(0);
    // banking: the roll goes against the yaw rate (a left turn lowers the left side)
    for (const t of [0.15, 0.35, 0.55, 0.75]) {
      const rate = f.pose(t + 0.01).yaw - f.pose(t - 0.01).yaw;
      const roll = f.pose(t).roll;
      if (Math.abs(rate) > 0.01) expect(Math.sign(roll)).toBe(-Math.sign(rate));
    }
  });
  it("never dives or climbs steeply (a gentle nose up or down)", () => {
    const low: FlightView = { camera: [4.78, 5.59, 6.64], target: [-0.2, 0.5, 0], right: [0.8, 0, -0.6], fov: 40, aspect: 1.96 };
    for (const v of [home, phone, top, low]) {
      const f = makeFlight(v, room);
      for (let k = 0; k <= 100; k++) expect(Math.abs(f.pose(k / 100).pitch)).toBeLessThanOrEqual(0.45);
    }
  });
  it("the trot follows the speed", () => {
    const f = makeFlight(home, room);
    expect(f.pose(0.45).speed).toBeLessThan(f.pose(0.95).speed);
    expect(f.pose(0.45).speed).toBeGreaterThan(0.2);
  });
});

describe("sleighScale", () => {
  it("makes the team fill at least a quarter of the frame width at the close pass, also on a 390 px phone", () => {
    for (const v of [home, phone]) {
      const f = makeFlight(v, room);
      const width = 2 * f.closest * Math.tan((v.fov / 2) * (Math.PI / 180)) * v.aspect;
      const s = sleighScale(f.closest, v.fov, v.aspect, 3.4);
      expect((3.4 * s) / width).toBeGreaterThanOrEqual(0.25);
      expect((3.4 * s) / width).toBeLessThan(0.45);
    }
  });
  it("stays within sane bounds", () => {
    expect(sleighScale(0.01, 42, 1, 3.4)).toBeGreaterThanOrEqual(0.15);
    expect(sleighScale(500, 42, 1, 3.4)).toBeLessThanOrEqual(4);
  });
});

describe("groundGlow", () => {
  it("lights the floor right under the sleigh while it is over the room, fading as it leaves", () => {
    const over = groundGlow([0.5, 3, -0.3], room);
    expect(over.strength).toBeGreaterThan(0.6);
    expect(over.x).toBeCloseTo(0.5);
    expect(over.z).toBeCloseTo(-0.3);
    expect(groundGlow([0, 3, 0], room).strength).toBeGreaterThan(groundGlow([0, 6, 0], room).strength);
    expect(groundGlow([room.length / 2 + 3, 3, 0], room).strength).toBe(0);
  });
  it("keeps the disc on the floor (inside the walls)", () => {
    const g = groundGlow([room.length / 2 + 0.3, 3, room.depth / 2 + 0.2], room);
    expect(g.x).toBeLessThanOrEqual(room.length / 2);
    expect(g.z).toBeLessThanOrEqual(room.depth / 2);
    expect(g.strength).toBeGreaterThan(0);
    expect(g.strength).toBeLessThan(groundGlow([0, 3, 0], room).strength);
  });
});

describe("ribbonStrip", () => {
  it("is a strip that narrows and fades behind the sleigh (from the last 2 s of the same path)", () => {
    const f = makeFlight(home, room);
    const n = 40;
    const s = ribbonStrip(f, 0.5, home.camera, { segments: n, seconds: 2, width: 0.3 });
    expect(s.positions.length).toBe(n * 2 * 3);
    expect(s.colors.length).toBe(n * 2 * 3);
    expect(s.positions.every(Number.isFinite)).toBe(true);
    const pair = (i: number) => len(sub([...s.positions.slice(i * 6, i * 6 + 3)], [...s.positions.slice(i * 6 + 3, i * 6 + 6)]));
    expect(pair(0)).toBeCloseTo(0.3, 2);
    expect(pair(n - 1)).toBeLessThan(0.01);
    expect(pair(10)).toBeGreaterThan(pair(30));
    expect(s.colors[0]! + s.colors[1]!).toBeGreaterThan(1);
    expect(s.colors.slice((n - 1) * 6).every((c) => c < 0.01)).toBe(true);
    // the head sits on the sleigh, the tail where it was 2 s ago
    const head = [...s.positions.slice(0, 3)].map((v, i) => v - (s.positions[3 + i]! - v) / -2);
    expect(len(sub(head, f.pose(0.5).pos))).toBeLessThan(0.6);
  });
  it("at take-off the strip has no length yet", () => {
    const f = makeFlight(home, room);
    const s = ribbonStrip(f, 0, home.camera, { segments: 10, seconds: 2, width: 0.3 });
    const xs = Array.from({ length: 10 }, (_, i) => s.positions[i * 6]!);
    expect(Math.max(...xs) - Math.min(...xs)).toBeLessThan(0.35);
  });
});

describe("dustCount", () => {
  it("halves the falling dust on wall tablets", () => {
    expect(dustCount({ coarse: false, minSide: 900 })).toBeGreaterThanOrEqual(150);
    expect(dustCount({ coarse: false, minSide: 900 })).toBeLessThanOrEqual(200);
    expect(dustCount({ coarse: true, minSide: 390 })).toBe(dustCount({ coarse: false, minSide: 900 }));
    expect(dustCount({ coarse: true, minSide: 800 })).toBe(dustCount({ coarse: false, minSide: 900 }) / 2);
  });
});
