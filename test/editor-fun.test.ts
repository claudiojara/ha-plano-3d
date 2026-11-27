import { describe, expect, it } from "vitest";
import { funFields, setFun } from "../src/editor-model";
import { resolveConfig } from "../src/layout";

describe("Opciones › Lo lúdico", () => {
  it("reads the defaults and the written keys", () => {
    expect(funFields({})).toEqual({ fun: true, residents: false, roulette: "auto", seasonal: "auto" });
    expect(funFields({ fun: false, residents: true, roulette: false, seasonal: "xmas" })).toEqual({ fun: false, residents: true, roulette: "off", seasonal: "xmas" });
    expect(funFields({ residents: [{ model: "cat" }], roulette: { colors: ["red", "blue"] }, seasonal: false })).toMatchObject({ residents: true, roulette: "on", seasonal: "off" });
  });

  it("writes back only what differs from the defaults, keeping hand-written lists and mappings", () => {
    expect(setFun({ fun: false, seasonal: "xmas" }, { fun: true, seasonal: "auto" })).toEqual({});
    expect(setFun({}, { fun: false })).toEqual({ fun: false });
    expect(setFun({}, { residents: true })).toEqual({ residents: true });
    const list = [{ name: "Nube", model: "puppy" }];
    expect(setFun({ residents: list }, { residents: true })).toEqual({ residents: list });
    expect(setFun({ residents: list }, { residents: false })).toEqual({});
    expect(setFun({ roulette: { colors: ["red", "blue"] } }, { roulette: "on" })).toEqual({ roulette: { colors: ["red", "blue"] } });
    expect(setFun({}, { roulette: "on" })).toEqual({ roulette: true });
    expect(setFun({ roulette: true }, { roulette: "off" })).toEqual({ roulette: false });
    expect(setFun({}, { seasonal: "spring" })).toEqual({ seasonal: "spring" });
    expect(setFun({}, { seasonal: "off" })).toEqual({ seasonal: false });
  });

  it("what it writes is a valid config", () => {
    for (const v of [{ fun: false }, { residents: true }, { roulette: "on" as const }, { roulette: "off" as const }, { seasonal: "halloween" as const }, { seasonal: "off" as const }]) {
      expect(() => resolveConfig({ type: "x", ...setFun({}, v) })).not.toThrow();
    }
  });
});
