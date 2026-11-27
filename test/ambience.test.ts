import { describe, expect, it } from "vitest";
import * as ambience from "../src/ambience";
import { AMBIENCE_KEYS, AMBIENCE_ICONS, AMBIENCE_STORAGE_KEY, NO_AMBIENCE, flicker, loadAmbience, needsAnimation, resolveAmbience, saveAmbience } from "../src/ambience";
import { resolveConfig } from "../src/layout";

const memStorage = (init: Record<string, string> = {}) => {
  const m = new Map(Object.entries(init));
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), m };
};
const broken = {
  getItem: () => {
    throw new Error("SecurityError");
  },
  setItem: () => {
    throw new Error("QuotaExceeded");
  },
};

describe("resolveAmbience", () => {
  it("defaults to everything off", () => {
    expect(resolveAmbience(undefined)).toEqual({ vignette: false, pumpkin: false, window_rain: false });
    expect(NO_AMBIENCE).toEqual(resolveAmbience(undefined));
  });
  it("accepts a partial map of booleans", () => {
    expect(resolveAmbience({ vignette: true, window_rain: true })).toEqual({ ...NO_AMBIENCE, vignette: true, window_rain: true });
  });
  it("silently ignores the removed options (city, rain, sky) from older configs", () => {
    expect(resolveAmbience({ city: true, rain: "x", sky: 1, pumpkin: true })).toEqual({ ...NO_AMBIENCE, pumpkin: true });
    expect(AMBIENCE_KEYS).toEqual(["vignette", "pumpkin", "window_rain"]);
    expect(AMBIENCE_ICONS.vignette).toBe("mdi:image-filter-vintage");
    // the wall light and the view presets are always on now: old `walls` / `views` values are ignored too
    expect(resolveAmbience({ walls: false, views: false, pumpkin: true })).toEqual({ ...NO_AMBIENCE, pumpkin: true });
  });
  it("rejects anything else with a clear message", () => {
    expect(() => resolveAmbience(true)).toThrow(/ambience/);
    expect(() => resolveAmbience([])).toThrow(/ambience/);
    expect(() => resolveAmbience({ fog: true })).toThrow(/fog/);
    expect(() => resolveAmbience({ pumpkin: "yes" })).toThrow(/pumpkin/);
  });
  it("is part of the card config", () => {
    expect(resolveConfig({ type: "x" }).ambience).toEqual(NO_AMBIENCE);
    expect(resolveConfig({ type: "x", ambience: { pumpkin: true } }).ambience.pumpkin).toBe(true);
    expect(() => resolveConfig({ type: "x", ambience: { pumpkin: 1 } as never })).toThrow(/pumpkin/);
  });
});

describe("loadAmbience / saveAmbience", () => {
  const defaults = { ...NO_AMBIENCE, vignette: true };
  it("uses the YAML defaults when nothing is stored", () => {
    expect(loadAmbience(defaults, memStorage())).toEqual(defaults);
    expect(loadAmbience(defaults, null)).toEqual(defaults);
  });
  it("per-browser choices override the defaults; junk is ignored", () => {
    const s = memStorage({ [AMBIENCE_STORAGE_KEY]: JSON.stringify({ vignette: false, window_rain: true, views: false, walls: false, city: true, rain: true, fog: true, pumpkin: "x" }) });
    expect(loadAmbience(defaults, s)).toEqual({ ...NO_AMBIENCE, window_rain: true });
    expect("views" in loadAmbience(defaults, s)).toBe(false);
    expect("walls" in loadAmbience(defaults, s)).toBe(false);
    expect(loadAmbience(defaults, memStorage({ [AMBIENCE_STORAGE_KEY]: "{not json" }))).toEqual(defaults);
  });
  it("round-trips and never throws when storage is unavailable", () => {
    const s = memStorage();
    saveAmbience({ ...defaults, pumpkin: true }, s);
    expect(loadAmbience(NO_AMBIENCE, s).pumpkin).toBe(true);
    expect(() => saveAmbience(defaults, broken)).not.toThrow();
    expect(loadAmbience(defaults, broken)).toEqual(defaults);
  });
});

describe("needsAnimation", () => {
  it("only the pumpkin flicker and the rain on the window keep the render loop running", () => {
    expect(needsAnimation({ ...NO_AMBIENCE, window_rain: true }, false)).toBe(true);
    expect(needsAnimation({ ...NO_AMBIENCE, window_rain: true }, true)).toBe(false);
    expect(needsAnimation(NO_AMBIENCE, false)).toBe(false);
    expect(needsAnimation({ ...NO_AMBIENCE, vignette: true }, false)).toBe(false);
    expect(needsAnimation({ ...NO_AMBIENCE, pumpkin: true }, false)).toBe(true);
  });
  it("never animates with prefers-reduced-motion", () => {
    expect(needsAnimation({ ...NO_AMBIENCE, pumpkin: true }, true)).toBe(false);
  });
});

describe("removed effects", () => {
  it("no longer ship the city/rain generators", () => {
    for (const k of ["cityLayout", "rainInit", "rainStep", "seeded"]) expect(k in ambience).toBe(false);
  });
});

describe("flicker", () => {
  it("stays in a candle-like 0.55..1 range and actually varies", () => {
    const v = Array.from({ length: 200 }, (_, i) => flicker(i * 0.05));
    expect(Math.min(...v)).toBeGreaterThanOrEqual(0.55);
    expect(Math.max(...v)).toBeLessThanOrEqual(1);
    expect(Math.max(...v) - Math.min(...v)).toBeGreaterThan(0.15);
  });
});
