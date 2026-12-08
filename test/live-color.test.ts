import { describe, expect, it } from "vitest";
import { LIVE_FADE_MS, liveColors, liveDisplay, liveSampleFor } from "../src/live-color";

const on = (lights: unknown, state = "on") => ({ entity_id: "sensor.live", state, attributes: { lights } as Record<string, unknown> });

describe("liveColors", () => {
  it("reads each light's color and level from the sensor's `lights` attribute", () => {
    const m = liveColors(on({ "light.a": { rgb: [255, 0, 0], level: 0.5 }, "light.b": { rgb: [0, 255, 0], level: 1 } }));
    expect(m?.get("light.a")).toEqual({ rgb: [255, 0, 0], level: 0.5 });
    expect(m?.get("light.b")).toEqual({ rgb: [0, 255, 0], level: 1 });
  });
  it("clamps out-of-range values and skips malformed entries", () => {
    const m = liveColors(on({ "light.a": { rgb: [300, -5, 12.6], level: 2 }, "light.b": { rgb: [1, 2], level: 0.3 }, "light.c": "red", "light.d": { rgb: [0, 0, 0] } }));
    expect(m?.get("light.a")).toEqual({ rgb: [255, 0, 13], level: 1 });
    expect(m?.has("light.b")).toBe(false);
    expect(m?.has("light.c")).toBe(false);
    expect(m?.has("light.d")).toBe(false);
  });
  it("is null while the sensor is off, unavailable, missing or has no lights (the card keeps its own drawing)", () => {
    expect(liveColors(on({ "light.a": { rgb: [255, 0, 0], level: 1 } }, "off"))).toBeNull();
    expect(liveColors(on({ "light.a": { rgb: [255, 0, 0], level: 1 } }, "unavailable"))).toBeNull();
    expect(liveColors(undefined)).toBeNull();
    expect(liveColors(on(undefined))).toBeNull();
    expect(liveColors(on({}))).toBeNull();
  });
});

describe("liveDisplay", () => {
  it("draws the light lit with the live color at the live level", () => {
    expect(liveDisplay({ rgb: [10, 200, 30], level: 0.4 })).toEqual({ lit: true, rgb: [10, 200, 30], level: 0.4 });
  });
  it("draws a black or zero-level sample as off (the lamp really is dark on that beat)", () => {
    expect(liveDisplay({ rgb: [0, 0, 0], level: 0 }).lit).toBe(false);
    expect(liveDisplay({ rgb: [255, 0, 0], level: 0 }).lit).toBe(false);
  });
  it("fades over about one update of the sensor (~4.5 a second), so the halos move smoothly between them", () => {
    expect(LIVE_FADE_MS).toBeGreaterThanOrEqual(200);
    expect(LIVE_FADE_MS).toBeLessThanOrEqual(300);
  });
});

describe("liveSampleFor", () => {
  const m = liveColors(on({ "light.a": { rgb: [255, 0, 0], level: 0.5 }, "light.remote_b": { rgb: [0, 0, 255], level: 1 }, "light.b": { rgb: [0, 255, 0], level: 1 } }));
  it("finds a light by its own entity id", () => {
    expect(liveSampleFor(m, "light.a")).toEqual({ rgb: [255, 0, 0], level: 0.5 });
    expect(liveSampleFor(m, "light.remote_a")).toBeNull();
  });
  it("with a prefix, finds a mirrored light light.<prefix><object> under the source house's light.<object>", () => {
    expect(liveSampleFor(m, "light.remote_a", "remote_")).toEqual({ rgb: [255, 0, 0], level: 0.5 });
  });
  it("an exact match still wins over the prefix", () => {
    expect(liveSampleFor(m, "light.remote_b", "remote_")).toEqual({ rgb: [0, 0, 255], level: 1 });
  });
  it("is null for a light without the prefix or without a sample, and without samples at all", () => {
    expect(liveSampleFor(m, "light.c", "remote_")).toBeNull();
    expect(liveSampleFor(m, "light.remote_c", "remote_")).toBeNull();
    expect(liveSampleFor(null, "light.remote_a", "remote_")).toBeNull();
  });
});
