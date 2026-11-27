import { describe, expect, it } from "vitest";
import { orbitSpeed, secondsPerTurn } from "../src/orbit";

describe("auto-orbit speed", () => {
  it("does a full turn in 25-30 s (about 3x faster than before)", () => {
    const t = secondsPerTurn(orbitSpeed(false));
    expect(t).toBeGreaterThanOrEqual(25);
    expect(t).toBeLessThanOrEqual(30);
    expect(secondsPerTurn(0.6) / t).toBeGreaterThan(2.5);
  });
  it("is gentler with reduced motion", () => {
    expect(orbitSpeed(true)).toBeLessThan(orbitSpeed(false));
  });
});
