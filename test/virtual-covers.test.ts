import { describe, expect, it } from "vitest";
import { coverCall, coverPositionCall, deviceVisual, isVirtualEntity, resolveDevices, virtualCoverId } from "../src/devices";
import { resolveRoom } from "../src/room-config";
import { litWindows } from "../src/sun-patch";
import { loadVirtualCovers, saveVirtualCovers, VIRTUAL_COVERS_KEY, virtualCoverCall, virtualCoverState, virtualCoverStates, virtualTarget } from "../src/virtual-covers";

/** a south wall like the owner's: a door, a glass strip, then the window */
const ROOM = resolveRoom({
  size: [7, 3.6, 2.4],
  walls: {
    south: [
      { from: 0.3, to: 1.2, type: "door" },
      { from: 1.27, to: 1.47, bottom: 0.05, top: 2, type: "glass" },
      { from: 1.9, to: 3.85, bottom: 1.05, top: 2.25, type: "window" },
    ],
    east: [{ from: 0.8, to: 3.3, bottom: 0.25, top: 2.15, type: "window" }],
  },
});

const memory = () => {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), m };
};

describe("virtual covers in the config", () => {
  it("virtual: true without an entity is a cover on the window (not the glass strip), with a made-up id", () => {
    const [d] = resolveDevices({ covers: [{ virtual: true, window: "south", style: "curtain", name: "Cortina sillón" }] }, ROOM);
    expect(d).toEqual({ kind: "cover", entity: "plano_3d.cover_south", virtual: true, name: "Cortina sillón", opening: { wall: "south", index: 2, type: "window" }, style: "curtain" });
    expect(isVirtualEntity(d!.entity)).toBe(true);
    expect(isVirtualEntity("cover.persiana")).toBe(false);
    expect(virtualCoverId("east:2")).toBe("plano_3d.cover_east_2");
  });
  it("beside a real cover on another window; neither entity nor virtual is still an error; both is an error", () => {
    expect(resolveDevices({ covers: [{ entity: "cover.persiana", window: "east" }, { virtual: true, window: "south" }] }, ROOM).map((d) => d.entity)).toEqual(["cover.persiana", "plano_3d.cover_south"]);
    expect(() => resolveDevices({ covers: [{ window: "south" }] }, ROOM)).toThrow("covers[0].entity must be a cover.* entity (or virtual: true");
    expect(() => resolveDevices({ covers: [{ virtual: true, entity: "cover.x", window: "south" }] }, ROOM)).toThrow("not both");
    expect(() => resolveDevices({ covers: [{ virtual: "yes", window: "south" }] }, ROOM)).toThrow("virtual must be true");
    expect(() => resolveDevices({ openings: [{ virtual: true, window: "south" }] }, ROOM)).toThrow("virtual is only for covers");
    // virtual: false is a plain cover
    expect(resolveDevices({ covers: [{ virtual: false, entity: "cover.x", window: "south" }] }, ROOM)[0]!.virtual).toBeUndefined();
  });
  it("one cover per window, real or virtual", () => {
    expect(() => resolveDevices({ covers: [{ entity: "cover.x", window: "south" }, { virtual: true, window: "south" }] }, ROOM)).toThrow("covers[1]: that window already has cover.x");
    expect(() => resolveDevices({ covers: [{ virtual: true, window: "south" }, { virtual: true, window: "south" }] }, ROOM)).toThrow("already has a virtual cover");
  });
  it("its window lets the light through as its position says", () => {
    const [d] = resolveDevices({ covers: [{ virtual: true, window: "south", style: "curtain" }] }, ROOM);
    const st = virtualCoverState(d!.entity, 0, "");
    expect(deviceVisual(d!, st).amount).toBe(1);
    expect(litWindows(ROOM, { "south:2": { style: "curtain", open: 0 } }).map((w) => w.wall)).toEqual(["east"]);
  });
});

describe("virtual cover state", () => {
  it("default open; a made-up cover entity with open / close / position", () => {
    const [d] = resolveDevices({ covers: [{ virtual: true, window: "south", name: "Cortina" }] }, ROOM);
    const states = virtualCoverStates([d!], {}, (x) => x.name ?? "")!;
    const st = states["plano_3d.cover_south"]!;
    expect(st.state).toBe("open");
    expect(st.attributes).toEqual({ friendly_name: "Cortina", current_position: 100, supported_features: 7 });
    expect(virtualCoverStates([], {}, () => "")).toBeUndefined();
    expect(virtualCoverState("plano_3d.cover_south", 0, "").state).toBe("closed");
  });
  it("the panel's calls move it (and are recognised as virtual); stop does nothing", () => {
    const id = "plano_3d.cover_south";
    const st = virtualCoverState(id, 100, "");
    expect(virtualTarget(coverCall(id, "close"))).toBe(id);
    expect(virtualTarget(coverCall("cover.real", "close"))).toBeUndefined();
    expect(virtualCoverCall(st, coverCall(id, "close"))).toBe(0);
    expect(virtualCoverCall(virtualCoverState(id, 0, ""), coverCall(id, "open"))).toBe(100);
    expect(virtualCoverCall(st, coverPositionCall(id, 35))).toBe(35);
    expect(virtualCoverCall(st, coverCall(id, "stop"))).toBeUndefined();
  });
  it("positions are remembered per browser; junk is ignored", () => {
    const s = memory();
    expect(loadVirtualCovers(s)).toEqual({});
    saveVirtualCovers({ "plano_3d.cover_south": 40 }, s);
    expect(JSON.parse(s.m.get(VIRTUAL_COVERS_KEY)!)).toEqual({ "plano_3d.cover_south": 40 });
    expect(loadVirtualCovers(s)).toEqual({ "plano_3d.cover_south": 40 });
    s.setItem(VIRTUAL_COVERS_KEY, JSON.stringify({ "plano_3d.cover_east": 250, "cover.real": 10, "plano_3d.cover_x": "a" }));
    expect(loadVirtualCovers(s)).toEqual({ "plano_3d.cover_east": 100 });
    s.setItem(VIRTUAL_COVERS_KEY, "{not json");
    expect(loadVirtualCovers(s)).toEqual({});
    expect(loadVirtualCovers(null)).toEqual({});
    expect(() => saveVirtualCovers({}, { getItem: () => null, setItem: () => { throw new Error("quota"); } })).not.toThrow();
  });
});
