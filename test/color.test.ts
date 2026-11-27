import { describe, expect, it } from "vitest";
import { adaptWhite, displayColor, hsToRgb, kelvinToRgb, luminance, rgbToHs, xyToRgb, desaturate } from "../src/color";
import type { HassEntity } from "../src/types";

const near = (a: number[], b: number[], tol = 3) => a.every((v, i) => Math.abs(v - b[i]) <= tol);

describe("kelvinToRgb", () => {
  it("6600 K is close to white", () => {
    expect(near(kelvinToRgb(6600), [255, 255, 255], 2)).toBe(true);
  });
  it("2700 K is warm (red > green > blue)", () => {
    const [r, g, b] = kelvinToRgb(2700);
    expect(r).toBe(255);
    expect(g).toBeGreaterThan(b);
    expect(g).toBeLessThan(200);
  });
  it("10000 K is cool (blue is max)", () => {
    const [r, , b] = kelvinToRgb(10000);
    expect(b).toBe(255);
    expect(r).toBeLessThan(255);
  });
  it("output is always integer bytes", () => {
    for (const k of [1000, 1700, 2000, 4000, 6535, 40000]) {
      for (const v of kelvinToRgb(k)) {
        expect(Number.isInteger(v)).toBe(true);
        expect(v).toBeGreaterThanOrEqual(0);
        expect(v).toBeLessThanOrEqual(255);
      }
    }
  });
});

describe("hsToRgb / rgbToHs", () => {
  it.each([
    [0, 100, [255, 0, 0]],
    [120, 100, [0, 255, 0]],
    [240, 100, [0, 0, 255]],
    [60, 100, [255, 255, 0]],
    [0, 0, [255, 255, 255]],
    [280, 100, [170, 0, 255]],
  ] as const)("hs(%d, %d) -> %j", (h, s, rgb) => {
    expect(near(hsToRgb(h, s), [...rgb], 1)).toBe(true);
  });
  it("hue wraps around 360", () => {
    expect(hsToRgb(360, 100)).toEqual(hsToRgb(0, 100));
  });
  it("round-trips rgb -> hs -> rgb for saturated colors", () => {
    const [h, s] = rgbToHs([63, 88, 255]);
    expect(Math.round(h)).toBe(232);
    expect(Math.round(s)).toBe(75);
    expect(near(hsToRgb(h, s), [63, 88, 255], 1)).toBe(true);
  });
});

describe("xyToRgb", () => {
  it("D65 white point maps to near white", () => {
    const [r, g, b] = xyToRgb(0.3127, 0.329);
    expect(Math.min(r, g, b)).toBeGreaterThan(235);
  });
  it("red corner is red-dominant", () => {
    const [r, g, b] = xyToRgb(0.675, 0.322);
    expect(r).toBe(255);
    expect(g).toBeLessThan(80);
    expect(b).toBeLessThan(80);
  });
  it("blue corner matches Home Assistant's color_xy_to_RGB ([84, 0, 255])", () => {
    expect(xyToRgb(0.167, 0.04)).toEqual([84, 0, 255]);
  });
});

const light = (state: string, attributes: Record<string, unknown>): HassEntity => ({
  entity_id: "light.x",
  state,
  attributes,
  last_changed: "",
  last_updated: "",
});

describe("displayColor", () => {
  it("off light is not lit", () => {
    expect(displayColor(light("off", {})).lit).toBe(false);
  });
  it("unavailable light is not lit", () => {
    expect(displayColor(light("unavailable", {})).lit).toBe(false);
  });
  it("prefers rgb_color and maps brightness to 0..1", () => {
    const d = displayColor(light("on", { rgb_color: [170, 0, 255], brightness: 99, hs_color: [0, 100] }));
    expect(d).toEqual({ lit: true, rgb: [170, 0, 255], level: 99 / 255 });
  });
  it("falls back to color_temp_kelvin, adapted 25 % towards white (warm white looks cream, not orange)", () => {
    const d = displayColor(light("on", { color_mode: "color_temp", color_temp_kelvin: 2700, brightness: 255 }));
    expect(d.rgb).toEqual(adaptWhite(kelvinToRgb(2700)));
    expect(d.level).toBe(1);
  });
  it("in color_temp mode the kelvin wins over the rgb_color HA also reports", () => {
    const d = displayColor(light("on", { color_mode: "color_temp", color_temp_kelvin: 2200, rgb_color: [255, 147, 41] }));
    expect(d.rgb).toEqual(adaptWhite(kelvinToRgb(2200)));
  });
  it("falls back to hs_color, then xy_color", () => {
    expect(displayColor(light("on", { hs_color: [120, 100] })).rgb).toEqual(hsToRgb(120, 100));
    expect(displayColor(light("on", { xy_color: [0.167, 0.04] })).rgb).toEqual(xyToRgb(0.167, 0.04));
  });
  it("on light with no color info and no brightness is warm white at full level", () => {
    const d = displayColor(light("on", { supported_color_modes: ["onoff"] }));
    expect(d.lit).toBe(true);
    expect(d.level).toBe(1);
    expect(d.rgb).toEqual(adaptWhite(kelvinToRgb(2700)));
  });
});

describe("adaptWhite / luminance", () => {
  it("blends a color 25 % towards white", () => {
    expect(adaptWhite([255, 100, 0])).toEqual([255, 139, 64]);
    expect(adaptWhite([255, 255, 255])).toEqual([255, 255, 255]);
  });
  it("relative luminance: white 1, black 0, green much brighter than blue", () => {
    expect(luminance([255, 255, 255])).toBeCloseTo(1);
    expect(luminance([0, 0, 0])).toBe(0);
    expect(luminance([0, 255, 0])).toBeGreaterThan(0.7);
    expect(luminance([0, 0, 255])).toBeLessThan(0.08);
  });
});

describe("desaturate (what a lamp throws on walls and floor)", () => {
  it("keeps the luminance and moves k of the way to grey", () => {
    const red: [number, number, number] = [1, 0, 0];
    const out = desaturate(red, 0.18);
    const y = (c: number[]) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
    expect(y(out)).toBeCloseTo(y(red), 6);
    expect(out[0]).toBeCloseTo(1 - (1 - 0.2126) * 0.18, 6);
    expect(out[1]).toBeCloseTo(0.2126 * 0.18, 6);
  });
  it("leaves greys and k = 0 alone", () => {
    expect(desaturate([0.4, 0.4, 0.4], 0.18).map((v) => +v.toFixed(6))).toEqual([0.4, 0.4, 0.4]);
    expect(desaturate([0, 0, 1], 0)).toEqual([0, 0, 1]);
  });
});
