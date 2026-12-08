import { afterEach, describe, expect, it, vi } from "vitest";
import { canSwap, keepTrack, ModelCache, shouldPreload, SLEIGH_FILE, sleighModelUrl } from "../src/sleigh-model";

afterEach(() => vi.useRealTimers());

describe("sleighModelUrl", () => {
  it("sits next to the card's script (HACS ships every release asset into the same folder)", () => {
    expect(sleighModelUrl("https://ha.example/hacsfiles/ha-plano-3d/ha-plano-3d-card.js?v=1-v0.9.0")).toBe(`https://ha.example/hacsfiles/ha-plano-3d/${SLEIGH_FILE}`);
    expect(sleighModelUrl("http://127.0.0.1:5178/src/sleigh-model.ts")).toBe(`http://127.0.0.1:5178/src/${SLEIGH_FILE}`);
  });
  it("carries the card's version, so a cached model (HA keeps them a month) never outlives its script", () => {
    expect(sleighModelUrl("https://ha.example/hacsfiles/ha-plano-3d/ha-plano-3d-card.js?v=1-v0.9.1", "0.9.1")).toBe(`https://ha.example/hacsfiles/ha-plano-3d/${SLEIGH_FILE}?v=0.9.1`);
  });
});

describe("shouldPreload", () => {
  it("only in the countdown's last hour", () => {
    expect(shouldPreload({ kind: "clock", seconds: 1200 })).toBe(true);
    expect(shouldPreload({ kind: "days", days: 1 })).toBe(false);
    expect(shouldPreload({ kind: "christmas" })).toBe(false);
    expect(shouldPreload(null)).toBe(false);
  });
});

describe("canSwap", () => {
  it("swaps the boxes for the model only while the sleigh is still a far dot", () => {
    expect(canSwap(0)).toBe(true);
    expect(canSwap(0.15)).toBe(true);
    expect(canSwap(0.3)).toBe(false);
  });
});

describe("ModelCache", () => {
  it("loads once, however many screens ask, and keeps the model", async () => {
    const load = vi.fn(async () => "model");
    const c = new ModelCache(load);
    expect(c.ready).toBeUndefined();
    const [a, b] = await Promise.all([c.request(), c.request()]);
    expect(a).toBe("model");
    expect(b).toBe("model");
    expect(await c.request()).toBe("model");
    expect(load).toHaveBeenCalledTimes(1);
    expect(c.ready).toBe("model");
  });
  it("a failed load gives null (the boxes fly instead) and the next launch tries again", async () => {
    let fail = true;
    const load = vi.fn(async () => {
      if (fail) throw new Error("404");
      return "model";
    });
    const c = new ModelCache(load);
    expect(await c.request()).toBeNull();
    expect(c.ready).toBeUndefined();
    fail = false;
    expect(await c.request()).toBe("model");
    expect(load).toHaveBeenCalledTimes(2);
  });
  it("gives up on a load that hangs", async () => {
    vi.useFakeTimers();
    const c = new ModelCache(() => new Promise<string>(() => {}), 5000);
    const p = c.request();
    await vi.advanceTimersByTimeAsync(5001);
    expect(await p).toBeNull();
  });
});

describe("keepTrack", () => {
  it("leaves the wave to the waving arm alone and keeps the trot off it (the exporter writes every bone in both)", () => {
    expect(keepTrack("wave", "arm_r.quaternion")).toBe(true);
    expect(keepTrack("wave", "leg_0_front_l.quaternion")).toBe(false);
    expect(keepTrack("wave", "deer_1.position")).toBe(false);
    expect(keepTrack("trot", "arm_r.quaternion")).toBe(false);
    expect(keepTrack("trot", "leg_0_front_l.quaternion")).toBe(true);
    expect(keepTrack("trot", "sack.scale")).toBe(true);
    expect(keepTrack("other", "arm_r.quaternion")).toBe(true);
  });
});
