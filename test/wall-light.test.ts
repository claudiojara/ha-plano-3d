import { describe, expect, it } from "vitest";
import { lightDecals, wallDecals } from "../src/wall-light";
import { EXAMPLE_HOME } from "../src/examples/example-home";
import { ROOM } from "./example-room";

const pos = (e: string) => EXAMPLE_HOME.lights.find((l) => l.entity === e)!.position;

describe("wallDecals", () => {
  it("puts the TV sconces on the north wall at full strength", () => {
    const [d] = wallDecals(pos("light.tv_left"), ROOM);
    expect(d.wall).toBe("north");
    expect(d.strength).toBeCloseTo(1);
    expect(d.center[1]).toBe(0);
    expect(d.center[0]).toBeCloseTo(2.3);
  });
  it("puts dining_wall on the south wall", () => {
    expect(wallDecals(pos("light.dining_wall"), ROOM)[0].wall).toBe("south");
  });
  it("a light near a corner tints both walls, nearest first and weaker with distance", () => {
    const d = wallDecals(pos("light.floor_lamp"), ROOM);
    expect(d.map((x) => x.wall)).toEqual(["east", "south"]);
    expect(d[0].strength).toBeGreaterThan(d[1].strength);
    expect(d[1].size).toBeGreaterThan(d[0].size);
  });
  it("lights far from every wall tint nothing", () => {
    expect(wallDecals([3.5, 1.8, 1.2], ROOM)).toEqual([]);
  });
  it("keeps the decal inside the wall", () => {
    for (const l of EXAMPLE_HOME.lights)
      for (const d of wallDecals(l.position, ROOM)) {
        const [x, y, z] = d.center;
        expect(x).toBeGreaterThanOrEqual(0);
        expect(x).toBeLessThanOrEqual(ROOM.length);
        expect(y).toBeGreaterThanOrEqual(0);
        expect(y).toBeLessThanOrEqual(ROOM.depth);
        expect(z).toBeGreaterThan(0.2);
        expect(z).toBeLessThan(ROOM.height);
      }
  });
});

describe("lightDecals (walls + ceiling)", () => {
  const sconce = EXAMPLE_HOME.lights.find((l) => l.entity === "light.tv_left")!;
  const ped = EXAMPLE_HOME.lights.find((l) => l.entity === "light.floor_lamp")!;
  const strip = { position: [3.65, 0.22, 1.86] as [number, number, number] }; // a shelf strip above the TV
  it("a sconce washes its own wall with an upward fan that starts just below the fixture", () => {
    const own = lightDecals(sconce.position, "sconce", ROOM).find((d) => d.wall === "north")!;
    expect(own.shape).toBe("fan");
    expect(own.center[2] + (own.size * own.aspect) / 2).toBeLessThanOrEqual(ROOM.height); // up to the ceiling
    const bottom = own.center[2] - (own.size * own.aspect) / 2;
    expect(bottom).toBeLessThan(sconce.position[2]);
    expect(bottom).toBeGreaterThan(sconce.position[2] - 0.15);
  });
  it("up-lights (sconce, pedestal, ufo) also light the ceiling above them", () => {
    const pc = lightDecals(ped.position, "pedestal", ROOM).find((d) => d.wall === "ceiling")!;
    expect(pc.center).toEqual([ped.position[0], ped.position[1], ROOM.height]);
    expect(pc.shape).toBe("radial");
    // the TV sconce (north wall) pushes its ceiling pool into the room
    const sc = lightDecals(sconce.position, "sconce", ROOM).find((d) => d.wall === "ceiling")!;
    expect(sc.center[1]).toBeCloseTo(sconce.position[1] + 0.35);
    expect(sc.center[2]).toBe(ROOM.height);
    expect(lightDecals(strip.position, "strip", ROOM).some((d) => d.wall === "ceiling")).toBe(false);
  });
  it("other walls keep the round decal", () => {
    expect(lightDecals(ped.position, "pedestal", ROOM).filter((d) => d.wall !== "ceiling").every((d) => d.shape === "radial")).toBe(true);
  });
});

describe("lightDecals fit the room", () => {
  it("no wall decal reaches above the ceiling", () => {
    for (const l of EXAMPLE_HOME.lights)
      for (const d of lightDecals(l.position, l.kind, ROOM))
        if (d.wall !== "ceiling") expect(d.center[2] + (d.size * d.aspect) / 2).toBeLessThanOrEqual(ROOM.height + 0.3);
  });
});
