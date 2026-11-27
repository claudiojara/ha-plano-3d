import { describe, expect, it } from "vitest";
import { paletteAverage, wledPaletteColor, WLED_PALETTE_NAMES } from "../src/wled-palettes";
import type { Rgb } from "../src/types";

// JSON_palette_names of WLED (wled00/FX_fcn.cpp), as select.<light>_color_palette exposes them
const NAMES = ["Default", "* Random Cycle", "* Color 1", "* Colors 1&2", "* Color Gradient", "* Colors Only", "Party", "Cloud", "Lava", "Ocean", "Forest", "Rainbow", "Rainbow Bands", "Sunset", "Rivendell", "Breeze", "Red & Blue", "Yellowout", "Analogous", "Splash", "Pastel", "Sunset 2", "Beach", "Vintage", "Departure", "Landscape", "Beech", "Sherbet", "Hult", "Hult 64", "Drywet", "Jul", "Grintage", "Rewhi", "Tertiary", "Fire", "Icefire", "Cyane", "Light Pink", "Autumn", "Magenta", "Magred", "Yelmag", "Yelblu", "Orange & Teal", "Tiamat", "April Night", "Orangery", "C9", "Sakura", "Aurora", "Atlantica", "C9 2", "C9 New", "Temperature", "Aurora 2", "Retro Clown", "Candy", "Toxy Reaf", "Fairy Reaf", "Semi Blue", "Pink Candy", "Red Reaf", "Aqua Flash", "Yelblu Hot", "Lite Light", "Red Flash", "Blink Red", "Red Shift", "Red Tide", "Candy2", "Traffic Light", "Fireworks"];
const C: [Rgb, Rgb, Rgb] = [
  [255, 0, 0],
  [0, 255, 0],
  [0, 0, 255],
];
const b = (r: number, g: number, bl: number) => [r / 255, g / 255, bl / 255];

describe("WLED palette table", () => {
  it("knows every built-in WLED palette name", () => {
    expect(WLED_PALETTE_NAMES).toEqual(NAMES);
  });
  it("resolves every palette except the effect-dependent Default and the random * Random Cycle", () => {
    for (const n of NAMES) {
      const c = wledPaletteColor(n, C, 0.3);
      if (n === "Default" || n === "* Random Cycle") expect(c, n).toBeNull();
      else expect(c, n).not.toBeNull();
    }
  });
  it("Orangery: WLED gradient stops [pos, r, g, b], linearly interpolated", () => {
    expect(wledPaletteColor("Orangery", C, 0)).toEqual(b(255, 95, 23));
    expect(wledPaletteColor("Orangery", C, 30 / 255)).toEqual(b(255, 82, 0));
    const mid = wledPaletteColor("Orangery", C, 15 / 255)!;
    expect(mid[1]).toBeCloseTo((95 + 82) / 2 / 255, 5);
    expect(wledPaletteColor("Orangery", C, 1)).toEqual(b(213, 37, 4));
  });
  it("is case-insensitive and returns null for unknown names", () => {
    expect(wledPaletteColor("orangery", C, 0)).toEqual(b(255, 95, 23));
    expect(wledPaletteColor("Nope", C, 0)).toBeNull();
    expect(wledPaletteColor(undefined, C, 0)).toBeNull();
  });
  it("FastLED 16-entry palettes (Party, Cloud...) use their entries", () => {
    expect(wledPaletteColor("Party", C, 0)).toEqual(b(0x9b, 0x00, 0xd5));
    expect(wledPaletteColor("Cloud", C, 0)).toEqual(b(0, 0, 255));
  });
  it("palettes from the light's colors follow WLED loadPalette()", () => {
    expect(wledPaletteColor("* Color 1", C, 0.7)).toEqual([1, 0, 0]);
    // CRGBPalette16(c1, c1, c2, c2)
    expect(wledPaletteColor("* Colors 1&2", C, 0.1)).toEqual([1, 0, 0]);
    expect(wledPaletteColor("* Colors 1&2", C, 0.95)).toEqual([0, 1, 0]);
    // CRGBPalette16(c3, c2, c1): starts at color 3, ends at color 1
    expect(wledPaletteColor("* Color Gradient", C, 0)).toEqual([0, 0, 1]);
    expect(wledPaletteColor("* Color Gradient", C, 0.5)).toEqual([0, 1, 0]);
    expect(wledPaletteColor("* Color Gradient", C, 1)).toEqual([1, 0, 0]);
    // c3 off: half color 1, half color 2
    const two: [Rgb, Rgb, Rgb] = [C[0], C[1], [0, 0, 0]];
    expect(wledPaletteColor("* Colors Only", two, 0.2)).toEqual([1, 0, 0]);
    expect(wledPaletteColor("* Colors Only", two, 0.8)).toEqual([0, 1, 0]);
    expect(wledPaletteColor("* Colors Only", C, 0.8)).toEqual([0, 0, 1]);
  });
});

describe("paletteAverage", () => {
  it("Orangery averages to an orange (0..255)", () => {
    const [r, g, bl] = paletteAverage("Orangery", C)!;
    expect(r).toBeGreaterThan(180);
    expect(g).toBeGreaterThan(25);
    expect(g).toBeLessThan(r / 2);
    expect(bl).toBeLessThan(30);
  });
  it("is the light's color for * Color 1 and null for Default / unknown", () => {
    expect(paletteAverage("* Color 1", C)).toEqual([255, 0, 0]);
    expect(paletteAverage("Default", C)).toBeNull();
    expect(paletteAverage("Nope", C)).toBeNull();
  });
});
