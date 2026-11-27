import { describe, expect, it } from "vitest";
import { TIMERS_KEY, isOn, liveTimers, loadTimers, offCall, resolveTimerScript, saveTimers, timerCall, timerFits } from "../src/off-timer";
import { resolveConfig } from "../src/layout";
import { setTimerScript, timerFields } from "../src/editor-model";
import type { HassEntity } from "../src/types";

const e = (entity_id: string, state: string): HassEntity => ({ entity_id, state, attributes: {}, last_changed: "", last_updated: "" });
const memory = (init: Record<string, string> = {}) => {
  const m = new Map(Object.entries(init));
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), m };
};

describe("timer_script", () => {
  it("is a script entity, or nothing (no timer offered)", () => {
    expect(resolveTimerScript(undefined)).toBeNull();
    expect(resolveTimerScript(false)).toBeNull();
    expect(resolveTimerScript("")).toBeNull();
    expect(resolveTimerScript("script.plano_3d_temporizador")).toBe("script.plano_3d_temporizador");
    expect(() => resolveTimerScript("automation.x")).toThrow(/script/);
    expect(() => resolveTimerScript(15)).toThrow(/script/);
    expect(resolveConfig({ type: "x" }).timerScript).toBeNull();
    expect(resolveConfig({ type: "x", timer_script: "script.t" }).timerScript).toBe("script.t");
  });

  it("the editor writes it and removes it when cleared", () => {
    expect(timerFields({})).toEqual({});
    expect(timerFields({ timer_script: false })).toEqual({});
    expect(setTimerScript({ title: "a" }, { timer_script: "script.t" })).toEqual({ title: "a", timer_script: "script.t" });
    expect(setTimerScript({ title: "a", timer_script: "script.t" }, {})).toEqual({ title: "a" });
  });
});

describe("the script's contract", () => {
  it("starts with the entity and the minutes as variables, and cancels with minutes 0", () => {
    expect(timerCall("script.t", "light.sofa", 30)).toEqual({ domain: "script", service: "turn_on", data: { entity_id: "script.t", variables: { entity_id: "light.sofa", minutes: 30 } } });
    expect(timerCall("script.t", "media_player.tv", 0).data.variables).toEqual({ entity_id: "media_player.tv", minutes: 0 });
  });

  it("is offered for lights, the TV and on/off things only, while they are on", () => {
    expect(["light.a", "media_player.tv", "switch.p", "fan.f", "input_boolean.b"].every(timerFits)).toBe(true);
    expect(["cover.c", "climate.ac", "binary_sensor.door", "plano_3d.cover_south"].some(timerFits)).toBe(false);
    expect(isOn(e("light.a", "on"))).toBe(true);
    expect(isOn(e("light.a", "off"))).toBe(false);
    expect(isOn(e("media_player.tv", "playing"))).toBe(true);
    expect(isOn(e("media_player.tv", "standby"))).toBe(false);
    expect(isOn(undefined)).toBe(false);
  });

  it("the simulator's own timer turns the entity off", () => {
    expect(offCall("fan.f")).toEqual({ domain: "fan", service: "turn_off", data: { entity_id: "fan.f" } });
  });
});

describe("the timers this browser started", () => {
  const NOW = 1_000_000;

  it("drop the ones that ran out or whose entity is already off; unknown entities are kept", () => {
    const timers = { "light.a": NOW + 60_000, "light.b": NOW - 1, "light.c": NOW + 60_000, "switch.x": NOW + 5 };
    const states = { "light.a": e("light.a", "on"), "light.b": e("light.b", "on"), "light.c": e("light.c", "off") };
    expect(liveTimers(timers, states, NOW)).toEqual({ "light.a": NOW + 60_000, "switch.x": NOW + 5 });
    const same = { "light.a": NOW + 60_000 };
    expect(liveTimers(same, states, NOW)).toBe(same);
  });

  it("are remembered in this browser, skipping anything unreadable", () => {
    const s = memory();
    saveTimers({ "light.a": NOW + 10 }, s);
    expect(JSON.parse(s.m.get(TIMERS_KEY)!)).toEqual({ "light.a": NOW + 10 });
    expect(loadTimers(s, NOW)).toEqual({ "light.a": NOW + 10 });
    expect(loadTimers(s, NOW + 10)).toEqual({});
    expect(loadTimers(memory({ [TIMERS_KEY]: "{bad" }), NOW)).toEqual({});
    expect(loadTimers(memory({ [TIMERS_KEY]: JSON.stringify({ "cover.c": NOW + 9, "light.a": "soon" }) }), NOW)).toEqual({});
    expect(loadTimers(null, NOW)).toEqual({});
    expect(() => saveTimers({}, { getItem: () => null, setItem: () => { throw new Error("quota"); } })).not.toThrow();
  });
});
