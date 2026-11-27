import { describe, expect, it, vi } from "vitest";
import { canPaint, DEFAULT_ROULETTE_COLORS, MIN_STEPS, resolveRoulette, restoreCalls, RouletteRun, snapshotLights, spinPlan, stepCall, type Timers } from "../src/roulette";
import { players } from "../src/starting-player";
import { applyLightCall, routeCall, Simulator, type SimCall } from "../src/simulation";
import type { HassEntity } from "../src/types";

const light = (entity_id: string, state: string, attributes: Record<string, unknown> = {}): HassEntity => ({ entity_id, state, attributes: { supported_color_modes: ["hs", "color_temp"], ...attributes }, last_changed: "", last_updated: "" });

/** Timers run by hand: advance(ms) fires what is due, in order. */
function fakeTimers() {
  let now = 0;
  const q: { at: number; fn: () => void; id: number }[] = [];
  let id = 0;
  const t: Timers & { advance(ms: number): void } = {
    set: (fn, ms) => {
      q.push({ at: now + ms, fn, id: ++id });
      return id;
    },
    clear: (h) => {
      const i = q.findIndex((e) => e.id === h);
      if (i >= 0) q.splice(i, 1);
    },
    advance(ms) {
      const end = now + ms;
      for (;;) {
        q.sort((a, b) => a.at - b.at || a.id - b.id);
        const e = q[0];
        if (!e || e.at > end) break;
        q.shift();
        now = e.at;
        e.fn();
      }
      now = end;
    },
  };
  return t;
}

describe("resolveRoulette", () => {
  it("auto when omitted, off with false, and validates lights, colours and view", () => {
    expect(resolveRoulette(undefined)).toMatchObject({ offered: "auto", config: { lights: [], colors: DEFAULT_ROULETTE_COLORS, view: { kind: "table" } } });
    expect(resolveRoulette(false)).toBeNull();
    expect(resolveRoulette(true)?.offered).toBe("always");
    expect(resolveRoulette({ lights: ["light.a"], colors: ["Red", "blue"], view: "sofa" })?.config).toEqual({ lights: ["light.a"], colors: ["red", "blue"], view: { kind: "view", id: "sofa" } });
    expect(resolveRoulette({ colors: "input_select.colores" })?.config.colors).toBe("input_select.colores");
    expect(resolveRoulette({ view: false })?.config.view).toEqual({ kind: "none" });
    expect(() => resolveRoulette({ colors: ["red"] })).toThrow(/colors/);
    expect(() => resolveRoulette({ colors: ["red", "chartreuse"] })).toThrow(/colors/);
    expect(() => resolveRoulette({ lights: ["switch.x"] })).toThrow(/lights/);
    expect(() => resolveRoulette({ speed: 2 })).toThrow(/unknown/);
  });

  it("paints only available colour lights", () => {
    expect(canPaint(light("light.a", "off"))).toBe(true);
    expect(canPaint(light("light.a", "unavailable"))).toBe(false);
    expect(canPaint(light("light.a", "on", { supported_color_modes: ["onoff"] }))).toBe(false);
    expect(canPaint(undefined)).toBe(false);
  });
});

describe("spinPlan", () => {
  it("cycles the players' colours, slowing down, and ends on the winner", () => {
    for (const n of [2, 3, 4, 7, 8])
      for (const r of [0, 0.3, 0.99]) {
        const s = spinPlan(n, () => r);
        expect(s.winner).toBe(Math.floor(r * n));
        expect(s.steps.length).toBeGreaterThanOrEqual(MIN_STEPS);
        expect(s.steps.at(-1)!.player).toBe(s.winner);
        s.steps.forEach((st, k) => expect(st.player).toBe(k % n));
        const gaps = s.steps.slice(1).map((st, k) => st.at - s.steps[k].at);
        expect(Math.min(...gaps)).toBeGreaterThanOrEqual(350); // real lights can follow
        for (let k = 1; k < gaps.length; k++) expect(gaps[k]).toBeGreaterThanOrEqual(gaps[k - 1]);
        expect(s.duration).toBeLessThan(15_000);
      }
  });

  it("with reduced motion only the result", () => {
    expect(spinPlan(4, () => 0.6, true)).toEqual({ steps: [{ at: 0, player: 2 }], winner: 2, duration: 0 });
  });

  it("one call per change, with every light", () => {
    expect(stepCall(["light.a", "light.b"], [255, 0, 0])).toEqual({ domain: "light", service: "turn_on", data: { entity_id: ["light.a", "light.b"], rgb_color: [255, 0, 0], brightness: 255, transition: 0 } });
  });
});

describe("snapshot and restore", () => {
  const states = {
    "light.a": light("light.a", "off"),
    "light.b": light("light.b", "on", { brightness: 120, color_mode: "color_temp", color_temp_kelvin: 2700, rgb_color: [255, 170, 90] }),
    "light.c": light("light.c", "on", { brightness: 200, color_mode: "hs", rgb_color: [0, 80, 255], effect: "Rainbow" }),
    "light.d": light("light.d", "unavailable"),
  };

  it("restores off lights, whites by kelvin, colours by rgb, and effects", () => {
    const snap = snapshotLights(states, ["light.a", "light.b", "light.c", "light.d", "light.zz"]);
    expect(snap).toEqual([
      { entity: "light.a", on: false },
      { entity: "light.b", on: true, brightness: 120, kelvin: 2700 },
      { entity: "light.c", on: true, brightness: 200, rgb: [0, 80, 255], effect: "Rainbow" },
    ]);
    expect(restoreCalls(snap)).toEqual([
      { domain: "light", service: "turn_off", data: { entity_id: ["light.a"] } },
      { domain: "light", service: "turn_on", data: { entity_id: "light.b", brightness: 120, color_temp_kelvin: 2700 } },
      { domain: "light", service: "turn_on", data: { entity_id: "light.c", brightness: 200, rgb_color: [0, 80, 255], effect: "Rainbow" } },
    ]);
  });

  it("restore after a simulated spin puts the simulated lights back exactly", () => {
    const sim = new Simulator({ ...states });
    const before = snapshotLights(sim.states, ["light.a", "light.b", "light.c"]);
    sim.call(stepCall(["light.a", "light.b", "light.c"], [0, 255, 0]));
    for (const c of restoreCalls(before)) sim.call(c);
    expect(snapshotLights(sim.states, ["light.a", "light.b", "light.c"])).toEqual(before);
    expect(applyLightCall(states["light.a"], "turn_off", {}).state).toBe("off");
  });
});

describe("RouletteRun", () => {
  const ps = players({}, 3, ["red", "blue", "green"]);

  it("plays every step through its sink and ends on the winner's colour", async () => {
    const t = fakeTimers();
    const calls: SimCall[] = [];
    const onDone = vi.fn();
    const spin = spinPlan(3, () => 0.5);
    const run = new RouletteRun(spin, ["light.a", "light.b"], ps, async (c) => void calls.push(c), t, { onDone });
    run.start();
    t.advance(spin.duration + 10);
    expect(calls).toHaveLength(spin.steps.length);
    expect(calls.at(-1)!.data.rgb_color).toEqual(ps[spin.winner].rgb);
    expect(onDone).toHaveBeenCalledWith(spin.winner);
    expect(run.running).toBe(false);
  });

  it("while simulating nothing reaches Home Assistant", () => {
    const t = fakeTimers();
    const hass = { states: {}, callService: vi.fn(async () => undefined) };
    const sim = new Simulator({ "light.a": light("light.a", "off"), "light.b": light("light.b", "off") });
    const spin = spinPlan(3, () => 0.1);
    new RouletteRun(spin, ["light.a", "light.b"], ps, (c) => routeCall(sim, hass, c), t).start();
    t.advance(spin.duration + 10);
    expect(hass.callService).not.toHaveBeenCalled();
    expect(sim.states["light.a"].attributes.rgb_color).toEqual(ps[spin.winner].rgb);
  });

  it("abort stops the calls at once", () => {
    const t = fakeTimers();
    const calls: SimCall[] = [];
    const spin = spinPlan(4, () => 0.9);
    const run = new RouletteRun(spin, ["light.a"], players({}, 4, DEFAULT_ROULETTE_COLORS), async (c) => void calls.push(c), t);
    run.start();
    t.advance(spin.steps[2].at);
    run.abort();
    t.advance(60_000);
    expect(calls).toHaveLength(3);
    expect(run.running).toBe(false);
  });
});
