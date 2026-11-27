import { describe, expect, it } from "vitest";
import { markerOpacity } from "../src/markers";
import { EXAMPLE_HOME } from "../src/examples/example-home";
import { EXAMPLE_ROOM } from "./example-room";
import type { RoomPosition } from "../src/types";

const d = (a: RoomPosition, b: RoomPosition) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const shown = (preset: string) => {
  const v = EXAMPLE_ROOM.views.find((p) => p.name === preset)!;
  return EXAMPLE_HOME.lights.filter((l) => markerOpacity(d(l.position, v.target), d(v.position, v.target)) >= 0.5).map((l) => l.entity.replace("light.", ""));
};

describe("markerOpacity", () => {
  it("full near the point being looked at, gone beyond 3 m, smooth in between", () => {
    expect(markerOpacity(1.0, 4)).toBe(1);
    expect(markerOpacity(1.8, 4)).toBe(1);
    expect(markerOpacity(3.0, 4)).toBe(0);
    const mid = markerOpacity(2.4, 4);
    expect(mid).toBeGreaterThan(0.2);
    expect(mid).toBeLessThan(0.8);
  });
  it("hidden when the camera is zoomed out (overview)", () => {
    expect(markerOpacity(0.5, 9)).toBe(0);
    expect(markerOpacity(0.5, 6.2)).toBeGreaterThan(0);
    expect(markerOpacity(0.5, 6.2)).toBeLessThan(1);
  });
  it("show all overrides everything", () => {
    expect(markerOpacity(10, 20, true)).toBe(1);
  });
  it("each Vistas preset reveals the lights of that part of the room", () => {
    expect(shown("TV").sort()).toEqual(["tv_backlight", "tv_left", "tv_right"]);
    expect(shown("Mesa")).toEqual(expect.arrayContaining(["dining_wall", "floor_lamp", "dining_ceiling", "printer_chamber_light"]));
    expect(shown("Mesa")).not.toContain("armchair_lamp");
    expect(shown("Librero")).toEqual(["cube_lamp"]);
    expect(shown("Sillón")).toEqual(["armchair_lamp"]);
  });
});
