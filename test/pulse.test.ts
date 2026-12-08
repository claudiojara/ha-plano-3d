import { describe, expect, it } from "vitest";
import { bulbLevel, haloScale, frameEnergy, PulseMeter, pulseLevel, pulseMode, PULSE_MS, FAST_SPEED, stepMs } from "../src/pulse";
import { twinkle, TWINKLE_MS } from "../src/devices";

describe("frameEnergy", () => {
  it("is the mean brightness of the frame's LEDs (0..1)", () => {
    expect(frameEnergy(new Uint8Array([255, 255, 255, 0, 0, 0]), 2)).toBeCloseTo(0.5, 2);
    expect(frameEnergy(new Uint8Array([0, 0, 0]), 1)).toBe(0);
  });
  it("counts a saturated colour by its brightest channel, so a red beat is not a dim one", () => {
    expect(frameEnergy(new Uint8Array([255, 0, 0]), 1)).toBeCloseTo(1, 2);
  });
  it("is 0 without LEDs", () => {
    expect(frameEnergy(new Uint8Array([]), 0)).toBe(0);
  });
});

describe("PulseMeter", () => {
  it("normalises a quiet signal to the full range: beats between 0.10 and 0.20 still reach high and low", () => {
    const m = new PulseMeter();
    let hi = 0;
    let lo = 1;
    for (let i = 0; i < 200; i++) {
      const v = m.push(i % 10 < 5 ? 0.2 : 0.1, i * 50);
      if (i > 100) {
        hi = Math.max(hi, v);
        lo = Math.min(lo, v);
      }
    }
    expect(hi).toBeGreaterThan(0.8);
    expect(lo).toBeLessThan(0.25);
  });
  it("a flat signal settles in the middle instead of flashing on noise", () => {
    const m = new PulseMeter();
    let v = 0;
    for (let i = 0; i < 200; i++) v = m.push(0.4 + (i % 2 ? 0.002 : -0.002), i * 50);
    expect(v).toBeGreaterThan(0.35);
    expect(v).toBeLessThan(0.65);
  });
  it("rises fast and falls slower (a beat, not a strobe)", () => {
    const m = new PulseMeter();
    for (let i = 0; i < 100; i++) m.push(i % 20 < 10 ? 0.9 : 0.1, i * 50);
    const before = m.push(0.1, 100 * 50);
    const up = m.push(0.9, 101 * 50) - before;
    const peak = m.push(0.9, 102 * 50);
    const down = peak - m.push(0.1, 103 * 50);
    expect(up).toBeGreaterThan(down);
    expect(down).toBeGreaterThan(0);
  });
  it("stays within 0..1", () => {
    const m = new PulseMeter();
    for (let i = 0; i < 300; i++) {
      const v = m.push(Math.abs(Math.sin(i)) * (i % 7 ? 1 : 3), i * 50);
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThanOrEqual(1);
    }
  });
});

describe("pulseLevel", () => {
  it("follows the energy: dim on a quiet frame, bright on a beat", () => {
    expect(pulseLevel(0, 0.3)).toBeLessThan(0.35);
    expect(pulseLevel(1, 0.3)).toBeGreaterThan(0.85);
  });
  it("bulbs differ a little by phase, so the string does not look like one lamp", () => {
    expect(pulseLevel(0.8, 0.1)).not.toBeCloseTo(pulseLevel(0.8, 0.6), 2);
  });
  it("is within 0..1", () => {
    for (const e of [0, 0.5, 1]) for (const p of [0, 0.25, 0.99]) {
      expect(pulseLevel(e, p)).toBeGreaterThanOrEqual(0);
      expect(pulseLevel(e, p)).toBeLessThanOrEqual(1);
    }
  });
});

describe("pulseMode", () => {
  const base = { on: true, playing: true, motion: true, live: true };
  it("pulses from the live frame while the music plays and a WLED live view is in", () => {
    expect(pulseMode(base)).toBe("live");
  });
  it("without a live view: a faster twinkle", () => {
    expect(pulseMode({ ...base, live: false })).toBe("fast");
  });
  it("the normal twinkle without music, with the mode off or without motion (Modo ahorro, reduced motion)", () => {
    expect(pulseMode({ ...base, playing: false })).toBe("off");
    expect(pulseMode({ ...base, on: false })).toBe("off");
    expect(pulseMode({ ...base, motion: false })).toBe("off");
  });
  it("redraws at most ~20 times a second; the fast twinkle runs quicker than the slow one", () => {
    expect(PULSE_MS).toBeGreaterThanOrEqual(50);
    expect(FAST_SPEED).toBeGreaterThan(1);
  });
});

describe("bulbLevel and stepMs", () => {
  it("off: the normal slow twinkle; fast: the same, quicker; live: the beat", () => {
    expect(bulbLevel("off", 3.2, 0.4, 0.9)).toBe(twinkle(3.2, 0.4));
    expect(bulbLevel("fast", 3.2, 0.4, 0.9)).toBe(twinkle(3.2 * FAST_SPEED, 0.4));
    expect(bulbLevel("live", 3.2, 0.4, 0.9)).toBe(pulseLevel(0.9, 0.4));
  });
  it("redraws every PULSE_MS while pulsing, every TWINKLE_MS otherwise", () => {
    expect(stepMs("off")).toBe(TWINKLE_MS);
    expect(stepMs("fast")).toBe(PULSE_MS);
    expect(stepMs("live")).toBe(PULSE_MS);
  });
});

describe("haloScale", () => {
  it("1 (untouched) without a pulse", () => {
    expect(haloScale("off", 2, 0.9)).toBe(1);
  });
  it("follows the beat live: faint between beats, wide on them", () => {
    expect(haloScale("live", 2, 0)).toBeLessThan(0.6);
    expect(haloScale("live", 2, 1)).toBeGreaterThan(1.2);
  });
  it("breathes quicker without a live view, never off", () => {
    const v = [0, 0.1, 0.2, 0.3, 0.4, 0.5].map((t) => haloScale("fast", t, 0));
    expect(Math.min(...v)).toBeGreaterThan(0.5);
    expect(Math.max(...v) - Math.min(...v)).toBeGreaterThan(0.2);
  });
});
