import { describe, expect, it } from "vitest";
import { skyKey, skyRamp, skyThrough, windowGlows } from "../src/window-light";
import { litWindows } from "../src/sun-patch";
import { GENERIC_ROOM } from "../src/room-config";
import type { Opening, WallName } from "../src/room";

const bbox = (p: [number, number][]) => ({ x0: Math.min(...p.map((q) => q[0])), x1: Math.max(...p.map((q) => q[0])), y0: Math.min(...p.map((q) => q[1])), y1: Math.max(...p.map((q) => q[1])) });
const walls = (w: Partial<Record<WallName, Opening[]>>): Record<WallName, Opening[]> => ({ north: [], south: [], east: [], west: [], ...w });

describe("skylight strength", () => {
  it("weather: clear 1, partly cloudy, cloudy, then rain / snow / fog the weakest; no weather is clear", () => {
    expect(skyThrough(undefined)).toBe(1);
    expect(skyThrough("sunny")).toBe(1);
    expect(skyThrough("unknown")).toBe(1);
    expect(skyThrough("partlycloudy")).toBeCloseTo(0.85);
    expect(skyThrough("cloudy")).toBeCloseTo(0.7);
    for (const c of ["rainy", "pouring", "snowy", "fog", "hail", "lightning-rainy"]) expect(skyThrough(c)).toBeCloseTo(0.5);
  });
  it("weak at dawn, full from 15°; unknown elevation full; below the horizon the dawn minimum", () => {
    expect(skyRamp(0)).toBeCloseTo(0.35);
    expect(skyRamp(-5)).toBeCloseTo(0.35);
    expect(skyRamp(5)).toBeGreaterThan(0.35);
    expect(skyRamp(5)).toBeLessThan(skyRamp(10));
    expect(skyRamp(15)).toBe(1);
    expect(skyRamp(60)).toBe(1);
    expect(skyRamp(Number.NaN)).toBe(1);
  });
  it("the key changes with the weather and low elevations, not above 15°", () => {
    expect(skyKey(20, 1)).toBe(skyKey(55, 1));
    expect(skyKey(4, 1)).not.toBe(skyKey(9, 1));
    expect(skyKey(20, 1)).not.toBe(skyKey(20, 0.7));
  });
});

describe("windowGlows", () => {
  it("the generic room's east window: a quad on the floor from the east wall inward, a bit wider than the window", () => {
    const [g, ...rest] = windowGlows(GENERIC_ROOM, litWindows(GENERIC_ROOM), 1);
    expect(rest).toEqual([]);
    expect(g!.wall).toBe("east");
    expect(g!.strength).toBe(1);
    const b = bbox(g!.points);
    expect(b.x1).toBeCloseTo(GENERIC_ROOM.size.length);
    const depth = b.x1 - b.x0;
    expect(depth).toBeGreaterThanOrEqual(1.2);
    expect(depth).toBeLessThanOrEqual(1.6);
    expect(b.y0).toBeLessThan(1);
    expect(b.y1).toBeGreaterThan(3);
    // the first two corners lie on the wall
    expect(g!.points[0][0]).toBeCloseTo(GENERIC_ROOM.size.length);
    expect(g!.points[1][0]).toBeCloseTo(GENERIC_ROOM.size.length);
  });
  it("every side gets one (north too), only windows, clamped to the room", () => {
    const room = {
      size: { length: 4, depth: 1.5 },
      walls: walls({
        north: [{ u0: 0, u1: 1, v0: 1, v1: 2, fill: "window" }],
        south: [{ u0: 2, u1: 3, v0: 0, v1: 2, fill: "door" }],
        west: [{ u0: 0.2, u1: 1.2, v0: 0.9, v1: 2, fill: "glass" }],
      }),
    };
    const gs = windowGlows(room, litWindows(room), 0.7);
    expect(gs.map((g) => g.wall)).toEqual(["north"]);
    const b = bbox(gs[0]!.points);
    expect(b.x0).toBe(0); // widened, but not past the corner
    expect(b.y0).toBe(0);
    expect(b.y1).toBeCloseTo(0.9); // 60 % of a shallow room
    expect(gs[0]!.strength).toBeCloseTo(0.7);
  });
  it("a cover dims and narrows it; closed or no sky: none", () => {
    const half = windowGlows(GENERIC_ROOM, litWindows(GENERIC_ROOM, { "east:0": { style: "curtain", open: 0.5 } }), 1);
    expect(half[0]!.strength).toBeCloseTo(0.5);
    const full = bbox(windowGlows(GENERIC_ROOM, litWindows(GENERIC_ROOM), 1)[0]!.points);
    const narrow = bbox(half[0]!.points);
    expect(narrow.y1 - narrow.y0).toBeLessThan(full.y1 - full.y0);
    expect(windowGlows(GENERIC_ROOM, litWindows(GENERIC_ROOM, { "east:0": { style: "blind", open: 0 } }), 1)).toEqual([]);
    expect(windowGlows(GENERIC_ROOM, litWindows(GENERIC_ROOM), 0)).toEqual([]);
  });
});
