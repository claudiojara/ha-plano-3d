import { describe, expect, it } from "vitest";
import { placePopover, type PopoverInput } from "../src/popover";

const base: PopoverInput = { ax: 300, ay: 280, visible: true, w: 320, h: 300, W: 1100, H: 560, top: 60, bottom: 10 };

describe("placePopover", () => {
  it("opens to the right of the object, vertically centred on it, pointing at it", () => {
    expect(placePopover(base)).toEqual({ left: 324, top: 130, side: "right", pointer: 150 });
  });

  it("flips to the left near the right edge", () => {
    const p = placePopover({ ...base, ax: 900 });
    expect(p.side).toBe("left");
    expect(p.left).toBe(900 - 24 - 320);
    expect(p.pointer).toBe(150);
  });

  it("keeps the side it was on while that still fits (no flip-flop as the camera turns)", () => {
    expect(placePopover({ ...base, ax: 500, prev: "left" }).side).toBe("left");
    expect(placePopover({ ...base, ax: 500 }).side).toBe("right");
    // the left no longer fits: back to the right
    expect(placePopover({ ...base, ax: 200, prev: "left" }).side).toBe("right");
  });

  it("stays between the bars: an object near the top or bottom moves the pointer, not the panel out", () => {
    const high = placePopover({ ...base, ay: 70 });
    expect(high.top).toBe(60);
    expect(high.pointer).toBeNull(); // 10 px from the panel's top corner: no room for the pointer
    const low = placePopover({ ...base, ay: 500 });
    expect(low.top).toBe(560 - 10 - 300);
    expect(low.pointer).toBe(500 - 250);
  });

  it("a panel taller than the room left sits at the top", () => {
    expect(placePopover({ ...base, h: 900 }).top).toBe(60);
  });

  it("no room on either side: clamped inside the stage, no pointer", () => {
    const p = placePopover({ ...base, W: 600, ax: 290 });
    expect(p.left).toBeGreaterThanOrEqual(10);
    expect(p.left + 320).toBeLessThanOrEqual(590);
    expect(p.pointer).toBeNull();
  });

  it("an object out of view: the panel stays inside the stage, without a pointer", () => {
    const p = placePopover({ ...base, ax: 1300, ay: -40, visible: false });
    expect(p.left + 320).toBeLessThanOrEqual(1090);
    expect(p.top).toBe(60);
    expect(p.pointer).toBeNull();
  });
});
