import { describe, expect, it } from "vitest";
import { DAY_NIGHT_KEY, fillFor, isNight, loadDayNight, nextDayNight, resolveDayNight, saveDayNight } from "../src/daylight";
import { resolveConfig } from "../src/layout";

const memStorage = (init: Record<string, string> = {}) => {
  const m = new Map(Object.entries(init));
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), m };
};

describe("isNight", () => {
  it("auto follows the sun: below the horizon (or unknown) is night", () => {
    expect(isNight("auto", "above_horizon")).toBe(false);
    expect(isNight("auto", "below_horizon")).toBe(true);
    expect(isNight("auto", undefined)).toBe(true);
    expect(isNight("auto", "unavailable")).toBe(true);
  });
  it("day and night are fixed whatever the sun says", () => {
    expect(isNight("day", "below_horizon")).toBe(false);
    expect(isNight("night", "above_horizon")).toBe(true);
  });
});

describe("fillFor", () => {
  it("day is bright and neutral, brighter with the lamps off", () => {
    expect(fillFor(false, 0)).toEqual({ intensity: 2.6, cool: 0 });
    expect(fillFor(false, 3)).toEqual({ intensity: 1.6, cool: 0 });
    // by day, the fewer lamps lit, the more daylight fill (never cool)
    expect(fillFor(false, 0.4).intensity).toBeGreaterThan(1.6);
    expect(fillFor(false, 0.4).intensity).toBeLessThan(2.6);
    expect(fillFor(false, 0.4).cool).toBe(0);
  });
  it("night with real light is dim and neutral, as before, so the lights pop", () => {
    expect(fillFor(true, 0.8)).toEqual({ intensity: 0.3, cool: 0 });
    expect(fillFor(true, 4)).toEqual({ intensity: 0.3, cool: 0 });
  });
  it("the less light at night, the more cool fill: a dark room still reads", () => {
    const off = fillFor(true, 0);
    const dim = fillFor(true, 0.15);
    expect(off).toEqual({ intensity: 0.85, cool: 1 });
    expect(dim.intensity).toBeLessThan(off.intensity);
    expect(dim.intensity).toBeGreaterThan(0.3);
    expect(dim.cool).toBeGreaterThan(0);
    expect(off.intensity).toBeLessThan(fillFor(false, 0).intensity);
  });
});

describe("day/night choice", () => {
  it("defaults to auto and validates the YAML value", () => {
    expect(resolveDayNight(undefined)).toBe("auto");
    expect(resolveDayNight("day")).toBe("day");
    expect(() => resolveDayNight("noon")).toThrow(/day_night/);
  });
  it("is part of the card config", () => {
    expect(resolveConfig({ type: "custom:ha-plano-3d-card" }).dayNight).toBe("auto");
    expect(resolveConfig({ type: "custom:ha-plano-3d-card", day_night: "night" }).dayNight).toBe("night");
  });
  it("cycles auto -> day -> night -> auto, with Spanish labels", () => {
    expect(nextDayNight("auto")).toBe("day");
    expect(nextDayNight("day")).toBe("night");
    expect(nextDayNight("night")).toBe("auto");
  });
  it("each browser can override the YAML default", () => {
    const s = memStorage();
    expect(loadDayNight("auto", s)).toBe("auto");
    saveDayNight("day", s);
    expect(s.m.get(DAY_NIGHT_KEY)).toBe("day");
    expect(loadDayNight("auto", s)).toBe("day");
    expect(loadDayNight("night", memStorage({ [DAY_NIGHT_KEY]: "garbage" }))).toBe("night");
    expect(loadDayNight("auto", null)).toBe("auto");
  });
  it("storage errors fall back silently", () => {
    const broken = { getItem: () => { throw new Error("SecurityError"); }, setItem: () => { throw new Error("Quota"); } };
    expect(loadDayNight("day", broken)).toBe("day");
    expect(() => saveDayNight("night", broken)).not.toThrow();
  });
});
