import { describe, expect, it } from "vitest";
import { resolveActions } from "../src/actions";
import { EXAMPLE_HOME } from "../src/examples/example-home";
import { FADE_DEFAULT_MS, fadeMsFor, sampleFade, startFade } from "../src/light-fade";
import type { DisplayColor } from "../src/color";
import type { HassEntity } from "../src/types";

const s = (id: string, state: string): HassEntity => ({ entity_id: id, state, attributes: {}, last_changed: "", last_updated: "" });
const red: DisplayColor = { lit: true, rgb: [255, 0, 0], level: 1 };
const green: DisplayColor = { lit: true, rgb: [0, 255, 0], level: 0.5 };
const off: DisplayColor = { lit: false, rgb: [0, 0, 0], level: 0 };

describe("fadeMsFor", () => {
  const ACTIONS = resolveActions(EXAMPLE_HOME.actions);
  const on = (...ids: string[]) => Object.fromEntries(ids.map((id) => [id, s(id, "on")]));
  it("uses the fade (seconds) the running script action declares (the example home: Suave 8 s)", () => {
    expect(fadeMsFor(ACTIONS, on("script.halloween_suave"))).toBe(8000);
    expect(fadeMsFor(ACTIONS, {})).toBe(FADE_DEFAULT_MS);
    expect(FADE_DEFAULT_MS).toBe(300);
  });
  it("fade: 0 is instant (Terror); a running script without fade keeps the default", () => {
    expect(fadeMsFor(ACTIONS, on("script.halloween_terror"))).toBe(0);
    expect(fadeMsFor(ACTIONS, on("script.light_show"))).toBe(FADE_DEFAULT_MS);
  });
  it("with several running, the first one in the config's order that declares a fade wins", () => {
    expect(fadeMsFor(ACTIONS, on("script.halloween_suave", "script.halloween_terror"))).toBe(0);
    expect(fadeMsFor(ACTIONS, on("script.light_show", "script.halloween_suave"))).toBe(8000);
  });
});

describe("startFade / sampleFade", () => {
  it("goes from the current color to the target and lands exactly on it", () => {
    const f = startFade(red, green, 1000, 8000);
    expect(sampleFade(f, 1000)).toEqual({ color: red, done: false });
    expect(sampleFade(f, 9000)).toEqual({ color: green, done: true });
    expect(sampleFade(f, 99999).done).toBe(true);
  });
  it("interpolates in linear RGB (the midpoint of red and green is not a dark olive)", () => {
    const f = startFade({ ...red, level: 1 }, { ...green, level: 1 }, 0, 1000);
    const mid = sampleFade(f, 500).color;
    expect(mid.rgb[0]).toBeGreaterThan(180); // sRGB 128 would be the naive average
    expect(mid.rgb[1]).toBeGreaterThan(180);
    expect(mid.level).toBeCloseTo(1);
  });
  it("brightness fades linearly", () => {
    const f = startFade(red, { ...red, level: 0.2 }, 0, 1000);
    expect(sampleFade(f, 250).color.level).toBeCloseTo(0.8);
  });
  it("turning on fades the brightness up in the target color; turning off fades down in the old color", () => {
    const up = sampleFade(startFade(off, green, 0, 1000), 500).color;
    expect(up.lit).toBe(true);
    expect(up.rgb).toEqual([0, 255, 0]);
    expect(up.level).toBeCloseTo(0.25);
    const down = startFade(red, off, 0, 1000);
    expect(sampleFade(down, 500).color).toMatchObject({ lit: true, rgb: [255, 0, 0], level: 0.5 });
    expect(sampleFade(down, 1000).color).toEqual(off);
  });
  it("a zero-length fade is done immediately", () => {
    expect(sampleFade(startFade(red, green, 0, 0), 0)).toEqual({ color: green, done: true });
  });
  it("retargeting mid-fade continues from what is shown (no jump)", () => {
    const f = startFade(red, green, 0, 1000);
    const shown = sampleFade(f, 400).color;
    const g = startFade(shown, off, 400, 1000);
    expect(sampleFade(g, 400).color).toEqual(shown);
  });
});
