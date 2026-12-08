import { describe, expect, it } from "vitest";
import { REINDEER_WAVE, reindeerPose } from "../src/reindeer-wave";
import { SLEIGH_MS } from "../src/xmas";

const REST = { rear: 0, leg: 0, head: 0, glow: 0 };

describe("reindeerPose", () => {
  it("rests outside the close pass (and before take-off, after landing, without a flight)", () => {
    for (const k of [-1, 0, 0.1, REINDEER_WAVE.from, REINDEER_WAVE.to, 0.6, 1, Number.NaN]) expect(reindeerPose(k)).toEqual(REST);
  });
  it("lasts 2-3 s around the sleigh's close pass (its own wave at 0.36)", () => {
    const secs = ((REINDEER_WAVE.to - REINDEER_WAVE.from) * SLEIGH_MS) / 1000;
    expect(secs).toBeGreaterThanOrEqual(2);
    expect(secs).toBeLessThanOrEqual(3);
    expect(REINDEER_WAVE.from).toBeLessThan(0.36);
    expect(REINDEER_WAVE.to).toBeGreaterThan(0.36);
  });
  it("rises smoothly on its hind legs: no jump at the edges, steadily higher while getting up", () => {
    const { from, up, down, to } = REINDEER_WAVE;
    expect(reindeerPose(from + 1e-4).rear).toBeLessThan(0.01);
    expect(reindeerPose(to - 1e-4).rear).toBeLessThan(0.01);
    let prev = 0;
    for (let i = 1; i <= 10; i++) {
      const r = reindeerPose(from + ((up - from) * i) / 10).rear;
      expect(r).toBeGreaterThan(prev);
      prev = r;
    }
    expect(reindeerPose((up + down) / 2).rear).toBeCloseTo(0.5, 5);
  });
  it("waves a front leg up and down while reared (never folded back), its bulbs at full boost", () => {
    const { up, down } = REINDEER_WAVE;
    const legs: number[] = [];
    for (let i = 0; i <= 40; i++) {
      const p = reindeerPose(up + ((down - up) * i) / 40);
      legs.push(p.leg);
      expect(p.glow).toBe(1);
      expect(Math.abs(p.head)).toBeLessThan(0.4);
    }
    expect(Math.min(...legs)).toBeGreaterThan(0.6);
    expect(Math.max(...legs)).toBeLessThan(1.6);
    expect(Math.max(...legs) - Math.min(...legs)).toBeGreaterThan(0.5); // a real wave, not a raised paw
  });
  it("comes back down gently: everything shrinks towards rest as the sleigh moves away", () => {
    const { down, to } = REINDEER_WAVE;
    const a = reindeerPose(down + (to - down) * 0.25);
    const b = reindeerPose(down + (to - down) * 0.75);
    expect(b.rear).toBeLessThan(a.rear);
    expect(b.glow).toBeLessThan(a.glow);
    expect(Math.abs(b.leg)).toBeLessThan(Math.abs(a.leg) + 1e-9);
  });
});
