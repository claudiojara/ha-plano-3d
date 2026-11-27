import { describe, expect, it } from "vitest";
import { clipToRect, litWindows, MIN_ELEVATION, shadeOpening, sunColor, sunDirection, sunKey, sunPatches, sunThrough, surfacePoint, type SunPatch } from "../src/sun-patch";
import type { Opening } from "../src/room";
import { GENERIC_ROOM } from "../src/room-config";

const round = (p: [number, number][]) => p.map(([x, y]) => [Math.round(x * 100) / 100, Math.round(y * 100) / 100]);
const bbox = (p: [number, number][]) => ({ x0: Math.min(...p.map((q) => q[0])), x1: Math.max(...p.map((q) => q[0])), y0: Math.min(...p.map((q) => q[1])), y1: Math.max(...p.map((q) => q[1])) });

describe("sunDirection", () => {
  it("azimuth 90 is east (+x), 180 south (+y), 0 north (-y); orientation turns the plan", () => {
    const e = sunDirection(0, 90);
    expect(e[0]).toBeCloseTo(1);
    expect(sunDirection(0, 180)[1]).toBeCloseTo(1);
    expect(sunDirection(0, 0)[1]).toBeCloseTo(-1);
    expect(sunDirection(90, 0)[2]).toBeCloseTo(1);
    // the plan's north points to the real east: a sun in the east is in the plan's north
    expect(sunDirection(0, 90, 90)[1]).toBeCloseTo(-1);
  });
});

describe("sunPatches (generic room: a window on the east wall, y 1..3, z 0.9..2.15)", () => {
  it("morning sun at 45°: a patch on the floor in front of the window", () => {
    const [p, ...rest] = sunPatches(GENERIC_ROOM, 45, 90);
    expect(rest).toEqual([]);
    const b = bbox(p!.points);
    expect(b.x0).toBeCloseTo(5 - 2.15);
    expect(b.x1).toBeCloseTo(5 - 0.9);
    expect(b.y0).toBeCloseTo(1);
    expect(b.y1).toBeCloseTo(3);
    expect(p!.strength).toBeGreaterThan(0.9);
    // uv spans the whole window
    expect(p!.uv.every(([s, t]) => s > -1e-6 && s < 1 + 1e-6 && t > -1e-6 && t < 1 + 1e-6)).toBe(true);
  });
  it("no patch with the sun behind the window, below MIN_ELEVATION or unknown", () => {
    expect(sunPatches(GENERIC_ROOM, 45, 270)).toEqual([]);
    expect(sunPatches(GENERIC_ROOM, MIN_ELEVATION - 0.1, 90)).toEqual([]);
    expect(sunPatches(GENERIC_ROOM, Number.NaN, 90)).toEqual([]);
    expect(sunPatches(GENERIC_ROOM, -10, 90)).toEqual([]);
  });
  it("a lower sun throws a longer patch, clipped at the far wall", () => {
    const [p] = sunPatches(GENERIC_ROOM, 20, 90);
    const b = bbox(p!.points);
    expect(b.x0).toBeCloseTo(0);
    expect(b.x1).toBeCloseTo(5 - 0.9 / Math.tan((20 * Math.PI) / 180));
  });
  it("lower sun, weaker patch (a window down to the floor)", () => {
    const low = { ...GENERIC_ROOM, walls: { ...GENERIC_ROOM.walls, east: [{ u0: 1, u1: 3, v0: 0, v1: 0.3, fill: "window" as const }] } };
    expect(sunPatches(low, 8, 90)[0]!.strength).toBeLessThan(sunPatches(low, 30, 90)[0]!.strength);
  });
  it("a sun from the south-east shines towards the north-west (the patch moves to -y)", () => {
    const [p] = sunPatches(GENERIC_ROOM, 40, 135);
    expect(bbox(p!.points).y0).toBeLessThan(0.5);
  });
  it("a room without windows has no patch", () => {
    expect(sunPatches({ ...GENERIC_ROOM, walls: { north: [], south: [], east: [], west: [] } }, 45, 90)).toEqual([]);
  });
});

const polyArea = (p: [number, number][]) => Math.abs(p.reduce((s, a, i) => s + a[0] * p[(i + 1) % p.length]![1] - p[(i + 1) % p.length]![0] * a[1], 0)) / 2;
const NORMALS: Record<SunPatch["surface"], [number, number, number]> = { floor: [0, 0, 1], north: [0, 1, 0], south: [0, -1, 0], east: [-1, 0, 0], west: [1, 0, 0] };
/** a shallow room (6 × 2 × 2.6 m) with one window on the south wall, x 2..4, z 1..2.2 */
const SHALLOW = {
  size: { length: 6, depth: 2, height: 2.6 },
  walls: { north: [], south: [{ u0: 2, u1: 4, v0: 1, v1: 2.2, fill: "window" as const }], east: [], west: [] } as Record<"north" | "south" | "east" | "west", Opening[]>,
};

describe("sunPatches on the walls", () => {
  it("a low south-western sun through a south window reaches the north wall past the floor", () => {
    // 15°: the whole beam passes the 2 m of floor; 25°: the bottom of the window lands on the floor, the top on the wall
    expect(sunPatches(SHALLOW, 15, 225).map((p) => p.surface)).toEqual(["north"]);
    const ps = sunPatches(SHALLOW, 25, 225);
    expect(ps[0]!.surface).toBe("floor");
    const north = ps.find((p) => p.surface === "north");
    expect(north).toBeDefined();
    // on the wall: inside its rectangle (u along x 0..6, v up 0..2.6), low on the wall, east of the window (the light goes north-east)
    const b = bbox(north!.points);
    expect(b.x0).toBeGreaterThanOrEqual(-1e-9);
    expect(b.x1).toBeLessThanOrEqual(6 + 1e-9);
    expect(b.y0).toBeCloseTo(0);
    expect(b.y1).toBeLessThan(2.6);
    expect(b.x1).toBeGreaterThan(4);
    expect(north!.strength).toBe(ps[0]!.strength);
  });
  it("never on the window's own wall; with a high sun only the floor", () => {
    for (const [el, az] of [[15, 225], [8, 190], [30, 140], [5, 250]] as const) expect(sunPatches(SHALLOW, el, az).every((p) => p.surface !== "south")).toBe(true);
    expect(sunPatches(SHALLOW, 70, 180).map((p) => p.surface)).toEqual(["floor"]);
  });
  it("all surfaces together receive exactly the light through the window (flux: area × cos)", () => {
    for (const [el, az] of [[15, 225], [8, 190], [25, 160], [5, 250], [40, 200]] as const) {
      const d = sunDirection(el, az);
      const ps = sunPatches(SHALLOW, el, az);
      const flux = ps.reduce((s, p) => s + polyArea(p.points) * Math.abs(d[0] * NORMALS[p.surface][0] + d[1] * NORMALS[p.surface][1] + d[2] * NORMALS[p.surface][2]), 0);
      expect(flux).toBeCloseTo(2 * 1.2 * d[1], 2);
    }
  });
  it("the generic room's east window at 20°: the far (west) wall gets what the floor cannot hold", () => {
    const ps = sunPatches(GENERIC_ROOM, 20, 90);
    expect(ps.map((p) => p.surface)).toEqual(["floor", "west"]);
    // the west wall: u along y (the window's 1..3), v up to where the top of the window's beam lands
    const b = bbox(ps[1]!.points);
    expect(b.x0).toBeCloseTo(1);
    expect(b.x1).toBeCloseTo(3);
    expect(b.y0).toBeCloseTo(0);
    expect(b.y1).toBeCloseTo(2.15 - 5 * Math.tan((20 * Math.PI) / 180));
  });
  it("surfacePoint lifts a wall point into the room", () => {
    expect(surfacePoint("floor", 1, 2, 5, 4, 0.01)).toEqual([1, 2, 0.01]);
    expect(surfacePoint("north", 1, 2, 5, 4, 0.01)).toEqual([1, 0.01, 2]);
    expect(surfacePoint("south", 1, 2, 5, 4, 0.01)).toEqual([1, 3.99, 2]);
    expect(surfacePoint("east", 1, 2, 5, 4, 0.01)).toEqual([4.99, 1, 2]);
    expect(surfacePoint("west", 1, 2, 5, 4, 0.01)).toEqual([0.01, 1, 2]);
  });
});

describe("covers shading a window", () => {
  const win: Opening = { u0: 2, u1: 4, v0: 1, v1: 2.2, fill: "window" };
  it("a blind leaves the lower part open; a curtain narrows towards the middle; closed lets nothing through", () => {
    const b = shadeOpening(win, "blind", 0.5)!;
    expect([b.u0, b.u1, b.v0]).toEqual([2, 4, 1]);
    expect(b.v1).toBeCloseTo(1.6);
    const c = shadeOpening(win, "curtain", 0.5)!;
    expect([c.u0, c.u1, c.v0, c.v1]).toEqual([2.5, 3.5, 1, 2.2]);
    expect(shadeOpening(win, "blind", 0)).toBeNull();
    expect(shadeOpening(win, "curtain", 0.001)).toBeNull();
    expect(shadeOpening(win, "blind", Number.NaN)).toEqual(win);
  });
  it("litWindows: only window fills, keyed by wall and index; the open fraction; closed ones left out", () => {
    const room = { walls: { ...SHALLOW.walls, south: [{ u0: 0.3, u1: 1.2, v0: 0, v1: 2, fill: "door" as const }, { u0: 1.27, u1: 1.47, v0: 0.05, v1: 2, fill: "glass" as const }, win] } };
    expect(litWindows(room).map((w) => [w.wall, w.index, w.open])).toEqual([["south", 2, 1]]);
    const half = litWindows(room, { "south:2": { style: "curtain", open: 0.25 } });
    expect(half[0]!.open).toBeCloseTo(0.25);
    expect(half[0]!.o.u1 - half[0]!.o.u0).toBeCloseTo(0.5);
    expect(litWindows(room, { "south:2": { style: "blind", open: 0 } })).toEqual([]);
  });
  it("sunPatches: a closed cover stops the light, a half-open blind halves the floor patch", () => {
    const full = sunPatches(SHALLOW, 60, 180);
    expect(sunPatches(SHALLOW, 60, 180, 0, { "south:0": { style: "curtain", open: 0 } })).toEqual([]);
    const half = sunPatches(SHALLOW, 60, 180, 0, { "south:0": { style: "blind", open: 0.5 } });
    expect(polyArea(half[0]!.points)).toBeCloseTo(polyArea(full[0]!.points) / 2, 3);
  });
});

describe("clipToRect", () => {
  it("keeps what is inside and cuts the rest", () => {
    expect(round(clipToRect([[1, 1], [2, 1], [2, 2], [1, 2]], 5, 4))).toEqual([[1, 1], [2, 1], [2, 2], [1, 2]]);
    const c = clipToRect([[-1, 1], [2, 1], [2, 2], [-1, 2]], 5, 4);
    expect(Math.min(...c.map((p) => p[0]))).toBe(0);
    expect(clipToRect([[6, 1], [7, 1], [7, 2]], 5, 4)).toEqual([]);
  });
});

describe("sun colour, weather and key", () => {
  it("golden near the horizon, paler high", () => {
    expect(sunColor(5)[2]).toBeLessThan(sunColor(40)[2]);
  });
  it("clouds, rain, snow and fog stop the patch; no weather is clear", () => {
    expect(sunThrough(undefined)).toBe(1);
    expect(sunThrough("sunny")).toBe(1);
    expect(sunThrough("partlycloudy")).toBeGreaterThan(0);
    expect(sunThrough("partlycloudy")).toBeLessThan(1);
    for (const c of ["cloudy", "rainy", "pouring", "snowy", "fog"]) expect(sunThrough(c)).toBe(0);
  });
  it("the key ignores tiny moves", () => {
    expect(sunKey(30.1, 120.2, 1)).toBe(sunKey(30.2, 120.1, 1));
    expect(sunKey(30.1, 120.2, 1)).not.toBe(sunKey(31, 120.2, 1));
  });
});

describe("resolveSun", () => {
  it("on by default, false turns it off, orientation in degrees", async () => {
    const { resolveSun } = await import("../src/sun-patch");
    expect(resolveSun(undefined)).toEqual({ orientation: 0 });
    expect(resolveSun(false)).toBeNull();
    expect(resolveSun({ orientation: 90 })).toEqual({ orientation: 90 });
    expect(() => resolveSun({ orientation: "este" })).toThrow(/orientation/);
    expect(() => resolveSun({ north: 3 })).toThrow(/unknown/);
    expect(() => resolveSun("yes")).toThrow(/sun/);
  });
});
