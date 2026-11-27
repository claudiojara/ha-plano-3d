import { describe, expect, it } from "vitest";
import { brightnessCall, colorCall, colorTempCall, effectCall, toggleCall } from "../src/payload";
import type { HassEntity } from "../src/types";

const ent = (modes: string[], extra: Record<string, unknown> = {}, state = "on"): HassEntity => ({
  entity_id: "light.lamp",
  state,
  attributes: { supported_color_modes: modes, ...extra },
  last_changed: "",
  last_updated: "",
});

describe("toggleCall", () => {
  it("turns off an on light", () => {
    expect(toggleCall(ent(["rgb"]), false)).toEqual({ domain: "light", service: "turn_off", data: { entity_id: "light.lamp" } });
  });
  it("turns on an off light", () => {
    expect(toggleCall(ent(["rgb"], {}, "off"), true)).toEqual({ domain: "light", service: "turn_on", data: { entity_id: "light.lamp" } });
  });
});

describe("brightnessCall", () => {
  it("sends brightness_pct rounded and clamped to 1..100", () => {
    expect(brightnessCall("light.lamp", 42.6).data).toEqual({ entity_id: "light.lamp", brightness_pct: 43 });
    expect(brightnessCall("light.lamp", 150).data.brightness_pct).toBe(100);
  });
  it("0 % turns the light off", () => {
    expect(brightnessCall("light.lamp", 0)).toEqual({ domain: "light", service: "turn_off", data: { entity_id: "light.lamp" } });
  });
});

describe("colorCall", () => {
  it("hs-capable light gets hs_color", () => {
    expect(colorCall(ent(["color_temp", "hs", "rgb"]), 200, 80)).toEqual({
      domain: "light",
      service: "turn_on",
      data: { entity_id: "light.lamp", hs_color: [200, 80] },
    });
  });
  it("xy light (Hue) also gets hs_color, which HA converts", () => {
    expect(colorCall(ent(["color_temp", "xy"]), 10, 100).data).toEqual({ entity_id: "light.lamp", hs_color: [10, 100] });
  });
  it("rgb-only light (WLED) gets rgb_color", () => {
    expect(colorCall(ent(["rgb"]), 280, 100).data).toEqual({ entity_id: "light.lamp", rgb_color: [170, 0, 255] });
  });
  it("rgbw light (WiZ) gets rgb_color", () => {
    expect(colorCall(ent(["color_temp", "rgbw"]), 0, 100).data).toEqual({ entity_id: "light.lamp", rgb_color: [255, 0, 0] });
  });
  it("rounds and clamps hue/saturation", () => {
    expect(colorCall(ent(["hs"]), 370.4, 120).data).toEqual({ entity_id: "light.lamp", hs_color: [10, 100] });
  });
  it("throws for a light without color modes", () => {
    expect(() => colorCall(ent(["color_temp"]), 0, 100)).toThrow();
  });
});

describe("colorTempCall", () => {
  it("sends color_temp_kelvin clamped to the entity range", () => {
    const e = ent(["color_temp", "xy"], { min_color_temp_kelvin: 2000, max_color_temp_kelvin: 6535 });
    expect(colorTempCall(e, 2700.4).data).toEqual({ entity_id: "light.lamp", color_temp_kelvin: 2700 });
    expect(colorTempCall(e, 1000).data.color_temp_kelvin).toBe(2000);
    expect(colorTempCall(e, 9000).data.color_temp_kelvin).toBe(6535);
  });
});

describe("effectCall", () => {
  it("sends the effect name", () => {
    expect(effectCall("light.lamp", "candle")).toEqual({
      domain: "light",
      service: "turn_on",
      data: { entity_id: "light.lamp", effect: "candle" },
    });
  });
});
