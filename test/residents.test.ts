import { describe, expect, it } from "vitest";
import { fitModel, hopHeight } from "../src/resident-model";
import { afterLeap, landing, allLightsOff, freeSpot, isFree, obstacles, parseColor, residentGoal, resolveResidents, route, walkAt, segmentClear, spotFor, walkMs, walkPath, CLIMB_SPEED, type ResidentInput } from "../src/residents";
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
    // the same as looking at a point every 5 cm
    for (let i = 0; i < 400; i++) {
      const [a, b] = [0, 7].map((o): [number, number] => [(((i + o) * 0.618) % 1) * GENERIC_ROOM.size.length, (((i + o) * 0.377) % 1) * GENERIC_ROOM.size.depth]);
      const n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.05);
      const free = Array.from({ length: n - 1 }, (_, k) => (k + 1) / n).every((k) => isFree(GENERIC_ROOM, [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k], undefined, 0.096));
      expect(segmentClear(GENERIC_ROOM, a, b), `${a} ${b}`).toBe(free);
    }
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

  /** it goes through each of these points, or cuts the corner there a little */
  const passes = (r: ReturnType<typeof route>, way: [number, number, number][]) => {
    let from = 0;
    for (const q of way) {
      const i = r.pts.findIndex((p, k) => k >= from && Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) < 0.05);
      expect(i, `${q}`).toBeGreaterThanOrEqual(0);
      from = i;
    }
  };

  it("up: across the floor to the foot of the ladder, then step by step, slower", () => {
    const r = route(room, floor, top);
    expect(r.pts[0]).toEqual([3, 1, 0]);
    passes(r, [[1, 1, 0], [1, 1.3, 0.25], [1, 1.6, 0.5]]);
    expect(r.pts.at(-1)).toEqual([1, 1.6, 0.5]);
    expect(r.segMs.length).toBe(r.pts.length - 1);
    const climb = r.pts.findIndex((p) => p[2] > 0.02);
    for (let t = r.at[climb]; t < r.at.at(-1)!; t += 20) expect(walkAt(r, t).speed).toBeLessThanOrEqual(CLIMB_SPEED + 1e-9);
  });

  it("down the way it came; on the same place up high: straight", () => {
    const r = route(room, { ...top, x: 1.2 }, floor);
    passes(r, [[1.2, 1.6, 0.5], [1, 1.6, 0.5], [1, 1.3, 0.25], [1, 1, 0]]);
    expect(r.pts.at(-1)).toEqual([3, 1, 0]);
    for (const p of route(room, top, { ...top, x: 1.3 }).pts) expect(p.slice(1)).toEqual([1.6, 0.5]);
  });
});

describe("jumping up (room.climbs[].jump)", () => {
  const room = { ...GENERIC_ROOM, climbs: [{ name: "Sillón", jump: true as const, path: [[1, 1, 0], [1, 1.9, 0.52]] as [number, number, number][], heading: -Math.PI / 2 }] };
  const floor = { x: 3, y: 1, heading: 0, pose: "sit" as const };
  const top = { x: 1, y: 1.9, z: 0.52, climb: 0, heading: -Math.PI / 2, pose: "sit" as const };
  const start = (r: ReturnType<typeof route>, seg: number) => r.segMs.slice(0, seg).reduce((a, b) => a + b, 0);
  const turned = (a: number, b: number) => Math.abs(Math.atan2(Math.sin(b - a), Math.cos(b - a)));

  it("one leap from the floor to the seat: 360 ms getting ready, the flight gravity asks for, 360 ms landing", () => {
    const r = route(room, floor, top);
    expect(r.jumps).toHaveLength(1);
    const j = r.jumps![0];
    expect([r.pts[j], r.pts[j + 1]]).toEqual([[1, 1, 0], [1, 1.9, 0.52]]);
    expect(r.segMs[j]).toBeCloseTo((Math.sqrt((2 * 0.67) / 9.8) + Math.sqrt((2 * 0.15) / 9.8)) * 1000);
    expect([r.segMs[j - 1], r.segMs[j + 1]]).toEqual([360, 360]);
    expect(r.pts[j - 1]).toEqual(r.pts[j]);
    expect(r.pts[j + 2]).toEqual(r.pts[j + 1]);
    expect(r.pts.at(-1)).toEqual([1, 1.9, 0.52]);
    expect(r.segMs.length).toBe(r.pts.length - 1);
  });

  it("says how far along the leap it is: 0–0.3 getting ready, 0.3–0.7 in the air, 0.7–1 landing, each in even time", () => {
    for (const [from, to, up] of [[floor, top, true], [top, floor, false]] as const) {
      const r = route(room, from, to);
      const j = r.jumps![0];
      const at = (seg: number, f: number) => walkAt(r, start(r, seg) + r.segMs[seg] * f);
      for (const [seg, f, k] of [[j - 1, 0.25, 0.075], [j - 1, 0.75, 0.225], [j, 0.25, 0.4], [j, 0.5, 0.5], [j, 0.75, 0.6], [j + 1, 0.5, 0.85], [j + 1, 0.9, 0.97]]) {
        expect(at(seg, f).leap?.up).toBe(up);
        expect(at(seg, f).leap?.k).toBeCloseTo(k, 5);
      }
      if (j > 1) expect(at(j - 2, 0.5).leap).toBeUndefined();
    }
  });

  it("moves forward only in the air, evenly, along the gravity arc over the edge, and never pitches by itself", () => {
    const r = route(room, floor, top);
    const j = r.jumps![0];
    const at = (seg: number, f: number) => walkAt(r, start(r, seg) + r.segMs[seg] * f);
    for (const f of [0.05, 0.5, 0.95]) {
      expect(at(j - 1, f)).toMatchObject({ x: 1, y: 1, z: 0, air: false, pitch: 0 });
      expect(at(j + 1, f)).toMatchObject({ x: 1, y: 1.9, z: 0.52, air: false, pitch: 0 });
      expect(at(j, f)).toMatchObject({ air: true, pitch: 0 });
      expect(at(j, f).y).toBeCloseTo(1 + 0.9 * f);
    }
    expect(Math.max(...[0.5, 0.6, 0.7, 0.8].map((f) => at(j, f).z))).toBeCloseTo(0.67, 2);
  });

  it("turns in place towards the leap before crouching, and to its resting side after landing: no snap anywhere", () => {
    for (const [from, to] of [[floor, top], [{ ...top, heading: 0.4 }, floor], [{ ...floor, heading: 2 }, top]]) {
      const r = route(room, from, to);
      const total = start(r, r.segMs.length);
      let last = walkAt(r, 0).heading!;
      expect(turned(last, from.heading)).toBeLessThan(0.01);
      for (let t = 0; t <= total; t += 16) {
        const h = walkAt(r, t).heading!;
        expect(turned(last, h)).toBeLessThan(0.16);
        last = h;
      }
      expect(turned(walkAt(r, total).heading!, to.heading)).toBeLessThan(0.01);
      const j = r.jumps![0];
      const [a, b] = [r.pts[j], r.pts[j + 1]];
      expect(turned(walkAt(r, start(r, j - 1) + 1).heading!, Math.atan2(b[1] - a[1], b[0] - a[0]))).toBeLessThan(0.01);
    }
  });

  it("knows it is on the seat before leaping down and after landing up", () => {
    const up = route(room, floor, top);
    expect(walkAt(up, start(up, up.segMs.length) - 5).climb).toBe(0);
    expect(walkAt(up, 5).climb).toBeUndefined();
    const down = route(room, { ...top, heading: 1 }, floor);
    expect(walkAt(down, 5)).toMatchObject({ climb: 0, z: 0.52 });
    expect(walkAt(down, start(down, down.segMs.length) - 5).climb).toBeUndefined();
  });

  it("a new order in the air: it lands first, then goes where it was told, with no break on the way", () => {
    for (const [from, to, next] of [[floor, top, floor], [top, floor, top], [floor, top, { ...top, x: 1.3 }], [floor, top, top]]) {
      const r = route(room, from, to);
      const j = r.jumps![0];
      const now = start(r, j) + r.segMs[j] * 0.5;
      const n = afterLeap(room, r, walkAt(r, now).seg, next);
      expect(walkAt(n, now)).toMatchObject({ x: walkAt(r, now).x, y: walkAt(r, now).y, z: walkAt(r, now).z, air: true });
      expect(walkAt(n, start(r, j + 1) + 100)).toMatchObject({ x: r.pts[j + 1][0], y: r.pts[j + 1][1], z: r.pts[j + 1][2] });
      const total = start(n, n.segMs.length);
      let p = walkAt(n, now);
      for (let t = now; t <= total; t += 16) {
        const q = walkAt(n, t);
        expect(Math.hypot(q.x - p.x, q.y - p.y, q.z - p.z)).toBeLessThan(0.08);
        p = q;
      }
      expect(p.x).toBeCloseTo(next.x, 1);
      expect(p.y).toBeCloseTo(next.y, 1);
      expect(p.z).toBeCloseTo((next as { z?: number }).z ?? 0, 1);
    }
  });

  it("a new order while it gets ready or lands: the leap is finished all the same", () => {
    const r = route(room, floor, top);
    const j = r.jumps![0];
    for (const seg of [j - 1, j + 1]) {
      expect(landing(r, seg)).toMatchObject({ x: 1, y: 1.9, z: 0.52, climb: 0 });
      const n = afterLeap(room, r, seg, floor);
      expect(n.segMs.slice(0, j + 2)).toEqual(r.segMs.slice(0, j + 2));
      expect(n.jumps).toHaveLength(2);
      expect(n.pts.at(-1)).toEqual([3, 1, 0]);
    }
  });

  it("without `jump` it is a ladder: no leap, up at its slope", () => {
    const ladder = { ...room, climbs: [{ name: "Sillón", path: room.climbs[0].path }] };
    const r = route(ladder, floor, top);
    expect(r.jumps).toBeUndefined();
    const total = start(r, r.segMs.length);
    expect(walkAt(r, total / 3)).toMatchObject({ air: false, pitch: 0 });
    expect(walkAt(r, total / 3).leap).toBeUndefined();
    expect(walkAt(r, total).z).toBeCloseTo(0.52);
    expect(walkAt(r, total - 1500).pitch).toBeCloseTo(Math.atan2(0.52, 0.9) * 0.7);
    expect(walkAt(r, total).pitch).toBeCloseTo(0);
  });
});
