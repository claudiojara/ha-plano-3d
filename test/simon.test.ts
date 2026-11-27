import { describe, expect, it, vi } from "vitest";
import { SimonGame, SimonRunner, simonPads, WIN_LENGTH, type SimonDisplay } from "../src/simon";
import { Simulator } from "../src/simulation";
import type { Timers } from "../src/roulette";
import type { HassEntity } from "../src/types";

function fakeTimers() {
  let now = 0;
  let id = 0;
  const q: { at: number; fn: () => void; id: number }[] = [];
  return {
    set: (fn: () => void, ms: number) => (q.push({ at: now + ms, fn, id: ++id }), id),
    clear: (h: unknown) => {
      const i = q.findIndex((e) => e.id === h);
      if (i >= 0) q.splice(i, 1);
    },
    advance(ms: number) {
      const end = now + ms;
      for (;;) {
        q.sort((a, b) => a.at - b.at || a.id - b.id);
        const e = q[0];
        if (!e || e.at > end) break;
        q.shift();
        now = e.at;
        e.fn();
      }
      now = end;
    },
  } satisfies Timers & { advance(ms: number): void };
}

const seq = (vals: number[]) => {
  let i = 0;
  return () => vals[i++ % vals.length];
};

describe("SimonGame", () => {
  it("grows the sequence each round, loses on a wrong pad, wins at the full length", () => {
    const g = new SimonGame(4, seq([0.1, 0.6, 0.3, 0.9]), 3);
    g.start();
    expect(g.seq).toEqual([0]);
    expect(g.press(0)).toBe("ignored"); // still showing
    g.shown();
    expect(g.press(0)).toBe("round");
    expect(g.seq).toEqual([0, 2]);
    g.shown();
    expect(g.press(0)).toBe("ok");
    expect(g.press(2)).toBe("round");
    g.shown();
    expect(g.press(0)).toBe("ok");
    expect(g.press(2)).toBe("ok");
    expect(g.press(g.seq[2])).toBe("won");
    const h = new SimonGame(4, () => 0.1);
    h.start();
    h.shown();
    expect(h.press(3)).toBe("lost");
    expect(h.state).toBe("lost");
  });

  it("picks up to four lamps far apart", () => {
    const L = (entity: string, x: number): { entity: string; position: [number, number, number] } => ({ entity, position: [x, 0, 2] });
    expect(simonPads([L("light.a", 0)])).toEqual([]);
    expect(simonPads([L("light.a", 0), L("light.b", 0.1), L("light.c", 5), L("light.d", 2.5), L("light.e", 4.9)])).toEqual(["light.a", "light.c", "light.d", "light.b"]);
  });
});

describe("SimonRunner never talks to Home Assistant", () => {
  it("a whole game (won, and one stopped midway) only drives the display", () => {
    const callService = vi.fn(async () => undefined);
    const hass = { states: {} as Record<string, HassEntity>, callService };
    const light = (id: string): HassEntity => ({ entity_id: id, state: "on", attributes: { brightness: 200 }, last_changed: "", last_updated: "" });
    const sim = new Simulator({ "light.a": light("light.a"), "light.b": light("light.b") });
    const before = JSON.stringify(sim.states);
    const simCall = vi.spyOn(sim, "call");
    const lit: (number | null)[] = [];
    const display: SimonDisplay = { light: (p) => lit.push(p), changed: () => undefined };
    const t = fakeTimers();
    const runner = new SimonRunner(new SimonGame(2, seq([0.2, 0.7]), WIN_LENGTH), display, t);
    runner.start();
    let result: string | undefined;
    for (let round = 0; round < WIN_LENGTH && result !== "won"; round++) {
      t.advance(10_000); // the sequence is shown
      for (const pad of [...runner.game.seq]) result = runner.press(pad) as string;
    }
    expect(result).toBe("won");
    expect(lit.filter((p) => p !== null).length).toBeGreaterThan(WIN_LENGTH);
    const other = new SimonRunner(new SimonGame(2, () => 0.3), display, t);
    other.start();
    t.advance(700);
    other.stop();
    t.advance(60_000);
    expect(lit.at(-1)).toBeNull(); // the lamps are back
    expect(callService).not.toHaveBeenCalled();
    expect(simCall).not.toHaveBeenCalled();
    expect(JSON.stringify(sim.states)).toBe(before);
    expect(hass.states).toEqual({});
  });
});
