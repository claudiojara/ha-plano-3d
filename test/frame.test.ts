import { describe, expect, it } from "vitest";
import { frameFor } from "../src/frame";

const none = { top: 0, right: 0, bottom: 0, left: 0 };

describe("frameFor", () => {
  it("leaves the view alone with nothing covering it", () => {
    expect(frameFor(1100, 560, none)).toEqual({ x: 0, y: 0, zoom: 1 });
  });

  it("a popover on the right moves the room left and zooms out to the free width", () => {
    const f = frameFor(1100, 560, { ...none, right: 290 });
    expect(f.x).toBe(145); // positive offset: the picture moves left
    expect(f.y).toBe(0);
    expect(f.zoom).toBeCloseTo((810 / 1100) * 1.08, 2);
  });

  it("a half sheet on the phone moves the room up into the top part", () => {
    const f = frameFor(393, 460, { ...none, bottom: 57 + 212 });
    expect(f.y).toBe(Math.round(230 - (460 - 269) / 2));
    expect(f.x).toBe(0);
    expect(f.zoom).toBe(0.55); // never smaller than this
  });

  it("does not reframe into a sliver (a full-height sheet)", () => {
    expect(frameFor(393, 460, { ...none, bottom: 420 })).toEqual({ x: 0, y: 0, zoom: 1 });
  });
});
