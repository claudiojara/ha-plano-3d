import { describe, expect, it } from "vitest";
import { detectResult, nextPhase, playerRange, players, rouletteFor, startCalls } from "../src/starting-player";
import type { HassEntity } from "../src/types";

// the example home's roulette helpers and lights (src/examples/example-home.ts)
const COUNT_ENTITY = "input_number.player_count";
const COLORS_ENTITY = "input_select.player_colors";
const ROULETTE_LIGHTS = [
  "light.tv_left",
  "light.tv_right",
  "light.dining_ceiling",
  "light.floor_lamp",
  "light.dining_wall",
  "light.armchair_lamp",
  "light.cube_lamp",
  "light.tv_backlight",
];

const st = (entity_id: string, state: string, attributes: Record<string, unknown> = {}): HassEntity => ({ entity_id, state, attributes, last_changed: "", last_updated: "" });
const base = {
  [COUNT_ENTITY]: st(COUNT_ENTITY, "5.0", { min: 2, max: 9, step: 1 }),
  [COLORS_ENTITY]: st(COLORS_ENTITY, "cyan", { options: ["red", "green", "blue", "yellow", "purple", "orange", "pink", "cyan", "white"] }),
};

describe("playerRange", () => {
  it("uses the helper's min/max and its value as default, the last used value first", () => {
    expect(playerRange(base, null, COUNT_ENTITY)).toEqual({ min: 2, max: 9, value: 5 });
    expect(playerRange(base, 3, COUNT_ENTITY)).toEqual({ min: 2, max: 9, value: 3 });
    expect(playerRange(base, 42, COUNT_ENTITY)).toEqual({ min: 2, max: 9, value: 9 });
  });
  it("falls back to 2..8 and 4 players without the helper (missing or not configured); the last value still wins", () => {
    expect(playerRange({}, null, COUNT_ENTITY)).toEqual({ min: 2, max: 8, value: 4 });
    expect(playerRange(base, null)).toEqual({ min: 2, max: 8, value: 4 });
    expect(playerRange(base, 6)).toEqual({ min: 2, max: 8, value: 6 });
  });
});

describe("players", () => {
  it("are the first N colors of the colors helper, with Spanish labels", () => {
    const p = players(base, 3, COLORS_ENTITY);
    expect(p.map((x) => [x.color, x.label])).toEqual([
      ["red", "Rojo"],
      ["green", "Verde"],
      ["blue", "Azul"],
    ]);
    expect(p[2].rgb).toEqual([0, 0, 255]);
  });
  it("without the helper (missing or not configured): the built-in colors", () => {
    expect(players(base, 3).map((x) => x.color)).toEqual(["red", "green", "blue"]);
    expect(players({}, 9, COLORS_ENTITY)).toHaveLength(9);
  });
});

describe("rouletteFor", () => {
  const a = { kind: "service", name: "R", section: "Juegos", service: "script.turn_on", target: { entity_id: "script.ruleta" }, panel: "starting_player" } as const;
  it("is the action's own script, helpers and lights", () => {
    expect(rouletteFor({ ...a, count: COUNT_ENTITY, colors: COLORS_ENTITY, lights: ["light.a"] }, ["light.a", "light.b"])).toEqual({
      script: "script.ruleta",
      count: COUNT_ENTITY,
      colors: COLORS_ENTITY,
      lights: ["light.a"],
    });
  });
  it("paints all the card's lights when it lists none", () => {
    expect(rouletteFor(a, ["light.a", "light.b"])).toEqual({ script: "script.ruleta", lights: ["light.a", "light.b"] });
  });
});

describe("startCalls", () => {
  it("sets the player count helper, then runs the existing roulette script unchanged", () => {
    expect(startCalls(4, { script: "script.starting_player_roulette", count: COUNT_ENTITY })).toEqual([
      { domain: "input_number", service: "set_value", data: { entity_id: COUNT_ENTITY, value: 4 } },
      { domain: "script", service: "turn_on", data: { entity_id: "script.starting_player_roulette" } },
    ]);
  });
  it("without a count helper, only runs the script", () => {
    expect(startCalls(4, { script: "script.ruleta" })).toEqual([{ domain: "script", service: "turn_on", data: { entity_id: "script.ruleta" } }]);
  });
});

describe("detectResult", () => {
  const lit = (rgb: number[], n: number, offState: string[] = []) =>
    Object.fromEntries(ROULETTE_LIGHTS.map((id, i) => [id, i < n && !offState.includes(id) ? st(id, "on", { rgb_color: rgb }) : st(id, "off")]));
  const ps = players(base, 4, COLORS_ENTITY); // red, green, blue, yellow

  it("finds the final color when most roulette lights show the same color (Hue-converted rgb included)", () => {
    expect(detectResult({ ...base, ...lit([20, 40, 255], 8) }, ps, ROULETTE_LIGHTS)?.color).toBe("blue");
    expect(detectResult({ ...base, ...lit([255, 230, 0], 7) }, ps, ROULETTE_LIGHTS)?.color).toBe("yellow");
  });
  it("returns null during the spin (one light at a time) or when the color is not a player", () => {
    expect(detectResult({ ...base, ...lit([255, 0, 0], 1) }, ps, ROULETTE_LIGHTS)).toBeNull();
    expect(detectResult({ ...base, ...lit([0, 255, 255], 8) }, ps, ROULETTE_LIGHTS)).toBeNull(); // cyan is player 8, not in 4
  });
});

describe("nextPhase", () => {
  it("idle -> starting -> running -> done, or finished without a detected color", () => {
    expect(nextPhase("starting", "off", null)).toBe("starting");
    expect(nextPhase("starting", "on", null)).toBe("running");
    expect(nextPhase("running", "on", null)).toBe("running");
    expect(nextPhase("running", "on", { color: "red" } as any)).toBe("done");
    expect(nextPhase("running", "off", null)).toBe("finished");
    expect(nextPhase("done", "off", null)).toBe("done");
    expect(nextPhase("idle", "on", null)).toBe("idle");
  });
});
