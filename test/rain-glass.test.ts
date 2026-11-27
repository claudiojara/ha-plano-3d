import { describe, expect, it } from "vitest";
import { beadLayout, bokehLayout, paintDrops, sliderLayout, windowPlanes } from "../src/rain-glass";
import { EXAMPLE_ROOM, ROOM } from "./example-room";

describe("bokehLayout", () => {
  it("is deterministic, inside the unit square, and mixes warm and cool lights", () => {
    const a = bokehLayout(3);
    expect(bokehLayout(3)).toEqual(a);
    expect(a.length).toBeGreaterThan(20);
    for (const b of a) {
      expect(b.x >= 0 && b.x <= 1 && b.y >= 0 && b.y <= 1).toBe(true);
      expect(b.r).toBeGreaterThan(0.02);
      expect(b.r).toBeLessThan(0.2);
      expect(b.alpha).toBeGreaterThan(0);
      expect(b.alpha).toBeLessThanOrEqual(1);
    }
    expect(a.some((b) => b.warm)).toBe(true);
    expect(a.some((b) => !b.warm)).toBe(true);
  });
  it("puts most lights in the lower half (street level)", () => {
    const a = bokehLayout(3);
    expect(a.filter((b) => b.y > 0.5).length).toBeGreaterThan(a.length / 2);
  });
});

describe("bead and slider layouts", () => {
  it("beads are small, deterministic and carry a phase in 0..1", () => {
    const b = beadLayout(1, 100);
    expect(beadLayout(1, 100)).toEqual(b);
    expect(b).toHaveLength(100);
    for (const d of b) {
      expect(d.r).toBeGreaterThan(0.002);
      expect(d.r).toBeLessThan(0.03);
      expect(d.phase >= 0 && d.phase < 1).toBe(true);
      expect(d.ry).toBeCloseTo(d.r);
    }
  });
  it("sliders are taller than wide and leave a trail above them", () => {
    const s = sliderLayout(2, 12);
    expect(s).toHaveLength(12);
    for (const d of s) {
      expect(d.ry).toBeGreaterThan(d.r);
      expect(d.trail).toBeGreaterThan(0.05);
    }
  });
});

describe("paintDrops", () => {
  const W = 64;
  const px = (buf: Uint8Array, x: number, y: number) => Array.from(buf.slice((y * W + x) * 4, (y * W + x) * 4 + 4));
  it("encodes a dome: flat normal and full mask at the center, outward normals at the rim, nothing outside", () => {
    const buf = paintDrops(W, W, [{ x: 0.5, y: 0.5, r: 0.2, ry: 0.2, phase: 0.5 }]);
    const [nr, ng, mask, phase] = px(buf, 32, 32);
    expect(Math.abs(nr - 128)).toBeLessThan(10);
    expect(Math.abs(ng - 128)).toBeLessThan(10);
    expect(mask).toBe(255);
    expect(phase).toBe(128);
    expect(px(buf, 32 + 11, 32)[0]).toBeGreaterThan(200); // right rim tilts +x
    expect(px(buf, 32 - 11, 32)[0]).toBeLessThan(56);
    expect(px(buf, 32, 32 + 11)[1]).toBeGreaterThan(200); // +y
    expect(px(buf, 2, 2)[2]).toBe(0);
  });
  it("tiles: a drop on the edge wraps to the other side", () => {
    const buf = paintDrops(W, W, [{ x: 0, y: 0.5, r: 0.1, ry: 0.1, phase: 0 }]);
    expect(px(buf, W - 2, 32)[2]).toBeGreaterThan(0);
    expect(px(buf, 1, 32)[2]).toBeGreaterThan(0);
  });
  it("paints the trail as a thin wet streak above a slider", () => {
    const buf = paintDrops(W, W, [{ x: 0.5, y: 0.3, r: 0.05, ry: 0.07, phase: 0, trail: 0.3 }]);
    const above = px(buf, 32, Math.round((0.3 + 0.07 + 0.1) * W));
    expect(above[2]).toBeGreaterThan(0);
    expect(above[2]).toBeLessThan(200);
  });
});

describe("windowPlanes", () => {
  const ps = windowPlanes(EXAMPLE_ROOM.walls, ROOM);
  it("covers every real window (east and south), not the glass strip by the door", () => {
    expect(ps.map((p) => p.wall)).toEqual(["south", "east"]);
  });
  it("sits just past the inner wall face, over the opening, facing into the room", () => {
    const south = ps.find((p) => p.wall === "south")!;
    expect(south.width).toBeCloseTo(1.95);
    expect(south.height).toBeCloseTo(1.2);
    expect(south.center[0]).toBeCloseTo((1.9 + 3.85) / 2);
    expect(south.center[1]).toBeCloseTo(ROOM.depth + 0.02);
    expect(south.center[2]).toBeCloseTo((1.05 + 2.25) / 2);
    expect(south.inward).toEqual([0, -1, 0]);
    const east = ps.find((p) => p.wall === "east")!;
    expect(east.center[0]).toBeCloseTo(ROOM.length + 0.02);
    expect(east.inward).toEqual([-1, 0, 0]);
  });
  it("gives each window its own phase so they do not look identical", () => {
    expect(ps[0].phase).not.toBe(ps[1].phase);
  });
});
