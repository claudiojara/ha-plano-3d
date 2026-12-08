import { describe, expect, it } from "vitest";
import { crossed, exitFx, finaleFlash, finaleSpot, glowLevel, rainOn, WAVE_K } from "../src/sleigh-fx";
import { FINALE_K, SLEIGH_MS } from "../src/xmas";

describe("finale over the tree", () => {
  it("happens once, near the close pass (the slowest part of the flight)", () => {
    expect(FINALE_K).toBeGreaterThan(0.35);
    expect(FINALE_K).toBeLessThan(0.6);
    expect(WAVE_K).toBeLessThan(FINALE_K);
    expect(WAVE_K).toBeGreaterThan(0.25);
  });
  it("the star's flash fires at FINALE_K and fades within about two seconds", () => {
    expect(finaleFlash(FINALE_K - 0.01)).toBe(0);
    expect(finaleFlash(FINALE_K)).toBeCloseTo(1, 5);
    const later = FINALE_K + 2000 / SLEIGH_MS;
    expect(finaleFlash(FINALE_K + 0.02)).toBeGreaterThan(0.3);
    expect(finaleFlash(FINALE_K + 0.02)).toBeLessThan(1);
    expect(finaleFlash(later)).toBe(0);
    expect(finaleFlash(1)).toBe(0);
  });
  it("the sparkle rain spawns around the flash only", () => {
    expect(rainOn(0.1)).toBe(false);
    expect(rainOn(FINALE_K)).toBe(true);
    expect(rainOn(FINALE_K + 0.05)).toBe(true);
    expect(rainOn(FINALE_K + 0.2)).toBe(false);
  });
  it("lands on the tree's star, or over the middle of the room without a tree", () => {
    expect(finaleSpot([1, 1.6, -0.5], 2.4)).toEqual([1, 1.6, -0.5]);
    const c = finaleSpot(undefined, 2.4);
    expect(c[0]).toBe(0);
    expect(c[2]).toBe(0);
    expect(c[1]).toBeGreaterThan(1);
    expect(c[1]).toBeLessThan(2.4);
  });
});

describe("crossed", () => {
  it("is true once, on the frame that passes the mark", () => {
    expect(crossed(0.3, 0.35, 0.36)).toBe(false);
    expect(crossed(0.35, 0.37, 0.36)).toBe(true);
    expect(crossed(0.36, 0.38, 0.36)).toBe(false);
    expect(crossed(0, 0.36, 0.36)).toBe(true);
  });
});

describe("exitFx", () => {
  it("keeps the sleigh whole until it is far up and leaving (still inside the frame)", () => {
    for (const k of [0, 0.3, FINALE_K, 0.79]) {
      expect(exitFx(k).body).toBe(1);
      expect(exitFx(k).star).toBe(0);
    }
  });
  it("shrinks it into a point of light, then a four-point star bursts and fades", () => {
    const shrink = exitFx(0.84);
    expect(shrink.body).toBeGreaterThan(0);
    expect(shrink.body).toBeLessThan(1);
    expect(exitFx(0.88).body).toBe(0);
    expect(exitFx(0.865).spark).toBeGreaterThan(exitFx(0.8).spark);
    const burst = exitFx(0.89);
    expect(burst.star).toBeGreaterThan(0.5);
    expect(exitFx(0.94).star).toBeLessThan(burst.star);
    expect(exitFx(0.94).starScale).toBeGreaterThan(burst.starScale);
    expect(exitFx(0.97).star).toBe(0);
    expect(exitFx(1).star).toBe(0);
  });
});

describe("glowLevel", () => {
  it("keeps the lantern bright and steady, the bells twinkling out of step", () => {
    const lantern = Array.from({ length: 50 }, (_, i) => glowLevel(0, i * 0.07));
    expect(Math.min(...lantern)).toBeGreaterThan(0.8);
    expect(Math.max(...lantern)).toBeLessThanOrEqual(1);
    const bell = Array.from({ length: 50 }, (_, i) => glowLevel(1, i * 0.07));
    expect(Math.max(...bell) - Math.min(...bell)).toBeGreaterThan(0.4);
    expect(Math.min(...bell)).toBeGreaterThan(0.1);
    const apart = Array.from({ length: 50 }, (_, i) => Math.abs(glowLevel(1, i * 0.07) - glowLevel(2, i * 0.07)));
    expect(Math.max(...apart)).toBeGreaterThan(0.3);
    expect(glowLevel(3, 1.234)).toBe(glowLevel(3, 1.234));
  });
});
