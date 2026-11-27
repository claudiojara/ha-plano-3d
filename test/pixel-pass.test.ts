import { describe, expect, it } from "vitest";
import { pixelBlockCss, pixelGrid } from "../src/pixel-pass";
import { resolveConfig, resolveExperimentalStyle } from "../src/layout";

describe("experimental pixel style", () => {
  it("experimental_style: omitted or normal is the usual look; pixel turns it on; anything else is an error", () => {
    expect(resolveExperimentalStyle(undefined)).toBeUndefined();
    expect(resolveExperimentalStyle("normal")).toBeUndefined();
    expect(resolveExperimentalStyle("pixel")).toBe("pixel");
    expect(() => resolveExperimentalStyle("8bit")).toThrow("`experimental_style` must be pixel");
    expect(resolveConfig({ type: "x" } as never).experimentalStyle).toBeUndefined();
    expect(resolveConfig({ type: "x", experimental_style: "pixel" } as never).experimentalStyle).toBe("pixel");
  });

  it("a block of ~3 CSS px on a desktop card, 2.5 on a phone", () => {
    expect(pixelBlockCss(1100)).toBe(3);
    expect(pixelBlockCss(393)).toBe(2.5);
  });

  it("pixelGrid: whole device px per block, enough whole blocks to cover the canvas, and how much of the target it shows", () => {
    const g = pixelGrid(1100, 560, 3, 1);
    expect(g).toMatchObject({ block: 3, w: 367, h: 187 });
    expect(g.w * g.block).toBeGreaterThanOrEqual(1100);
    expect(g.sx).toBeCloseTo(1100 / 1101);
    expect(g.sy).toBeCloseTo(560 / 561);
    // a phone at pixel ratio 1.5: 2.5 CSS px is 3.75 device px, rounded to 4
    expect(pixelGrid(589, 690, 2.5, 1.5)).toMatchObject({ block: 4, w: 148, h: 173 });
    // exact fit: the target lines up with the canvas
    expect(pixelGrid(1200, 600, 3, 2)).toMatchObject({ block: 6, w: 200, h: 100, sx: 1, sy: 1 });
    // never below 2 device px, never an empty target
    expect(pixelGrid(1, 1, 0.5, 1)).toMatchObject({ block: 2, w: 1, h: 1 });
  });
});
