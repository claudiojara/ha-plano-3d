import { describe, expect, it } from "vitest";
import { DISPLAY_GAMMA, lightOutput, outputFromPerceived, byLuminance } from "../src/brightness";

const pct = (p: number) => Math.round((p / 100) * 255);

describe("lightOutput", () => {
  it("off or zero brightness emits nothing", () => {
    expect(lightOutput({ lit: false, brightness: 255, max: 5 })).toMatchObject({ intensity: 0, emissive: 0, glowOpacity: 0, poolOpacity: 0, perceived: 0 });
    expect(lightOutput({ lit: true, brightness: 0, max: 5 }).intensity).toBe(0);
  });

  it("on without a brightness attribute (on/off lights) is full output", () => {
    expect(lightOutput({ lit: true, brightness: undefined, max: 5 })).toMatchObject({ intensity: 5, perceived: 1 });
  });

  it("with the default gamma 2.2 the perceived level equals the HA brightness fraction", () => {
    for (const p of [10, 30, 60, 100]) {
      expect(lightOutput({ lit: true, brightness: pct(p), max: 1 }).perceived).toBeCloseTo(pct(p) / 255, 5);
    }
  });

  it("physical output (light intensity) follows brightness^gamma", () => {
    const o = lightOutput({ lit: true, brightness: pct(30), max: 8, gamma: 2.2 });
    expect(o.intensity).toBeCloseTo(8 * Math.pow(pct(30) / 255, 2.2), 6);
  });

  it("10/30/60/100 % are clearly distinct and monotonic in every channel", () => {
    const steps = [10, 30, 60, 100].map((p) => lightOutput({ lit: true, brightness: pct(p), max: 6 }));
    for (const k of ["intensity", "emissive", "glowOpacity", "glowScale", "poolOpacity", "perceived"] as const) {
      for (let i = 1; i < steps.length; i++) expect(steps[i][k]).toBeGreaterThan(steps[i - 1][k]);
    }
    // perceived steps at least 0.2 apart, glow opacity at 30 % well below 100 %
    for (let i = 1; i < steps.length; i++) expect(steps[i].perceived - steps[i - 1].perceived).toBeGreaterThan(0.19);
    expect(steps[1].glowOpacity / steps[3].glowOpacity).toBeLessThan(0.4);
    // light output: 30 % gives about 7 % of the light of 100 %
    expect(steps[1].intensity / steps[3].intensity).toBeCloseTo(Math.pow(pct(30) / 255, 2.2), 3);
  });

  it("a higher gamma (WLED gamma-corrected brightness 2.8) looks dimmer at the same setting", () => {
    const a = lightOutput({ lit: true, brightness: 110, max: 1, gamma: 2.2 });
    const b = lightOutput({ lit: true, brightness: 110, max: 1, gamma: 2.8 });
    expect(b.perceived).toBeLessThan(a.perceived);
    expect(b.perceived).toBeCloseTo(Math.pow(110 / 255, 2.8 / DISPLAY_GAMMA), 6);
  });
});

describe("outputFromPerceived", () => {
  it("inverts the perceptual mapping for per-pixel averages", () => {
    const o = lightOutput({ lit: true, brightness: 128, max: 4 });
    const back = outputFromPerceived(o.perceived, 4);
    expect(back.intensity).toBeCloseTo(o.intensity, 6);
    expect(back.glowOpacity).toBeCloseTo(o.glowOpacity, 6);
  });
});

describe("byLuminance", () => {
  const out = lightOutput({ lit: true, brightness: 255, max: 5 });
  it("white light is unchanged", () => {
    expect(byLuminance(out, [255, 255, 255])).toEqual(out);
  });
  it("saturated blue lights the room ~35 % as much as white (pool, intensity), the fixture stays as bright", () => {
    const b = byLuminance(out, [0, 0, 255]);
    expect(b.intensity / out.intensity).toBeGreaterThan(0.35);
    expect(b.intensity / out.intensity).toBeLessThan(0.42);
    expect(b.poolOpacity / out.poolOpacity).toBeCloseTo(b.intensity / out.intensity);
    expect(b.emissive).toBe(out.emissive);
    expect(b.perceived).toBe(out.perceived);
  });
  it("green lights more than red, red more than blue", () => {
    const k = (rgb: [number, number, number]) => byLuminance(out, rgb).intensity;
    expect(k([0, 255, 0])).toBeGreaterThan(k([255, 0, 0]));
    expect(k([255, 0, 0])).toBeGreaterThan(k([0, 0, 255]));
  });
});
