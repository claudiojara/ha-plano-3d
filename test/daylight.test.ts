import { describe, expect, it } from "vitest";
import { DAY_NIGHT_KEY, FILL_COLORS, fillFor, isNight, loadDayNight, nextDayNight, resolveDayNight, saveDayNight } from "../src/daylight";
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
  it("night with real light is softer than the day and neutral: everything reads and the lights still pop", () => {
    expect(fillFor(true, 0.8)).toEqual({ intensity: 1.2, cool: 0 });
    expect(fillFor(true, 4)).toEqual({ intensity: 1.2, cool: 0 });
  });
  it("the less light at night, the more cool fill: a dark room still reads", () => {
    const off = fillFor(true, 0);
    const dim = fillFor(true, 0.15);
    expect(off).toEqual({ intensity: 1.6, cool: 1 });
    expect(dim.intensity).toBeLessThan(off.intensity);
    expect(dim.intensity).toBeGreaterThan(1.2);
    expect(dim.cool).toBeGreaterThan(0);
    expect(off.intensity).toBeLessThan(fillFor(false, 0).intensity);
  });
  it("with the same lamps, the floor, the tops and the walls get less of it by night than by day", () => {
    const lin = (hex: number) => [16, 8, 0].map((s) => ((hex >> s) & 255) / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
    const lum = (hex: number) => lin(hex).reduce((a, v, i) => a + v * [0.2126, 0.7152, 0.0722][i], 0);
    /** light on something that looks up (`up` 1) or sideways (0.5) */
    const on = (night: boolean, output: number, up: number) => {
      const f = fillFor(night, output);
      const c = FILL_COLORS[night ? "night" : "day"];
      const mix = (a: number, b: number) => lum(a) + (lum(b) - lum(a)) * f.cool;
      return f.intensity * (up * mix(c.sky, c.skyDark) + (1 - up) * mix(c.ground, c.groundDark));
    };
    for (let o = 0; o <= 2; o += 0.05) for (const up of [1, 0.5]) expect(on(true, o, up), `${o} ${up}`).toBeLessThan(on(false, o, up));
  });
  it("the day keeps its colours", () => {
    expect(FILL_COLORS.day).toMatchObject({ sky: 0xa4a3ad, ground: 0x4a3727 });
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
