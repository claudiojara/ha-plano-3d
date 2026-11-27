import { describe, expect, it } from "vitest";
import { bounceScale, hullScale, OWN_WINDOW_MS, PULSE_GAP_MS, pulseFrame, shouldPulse, visiblyChanged, type PulseInput } from "../src/feedback";

const off = { lit: false, rgb: [0, 0, 0] as [number, number, number], level: 0 };
const warm = { lit: true, rgb: [255, 200, 150] as [number, number, number], level: 0.8 };
const base: PulseInput = { before: off, after: warm, available: true, wasAvailable: true, lastOwn: 0, now: 100_000, simulating: false, scriptsRunning: false, addressable: false };

describe("shouldPulse (a light changed from outside the card)", () => {
  it("pulses an external on/off, brightness or color change", () => {
    expect(shouldPulse(base)).toBe(true);
    expect(shouldPulse({ ...base, before: warm, after: off })).toBe(true);
    expect(shouldPulse({ ...base, before: warm, after: { ...warm, level: 0.5 } })).toBe(true);
    expect(shouldPulse({ ...base, before: warm, after: { ...warm, rgb: [255, 0, 0] } })).toBe(true);
  });
  it("not on first sight, nor for a new state object that looks the same", () => {
    expect(shouldPulse({ ...base, before: undefined })).toBe(false);
    expect(shouldPulse({ ...base, before: warm, after: { ...warm, level: 0.81, rgb: [254, 201, 150] } })).toBe(false);
    expect(shouldPulse({ ...base, before: off, after: { ...off, rgb: [9, 9, 9] } })).toBe(false);
  });
  it("not for what the card did: its own calls, simulation, a running script of its menu", () => {
    expect(shouldPulse({ ...base, lastOwn: base.now - 500 })).toBe(false);
    expect(shouldPulse({ ...base, lastOwn: base.now - OWN_WINDOW_MS + 1 })).toBe(false);
    expect(shouldPulse({ ...base, lastOwn: base.now - OWN_WINDOW_MS })).toBe(true);
    expect(shouldPulse({ ...base, simulating: true })).toBe(false);
    expect(shouldPulse({ ...base, scriptsRunning: true })).toBe(false);
  });
  it("not for availability changes, addressable strips, or twice in a row", () => {
    expect(shouldPulse({ ...base, wasAvailable: false })).toBe(false);
    expect(shouldPulse({ ...base, available: false })).toBe(false);
    expect(shouldPulse({ ...base, addressable: true })).toBe(false);
    expect(shouldPulse({ ...base, lastPulse: base.now - PULSE_GAP_MS + 1 })).toBe(false);
    expect(shouldPulse({ ...base, lastPulse: base.now - PULSE_GAP_MS })).toBe(true);
  });
  it("visiblyChanged ignores an off lamp's leftover color", () => {
    expect(visiblyChanged(off, { ...off, level: 0.3 })).toBe(false);
  });
});

describe("pulse, bounce and outline shapes", () => {
  it("the pulse grows and fades to nothing", () => {
    expect(pulseFrame(0).opacity).toBeCloseTo(0.9);
    expect(pulseFrame(1).opacity).toBe(0);
    expect(pulseFrame(1).scale).toBeGreaterThan(pulseFrame(0.3).scale);
  });
  it("the bounce starts and ends at rest and stays small", () => {
    expect(bounceScale(0)).toBe(1);
    expect(bounceScale(1)).toBeCloseTo(1, 6);
    for (let k = 0; k <= 1; k += 0.05) expect(Math.abs(bounceScale(k) - 1)).toBeLessThan(0.08);
  });
  it("the outline is equally thick on thin and thick parts", () => {
    const [x, y, z] = hullScale([0.3, 0.012, 0.3], 0.02);
    expect(0.3 * x - 0.3).toBeCloseTo(0.04);
    expect(0.012 * y - 0.012).toBeCloseTo(0.04);
    expect(z).toBeCloseTo(x);
  });
});
