import { describe, expect, it } from "vitest";
import { addressableChanged, companionEntities, liveUrl, parseJsonLive, parseLiveFrame, resample, wledParams, wledSwatch, WLED_FALLBACK_LEDS } from "../src/wled";
import { displayColor } from "../src/color";
import type { HassEntity } from "../src/types";

const bytes = (...b: number[]) => new Uint8Array(b).buffer;

describe("parseLiveFrame (WLED ws live view)", () => {
  it("parses a v1 frame: 'L', 1, then RGB triplets", () => {
    const f = parseLiveFrame(bytes(0x4c, 1, 255, 0, 0, 0, 255, 0, 1, 2, 3));
    expect(f).not.toBeNull();
    expect(f!.count).toBe(3);
    expect(Array.from(f!.rgb)).toEqual([255, 0, 0, 0, 255, 0, 1, 2, 3]);
    expect(f!.width).toBeUndefined();
  });
  it("parses a v2 (2D) frame with width/height bytes", () => {
    const f = parseLiveFrame(bytes(0x4c, 2, 2, 1, 9, 8, 7, 6, 5, 4));
    expect(f).toMatchObject({ count: 2, width: 2, height: 1 });
    expect(Array.from(f!.rgb)).toEqual([9, 8, 7, 6, 5, 4]);
  });
  it("matches the real TV backlight frame size (434 bytes = 2 + 144 * 3)", () => {
    const buf = new Uint8Array(434);
    buf[0] = 0x4c;
    buf[1] = 1;
    expect(parseLiveFrame(buf.buffer)!.count).toBe(144);
  });
  it("rejects frames that are not live view and drops a trailing partial pixel", () => {
    expect(parseLiveFrame(bytes(0x41, 1, 1, 2, 3))).toBeNull();
    expect(parseLiveFrame(bytes(0x4c))).toBeNull();
    expect(parseLiveFrame(bytes(0x4c, 1, 1, 2, 3, 4))!.count).toBe(1);
  });
});

describe("parseJsonLive (GET /json/live)", () => {
  it("parses hex strings", () => {
    const f = parseJsonLive({ leds: ["FF0000", "00ff80"], n: 1 });
    expect(Array.from(f!.rgb)).toEqual([255, 0, 0, 0, 255, 128]);
  });
  it("returns null for errors", () => {
    expect(parseJsonLive({ error: 4 })).toBeNull();
  });
});

describe("resample", () => {
  it("averages when downsampling and repeats when upsampling, output 0..1", () => {
    const src = new Uint8Array([255, 0, 0, 255, 0, 0, 0, 0, 255, 0, 0, 255]);
    const down = resample(src, 4, 2);
    expect(Array.from(down)).toEqual([1, 0, 0, 0, 0, 1]);
    const up = resample(new Uint8Array([255, 255, 255, 0, 0, 0]), 2, 4);
    expect(Array.from(up)).toEqual([1, 1, 1, 1, 1, 1, 0, 0, 0, 0, 0, 0]);
  });
});

describe("liveUrl", () => {
  it("uses ws:// to the WLED on http pages", () => {
    expect(liveUrl({ host: "10.0.0.110", secureHost: undefined }, "http:")).toBe("ws://10.0.0.110/ws");
    expect(liveUrl({ host: undefined, secureHost: "w.example.org" }, "http:")).toBeUndefined();
  });
  it("on https pages only goes through the TLS proxy (browsers block ws://)", () => {
    expect(liveUrl({ host: "10.0.0.110", secureHost: undefined }, "https:")).toBeUndefined();
    expect(liveUrl({ host: "10.0.0.110", secureHost: "wled-tv.example.org" }, "https:")).toBe("wss://wled-tv.example.org/ws");
  });
});

const st = (entity_id: string, state: string, attributes: Record<string, unknown> = {}): HassEntity => ({ entity_id, state, attributes, last_changed: "", last_updated: "" });

describe("companion entities and params", () => {
  const states = Object.fromEntries(
    [
      st("light.tv_backlight", "on", { effect: "Meteor", rgb_color: [255, 200, 100], brightness: 200 }),
      st("number.tv_backlight_speed", "45"),
      st("number.tv_backlight_intensity", "199"),
      st("select.tv_backlight_color_palette", "Magenta"),
      st("sensor.tv_backlight_led_count", "144"),
      st("sensor.tv_backlight_ip", "10.0.0.110"),
    ].map((e) => [e.entity_id, e]),
  );
  it("derives the WLED companion entity ids from the light's object id", () => {
    expect(companionEntities("light.tv_backlight")).toEqual({
      speed: "number.tv_backlight_speed",
      intensity: "number.tv_backlight_intensity",
      palette: "select.tv_backlight_color_palette",
      leds: "sensor.tv_backlight_led_count",
      ip: "sensor.tv_backlight_ip",
    });
  });
  it("reads speed, intensity, palette, LED count and host from HA, config overriding", () => {
    expect(wledParams("light.tv_backlight", states, {})).toEqual({ speed: 45, intensity: 199, palette: "Magenta", leds: 144, host: "10.0.0.110", secureHost: undefined });
    expect(wledParams("light.tv_backlight", states, { leds: 60, wled_host: "10.0.0.5", wled_secure_host: "w.example.org" })).toMatchObject({ leds: 60, host: "10.0.0.5", secureHost: "w.example.org" });
  });
  it("falls back to WLED defaults when companions are missing", () => {
    expect(wledParams("light.other", {}, { leds: 30 })).toEqual({ speed: 128, intensity: 128, palette: "Default", leds: 30, host: undefined, secureHost: undefined });
  });
  it("draws a WLED light (palette select present) as a strip even without the LED count sensor", () => {
    const pal = { "select.tv_backlight_color_palette": { entity_id: "select.tv_backlight_color_palette", state: "Orangery", attributes: {} } as HassEntity };
    expect(wledParams("light.tv_backlight", pal, {}).leds).toBe(WLED_FALLBACK_LEDS);
    expect(wledParams("light.other", {}, {}).leds).toBe(0);
  });
});

describe("wledSwatch (marker / panel color of a WLED light)", () => {
  const ent = (id: string, state: string, attributes: Record<string, unknown> = {}) => ({ entity_id: id, state, attributes }) as HassEntity;
  const light = (effect: string | null) => ent("light.tv_backlight", "on", { color_mode: "rgb", rgb_color: [255, 106, 0], brightness: 191, effect });
  const withPalette = (l: HassEntity, palette: string) => ({ "light.tv_backlight": l, "select.tv_backlight_color_palette": ent("select.tv_backlight_color_palette", palette) });

  it("shows the palette average while an effect runs on a known palette", () => {
    const l = light("Running");
    const d = wledSwatch("light.tv_backlight", withPalette(l, "Ocean"), displayColor(l));
    expect(d.rgb[2]).toBeGreaterThan(d.rgb[0]);
    expect(d.level).toBeCloseTo(191 / 255, 5);
    expect(d.lit).toBe(true);
  });
  it("keeps the light's own color for Solid, Default/unknown palettes, off lights and non-WLED lights", () => {
    const cases: [HassEntity, Record<string, HassEntity>][] = [
      [light("Solid"), withPalette(light("Solid"), "Ocean")],
      [light(null), withPalette(light(null), "Ocean")],
      [light("Running"), withPalette(light("Running"), "Default")],
      [light("Running"), withPalette(light("Running"), "Nope")],
      [light("Running"), { "light.tv_backlight": light("Running") }],
      [ent("light.tv_backlight", "off"), withPalette(ent("light.tv_backlight", "off"), "Ocean")],
      // effects whose simulation ignores the palette show the light's color
      [light("Blink"), withPalette(light("Blink"), "Ocean")],
      [light("Breathe"), withPalette(light("Breathe"), "Ocean")],
      // palettes from the light's colors: HA only knows color 1, so the swatch is rgb_color
      [light("Running"), withPalette(light("Running"), "* Colors 1&2")],
      [light("Running"), withPalette(light("Running"), "* Color Gradient")],
    ];
    for (const [l, states] of cases) expect(wledSwatch("light.tv_backlight", states, displayColor(l))).toEqual(displayColor(l));
  });
});

describe("addressableChanged (panel re-render of a WLED light)", () => {
  const params = { speed: 60, intensity: 90, palette: "Orangery", leds: 144, host: "10.0.0.110", secureHost: undefined };
  const prev = { effect: "Running", on: true, params };
  it("is false when nothing the panel shows changed (speed alone is drawn by the fx loop)", () => {
    expect(addressableChanged(prev, { ...prev, params: { ...params, speed: 120 } })).toBe(false);
  });
  it("is true when the effect, on/off, host or palette changes", () => {
    expect(addressableChanged(prev, { ...prev, effect: "Solid" })).toBe(true);
    expect(addressableChanged(prev, { ...prev, on: false })).toBe(true);
    expect(addressableChanged(prev, { ...prev, params: { ...params, host: undefined } })).toBe(true);
    expect(addressableChanged(prev, { ...prev, params: { ...params, secureHost: "w.example.org" } })).toBe(true);
    expect(addressableChanged(prev, { ...prev, params: { ...params, palette: "Ocean" } })).toBe(true);
  });
});
