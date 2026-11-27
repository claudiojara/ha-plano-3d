import { describe, expect, it } from "vitest";
import { addDevice, addVirtualCover, devicesError, editorDevices, placementOf, placementOptions, removeDevice, updateDevice } from "../src/editor-model";
import { GENERIC_ROOM } from "../src/room-config";

describe("Dispositivos in the editor", () => {
  it("offers the room's windows, doors and furniture as places", () => {
    expect(placementOptions(GENERIC_ROOM, "covers")).toEqual(["window:east"]);
    expect(placementOptions(GENERIC_ROOM, "openings")).toEqual(["door:south", "window:east"]);
    expect(placementOptions(GENERIC_ROOM, "switches")).toEqual(["position", "furniture:mueble TV", "furniture:TV", "furniture:sofá", "furniture:alfombra", "furniture:mesa de centro"]);
  });

  it("adds a device in the first place that fits (a window sensor on a window)", () => {
    const a = addDevice({ type: "x" }, "covers", "cover.persiana", GENERIC_ROOM);
    expect(a.covers).toEqual([{ entity: "cover.persiana", window: "east" }]);
    expect(addDevice({ type: "x" }, "openings", "binary_sensor.puerta", GENERIC_ROOM).openings).toEqual([{ entity: "binary_sensor.puerta", door: "south" }]);
    expect(addDevice({ type: "x" }, "openings", "binary_sensor.ventana_sala", GENERIC_ROOM).openings).toEqual([{ entity: "binary_sensor.ventana_sala", window: "east" }]);
    expect(addDevice({ type: "x" }, "climate", "climate.aire", GENERIC_ROOM).climate).toEqual([{ entity: "climate.aire", position: [0.8, 0, 2.1] }]);
    expect(addDevice({ type: "x" }, "switches", "fan.v", GENERIC_ROOM).switches).toEqual([{ entity: "fan.v", position: [2.5, 2, 0] }]);
    // a room with no window: no blind can be added (the config is left as it was)
    const noWindow = { type: "x", room: { size: [4, 4, 2.5] } };
    expect(addDevice(noWindow, "covers", "cover.x")).toBe(noWindow);
    expect(devicesError(a)).toBeUndefined();
  });

  it("adds a 3D-only curtain on the first window without a cover; its name is set and cleared like any field", () => {
    const room = { type: "x", room: { size: [5, 4, 2.5], walls: { east: [{ from: 1, to: 2, type: "window" }], south: [{ from: 1, to: 2, type: "window" }] } } };
    const one = addVirtualCover({ ...room, covers: [{ entity: "cover.p", window: "east" }] });
    expect(one.covers).toEqual([{ entity: "cover.p", window: "east" }, { virtual: true, style: "curtain", window: "south" }]);
    expect(devicesError(one)).toBeUndefined();
    const named = updateDevice(one, "covers", 1, { name: "Cortina sillón" });
    expect(editorDevices(named, "covers")[1]).toEqual({ virtual: true, style: "curtain", window: "south", name: "Cortina sillón" });
    expect(editorDevices(updateDevice(named, "covers", 1, { name: undefined }), "covers")[1]).not.toHaveProperty("name");
    const noWindow = { type: "x", room: { size: [4, 4, 2.5] } };
    expect(addVirtualCover(noWindow)).toBe(noWindow);
  });

  it("moves a device by its dropdown value and keeps every other key as written", () => {
    const raw = { type: "x", switches: [{ entity: "switch.a", position: [1, 1, 0], tap_action: "toggle", extra: 1 }] };
    const moved = updateDevice(raw, "switches", 0, { place: "furniture:sofá" }, GENERIC_ROOM);
    expect(moved.switches).toEqual([{ entity: "switch.a", tap_action: "toggle", extra: 1, furniture: "sofá" }]);
    expect(placementOf(editorDevices(moved, "switches")[0])).toBe("furniture:sofá");
    const back = updateDevice(moved, "switches", 0, { place: "position" }, GENERIC_ROOM);
    expect(back.switches).toEqual([{ entity: "switch.a", tap_action: "toggle", extra: 1, position: [2.5, 2, 0] }]);
    const renamed = updateDevice(back, "switches", 0, { name: "Lámpara", tap_action: undefined });
    expect(renamed.switches).toEqual([{ entity: "switch.a", extra: 1, position: [2.5, 2, 0], name: "Lámpara" }]);
  });

  it("removes a device, and the key with its last one", () => {
    const raw = addDevice(addDevice({ type: "x" }, "covers", "cover.a", GENERIC_ROOM), "covers", "cover.b", GENERIC_ROOM);
    expect(editorDevices(removeDevice(raw, "covers", 0), "covers").map((d) => d.entity)).toEqual(["cover.b"]);
    expect("covers" in removeDevice(removeDevice(raw, "covers", 0), "covers", 0)).toBe(false);
  });

  it("reports what is wrong with the device keys", () => {
    expect(devicesError({ type: "x", covers: [{ entity: "cover.a", window: "west" }] })).toMatch(/"west" is not a window/);
  });

  it("an opening's style and open_amount are plain keys of its row (the room's opens is the default)", () => {
    const raw = { type: "x", openings: [{ entity: "binary_sensor.ventana_sala", window: "east" }] };
    const slid = updateDevice(raw, "openings", 0, { style: "slide", open_amount: 0.3 }, GENERIC_ROOM);
    expect(slid.openings).toEqual([{ entity: "binary_sensor.ventana_sala", window: "east", style: "slide", open_amount: 0.3 }]);
    expect(devicesError(slid)).toBeUndefined();
    expect(updateDevice(slid, "openings", 0, { style: undefined, open_amount: undefined }, GENERIC_ROOM).openings).toEqual(raw.openings);
  });
});
