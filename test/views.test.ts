import { describe, expect, it } from "vitest";
import { GENERIC_ROOM } from "../src/room-config";
import { EXAMPLE_ROOM } from "./example-room";

const VIEW_PRESETS = EXAMPLE_ROOM.views;
const ROOM = EXAMPLE_ROOM.size;

describe("the example home's Vistas (from its example config)", () => {
  it("are TV, Mesa, Librero and Sillón", () => {
    expect(VIEW_PRESETS.map((v) => v.name)).toEqual(["TV", "Mesa", "Librero", "Sillón"]);
    expect(VIEW_PRESETS.map((v) => v.id)).toEqual(["tv", "mesa", "librero", "sillon"]);
  });
  it("respect the orbit limits so the controls do not snap them (distance >= 3 m, above the target, not top-down)", () => {
    for (const v of VIEW_PRESETS) {
      const [dx, dy, dz] = v.position.map((c, i) => c - v.target[i]);
      const dist = Math.hypot(dx, dy, dz);
      expect(dist, v.name).toBeGreaterThanOrEqual(3);
      expect(dist, v.name).toBeLessThanOrEqual(13);
      const polar = Math.atan2(Math.hypot(dx, dy), dz); // angle from up (room z)
      expect(polar, v.name).toBeGreaterThan(0.12);
      expect(polar, v.name).toBeLessThan(Math.PI / 2 - 0.04);
    }
  });
  it("look at a point inside the room", () => {
    for (const v of VIEW_PRESETS) {
      const [x, y, z] = v.target;
      expect(x >= 0 && x <= ROOM.length && y >= 0 && y <= ROOM.depth && z >= 0 && z <= ROOM.height, v.name).toBe(true);
    }
  });
});

describe("the generic room's Vistas", () => {
  it("respect the orbit limits too and look inside the room", () => {
    const { length, depth, height } = GENERIC_ROOM.size;
    for (const v of GENERIC_ROOM.views) {
      const dist = Math.hypot(...v.position.map((c, i) => c - v.target[i]));
      expect(dist, v.name).toBeGreaterThanOrEqual(3);
      const [x, y, z] = v.target;
      expect(x >= 0 && x <= length && y >= 0 && y <= depth && z >= 0 && z <= height, v.name).toBe(true);
    }
  });
});
