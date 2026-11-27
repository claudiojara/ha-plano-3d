import { describe, expect, it } from "vitest";
import { FpsMeter, POWER_KEY, loadPowerSaving, powerProfile, savePowerSaving, shouldRenderFrame } from "../src/throttle";
import { resolveConfig } from "../src/layout";

describe("shouldRenderFrame (fps cap)", () => {
  it("no cap: every frame", () => {
    expect(shouldRenderFrame(1000, 999, null)).toBe(true);
  });
  it("30 fps cap: skips frames closer than ~33 ms (with a little vsync tolerance)", () => {
    expect(shouldRenderFrame(1016, 1000, 30)).toBe(false);
    expect(shouldRenderFrame(1031.5, 1000, 30)).toBe(true); // 60 Hz vsync: every other frame
    expect(shouldRenderFrame(1050, 1000, 30)).toBe(true);
  });
  it("at 60 Hz the cap yields 30 rendered frames per second", () => {
    let last = -Infinity;
    let n = 0;
    for (let i = 0; i < 60; i++) {
      const t = (i * 1000) / 60;
      if (shouldRenderFrame(t, last, 30)) (n++, (last = t));
    }
    expect(n).toBe(30);
  });
});

describe("FpsMeter", () => {
  it("counts rendered frames in the last second", () => {
    const m = new FpsMeter();
    expect(m.fps(0)).toBe(0);
    for (let t = 0; t < 1000; t += 40) m.push(t);
    expect(m.fps(999)).toBe(25);
    expect(m.fps(2500)).toBe(0); // idle
  });
});

describe("powerProfile", () => {
  it("off: no cap, normal pixel ratio, everything animates", () => {
    expect(powerProfile(false, false)).toEqual({ fpsCap: null, maxPixelRatio: null, decorativeMotion: true, sway: true, orbit: true });
  });
  it("on: 30 fps, pixel ratio 1, no orbit, no sway, decorative effects static", () => {
    expect(powerProfile(true, false)).toEqual({ fpsCap: 30, maxPixelRatio: 1, decorativeMotion: false, sway: false, orbit: false });
  });
  it("reduced motion alone also stops decorative motion and the sway, but keeps the orbit choice", () => {
    expect(powerProfile(false, true)).toMatchObject({ fpsCap: null, decorativeMotion: false, sway: false, orbit: true });
  });
});

describe("power saving config and persistence", () => {
  const mem = (init: Record<string, string> = {}) => {
    const m = new Map(Object.entries(init));
    return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) };
  };
  it("YAML `power_saving` is a boolean default (off when absent)", () => {
    expect(resolveConfig({ type: "x" }).powerSaving).toBe(false);
    expect(resolveConfig({ type: "x", power_saving: true }).powerSaving).toBe(true);
    expect(() => resolveConfig({ type: "x", power_saving: "yes" as never })).toThrow(/power_saving/);
  });
  it("the browser's choice overrides the default; storage failures are ignored", () => {
    const s = mem();
    expect(loadPowerSaving(true, s)).toBe(true);
    savePowerSaving(false, s);
    expect(loadPowerSaving(true, s)).toBe(false);
    expect(loadPowerSaving(false, mem({ [POWER_KEY]: "junk" }))).toBe(false);
    const broken = { getItem: () => { throw new Error("x"); }, setItem: () => { throw new Error("x"); } };
    expect(loadPowerSaving(true, broken)).toBe(true);
    expect(() => savePowerSaving(true, broken)).not.toThrow();
  });
});
