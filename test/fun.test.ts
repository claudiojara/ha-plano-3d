import { describe, expect, it } from "vitest";
import { funParts, resolveFun, type FunInput } from "../src/fun";
import { resolveConfig } from "../src/layout";
import { EXAMPLE_HOME } from "../src/examples/example-home";

const base: FunInput = { fun: true, residents: 1, roulette: { offered: "auto" }, scriptRoulette: false, paintable: 3, simulating: true, simonPads: 4 };

describe("fun", () => {
  it("defaults to on and only takes a boolean", () => {
    expect(resolveFun(undefined)).toBe(true);
    expect(resolveFun(false)).toBe(false);
    expect(() => resolveFun("no")).toThrow(/fun/);
  });

  it("fun: false turns off residents, the own roulette, Simon and Modo vivo", () => {
    expect(funParts(base)).toEqual({ residents: true, roulette: true, simon: true, live: true });
    expect(funParts({ ...base, fun: false })).toEqual({ residents: false, roulette: false, simon: false, live: false });
  });

  it("each part needs its ingredients", () => {
    expect(funParts({ ...base, residents: 0 }).residents).toBe(false);
    // the own roulette: not with roulette: false, nor (auto) beside a script roulette, nor without colour lights
    expect(funParts({ ...base, roulette: null }).roulette).toBe(false);
    expect(funParts({ ...base, scriptRoulette: true }).roulette).toBe(false);
    expect(funParts({ ...base, scriptRoulette: true, roulette: { offered: "always" } }).roulette).toBe(true);
    expect(funParts({ ...base, paintable: 0 }).roulette).toBe(false);
    // Simon: only while simulating, with two lamps or more
    expect(funParts({ ...base, simulating: false }).simon).toBe(false);
    expect(funParts({ ...base, simonPads: 1 }).simon).toBe(false);
  });

  it("resolveConfig validates the new keys and keeps the owner's config as it was", () => {
    const c = resolveConfig({ type: "x", fun: false, residents: [{ name: "Nube", model: "puppy", color: "#d8c0a0" }], roulette: { colors: ["red", "blue"], view: "table" }, seasonal: "xmas" });
    expect(c.fun).toBe(false);
    expect(c.residents).toEqual([{ id: "resident_1", model: "puppy", name: "Nube", color: [216, 192, 160] }]);
    expect(c.roulette?.config.colors).toEqual(["red", "blue"]);
    expect(c.seasonal).toEqual({ mode: "force", season: "xmas" });
    expect(() => resolveConfig({ type: "x", fun: "yes" as unknown as boolean })).toThrow(/fun/);
    const owner = resolveConfig({ type: "x", ...EXAMPLE_HOME });
    expect(owner.fun).toBe(true);
    expect(owner.residents).toEqual([]);
    expect(owner.seasonal).toEqual({ mode: "auto" });
  });
});
