import { describe, expect, it } from "vitest";
import { controlsFor } from "../src/capabilities";
import type { HassEntity } from "../src/types";

const ent = (attributes: Record<string, unknown>, state = "on"): HassEntity => ({
  entity_id: "light.x",
  state,
  attributes,
  last_changed: "",
  last_updated: "",
});

describe("controlsFor", () => {
  it("onoff-only light gets only the toggle", () => {
    const c = controlsFor(ent({ supported_color_modes: ["onoff"] }));
    expect(c).toMatchObject({ toggle: true, brightness: false, color: false, colorTemp: null, effects: null });
  });

  it("brightness-only light gets toggle + brightness", () => {
    const c = controlsFor(ent({ supported_color_modes: ["brightness"] }));
    expect(c.brightness).toBe(true);
    expect(c.color).toBe(false);
  });

  it("Hue sconce (color_temp + xy) gets brightness, color, color temp within its range and effects", () => {
    const c = controlsFor(
      ent({
        supported_color_modes: ["color_temp", "xy"],
        min_color_temp_kelvin: 2000,
        max_color_temp_kelvin: 6535,
        effect_list: ["off", "candle", "fire"],
      }),
    );
    expect(c.brightness).toBe(true);
    expect(c.color).toBe(true);
    expect(c.colorTemp).toEqual({ min: 2000, max: 6535 });
    expect(c.effects).toEqual(["off", "candle", "fire"]);
  });

  it("WLED rgb-only bar has color but no color temp", () => {
    const c = controlsFor(ent({ supported_color_modes: ["rgb"], effect_list: ["Solid"] }));
    expect(c.color).toBe(true);
    expect(c.colorTemp).toBeNull();
    expect(c.effects).toEqual(["Solid"]);
  });

  it.each(["rgb", "rgbw", "rgbww", "hs", "xy"])("%s counts as a color mode", (mode) => {
    expect(controlsFor(ent({ supported_color_modes: [mode] })).color).toBe(true);
  });

  it("color_temp without kelvin limits falls back to mireds, then to 2000-6500", () => {
    const mireds = controlsFor(ent({ supported_color_modes: ["color_temp"], min_mireds: 153, max_mireds: 500 }));
    expect(mireds.colorTemp).toEqual({ min: 2000, max: 6536 });
    const none = controlsFor(ent({ supported_color_modes: ["color_temp"] }));
    expect(none.colorTemp).toEqual({ min: 2000, max: 6500 });
  });

  it("empty effect_list means no effect dropdown", () => {
    expect(controlsFor(ent({ supported_color_modes: ["rgb"], effect_list: [] })).effects).toBeNull();
  });

  it("unavailable light keeps its capabilities but is flagged unavailable", () => {
    const c = controlsFor(ent({ supported_color_modes: ["color_temp", "hs", "rgb"] }, "unavailable"));
    expect(c.available).toBe(false);
    expect(c.color).toBe(true);
  });

  it("missing entity yields an unavailable toggle-only set", () => {
    const c = controlsFor(undefined);
    expect(c).toMatchObject({ available: false, toggle: true, brightness: false, color: false });
  });
});
