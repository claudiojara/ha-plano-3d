import { describe, expect, it } from "vitest";
import { facing, roomWindows, windowById, windowOfDevice } from "../src/windows";
import type { DeviceConfig } from "../src/devices";
import type { Opening, WallName } from "../src/room";

const W = (u0: number, u1: number, fill: Opening["fill"] = "window"): Opening => ({ u0, u1, v0: 0.9, v1: 2.1, fill });
const room = {
  walls: {
    north: [W(0.5, 1.4, "passage")],
    east: [W(0.8, 3.3)],
    south: [W(0.3, 1.2, "door"), W(1.9, 3.0), W(3.2, 3.9)],
    west: [],
  } as Record<WallName, Opening[]>,
};

describe("roomWindows", () => {
  it("lists every window with what sits on it; a contact sensor gives the window its id", () => {
    const devices: DeviceConfig[] = [
      { kind: "opening", entity: "binary_sensor.ventana", opening: { wall: "east", index: 0, type: "window" } },
      { kind: "cover", entity: "plano_3d.cover_south", virtual: true, opening: { wall: "south", index: 1, type: "window" } },
      { kind: "opening", entity: "binary_sensor.puerta", opening: { wall: "south", index: 0, type: "door" } },
    ];
    const ws = roomWindows(room, devices);
    expect(ws.map((w) => w.id)).toEqual(["binary_sensor.ventana", "window:south:1", "window:south:2"]);
    expect(ws[0]!.sensor?.entity).toBe("binary_sensor.ventana");
    expect(ws[1]!.cover?.entity).toBe("plano_3d.cover_south");
    expect(ws[1]).toMatchObject({ nth: 1, ofWall: 2 });
    expect(ws[2]).toMatchObject({ nth: 2, ofWall: 2 });
    expect(windowById(ws, "window:south:2")?.ref).toEqual({ wall: "south", index: 2, type: "window" });
    expect(windowById(ws, "light.x")).toBeUndefined();
    expect(windowOfDevice(ws, devices[1])?.id).toBe("window:south:1");
    expect(windowOfDevice(ws, devices[2])).toBeUndefined();
  });

  it("a motorised window (an opening with a cover entity) keeps the window id and is its motor", () => {
    const ws = roomWindows(room, [{ kind: "opening", entity: "cover.ventana", opening: { wall: "east", index: 0, type: "window" } }]);
    expect(ws[0]!.id).toBe("window:east:0");
    expect(ws[0]!.motor?.entity).toBe("cover.ventana");
  });
});

describe("facing", () => {
  it("the real compass direction of a wall, by the plan's orientation", () => {
    expect(facing("east", 0)).toBe("e");
    expect(facing("south", 0)).toBe("s");
    expect(facing("north", 45)).toBe("ne");
    expect(facing("west", 100)).toBe("n");
    expect(facing("north", -90)).toBe("w");
  });
});
