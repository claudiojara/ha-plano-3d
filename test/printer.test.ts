import { describe, expect, it } from "vitest";
import { FIGURES, PRINT_SECONDS, figureParts, figureTriangles, motionAt, partBounds, revealHeight } from "../src/printer";

describe("revealHeight", () => {
  it("grows bottom-up in whole layers over the print time, then holds the full height", () => {
    expect(revealHeight(0, 0.15)).toBe(0);
    const mid = revealHeight(PRINT_SECONDS / 2, 0.15);
    expect(mid).toBeGreaterThan(0.07);
    expect(mid).toBeLessThan(0.08);
    expect(revealHeight(PRINT_SECONDS, 0.15)).toBeCloseTo(0.15);
    expect(revealHeight(PRINT_SECONDS * 3, 0.15)).toBeCloseTo(0.15);
  });
  it("is quantized to layers (visible stepping)", () => {
    const a = revealHeight(10.0, 0.15);
    const b = revealHeight(10.01, 0.15);
    expect(a === b || Math.abs(a - b) >= 0.0015 - 1e-9).toBe(true);
  });
  it("takes 45–60 s for a full print", () => {
    expect(PRINT_SECONDS).toBeGreaterThanOrEqual(45);
    expect(PRINT_SECONDS).toBeLessThanOrEqual(60);
  });
});

describe("motionAt (bed-slinger printer)", () => {
  it("toolhead sweeps X and the bed slides Y within the figure footprint while printing", () => {
    const xs: number[] = [];
    const ys: number[] = [];
    for (let t = 0; t < 20; t += 0.1) {
      const m = motionAt(t, 0.15);
      xs.push(m.headX);
      ys.push(m.bedY);
      expect(Math.abs(m.headX)).toBeLessThanOrEqual(0.04);
      expect(Math.abs(m.bedY)).toBeLessThanOrEqual(0.04);
    }
    expect(Math.max(...xs) - Math.min(...xs)).toBeGreaterThan(0.04);
    expect(Math.max(...ys) - Math.min(...ys)).toBeGreaterThan(0.04);
  });
  it("the nozzle rides on the current layer, and parks when done", () => {
    const m = motionAt(PRINT_SECONDS / 2, 0.15);
    expect(m.nozzleZ).toBeCloseTo(revealHeight(PRINT_SECONDS / 2, 0.15));
    const done = motionAt(PRINT_SECONDS + 5, 0.15);
    expect(done.printing).toBe(false);
    expect(done.headX).toBe(0.1);
    expect(done.bedY).toBe(0.08);
    expect(done.nozzleZ).toBeGreaterThan(0.15);
  });
});

describe("figures", () => {
  it("are the five Tinnik3D characters, in picker order", () => {
    expect(FIGURES.map((f) => f.name)).toEqual(["Chucky", "Leatherface", "Michael Myers", "Freddy", "Jason"]);
  });
  for (const f of FIGURES) {
    it(`${f.name}: ~15 cm tall, fits the 25.6 cm bed, under 3k triangles, few materials`, () => {
      const parts = figureParts(f.id);
      const b = partBounds(parts);
      expect(b.max[1]).toBeGreaterThan(0.13);
      expect(b.max[1]).toBeLessThan(0.175);
      expect(b.min[1]).toBeGreaterThanOrEqual(-0.0001);
      expect(b.max[0] - b.min[0]).toBeLessThan(0.2);
      expect(b.max[2] - b.min[2]).toBeLessThan(0.2);
      expect(figureTriangles(parts)).toBeLessThan(3000);
      expect(new Set(parts.map((p) => p.color)).size).toBeLessThanOrEqual(10);
    });
  }
  it("each has its signature colors", () => {
    const colors = (id: string) => new Set(figureParts(id).map((p) => p.color));
    expect(colors("chucky").has(0xc8562a)).toBe(true); // orange hair
    expect(colors("myers").has(0xf2efe8)).toBe(true); // white mask
    expect(colors("freddy").has(0x8a5a32)).toBe(true); // brown fedora
    expect(colors("jason").has(0xc8202a)).toBe(true); // red chevrons
    expect(colors("leatherface").has(0xe0782a)).toBe(true); // orange chainsaw
  });
});
