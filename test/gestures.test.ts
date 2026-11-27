import { describe, expect, it } from "vitest";
import { classifyDrag, dragPct, dragSpan } from "../src/gestures";

describe("classifyDrag", () => {
  it("under the threshold it is still a tap or a long press", () => {
    expect(classifyDrag(3, 4)).toBe("pending");
    expect(classifyDrag(0, -7)).toBe("pending");
  });
  it("clearly vertical: brightness; sideways or diagonal: the room turns", () => {
    expect(classifyDrag(2, -12)).toBe("brightness");
    expect(classifyDrag(-6, 9)).toBe("brightness");
    expect(classifyDrag(12, 2)).toBe("orbit");
    expect(classifyDrag(8, 8)).toBe("orbit");
  });
});

describe("dragPct", () => {
  it("up brightens, down dims, across half the stage for the whole range", () => {
    expect(dragSpan(560)).toBe(280);
    expect(dragPct(50, -140, 560)).toBe(100);
    expect(dragPct(50, 70, 560)).toBe(25);
    expect(dragPct(50, 0, 560)).toBe(50);
  });
  it("stays within 0..100 %, and a small stage still needs 120 px", () => {
    expect(dragPct(80, -500, 560)).toBe(100);
    expect(dragPct(20, 500, 560)).toBe(0);
    expect(dragSpan(100)).toBe(120);
    expect(dragSpan(2000)).toBe(300);
  });
});
