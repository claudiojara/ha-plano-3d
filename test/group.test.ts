import { describe, expect, it } from "vitest";
import { groupBrightness, groupCalls, groupCapabilities, toggleMember } from "../src/group";
import type { HassEntity } from "../src/types";

const e = (entity_id: string, state: string, attributes: Record<string, unknown> = {}): HassEntity => ({ entity_id, state, attributes, last_changed: "", last_updated: "" });
const S = Object.fromEntries(
  [
    e("light.hue", "on", { supported_color_modes: ["color_temp", "xy"], min_color_temp_kelvin: 2000, max_color_temp_kelvin: 6500, brightness: 255 }),
    e("light.wiz", "on", { supported_color_modes: ["color_temp", "rgbw"], min_color_temp_kelvin: 2200, max_color_temp_kelvin: 6500, brightness: 51 }),
    e("light.ct", "off", { supported_color_modes: ["color_temp"], min_color_temp_kelvin: 2700, max_color_temp_kelvin: 5000 }),
    e("light.plug", "on", { supported_color_modes: ["onoff"] }),
    e("light.gone", "unavailable", { supported_color_modes: ["xy"] }),
  ].map((x) => [x.entity_id, x]),
);

describe("groupCapabilities", () => {
  it("counts the online lamps that have each control; the colour temperature range is the common one", () => {
    expect(groupCapabilities(S, ["light.hue", "light.wiz", "light.ct", "light.plug", "light.gone"])).toEqual({
      total: 5,
      online: 4,
      brightness: 3,
      color: 2,
      colorTemp: { min: 2700, max: 5000, count: 3 },
    });
  });
  it("ranges that share nothing: all of them (each lamp clamps the value to its own)", () => {
    const s = { a: e("a", "on", { supported_color_modes: ["color_temp"], min_color_temp_kelvin: 2000, max_color_temp_kelvin: 3000 }), b: e("b", "on", { supported_color_modes: ["color_temp"], min_color_temp_kelvin: 4000, max_color_temp_kelvin: 6000 }) };
    expect(groupCapabilities(s, ["a", "b"]).colorTemp).toEqual({ min: 2000, max: 6000, count: 2 });
  });
  it("lamps without colour temperature: none", () => {
    expect(groupCapabilities(S, ["light.plug"]).colorTemp).toBeNull();
  });
});

describe("groupBrightness and toggleMember", () => {
  it("the mean of the lit lamps' brightness", () => {
    expect(groupBrightness(S, ["light.hue", "light.wiz", "light.ct"])).toBe(60);
    expect(groupBrightness(S, ["light.ct"])).toBe(0);
  });
  it("adds or removes, in picking order", () => {
    expect(toggleMember(["a", "b"], "c")).toEqual(["a", "b", "c"]);
    expect(toggleMember(["a", "b", "c"], "b")).toEqual(["a", "c"]);
  });
});

describe("groupCalls", () => {
  const all = ["light.hue", "light.wiz", "light.ct", "light.plug", "light.gone"];
  it("on/off for every online lamp", () => {
    expect(groupCalls(S, all, { on: false }).map((c) => c.data.entity_id)).toEqual(["light.hue", "light.wiz", "light.ct", "light.plug"]);
  });
  it("brightness, colour and temperature only to the lamps that have them", () => {
    expect(groupCalls(S, all, { brightness: 40 }).map((c) => c.data.entity_id)).toEqual(["light.hue", "light.wiz", "light.ct"]);
    expect(groupCalls(S, all, { hue: 120, sat: 100 }).map((c) => c.data.entity_id)).toEqual(["light.hue", "light.wiz"]);
    const ct = groupCalls(S, all, { kelvin: 2400 });
    expect(ct.map((c) => [c.data.entity_id, c.data.color_temp_kelvin])).toEqual([
      ["light.hue", 2400],
      ["light.wiz", 2400],
      ["light.ct", 2700],
    ]);
  });
});
