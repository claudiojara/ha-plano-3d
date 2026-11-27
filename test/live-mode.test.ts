import { describe, expect, it } from "vitest";
import { DEFAULT_LIVE, LiveScheduler, liveBlocked, liveEvents, liveIcon, petPose, resolveLive, resolveLiveScenes, type LiveContext } from "../src/live-mode";
import { EXAMPLE_HOME } from "../src/examples/example-home";
import { seeded } from "../src/rain-glass";
import { EXAMPLE_ROOM, ROOM } from "./example-room";

const FURNITURE = EXAMPLE_ROOM.furniture;
const PETS = EXAMPLE_ROOM.petPath!;

const free: LiveContext = { simulating: false, busy: false, sinceUserMs: 1e9, printing: false, hidden: false, powerSaving: false, tvOn: false };
const MIN = 60_000;

/** Runs the scheduler second by second and records what it starts. */
function run(s: LiveScheduler, from: number, to: number, ctx: (now: number) => LiveContext = () => free) {
  const starts: { at: number; id: string; ms: number }[] = [];
  const stops: number[] = [];
  for (let now = from; now <= to; now += 1000) {
    const a = s.tick(now, ctx(now));
    if (a?.start) starts.push({ at: now, id: a.start.id, ms: a.start.durationMs });
    if (a?.stop) stops.push(now);
  }
  return { starts, stops };
}

describe("liveEvents / resolveLive", () => {
  it("by default: the printer, a board game, the TV, reading, a mug, a phone, a cat and a dog", () => {
    expect(liveEvents().map((e) => e.id)).toEqual(["printer", "game", "tv", "lectura", "taza", "telefono", "cat", "dog"]);
    expect(resolveLive(undefined)).toBe(DEFAULT_LIVE);
  });

  it("the example home's example declares its three games and three pets, in the old menu order", () => {
    const live = resolveLive(EXAMPLE_HOME.live);
    expect(liveEvents(live).map((e) => e.id)).toEqual(["printer", "tablero", "cartas", "rol", "tv", "lectura", "taza", "telefono", "gato", "perro", "cachorro"]);
    expect(liveEvents(live).map(liveIcon)).toEqual([
      "mdi:printer-3d-nozzle", "mdi:dice-multiple", "mdi:skull-outline", "mdi:sword-cross", "mdi:television-play",
      "mdi:book-open-page-variant", "mdi:coffee", "mdi:cellphone-message", "mdi:cat", "mdi:dog", "mdi:dog-side",
    ]);
  });

  it("an omitted list keeps its default, an empty one has none", () => {
    expect(resolveLive({ pets: [] })).toEqual({ games: DEFAULT_LIVE.games, pets: [] });
    expect(resolveLive({ games: [{ id: "ajedrez", model: "book" }] }).games).toEqual([{ id: "ajedrez", kind: "game", model: "book" }]);
  });

  it.each([
    ["x", /mapping/],
    [{ games: {} }, /list/],
    [{ birds: [] }, /unknown/],
    [{ games: [{ id: "Tablero", model: "hex" }] }, /lowercase/],
    [{ games: [{ id: "tv", model: "hex" }] }, /already used/],
    [{ games: [{ id: "a", model: "hex" }], pets: [{ id: "a", model: "cat" }] }, /already used/],
    [{ pets: [{ id: "rex", model: "dino" }] }, /cat, dog, puppy/],
    [{ pets: [{ id: "rex", model: "dog", name: "" }] }, /name/],
    [{ pets: [{ id: "rex", model: "dog", icon: "dog" }] }, /icon/],
  ])("rejects %j", (cfg, msg) => {
    expect(() => resolveLive(cfg)).toThrow(msg);
  });
});

describe("LiveScheduler", () => {
  it("one event every 3–7 min, lasting 60–180 s, one at a time with at least 30 s between", () => {
    const s = new LiveScheduler(seeded(42), 0);
    const { starts, stops } = run(s, 0, 120 * MIN);
    expect(starts.length).toBeGreaterThan(12);
    expect(starts[0].at).toBeGreaterThanOrEqual(3 * MIN);
    expect(starts[0].at).toBeLessThanOrEqual(7 * MIN);
    for (const st of starts) {
      expect(st.ms).toBeGreaterThanOrEqual(60_000);
      expect(st.ms).toBeLessThanOrEqual(180_000);
    }
    for (let i = 1; i < starts.length; i++) {
      const gap = starts[i].at - (starts[i - 1].at + starts[i - 1].ms);
      expect(gap).toBeGreaterThanOrEqual(30_000);
    }
    expect(stops.length).toBeGreaterThanOrEqual(starts.length - 1);
  });
  it("is deterministic for a given seed", () => {
    const a = run(new LiveScheduler(seeded(7), 0), 0, 60 * MIN).starts;
    const b = run(new LiveScheduler(seeded(7), 0), 0, 60 * MIN).starts;
    expect(a).toEqual(b);
    expect(new Set(a.map((x) => x.id)).size).toBeGreaterThan(3);
  });
  it("never starts while simulating, while a Halloween mode/roulette/show runs, or <60 s after a user mode change", () => {
    for (const blocked of [{ simulating: true }, { busy: true }, { sinceUserMs: 30_000 }] as Partial<LiveContext>[]) {
      const s = new LiveScheduler(seeded(1), 0);
      expect(run(s, 0, 30 * MIN, () => ({ ...free, ...blocked })).starts).toEqual([]);
    }
  });
  it("is paused with power saving or a hidden tab (and starts later once resumed)", () => {
    const s = new LiveScheduler(seeded(3), 0);
    expect(run(s, 0, 20 * MIN, () => ({ ...free, hidden: true })).starts).toEqual([]);
    expect(run(s, 20 * MIN, 30 * MIN, () => ({ ...free, powerSaving: true })).starts).toEqual([]);
    expect(run(s, 30 * MIN, 40 * MIN).starts.length).toBeGreaterThan(0);
  });
  it("power saving stops a running event; a user interaction stops it too", () => {
    const s = new LiveScheduler(seeded(5), 0);
    const first = run(s, 0, 8 * MIN).starts[0];
    expect(first).toBeDefined();
    const s2 = new LiveScheduler(seeded(5), 0);
    run(s2, 0, first.at);
    expect(s2.current).toBeDefined();
    expect(s2.interrupt(first.at + 5000)).toBe(true);
    expect(s2.current).toBeUndefined();
    const s3 = new LiveScheduler(seeded(5), 0);
    run(s3, 0, first.at);
    expect(s3.tick(first.at + 1000, { ...free, powerSaving: true })?.stop).toBeDefined();
  });
  it("skips the printer while the user is printing, and the TV event while the TV is on", () => {
    const s = new LiveScheduler(seeded(11), 0);
    const ids = run(s, 0, 300 * MIN, () => ({ ...free, printing: true, tvOn: true })).starts.map((x) => x.id);
    expect(ids).not.toContain("printer");
    expect(ids).not.toContain("tv");
  });
});

describe("LiveScheduler.launch (Lanzar evento)", () => {
  it("starts the chosen event now with the normal 60–180 s duration, even with the countdown far away", () => {
    const s = new LiveScheduler(seeded(2), 0);
    const a = s.launch("cat", 1000, free)!;
    expect(a.stop).toBeUndefined();
    expect(a.start!.id).toBe("cat");
    expect(a.start!.durationMs).toBeGreaterThanOrEqual(60_000);
    expect(a.start!.durationMs).toBeLessThanOrEqual(180_000);
    expect(s.current).toMatchObject({ id: "cat", manual: true });
  });
  it("replaces a running event (stop first)", () => {
    const s = new LiveScheduler(seeded(2), 0);
    s.launch("taza", 0, free);
    const a = s.launch("dog", 5000, free)!;
    expect(a).toMatchObject({ stop: "taza", start: { id: "dog" } });
  });
  it("ends on its own time and the random schedule picks up afterwards (3–7 min later)", () => {
    const s = new LiveScheduler(seeded(4), 0);
    const ms = s.launch("dog", 0, free)!.start!.durationMs;
    const { starts, stops } = run(s, 1000, ms + 8 * MIN);
    expect(stops[0]).toBe(Math.ceil(ms / 1000) * 1000);
    expect(starts[0].at - stops[0]).toBeGreaterThanOrEqual(3 * MIN);
    expect(starts[0].at - stops[0]).toBeLessThanOrEqual(7 * MIN + 1000);
  });
  it("is not cancelled by a user interaction (only the random events are)", () => {
    const s = new LiveScheduler(seeded(2), 0);
    s.launch("cat", 0, free);
    expect(s.interrupt(10)).toBe(false);
    expect(s.current?.id).toBe("cat");
  });
  it("end() stops it on request and resets the countdown", () => {
    const s = new LiveScheduler(seeded(2), 0);
    s.launch("cat", 0, free);
    expect(s.end(2000)).toBe("cat");
    expect(s.current).toBeUndefined();
    expect(run(s, 3000, 2000 + 3 * MIN - 1000).starts).toEqual([]);
    expect(s.end(1)).toBeNull();
  });
  it("is blocked where the event could not run: printer while printing, TV while on, simulation, power saving, unknown ids", () => {
    const s = new LiveScheduler(seeded(2), 0);
    expect(s.blocked("printer", { ...free, printing: true })).toBe(true);
    expect(s.blocked("tv", { ...free, tvOn: true })).toBe(true);
    expect(s.blocked("cat", { ...free, simulating: true })).toBe(true);
    expect(s.blocked("cat", { ...free, powerSaving: true })).toBe(true);
    expect(s.blocked("nope", free)).toBe(true);
    expect(s.blocked("cat", { ...free, busy: true, sinceUserMs: 0 })).toBe(false);
    expect(liveBlocked("tv", { ...free, tvOn: true })).toBe(true);
    expect(liveBlocked("tv", free)).toBe(false);
    expect(s.launch("printer", 0, { ...free, printing: true })).toBeNull();
    expect(s.current).toBeUndefined();
  });
  it("with Modo vivo off (auto false) nothing random starts, and the countdown waits", () => {
    const s = new LiveScheduler(seeded(6), 0);
    expect(run(s, 0, 30 * MIN, () => ({ ...free, auto: false })).starts).toEqual([]);
    const later = run(s, 30 * MIN, 40 * MIN).starts;
    expect(later.length).toBeGreaterThan(0);
    expect(later[0].at).toBeGreaterThanOrEqual(33 * MIN);
  });
});

describe("resolveLiveScenes", () => {
  it("maps Modo vivo events to real HA scenes (none when omitted)", () => {
    expect(resolveLiveScenes(undefined)).toEqual({});
    expect(resolveLiveScenes({ tablero: "scene.modo_juego_mesa", tv: "scene.modo_ver_tv" }, ["tablero", "tv"])).toEqual({ tablero: "scene.modo_juego_mesa", tv: "scene.modo_ver_tv" });
    // without `live:` (configs written when the games and pets were built in) an unknown id is dropped
    expect(resolveLiveScenes({ tablero: "scene.modo_juego_mesa", tv: "scene.modo_ver_tv" }, undefined, true)).toEqual({ tv: "scene.modo_ver_tv" });
    expect(() => resolveLiveScenes({ tablero: "scene.modo_juego_mesa" })).toThrow(/unknown Modo vivo event/);
  });
  it("rejects unknown events and non-scene values", () => {
    expect(() => resolveLiveScenes({ ajedrez: "scene.x" })).toThrow(/unknown Modo vivo event/);
    expect(() => resolveLiveScenes({ cat: "light.x" })).toThrow(/scene/);
    expect(() => resolveLiveScenes("scene.x")).toThrow(/mapping/);
  });
});

describe("petPose along the example home's pet path (walk in, sit on the rug, walk out by the north passage)", () => {
  const D = 90_000;
  const footprints = FURNITURE.filter((f) => !["alfombra", "cuadros", "repisa", "TV", "aire acondicionado", "rejilla AC", "florero", "tallos", "flores", "barra de sonido", "bidón", "cojines"].includes(f.name) && f.boxes.some((b) => b[4] < 0.3)).flatMap((f) =>
    f.boxes.filter((b) => b[4] < 0.3).map((b) => ({ name: f.name, b })),
  );
  it("starts and ends in the north passage and sits a while on the rug", () => {
    const a = petPose(0, D, PETS);
    const z = petPose(D, D, PETS);
    for (const p of [a, z]) {
      expect(p.y).toBeLessThan(0.05);
      expect(p.x > 0.5 && p.x < 1.4).toBe(true);
    }
    const mid = petPose(D / 2, D, PETS);
    expect(mid.state).toBe("sit");
    expect(mid.x > 1.9 && mid.x < 3.9 && mid.y > 1.0 && mid.y < 2.5).toBe(true);
  });
  it("walks (gait phase advances) on the way in and out, inside the room, around the furniture", () => {
    let walking = 0;
    for (let t = 0; t <= D; t += 250) {
      const p = petPose(t, D, PETS);
      if (p.state === "walk") walking++;
      expect(p.x).toBeGreaterThan(0.3);
      expect(p.x).toBeLessThan(ROOM.length - 0.3);
      expect(p.y).toBeGreaterThan(-0.4);
      expect(p.y).toBeLessThan(ROOM.depth - 0.3);
      for (const { name, b } of footprints) {
        const inside = p.x > b[0] - 0.08 && p.x < b[1] + 0.08 && p.y > b[2] - 0.08 && p.y < b[3] + 0.08;
        expect(inside, `${name} at t=${t} (${p.x.toFixed(2)}, ${p.y.toFixed(2)})`).toBe(false);
      }
    }
    expect(walking).toBeGreaterThan(40);
    expect(petPose(1000, D, PETS).gait).not.toBe(petPose(1500, D, PETS).gait);
  });
});
