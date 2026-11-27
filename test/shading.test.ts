import { describe, expect, it } from "vitest";
import { contactShadows, faceShade, lampShadows } from "../src/shading";
import { GENERIC_ROOM, resolveRoom } from "../src/room-config";
import { roomToConfig } from "../src/editor-model";
import { EXAMPLE_ROOM, ROOM } from "./example-room";

describe("contactShadows", () => {
  const q = contactShadows(EXAMPLE_ROOM.furniture);
  it("one soft quad per piece standing on the floor (each chair separately), about 15", () => {
    expect(q.length).toBeGreaterThanOrEqual(12);
    expect(q.length).toBeLessThanOrEqual(16);
    expect(q.filter((x) => x.name === "sillas")).toHaveLength(6);
    for (const n of ["sofá", "mesa", "librero", "mueble TV", "mesa impresora"]) expect(q.some((x) => x.name === n)).toBe(true);
  });
  it("covers each footprint with a margin and stays near the room", () => {
    const table = q.find((x) => x.name === "mesa")!;
    expect(table.x0).toBeLessThan(5.25);
    expect(table.x1).toBeGreaterThan(6.15);
    expect(table.y0).toBeLessThan(1.35);
    expect(table.y1).toBeGreaterThan(2.75);
    for (const s of q) {
      expect(s.x0).toBeGreaterThan(-0.3);
      expect(s.x1).toBeLessThan(ROOM.length + 0.3);
      expect(s.y0).toBeGreaterThan(-0.3);
      expect(s.y1).toBeLessThan(ROOM.depth + 0.3);
    }
  });
  it("chairs do not merge into one blob", () => {
    const chairs = q.filter((x) => x.name === "sillas");
    for (const a of chairs) for (const b of chairs) if (a !== b) {
      const overlap = Math.max(0, Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0)) * Math.max(0, Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0));
      expect(overlap).toBeLessThan(0.08);
    }
  });
});

describe("faceShade", () => {
  it("tops a bit lighter, sides a bit darker, bottoms darker still", () => {
    expect(faceShade(1)).toBeCloseTo(1.06);
    expect(faceShade(0)).toBeCloseTo(0.96);
    expect(faceShade(-1)).toBeLessThan(0.96);
  });
});

describe("furniture `shadow`", () => {
  it("only pieces that declare it get a contact shadow (the generic room: the TV cabinet and the sofa)", () => {
    expect(contactShadows(GENERIC_ROOM.furniture).map((q) => q.name)).toEqual(["mueble TV", "sofá"]);
    const room = resolveRoom({ size: [4, 3, 2.4], furniture: [{ name: "a", boxes: [[1, 2, 1, 2, 0, 1]] }, { name: "b", shadow: "whole", boxes: [[2.5, 3, 1, 2, 0, 1]] }] });
    expect(contactShadows(room.furniture).map((q) => q.name)).toEqual(["b"]);
  });
  it("is validated and written back by the editor", () => {
    expect(() => resolveRoom({ size: [4, 3, 2.4], furniture: [{ name: "a", shadow: "soft", boxes: [[1, 2, 1, 2, 0, 1]] }] })).toThrow(/whole or cluster/);
    expect(resolveRoom(roomToConfig(EXAMPLE_ROOM))).toStrictEqual(EXAMPLE_ROOM);
  });
});

describe("lampShadows", () => {
  it("one soft disc under each floor-standing lamp, none for wall or ceiling lamps", () => {
    const out = lampShadows([
      { position: [1, 2, 1.5], kind: "pedestal" },
      { position: [3, 1, 1.5], kind: "ufo" },
      { position: [2, 0.2, 0.9], kind: "bar" },
      { position: [1, 0, 2], kind: "sconce" },
      { position: [2, 2, 2.3], kind: "ceiling" },
      { position: [0.3, 0.3, 0.7], kind: "cube" },
    ]);
    expect(out.map((d) => [d.x, d.y])).toEqual([[1, 2], [3, 1], [2, 0.2]]);
    expect(out.every((d) => d.r > 0.2 && d.r < 0.4)).toBe(true);
  });
});
