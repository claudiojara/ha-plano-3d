import { describe, expect, it } from "vitest";
import { ACTS, actsFor, MAX_STEPS, parseProgram, placeSpot, ProgramRunner, REPEAT_MAX_MS, residentPlaces, runStep, strollPoints, type ResidentCommand, type Step } from "../src/resident-actions";
import { homePoint, isFree, type Spot } from "../src/residents";
import { GENERIC_ROOM } from "../src/room-config";
import { EXAMPLE_HOME } from "../src/examples/example-home";
import { resolvePresence } from "../src/presence";
import { t } from "../src/i18n";

const PRESENCE = resolvePresence(EXAMPLE_HOME.presence);

/** a pseudo-random sequence (repeatable) */
const seq = (seed = 1) => {
  let x = seed;
  return () => ((x = (x * 16807) % 2147483647) - 1) / 2147483646;
};

describe("resident orders", () => {
  it("a built-in look does the moving and resting ones; an own model also its clips", () => {
    expect(actsFor([]).map((a) => a.id)).toEqual(["stroll", "spin", "sit", "lie", "up"]);
    expect(actsFor(["walk", "idle", "wag", "laugh", "yawn", "cuddle", "hop", "gas", "sit", "lie_down", "sleep"]).map((a) => a.id)).toEqual(ACTS.filter((a) => !a.climb).map((a) => a.id));
    // climbing up and getting down: only with a place up high
    expect(actsFor([], true).map((a) => a.id)).toEqual(["stroll", "spin", "sit", "lie", "up", "climb", "down"]);
    // cuddling up and hops: only with their own clips
    expect(actsFor(["walk", "idle", "wag"]).some((a) => a.id === "cuddle" || a.id === "hop")).toBe(false);
    // looking around: its own clip, or idle
    expect(actsFor(["idle"]).some((a) => a.id === "look")).toBe(true);
    expect(actsFor(["wag"]).some((a) => a.id === "look")).toBe(false);
  });

  it("passing gas: only a model that brings the clip can, by itself or in a program", () => {
    const all = ["walk", "idle", "wag", "look", "cuddle", "hop", "sit", "lie_down", "sleep", "jump_up", "jump_down"];
    expect(actsFor(all).some((a) => a.id === "gas")).toBe(false);
    expect(actsFor([]).some((a) => a.id === "gas")).toBe(false);
    expect(actsFor([...all, "gas"]).some((a) => a.id === "gas")).toBe(true);
    expect(parseProgram({ steps: [{ act: "lie" }, { act: "gas" }], repeat: false })).toEqual({ steps: [{ act: "lie" }, { act: "gas" }], repeat: false });
    expect([t("es", "resident.act_gas"), t("en", "resident.act_gas")]).toEqual(["Cascabelear", "Pass gas"]);
  });
});

describe("resident places", () => {
  it("its spot, the TV, the named views, then the zones; repeated names and near places once", () => {
    const places = residentPlaces(GENERIC_ROOM, PRESENCE);
    expect(places[0]).toMatchObject({ id: "home", kind: "home", at: homePoint(GENERIC_ROOM) });
    expect(places[1]).toMatchObject({ id: "tv", kind: "tv" });
    expect(places.filter((p) => p.kind === "place").map((p) => p.name)).toEqual(["TV", "Sofá"]);
    const zones = places.filter((p) => p.kind === "zone").map((p) => p.zone);
    expect(zones).not.toContain("binary_sensor.living_room_presence_zone_1"); // its centre is by the TV's place
    expect(zones).toContain("binary_sensor.living_room_presence_zone_4");
    for (const [i, p] of places.entries())
      for (const q of places.slice(i + 1)) expect(Math.hypot(p.at[0] - q.at[0], p.at[1] - q.at[1])).toBeGreaterThanOrEqual(0.6);
  });

  it("the room's places replace the views", () => {
    const room = { ...GENERIC_ROOM, places: [{ name: "Ventana", at: [4.4, 1] as [number, number] }, { name: "ventana ", at: [0.5, 0.5] as [number, number] }] };
    const places = residentPlaces(room, []);
    expect(places.map((p) => p.name ?? p.id)).toEqual(["home", "tv", "Ventana"]);
  });

  it("stands on a free floor point near the place, facing the TV in front of it", () => {
    const places = residentPlaces(GENERIC_ROOM, PRESENCE);
    for (const p of places) {
      const s = placeSpot(p, GENERIC_ROOM, 0);
      expect(isFree(GENERIC_ROOM, [s.x, s.y])).toBe(true);
      expect(s.pose).toBe("sit");
    }
    // a big own model keeps its wider place to the side here too
    const side = (size?: number) => placeSpot(places[1], GENERIC_ROOM, 1, size).x - placeSpot(places[1], GENERIC_ROOM, 0).x;
    expect(side(0.64)).toBeGreaterThan(side() + 0.15);
    expect(placeSpot(places[1], GENERIC_ROOM, 0).heading).toBeCloseTo(-Math.PI / 2);
  });

  it("up high (room.climbs): a place at the top of each climb, its spot up there", () => {
    const room = { ...GENERIC_ROOM, climbs: [{ name: "Sillón", path: [[1, 1, 0], [1, 1.3, 0.25], [1, 1.6, 0.5]] as [number, number, number][] }] };
    const up = residentPlaces(room, []).find((p) => p.kind === "climb")!;
    expect(up).toMatchObject({ id: "climb:0", name: "Sillón", at: [1, 1.6], z: 0.5, climb: 0 });
    expect(up.heading).toBeCloseTo(Math.PI / 2); // the way it climbed
    expect(placeSpot(up, room, 0)).toEqual({ x: 1, y: 1.6, z: 0.5, climb: 0, heading: up.heading, pose: "sit" });
    const facing = { ...room, climbs: [{ ...room.climbs[0], heading: -Math.PI / 2 }] };
    expect(residentPlaces(facing, []).find((p) => p.kind === "climb")!.heading).toBeCloseTo(-Math.PI / 2);
  });

  it("a stroll: free points a metre apart at least, then back where it was", () => {
    const from: [number, number] = [1.7, 2.6];
    const pts = strollPoints(GENERIC_ROOM, from, seq(7));
    expect(pts.length).toBe(4);
    expect(pts[pts.length - 1]).toEqual(from);
    let prev = from;
    for (const p of pts.slice(0, -1)) {
      expect(isFree(GENERIC_ROOM, p)).toBe(true);
      expect(Math.hypot(p[0] - prev[0], p[1] - prev[1])).toBeGreaterThanOrEqual(1);
      prev = p;
    }
  });
});

describe("resident programs", () => {
  it("reads back only valid saved programs", () => {
    expect(parseProgram(null)).toBeUndefined();
    expect(parseProgram({ steps: "x" })).toBeUndefined();
    expect(parseProgram({ steps: [{ go: "home" }, { act: "wag" }, { act: "fly" }, { go: "" }, 3], repeat: true })).toEqual({ steps: [{ go: "home" }, { act: "wag" }], repeat: true });
    expect(parseProgram({ steps: new Array(20).fill({ act: "spin" }) })!.steps.length).toBe(MAX_STEPS);
  });

  /** a resident that obeys at once and writes down its orders */
  function fake(at: Spot, clips: string[] = ["wag", "sit", "idle"]) {
    const log: ResidentCommand[] = [];
    let here = { ...at };
    return {
      log,
      driver: {
        at: () => here,
        clips: () => clips,
        command: async (c: ResidentCommand) => {
          log.push(c);
          if ("go" in c) here = { ...c.go };
        },
      },
    };
  }
  const ctx = (o: { live?: () => boolean } = {}) => ({ room: GENERIC_ROOM, places: residentPlaces(GENERIC_ROOM, PRESENCE), index: 0, rand: seq(3), live: o.live ?? (() => true) });
  const awake: Spot = { x: 1.7, y: 2.6, heading: 0, pose: "sit" };
  const asleep: Spot = { ...awake, pose: "sleep" };

  it("goes to a place standing (getting up first when it lies down)", async () => {
    const f = fake(asleep);
    await runStep({ go: "tv" }, f.driver, ctx());
    expect(f.log[0]).toEqual({ sit: false });
    expect(f.log[1]).toEqual({ go: { ...asleep, pose: "sit" } });
    expect(f.log[2]).toEqual({ go: placeSpot(ctx().places[1], GENERIC_ROOM, 0) });
    const unknown = fake(awake);
    await runStep({ go: "nowhere" }, unknown.driver, ctx());
    expect(unknown.log).toEqual([]);
  });

  it("lies down where it is; sits with its sit clip; a gesture after getting up", async () => {
    const lie = fake(awake);
    await runStep({ act: "lie" }, lie.driver, ctx());
    expect(lie.log).toEqual([{ sit: false }, { go: asleep }]);
    const sit = fake(awake);
    await runStep({ act: "sit" }, sit.driver, ctx());
    expect(sit.log).toEqual([{ sit: true }, { perform: "sit" }]);
    const gas = fake(asleep, ["idle", "gas"]);
    await runStep({ act: "gas" }, gas.driver, ctx());
    expect(gas.log).toEqual([{ go: awake }, { sit: false }, { perform: "gas", loops: 1 }]);
    const wag = fake(asleep);
    await runStep({ act: "wag" }, wag.driver, ctx());
    expect(wag.log).toEqual([{ go: awake }, { sit: false }, { perform: "wag", loops: 2 }]);
    // looking around falls back on idle; a clip it does not have: nothing
    const look = fake(awake, ["idle"]);
    await runStep({ act: "look" }, look.driver, ctx());
    expect(look.log.at(-1)).toEqual({ perform: "idle", loops: 1 });
    const none = fake(awake, []);
    await runStep({ act: "laugh" }, none.driver, ctx());
    expect(none.log).toEqual([]);
  });

  it("hops three times; lies down up where it is", async () => {
    const hop = fake(awake, ["hop"]);
    await runStep({ act: "hop" }, hop.driver, ctx());
    expect(hop.log.at(-1)).toEqual({ perform: "hop", loops: 3 });
    const high: Spot = { ...awake, z: 0.5, climb: 0 };
    const lie = fake(high);
    await runStep({ act: "lie" }, lie.driver, ctx());
    expect(lie.log.at(-1)).toEqual({ go: { ...high, pose: "sleep" } });
  });

  it("climbs up to the place up high and gets down to the foot of its ladder", async () => {
    const room = { ...GENERIC_ROOM, climbs: [{ name: "Sillón", path: [[1, 1, 0], [1.3, 1, 0.25], [1.6, 1, 0.5]] as [number, number, number][] }] };
    const c = { ...ctx(), room, places: residentPlaces(room, []) };
    const up = fake(awake);
    await runStep({ act: "climb" }, up.driver, c);
    expect(up.log.at(-1)).toEqual({ go: { x: 1.6, y: 1, z: 0.5, climb: 0, heading: 0, pose: "sit" } });
    const down = fake({ x: 1.6, y: 1, z: 0.5, climb: 0, heading: 0, pose: "sleep" });
    await runStep({ act: "down" }, down.driver, c);
    expect(down.log.at(-1)).toMatchObject({ go: { x: 1, y: 1, pose: "sit" } });
    expect((down.log.at(-1) as { go: Spot }).go.climb).toBeUndefined();
    const floor = fake(awake);
    await runStep({ act: "down" }, floor.driver, c);
    expect(floor.log).toEqual([]);
  });

  it("turns round twice; strolls and comes back facing as before", async () => {
    const spin = fake(awake);
    await runStep({ act: "spin" }, spin.driver, ctx());
    expect(spin.log).toEqual([{ sit: false }, { spin: 2 }]);
    const walk = fake({ ...awake, heading: 1 });
    await runStep({ act: "stroll" }, walk.driver, ctx());
    const gos = walk.log.filter((c): c is { go: Spot } => "go" in c);
    expect(gos.length).toBe(4);
    expect(gos.at(-1)!.go).toEqual({ ...awake, heading: 1 });
  });

  it("a stopped program skips what is left of the step", async () => {
    let live = true;
    const f = fake(awake);
    const d = { ...f.driver, command: async (c: ResidentCommand) => (f.log.push(c), (live = false)) as unknown as void };
    await runStep({ act: "stroll" }, d, ctx({ live: () => live }));
    expect(f.log.filter((c) => "go" in c).length).toBe(0); // stopped after { sit: false }
  });

  it("runs the steps in order, once or (Repetir) again; a new run or stop ends the one running", async () => {
    const r = new ProgramRunner();
    const done: Step[] = [];
    const steps: Step[] = [{ act: "wag" }, { go: "home" }];
    expect(await r.run(steps, false, async (s) => void done.push(s), () => {}, { gapMs: 1 })).toBe(true);
    expect(done).toEqual(steps);
    expect(r.running).toBe(false);

    // repeat: stops at REPEAT_MAX_MS
    let t = 0;
    const many: Step[] = [];
    expect(await r.run([{ act: "spin" }], true, async (s) => void (many.push(s), (t += 10 * 60_000)), () => {}, { gapMs: 1, now: () => t })).toBe(true);
    expect(many.length).toBe(REPEAT_MAX_MS / (10 * 60_000));

    // a second run ends the first; stop() ends the second
    let release!: () => void;
    const first = r.run([{ act: "wag" }, { act: "yawn" }], false, () => new Promise<void>((res) => (release = res)), () => {}, { gapMs: 1 });
    expect(r.running).toBe(true);
    expect(r.current).toBe(0);
    const second = r.run([{ act: "spin" }], true, () => new Promise<void>(() => {}), () => {}, { gapMs: 1 });
    release();
    expect(await first).toBe(false);
    r.stop();
    expect(r.running).toBe(false);
    void second;
  });
});

describe("room.places", () => {
  it("names and points inside the room; rejects the rest", async () => {
    const { resolveRoom } = await import("../src/room-config");
    const base = { size: [5, 4, 2.5] };
    expect(resolveRoom({ ...base, places: [{ name: " Cocina ", at: [4, 1] }] }).places).toEqual([{ name: "Cocina", at: [4, 1] }]);
    expect(() => resolveRoom({ ...base, places: [{ name: "Fuera", at: [6, 1] }] })).toThrow(/inside the room/);
    expect(() => resolveRoom({ ...base, places: [{ at: [1, 1] }] })).toThrow(/places/);
    expect(() => resolveRoom({ ...base, places: "cocina" })).toThrow(/places/);
  });
});
