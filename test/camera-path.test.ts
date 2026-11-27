import { describe, expect, it } from "vitest";
import { arcPoint, easeInOutCubic, flyDuration, shotPose, swayEnvelope, swayOffset, viewFrame, type Vec3 } from "../src/camera-path";

const dist = (a: Vec3, b: Vec3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const hdist = (a: Vec3, b: Vec3) => Math.hypot(a[0] - b[0], a[2] - b[2]);

describe("easeInOutCubic", () => {
  it("starts and ends at rest and is symmetric", () => {
    expect(easeInOutCubic(0)).toBe(0);
    expect(easeInOutCubic(1)).toBe(1);
    expect(easeInOutCubic(0.5)).toBeCloseTo(0.5);
    expect(easeInOutCubic(0.1)).toBeLessThan(0.1);
    expect(easeInOutCubic(0.25) + easeInOutCubic(0.75)).toBeCloseTo(1);
    expect(easeInOutCubic(-1)).toBe(0);
    expect(easeInOutCubic(2)).toBe(1);
  });
});

describe("flyDuration", () => {
  it("grows with the distance travelled, within bounds", () => {
    expect(flyDuration(0)).toBe(1100);
    expect(flyDuration(6)).toBeGreaterThan(flyDuration(2));
    expect(flyDuration(100)).toBe(2000);
  });
  it("is short and flat with reduced motion", () => {
    expect(flyDuration(10, true)).toBe(400);
  });
});

describe("arcPoint", () => {
  const center: Vec3 = [0, 1, 0];
  const a: Vec3 = [4, 3, 3];
  const b: Vec3 = [-4, 3, 3];
  it("starts and ends exactly at the endpoints", () => {
    expect(arcPoint(a, b, center, 0)).toEqual(a);
    const end = arcPoint(a, b, center, 1);
    end.forEach((v, i) => expect(v).toBeCloseTo(b[i]));
  });
  it("curves around the room: the middle is farther from the center and higher than the straight line", () => {
    const mid = arcPoint(a, b, center, 0.5);
    const straight: Vec3 = [0, 3, 3];
    expect(hdist(mid, center)).toBeGreaterThan(hdist(straight, center));
    expect(mid[1]).toBeGreaterThan(straight[1]);
  });
  it("still bends when the straight line passes through the center", () => {
    const mid = arcPoint([5, 3, 0], [-5, 3, 0], center, 0.5);
    expect(hdist(mid, center)).toBeGreaterThan(1);
  });
  it("does not bend tiny moves", () => {
    const mid = arcPoint([4, 3, 3], [4.1, 3, 3], center, 0.5);
    expect(dist(mid, [4.05, 3, 3])).toBeLessThan(0.05);
  });
});

describe("viewFrame", () => {
  const from = { pos: [4, 3, 3] as Vec3, target: [0, 1, 0] as Vec3, fov: 40 };
  const to = { pos: [-3, 2.5, 2] as Vec3, target: [-2, 1, -1] as Vec3, fov: 40 };
  it("lands exactly on the destination", () => {
    const f = viewFrame(from, to, [0, 1, 0], 1);
    f.pos.forEach((v, i) => expect(v).toBeCloseTo(to.pos[i]));
    f.target.forEach((v, i) => expect(v).toBeCloseTo(to.target[i]));
    expect(f.fov).toBeCloseTo(40);
  });
  it("the look-at leads the position (turns before travelling)", () => {
    const f = viewFrame(from, to, [0, 1, 0], 0.3);
    const posK = dist(f.pos, from.pos) / dist(from.pos, to.pos);
    const tgtK = dist(f.target, from.target) / dist(from.target, to.target);
    expect(tgtK).toBeGreaterThan(posK);
  });
  it("widens the field of view mid-flight (dolly), back to normal at the ends", () => {
    expect(viewFrame(from, to, [0, 1, 0], 0).fov).toBeCloseTo(40);
    expect(viewFrame(from, to, [0, 1, 0], 0.5).fov).toBeGreaterThan(43);
  });
  it("reduced motion: straight line, no dolly", () => {
    const f = viewFrame(from, to, [0, 1, 0], 0.5, true);
    expect(f.fov).toBeCloseTo(40);
    const mid = from.pos.map((v, i) => (v + to.pos[i]) / 2) as Vec3;
    expect(dist(f.pos, mid)).toBeLessThan(1e-6);
  });
});

describe("idle sway", () => {
  it("is subtle (a few centimetres) and keeps moving", () => {
    const a = swayOffset(1);
    const b = swayOffset(2.5);
    for (const v of [...a.pos, ...a.target]) expect(Math.abs(v)).toBeLessThan(0.08);
    expect(a).not.toEqual(b);
  });
  it("fades in after arriving, then fades out and stops (no endless render loop)", () => {
    expect(swayEnvelope(0)).toBe(0);
    expect(swayEnvelope(5)).toBe(1);
    expect(swayEnvelope(30)).toBe(0);
    expect(swayEnvelope(-1)).toBe(0);
  });
});

describe("video shots", () => {
  const home: Vec3 = [6, 5, 8];
  const look: Vec3 = [0, 1, 0];
  it("with nothing asked is the home framing", () => {
    const p = shotPose(home, look, null, {});
    for (let i = 0; i < 3; i++) expect(p.pos[i]).toBeCloseTo(home[i]!);
    expect(p.target).toEqual(look);
  });
  it("turns around the vertical axis keeping height and distance", () => {
    const p = shotPose(home, look, null, { angle: 90 });
    expect(p.pos[1]).toBeCloseTo(5);
    expect(dist(p.pos, look)).toBeCloseTo(dist(home, look));
    expect(dist(p.pos, home)).toBeGreaterThan(1);
  });
  it("a positive angle matches setHomeAngle's turn (applyAxisAngle around +y)", () => {
    // +90° around +y: (x, z) → (z, -x)
    const p = shotPose([1, 0.5, 0], [0, 0, 0], null, { angle: 90 });
    expect(p.pos[0]).toBeCloseTo(0);
    expect(p.pos[2]).toBeCloseTo(-1);
  });
  it("tilts up, but never past 80°", () => {
    const up = shotPose(home, look, null, { tilt: 20 });
    expect(up.pos[1]).toBeGreaterThan(5);
    const top = shotPose(home, look, null, { tilt: 90 });
    const flat = Math.hypot(top.pos[0] - look[0], top.pos[2] - look[2]);
    expect(Math.atan2(top.pos[1] - look[1], flat) * 180 / Math.PI).toBeCloseTo(80);
  });
  it("zooms onto the focus, down to the minimum distance", () => {
    const f: Vec3 = [2, 1.6, -1];
    const p = shotPose(home, look, f, { zoom: 1 }, 3.2);
    expect(p.target[0]).toBeCloseTo(2);
    expect(p.target[1]).toBeCloseTo(1.6 * 0.7);
    expect(dist(p.pos, p.target)).toBeCloseTo(3.2);
    const half = shotPose(home, look, f, { zoom: 0.5 }, 3.2);
    expect(dist(half.pos, half.target)).toBeGreaterThan(3.2);
    expect(dist(half.pos, half.target)).toBeLessThan(dist(home, look));
  });
  it("keeps a low focus above 0.4 m", () => {
    expect(shotPose(home, look, [1, 0.1, 1], { zoom: 1 }).target[1]).toBeCloseTo(0.4);
  });
});
