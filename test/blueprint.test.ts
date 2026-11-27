import { describe, expect, it } from "vitest";
import { BLUEPRINT, drawnStyle, gridOffsets, isMajor, ledColor, LED_OFF, loadStyle, lookOf, resolveStyle, roleOf, saveStyle, sourceColor, STYLE_KEY, warmth, type MaterialFacts } from "../src/blueprint";
import { resolveConfig } from "../src/layout";

const memStorage = (init: Record<string, string> = {}) => {
  const m = new Map(Object.entries(init));
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), m };
};

const facts = (o: Partial<MaterialFacts> = {}): MaterialFacts => ({
  type: "MeshStandardMaterial",
  visible: true,
  colorWrite: true,
  additive: false,
  custom: false,
  transparent: false,
  opacity: 1,
  emissive: 0,
  ...o,
});

describe("style config", () => {
  it("omitted is normal; normal, blueprint and blueprint_night are valid; anything else is a clear error", () => {
    expect(resolveStyle(undefined)).toBe("normal");
    expect(resolveStyle("blueprint")).toBe("blueprint");
    expect(resolveStyle("blueprint_night")).toBe("blueprint_night");
    expect(() => resolveStyle("plano")).toThrow("`style` must be normal, blueprint");
    expect(() => resolveStyle(true)).toThrow("`style` must be");
    expect(resolveConfig({ type: "x" } as never).style).toBe("normal");
    expect(resolveConfig({ type: "x", style: "blueprint_night" } as never).style).toBe("blueprint_night");
    expect(() => resolveConfig({ type: "x", style: "neon" } as never)).toThrow("`style`");
  });

  it("each browser can override the YAML value; garbage or a throwing storage falls back to it", () => {
    const s = memStorage();
    expect(loadStyle("blueprint", s)).toBe("blueprint");
    saveStyle("blueprint_night", s);
    expect(s.m.get(STYLE_KEY)).toBe("blueprint_night");
    expect(loadStyle("normal", s)).toBe("blueprint_night");
    expect(loadStyle("blueprint", memStorage({ [STYLE_KEY]: "neon" }))).toBe("blueprint");
    const broken = { getItem: () => { throw new Error("denied"); }, setItem: () => { throw new Error("denied"); } };
    expect(loadStyle("normal", broken)).toBe("normal");
    expect(() => saveStyle("blueprint", broken)).not.toThrow();
    expect(loadStyle("normal", null)).toBe("normal");
  });
});

describe("drawnStyle", () => {
  it("blueprint always, blueprint_night only at night, normal never", () => {
    expect(drawnStyle("blueprint", false, false)).toBe("blueprint");
    expect(drawnStyle("blueprint", true, false)).toBe("blueprint");
    expect(drawnStyle("blueprint_night", true, false)).toBe("blueprint");
    expect(drawnStyle("blueprint_night", false, false)).toBe("normal");
    expect(drawnStyle("normal", true, false)).toBe("normal");
  });
  it("blueprint_night waits as normal while day/night is not known yet (nothing built on a daytime load)", () => {
    expect(drawnStyle("blueprint_night", undefined, false)).toBe("normal");
    expect(drawnStyle("blueprint", undefined, false)).toBe("blueprint");
  });
  it("experimental_style: pixel wins", () => {
    expect(drawnStyle("blueprint", true, true)).toBe("normal");
    expect(drawnStyle("blueprint_night", true, true)).toBe("normal");
  });
});

describe("roleOf", () => {
  it("restyles lit materials only: unlit, additive, hidden and shader-patched ones keep their look", () => {
    expect(roleOf(facts())).toBe("surface");
    expect(roleOf(facts({ type: "MeshLambertMaterial" }))).toBe("surface");
    expect(roleOf(facts({ type: "MeshBasicMaterial" }))).toBe("keep"); // LEDs, TV picture, outlines, decals
    expect(roleOf(facts({ type: "SpriteMaterial" }))).toBe("keep");
    expect(roleOf(facts({ additive: true }))).toBe("keep");
    expect(roleOf(facts({ type: "MeshBasicMaterial", visible: false }))).toBe("keep"); // tap targets
    expect(roleOf(facts({ visible: false }))).toBe("keep");
    expect(roleOf(facts({ colorWrite: false }))).toBe("keep");
    expect(roleOf(facts({ custom: true }))).toBe("keep"); // the printer's reveal shader
    expect(roleOf(facts({ tag: "keep" }))).toBe("keep");
    expect(roleOf(facts({ type: "MeshBasicMaterial", tag: "hide" }))).toBe("hide");
  });

  it("a device's own faint emissive (0.12 × a white body) is a surface, not a light source", () => {
    expect(roleOf(facts({ type: "MeshLambertMaterial", emissive: 0.12 }))).toBe("surface");
    expect(warmth(0.12, false)).toBe(0);
  });

  it("window glass (dark blue emissive) is glass when tagged and never a light source", () => {
    const glass = facts({ transparent: true, opacity: 0.55, emissive: 0x2c / 255 / 4, tag: "glass" });
    expect(roleOf(glass)).toBe("glass");
    expect(roleOf({ ...glass, tag: undefined })).toBe("surface");
  });

  it("lamp shades: blue while off, warm while lit even when dim", () => {
    expect(roleOf(facts({ tag: "light", emissive: 0 }))).toBe("surface");
    expect(roleOf(facts({ tag: "light", emissive: 0.2 }))).toBe("light");
    expect(warmth(0.2, true)).toBeGreaterThanOrEqual(0.75);
    expect(warmth(3, true)).toBe(1);
    // an untagged strongly emissive body (the pumpkin) warms up gradually
    expect(roleOf(facts({ emissive: 0.3 }))).toBe("light");
    expect(warmth(0.3, false)).toBeGreaterThan(0);
    expect(warmth(0.3, false)).toBeLessThan(1);
  });
});

describe("colours and opacity", () => {
  it("a lit source is warm white tinted towards the lamp's hue, mixed with the blue by warmth", () => {
    const fill: [number, number, number] = [0, 0, 1];
    const warm: [number, number, number] = [1, 1, 0.8];
    expect(sourceColor(fill, warm, [1, 0, 0], 0)).toEqual(fill);
    const red = sourceColor(fill, warm, [0.5, 0, 0], 1, 0.4);
    expect(red[0]).toBeCloseTo(1);
    expect(red[1]).toBeCloseTo(0.6);
    expect(red[2]).toBeCloseTo(0.48);
    expect(sourceColor(fill, warm, [0, 0, 0], 1)).toEqual(warm);
  });

  it("surfaces are translucent with edges; both fade with the original (the wall cutaway)", () => {
    expect(lookOf("surface", false, 0.3)).toEqual({ fill: BLUEPRINT.fillOpacity, edge: BLUEPRINT.edgeOpacity });
    const faded = lookOf("surface", true, 0.07);
    expect(faded.fill).toBeCloseTo(BLUEPRINT.fillOpacity * 0.07);
    expect(faded.edge).toBeCloseTo(BLUEPRINT.edgeOpacity * 0.07);
  });

  it("glass is almost clear; a fully lit source is opaque without edges", () => {
    expect(lookOf("glass", true, 0.55)).toEqual({ fill: BLUEPRINT.glassOpacity, edge: BLUEPRINT.edgeOpacity });
    expect(lookOf("glass", true, 0.055).fill).toBeCloseTo(BLUEPRINT.glassOpacity * 0.1);
    expect(lookOf("light", false, 1, 1)).toEqual({ fill: 1, edge: 0 });
    expect(lookOf("light", false, 1, 0)).toEqual({ fill: BLUEPRINT.fillOpacity, edge: BLUEPRINT.edgeOpacity });
  });
});

describe("grid", () => {
  it("lines every step within ±half, through the room's corner; majors every metre from it", () => {
    const xs = gridOffsets(2, 0.5, -1.2);
    expect(xs[0]).toBeCloseTo(-1.7);
    expect(xs).toContain(-1.2);
    expect(xs.at(-1)).toBeCloseTo(1.8);
    expect(xs.every((x) => x >= -2 && x <= 2)).toBe(true);
    expect(isMajor(-0.2, -1.2)).toBe(true);
    expect(isMajor(-0.7, -1.2)).toBe(false);
    expect(xs.filter((x) => isMajor(x, -1.2))).toHaveLength(4); // -1.2, -0.2, 0.8, 1.8
  });
});

describe("editor: Opciones › Estilo", () => {
  it("reads the YAML style (normal when omitted or unknown) and writes it back omitting the default", async () => {
    const { styleField, setStyleField } = await import("../src/editor-model");
    expect(styleField({})).toBe("normal");
    expect(styleField({ style: "blueprint_night" })).toBe("blueprint_night");
    expect(styleField({ style: "neon" })).toBe("normal");
    expect(setStyleField({ title: "x" }, "blueprint")).toEqual({ title: "x", style: "blueprint" });
    expect(setStyleField({ style: "blueprint" }, "normal")).toEqual({});
    expect(setStyleField({ style: "blueprint" }, undefined)).toEqual({ style: "blueprint" });
  });
});

describe("ledColor", () => {
  const fill: [number, number, number] = [0.1, 0.2, 0.4];
  it("draws a dark LED in the sheet's blue", () => {
    expect(ledColor([0.005, 0.005, 0.006], fill)).toEqual(fill);
    expect(ledColor([0, 0, 0], fill)).toEqual(fill);
  });
  it("keeps a lit LED's own colour, even a dim one", () => {
    expect(ledColor([0.8, 0.1, 0], fill)).toEqual([0.8, 0.1, 0]);
    expect(ledColor([LED_OFF, 0, 0], fill)).toEqual([LED_OFF, 0, 0]);
  });
});
