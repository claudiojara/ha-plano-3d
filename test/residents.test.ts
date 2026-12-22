import { describe, expect, it } from "vitest";
import { fitModel, hopHeight } from "../src/resident-model";
import { allLightsOff, freeSpot, isFree, obstacles, parseColor, residentGoal, resolveResidents, route, walkAt, segmentClear, spotFor, walkMs, walkPath, CLIMB_SPEED, type ResidentInput } from "../src/residents";
import { DEFAULT_LIVE, resolveLive } from "../src/live-mode";
import { GENERIC_ROOM } from "../src/room-config";
import { EXAMPLE_HOME } from "../src/examples/example-home";
import { resolvePresence } from "../src/presence";
import type { HassEntity } from "../src/types";
import { EXAMPLE_ROOM } from "./example-room";

const st = (entity_id: string, state: string): HassEntity => ({ entity_id, state, attributes: {}, last_changed: "", last_updated: "" });
const states = (o: Record<string, string>) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, st(k, v)]));
const PRESENCE = resolvePresence(EXAMPLE_HOME.presence);
const FP2 = "binary_sensor.living_room_presence_zone_";
const LIGHTS = ["light.a", "light.b"];
const input = (o: Partial<ResidentInput> & { s?: Record<string, string> }): ResidentInput => ({ tvOn: false, lights: LIGHTS, presence: PRESENCE, states: states({ "light.a": "on", "light.b": "off", ...(o.s ?? {}) }), ...o });

describe("resolveResidents", () => {
  it("omitted or false: none; true: the Modo vivo pets; a list with names, looks and colours", () => {
    expect(resolveResidents(undefined, DEFAULT_LIVE)).toEqual([]);
    expect(resolveResidents(false, DEFAULT_LIVE)).toEqual([]);
    const live = resolveLive(EXAMPLE_HOME.live);
    expect(resolveResidents(true, live).map((r) => [r.id, r.name, r.model])).toEqual([
      ["gato", "Gato", "cat"],
      ["perro", "Perro", "dog"],
      ["cachorro", "Cachorro", "puppy"],
    ]);
    expect(resolveResidents([{ name: " Gato ", model: "cat", color: [10, 20, 30] }, { model: "dog", id: "rocco" }], DEFAULT_LIVE)).toEqual([
      { id: "resident_1", model: "cat", name: "Gato", color: [10, 20, 30] },
      { id: "rocco", model: "dog" },
    ]);
  });

  it("rejects what it cannot draw", () => {
    expect(() => resolveResidents([{ model: "horse" }], DEFAULT_LIVE)).toThrow(/model/);
    expect(() => resolveResidents([{ model: "cat", color: "blue" }], DEFAULT_LIVE)).toThrow(/color/);
    expect(() => resolveResidents([{ model: "cat", id: "a" }, { model: "dog", id: "a" }], DEFAULT_LIVE)).toThrow(/already/);
    expect(() => resolveResidents(new Array(5).fill({ model: "cat" }), DEFAULT_LIVE)).toThrow(/at most/);
    expect(() => resolveResidents("cat", DEFAULT_LIVE)).toThrow(/residents/);
    expect(() => resolveResidents([{ model: "dog", glb: "haru.png" }], DEFAULT_LIVE)).toThrow(/glb/);
    expect(() => resolveResidents([{ model: "dog", glb: "javascript:alert(1).glb" }], DEFAULT_LIVE)).toThrow(/glb/);
    expect(() => resolveResidents([{ model: "dog", glb: "/local/haru.glb", size: 3 }], DEFAULT_LIVE)).toThrow(/size/);
    expect(() => resolveResidents([{ model: "dog", glb: "/local/haru.glb", turn: "90" }], DEFAULT_LIVE)).toThrow(/turn/);
    expect(parseColor("#C8904a")).toEqual([200, 144, 74]);
    expect(parseColor("c8904a")).toEqual([200, 144, 74]);
    expect(parseColor([300, 0, 0])).toBeUndefined();
  });
});

describe("own models (glb)", () => {
  it("keeps the address and the size; the built-in look stays as the stand-in", () => {
    expect(resolveResidents([{ name: "Haru", model: "dog", glb: " /local/plano-3d/haru.glb?v=2 ", size: 0.3, turn: 90 }], DEFAULT_LIVE)).toEqual([
      { id: "resident_1", model: "dog", name: "Haru", glb: "/local/plano-3d/haru.glb?v=2", size: 0.3, turn: 90 },
    ]);
    expect(resolveResidents([{ model: "puppy", glb: "https://example.com/luna.gltf" }], DEFAULT_LIVE)[0].glb).toBe("https://example.com/luna.gltf");
  });

  it("fits a model on the floor, centred, with its longest side as asked", () => {
    const { scale, offset } = fitModel([-0.3, 0.1, -0.5], [0.3, 1.0, 0.5], 0.32);
    expect(scale).toBeCloseTo(0.32);
    expect(offset[0]).toBeCloseTo(0);
    expect(offset[1]).toBeCloseTo(-0.032);
    expect(offset[2]).toBeCloseTo(0);
    expect(fitModel([1, 0, 1], [2, 0.5, 1.5], 0.5).offset.map((v) => +v.toFixed(3))).toEqual([-0.75, 0, -0.625]);
  });

  it("hops while walking, never below the floor", () => {
    expect(hopHeight(0.3, 0)).toBe(0);
    expect(hopHeight(0.3, Math.PI / 2)).toBeCloseTo(0.021);
    expect(hopHeight(0.3, (3 * Math.PI) / 2)).toBeGreaterThan(0);
  });
});

describe("residentGoal", () => {
  it("TV first (a film in the dark too), then sleep when every light is off, then the occupied zone, else home", () => {
    expect(residentGoal(input({ tvOn: true, s: { "light.a": "off" } })).activity).toBe("tv");
    expect(residentGoal(input({ s: { "light.a": "off" } })).activity).toBe("sleep");
    expect(residentGoal(input({ s: { [`${FP2}3`]: "on" } }))).toMatchObject({ activity: "zone", zone: { entity: `${FP2}3` } });
    expect(residentGoal(input({})).activity).toBe("home");
  });

  it("all lights off ignores unavailable lights and never holds for a card without lights", () => {
    expect(allLightsOff(LIGHTS, states({ "light.a": "off", "light.b": "unavailable" }))).toBe(true);
    expect(allLightsOff(LIGHTS, states({ "light.a": "unavailable", "light.b": "unavailable" }))).toBe(false);
    expect(allLightsOff([], {})).toBe(false);
  });

  it("goes to the smallest occupied zone (not the whole living area) and stays while it is still occupied", () => {
    const both = input({ s: { [`${FP2}1`]: "on", [`${FP2}3`]: "on", [`${FP2}4`]: "on" } });
    expect(residentGoal(both).zone?.entity).toBe(`${FP2}3`); // sofa < table < whole area
    expect(residentGoal(both, `${FP2}4`).zone?.entity).toBe(`${FP2}4`);
    expect(residentGoal(input({ s: { [`${FP2}1`]: "on" } }), `${FP2}4`).zone?.entity).toBe(`${FP2}1`);
  });
});

describe("spots and walks", () => {
  it("obstacles are the furniture reaching the floor, not the rug", () => {
    const obs = obstacles(GENERIC_ROOM);
    expect(obs.length).toBeGreaterThan(3);
    expect(isFree(GENERIC_ROOM, [2.5, 2.6])).toBe(true); // on the rug, between the coffee table and the sofa
    expect(isFree(GENERIC_ROOM, [2.5, 3.5])).toBe(false); // in the sofa
    expect(isFree(GENERIC_ROOM, [0.05, 2])).toBe(false); // in the wall
  });

  it("a zone over the sofa sends them to free floor next to it", () => {
    const p = freeSpot(EXAMPLE_ROOM, [2.85, 2.97]);
    expect(isFree(EXAMPLE_ROOM, p)).toBe(true);
    expect(Math.hypot(p[0] - 2.85, p[1] - 2.97)).toBeLessThan(1.2);
  });

  it("a big own model (size) rests further to the side, so it does not overlap the first one", () => {
    const first = spotFor({ activity: "home" }, GENERIC_ROOM, 0);
    const apart = (size?: number) => {
      const s = spotFor({ activity: "home" }, GENERIC_ROOM, 1, size);
      return Math.hypot(s.x - first.x, s.y - first.y);
    };
    expect(apart(0.64)).toBeGreaterThan(0.55);
    // up to the default sizes nothing changes, nor for the first one
    expect(apart(0.42)).toBe(apart());
    expect(apart(0.32)).toBe(apart());
    expect(spotFor({ activity: "home" }, GENERIC_ROOM, 0, 0.64)).toEqual(first);
  });

  it("the TV spot is in front of the screen, facing it; several residents do not overlap", () => {
    const a = spotFor({ activity: "tv" }, GENERIC_ROOM, 0);
    const b = spotFor({ activity: "tv" }, GENERIC_ROOM, 1);
    expect(a.x).toBeCloseTo(2.5, 1);
    expect(a.y).toBeGreaterThan(1);
    expect(a.heading).toBeCloseTo(-Math.PI / 2);
    expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThan(0.3);
    expect(spotFor({ activity: "sleep" }, GENERIC_ROOM, 0).pose).toBe("sleep");
    expect(spotFor({ activity: "home" }, GENERIC_ROOM, 0).pose).toBe("sit");
    for (const i of [0, 1, 2, 3]) {
      const s = spotFor({ activity: "home" }, EXAMPLE_ROOM, i);
      expect(isFree(EXAMPLE_ROOM, [s.x, s.y])).toBe(true);
    }
  });

  it("walks around the TV cabinet instead of through it (under the coffee table is fine)", () => {
    expect(segmentClear(GENERIC_ROOM, [2.5, 2.8], [2.5, 1.4])).toBe(true);
    const from: [number, number] = [1.2, 0.3];
    const to: [number, number] = [3.8, 0.3];
    expect(segmentClear(GENERIC_ROOM, from, to)).toBe(false);
    const path = walkPath(GENERIC_ROOM, from, to);
    expect(path.length).toBeGreaterThan(2);
    for (let i = 1; i < path.length; i++) expect(segmentClear(GENERIC_ROOM, path[i - 1], path[i])).toBe(true);
    expect(walkMs(path)).toBeGreaterThanOrEqual(800);
    expect(walkMs(path)).toBeLessThanOrEqual(6000);
  });
});

describe("climbing (room.climbs)", () => {
  const room = { ...GENERIC_ROOM, climbs: [{ name: "Sillón", path: [[1, 1, 0], [1, 1.3, 0.25], [1, 1.6, 0.5]] as [number, number, number][] }] };
  const floor = { x: 3, y: 1, heading: 0, pose: "sit" as const };
  const top = { x: 1, y: 1.6, z: 0.5, climb: 0, heading: 0, pose: "sit" as const };

  it("up: across the floor to the foot of the ladder, then step by step, slower", () => {
    const r = route(room, floor, top);
    expect(r.pts[0]).toEqual([3, 1, 0]);
    expect(r.pts.slice(-3)).toEqual([[1, 1, 0], [1, 1.3, 0.25], [1, 1.6, 0.5]]);
    expect(r.segMs.length).toBe(r.pts.length - 1);
    const climb = Math.hypot(0.3, 0.25);
    expect(r.segMs.at(-1)).toBeCloseTo((climb / CLIMB_SPEED) * 1000);
  });

  it("down the way it came; on the same place up high: straight", () => {
    const r = route(room, { ...top, x: 1.2 }, floor);
    expect(r.pts.slice(0, 4)).toEqual([[1.2, 1.6, 0.5], [1, 1.6, 0.5], [1, 1.3, 0.25], [1, 1, 0]]);
    expect(r.pts.at(-1)).toEqual([3, 1, 0]);
    expect(route(room, top, { ...top, x: 1.3 }).pts).toEqual([[1, 1.6, 0.5], [1.3, 1.6, 0.5]]);
  });
});

describe("jumping up (room.climbs[].jump)", () => {
  const room = { ...GENERIC_ROOM, climbs: [{ name: "Sillón", jump: true as const, path: [[1, 1, 0], [1, 1.9, 0.52]] as [number, number, number][] }] };
  const floor = { x: 3, y: 1, heading: 0, pose: "sit" as const };
  const top = { x: 1, y: 1.9, z: 0.52, climb: 0, heading: 0, pose: "sit" as const };
  const start = (r: ReturnType<typeof route>, seg: number) => r.segMs.slice(0, seg).reduce((a, b) => a + b, 0);

  it("one quick leap from the floor to the seat, with a crouch before and a rest after", () => {
    const r = route(room, floor, top);
    expect(r.jumps).toHaveLength(1);
    const j = r.jumps![0];
    expect([r.pts[j], r.pts[j + 1]]).toEqual([[1, 1, 0], [1, 1.9, 0.52]]);
    expect(r.segMs[j]).toBeGreaterThan(300);
    expect(r.segMs[j]).toBeLessThan(800);
    expect(r.segMs[j]).toBeLessThan((Math.hypot(0.9, 0.52) / CLIMB_SPEED) * 1000 * 0.4);
    expect(r.pts[j - 1]).toEqual(r.pts[j]); // the crouch
    expect(r.pts.at(-1)).toEqual([1, 1.9, 0.52]);
    expect(r.segMs.length).toBe(r.pts.length - 1);
  });

  it("in the air it flies over the edge: higher than the seat, nose up then down, evenly forward", () => {
    const r = route(room, floor, top);
    const j = r.jumps![0];
    const t0 = start(r, j);
    const at = (f: number) => walkAt(r, t0 + r.segMs[j] * f);
    expect(at(0.5)).toMatchObject({ x: 1, air: true });
    expect(at(0.5).y).toBeCloseTo(1.45);
    expect(Math.max(...[0.5, 0.6, 0.7, 0.8].map((f) => at(f).z))).toBeGreaterThan(0.6);
    expect(at(0.1).pitch).toBeGreaterThan(0.1);
    expect(at(0.95).pitch).toBeLessThan(0);
    // turned towards the seat already while it crouches; on its feet, not in the air
    const crouch = walkAt(r, t0 - 20);
    expect(crouch.heading).toBeCloseTo(Math.PI / 2);
    expect(crouch).toMatchObject({ air: false, z: 0 });
    expect(walkAt(r, start(r, r.segMs.length))).toMatchObject({ x: 1, y: 1.9, z: 0.52, air: false });
  });

  it("down with a leap too, then walks on", () => {
    const r = route(room, top, floor);
    const j = r.jumps![0];
    expect([r.pts[j], r.pts[j + 1]]).toEqual([[1, 1.9, 0.52], [1, 1, 0]]);
    expect(walkAt(r, start(r, j) + r.segMs[j] * 0.2).z).toBeGreaterThan(0.52);
    expect(r.pts.at(-1)).toEqual([3, 1, 0]);
  });

  it("without `jump` the ladder stays as it was: no leap, eased from end to end", () => {
    const ladder = { ...room, climbs: [{ name: "Sillón", path: room.climbs[0].path }] };
    const r = route(ladder, floor, top);
    expect(r.jumps).toBeUndefined();
    expect(r.segMs.at(-1)).toBeCloseTo((Math.hypot(0.9, 0.52) / CLIMB_SPEED) * 1000);
    const total = start(r, r.segMs.length);
    expect(walkAt(r, total / 2)).toMatchObject({ air: false });
    expect(walkAt(r, total).z).toBeCloseTo(0.52);
  });
});
