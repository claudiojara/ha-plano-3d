import { describe, expect, it } from "vitest";
import type { Box, Opening, WallName } from "../src/room";
import { wallBoxes, wallStubs } from "../src/wall-stubs";
import { EXAMPLE_ROOM } from "./example-room";

type Walls = Record<WallName, Opening[]>;
const T = 0.1;
const op = (fill: Opening["fill"], u0: number, u1: number, v0 = 0, v1 = 2.05): Opening => ({ fill, u0, u1, v0, v1 });

/** Faces of a and b on the same plane, looking the same way and covering a common area: what flickers on screen. */
function shared(a: Box, b: Box): string[] {
  const out: string[] = [];
  for (let axis = 0; axis < 3; axis++)
    for (const side of [0, 1]) {
      if (axis === 2 && side === 0) continue; // both stand on the floor: never seen
      if (Math.abs(a[axis * 2 + side] - b[axis * 2 + side]) > 0.0009) continue;
      const area = [0, 1, 2].filter((k) => k !== axis).map((k) => Math.min(a[k * 2 + 1], b[k * 2 + 1]) - Math.max(a[k * 2], b[k * 2]));
      if (area.every((v) => v > 1e-6)) out.push(`${"xyz"[axis]}=${a[axis * 2 + side].toFixed(3)}`);
    }
  return out;
}

function clashes(walls: Walls, [L, D, H]: [number, number, number], cut: number): string[] {
  const { solid, doors } = wallStubs(walls, L, D, T, cut);
  const wall = (["north", "south", "east", "west"] as WallName[]).flatMap((w) => wallBoxes(w, walls[w], L, D, H, T));
  const all: string[] = [];
  for (const s of solid) for (const w of wall) all.push(...shared(s, w).map((c) => `stub/wall ${c}`));
  for (const d of doors) for (const w of wall) all.push(...shared(d.box, w).map((c) => `door/wall ${c}`));
  for (const d of doors) for (const s of solid) all.push(...shared(d.box, s).map((c) => `door/stub ${c}`));
  return all;
}

const none: Walls = { north: [], south: [], east: [], west: [] };
const ROOMS: [string, Walls, [number, number, number], number][] = [
  ["the example home", EXAMPLE_ROOM.walls, [EXAMPLE_ROOM.size.length, EXAMPLE_ROOM.size.depth, EXAMPLE_ROOM.size.height], EXAMPLE_ROOM.cutHeight ?? 0.16],
  ["a passage and doors, one of them close to a glass strip", { ...none, north: [op("passage", 0.5, 1.4), op("door", 6, 6.8)], south: [op("door", 0.3, 1.2), op("glass", 1.27, 1.47, 0.05, 2), op("window", 2, 4, 1.05, 2.2)], east: [op("window", 0.7, 3, 0.25, 2.1)] }, [8, 3.4, 2.4], 0.16],
  ["a passage that reaches a corner of the room", { ...none, north: [op("window", 1, 2, 0.2, 2.2)], south: [op("door", 1.6, 2.4)], east: [op("passage", 2.2, 3)] }, [9, 3, 2.5], 0.45],
  ["doors at both corners of every wall", { north: [op("door", 0, 0.8), op("door", 5.2, 6)], south: [op("door", 0, 0.8), op("door", 5.2, 6)], east: [op("door", 0, 0.8), op("door", 3.2, 4)], west: [op("door", 0, 0.8), op("passage", 3.2, 4)] }, [6, 4, 2.4], 0.16],
  ["a raised door and a raised passage", { ...none, north: [op("door", 1, 2, 0.05), op("passage", 3, 4, 0.1)], west: [op("door", 1, 2, 0.157)] }, [6, 4, 2.4], 0.16],
  ["openings side by side and almost touching", { ...none, north: [op("door", 1, 2), op("passage", 2, 3), op("door", 3.005, 4)] }, [6, 4, 2.4], 0.16],
];

describe("wallStubs", () => {
  it.each(ROOMS)("no stub, door stub or wall share a visible plane: %s", (_, walls, size, cut) => {
    expect(clashes(walls, size, cut)).toEqual([]);
  });

  it("no gap between a door's stub and the wall's, and the passage stays open", () => {
    const { solid, doors } = wallStubs({ ...none, north: [op("passage", 0.5, 1.4), op("door", 4, 5)] }, 6, 4, T, 0.16);
    const north = solid.filter((b) => b[2] < 0 && b[3] < 0.01).sort((a, b) => a[0] - b[0]);
    expect(north).toHaveLength(3);
    expect(north[1][0] - north[0][1]).toBeGreaterThan(0.88); // the passage
    expect(doors[0].box[0]).toBeCloseTo(north[1][1]);
    expect(doors[0].box[1]).toBeCloseTo(north[2][0]);
    expect(doors[0]).toMatchObject({ wall: "north", index: 1 });
  });

  it("the wall around its openings", () => {
    expect(wallBoxes("north", [op("window", 1, 2, 0.9, 2.1)], 6, 4, 2.4, T)).toEqual([
      [-T, 1, -T, 0, 0, 2.4],
      [1, 2, -T, 0, 0, 0.9],
      [1, 2, -T, 0, 2.1, 2.4],
      [2, 6 + T, -T, 0, 0, 2.4],
    ]);
    expect(wallBoxes("east", [], 6, 4, 2.4, T)).toEqual([[6, 6 + T, 0, 4, 0, 2.4]]);
  });
});
