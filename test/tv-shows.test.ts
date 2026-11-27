import { describe, expect, it } from "vitest";
import { TV_SHOWS, averageColor, duelState, tvLightCall } from "../src/tv-shows";
import type { HassEntity } from "../src/types";

describe("TV_SHOWS", () => {
  it("lists the eight shows in menu order, duel first", () => {
    expect(TV_SHOWS.map((s) => s.id)).toEqual(["duelo", "chimenea", "acuario", "estrellas", "arcade", "lluvia", "partido", "aurora"]);
  });
});

describe("duelState", () => {
  it("keeps both fighters on screen, blue left and red right", () => {
    for (let t = 0; t < 12; t += 0.05) {
      const d = duelState(t);
      for (const v of [d.a.x, d.b.x]) expect(v > 0.1 && v < 0.9).toBe(true);
      expect(d.a.x).toBeLessThan(d.b.x);
    }
  });
  it("blades clash now and then: a short white flash, otherwise dark", () => {
    const flashes = Array.from({ length: 240 }, (_, i) => duelState(i * 0.05).flash);
    expect(Math.max(...flashes)).toBeGreaterThan(0.9);
    expect(flashes.filter((f) => f > 0.5).length).toBeLessThan(flashes.length / 3);
    expect(flashes.filter((f) => f === 0).length).toBeGreaterThan(flashes.length / 3);
  });
});

describe("averageColor", () => {
  it("averages RGBA pixels (alpha ignored)", () => {
    const d = new Uint8ClampedArray([255, 0, 0, 255, 0, 0, 255, 0]);
    expect(averageColor(d)).toEqual([128, 0, 128]);
    expect(averageColor(new Uint8ClampedArray([]))).toEqual([0, 0, 0]);
  });
});

describe("tvLightCall (Luces reales siguen la TV)", () => {
  const st = (id: string, state: string): HassEntity => ({ entity_id: id, state, attributes: {}, last_changed: "", last_updated: "" });
  const states = { "light.old_lamp": st("light.old_lamp", "unavailable"), "light.tv_backlight": st("light.tv_backlight", "on") };
  const ids = ["light.old_lamp", "light.tv_backlight"];
  it("at most one call every 2 s, only to available lights", () => {
    const thr = { last: -Infinity };
    const c = tvLightCall([10, 20, 30], 1000, thr, ids, states)!;
    expect(c).toEqual({ domain: "light", service: "turn_on", data: { entity_id: ["light.tv_backlight"], rgb_color: [10, 20, 30] } });
    expect(tvLightCall([1, 2, 3], 2500, thr, ids, states)).toBeNull();
    expect(tvLightCall([1, 2, 3], 3001, thr, ids, states)).not.toBeNull();
  });
  it("nothing to send when every target is unavailable", () => {
    expect(tvLightCall([1, 2, 3], 0, { last: -Infinity }, ["light.old_lamp"], states)).toBeNull();
  });
});
