import { describe, expect, it } from "vitest";
import { frameColor, haloDisplay, LIVE_MIN, stripDark, XMAS_COLORS, XMAS_STRIP_EFFECT, STAND_IN_LEVEL } from "../src/xmas-halos";
import { resolveEffect } from "../src/effects";

const OFF = { lit: false, rgb: [0, 0, 0] as [number, number, number], level: 0 };
const BLUE = { lit: true, rgb: [0, 0, 255] as [number, number, number], level: 0.5 };

describe("haloDisplay", () => {
  it("draws an off halo light as on while the music plays (LedFx drives it outside Home Assistant)", () => {
    const d = haloDisplay(OFF, { playing: true, halo: true, index: 0 });
    expect(d.lit).toBe(true);
    expect(d.level).toBe(STAND_IN_LEVEL);
    expect(d.rgb).toEqual(XMAS_COLORS[0]);
  });
  it("cycles red, green and gold by the light's place in xmas.halos", () => {
    expect(haloDisplay(OFF, { playing: true, halo: true, index: 1 }).rgb).toEqual(XMAS_COLORS[1]);
    expect(haloDisplay(OFF, { playing: true, halo: true, index: 3 }).rgb).toEqual(XMAS_COLORS[0]);
    expect(new Set(XMAS_COLORS.map((c) => c.join())).size).toBe(3);
  });
  it("takes the WLED live frame's color when there is one", () => {
    expect(haloDisplay(OFF, { playing: true, halo: true, index: 2, live: [10, 200, 30] }).rgb).toEqual([10, 200, 30]);
  });
  it("keeps the light's own state when it is on, it is not a halo, or the music is not playing", () => {
    expect(haloDisplay(BLUE, { playing: true, halo: true, index: 0 })).toBe(BLUE);
    expect(haloDisplay(OFF, { playing: true, halo: false, index: 0 })).toBe(OFF);
    expect(haloDisplay(OFF, { playing: false, halo: true, index: 0 })).toBe(OFF);
  });
});

describe("haloDisplay with the live color sensor", () => {
  const LIVE = { rgb: [255, 0, 0] as [number, number, number], level: 0.3 };
  it("draws the live color and level while the music plays, even over an on state (HA keeps the scene's colors)", () => {
    expect(haloDisplay(BLUE, { playing: true, halo: true, index: 0, sensor: LIVE })).toEqual({ lit: true, rgb: [255, 0, 0], level: 0.3 });
    expect(haloDisplay(OFF, { playing: true, halo: true, index: 1, live: [1, 2, 3], sensor: LIVE })).toEqual({ lit: true, rgb: [255, 0, 0], level: 0.3 });
  });
  it("draws a dark live sample as off", () => {
    expect(haloDisplay(BLUE, { playing: true, halo: true, index: 0, sensor: { rgb: [0, 0, 0], level: 0 } }).lit).toBe(false);
  });
  it("is ignored when the music is not playing or the light is not a halo", () => {
    expect(haloDisplay(BLUE, { playing: false, halo: true, index: 0, sensor: LIVE })).toBe(BLUE);
    expect(haloDisplay(BLUE, { playing: true, halo: false, index: 0, sensor: LIVE })).toBe(BLUE);
  });
  it("without a sample keeps the current behaviour", () => {
    expect(haloDisplay(BLUE, { playing: true, halo: true, index: 0, sensor: null })).toBe(BLUE);
    expect(haloDisplay(OFF, { playing: true, halo: true, index: 0, sensor: undefined }).rgb).toEqual(XMAS_COLORS[0]);
  });
});

describe("frameColor", () => {
  it("is null for a black (or nearly black) frame: the live view of a strip LedFx feeds may send only black", () => {
    expect(frameColor(new Uint8Array(30), 10)).toBeNull();
    expect(frameColor(new Uint8Array([2, 2, 2, 0, 0, 0]), 2)).toBeNull();
    expect(frameColor(new Uint8Array([]), 0)).toBeNull();
  });
  it("is the mean hue of the lit LEDs, brought to full brightness", () => {
    // two red LEDs at half brightness and two dark ones: red, at full brightness
    expect(frameColor(new Uint8Array([128, 0, 0, 128, 0, 0, 0, 0, 0, 0, 0, 0]), 4)).toEqual([255, 0, 0]);
    // red and green LEDs mix to yellow
    expect(frameColor(new Uint8Array([255, 0, 0, 0, 255, 0]), 2)).toEqual([255, 255, 0]);
  });
});

describe("stripDark", () => {
  it("is true below LIVE_MIN energy and false above it", () => {
    expect(stripDark(new Uint8Array(30), 10)).toBe(true);
    const lit = new Uint8Array(30).fill(255 * LIVE_MIN * 2);
    expect(stripDark(lit, 10)).toBe(false);
  });
});

describe("XMAS_STRIP_EFFECT", () => {
  it("is a simulated WLED effect (the strip's stand-in when its live frame is black)", () => {
    expect(resolveEffect(XMAS_STRIP_EFFECT)?.exact).toBe(true);
  });
});
