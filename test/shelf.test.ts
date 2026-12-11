import { describe, expect, it } from "vitest";
import { GAME_PALETTE, gameBoxes, gameLabels, type ShelfCell } from "../src/shelf";
import { EXAMPLE_ROOM } from "./example-room";

// the example home's board-game bookcase, from its example config
const BOOKCASE_CELLS = EXAMPLE_ROOM.shelf!;

const cell: ShelfCell = { x0: 0.03, x1: 0.4, y0: 0.63, y1: 1.185, z0: 0.525, z1: 0.86 };

describe("gameBoxes", () => {
  it("is deterministic for a seed and changes with the seed", () => {
    expect(gameBoxes([cell], 3)).toEqual(gameBoxes([cell], 3));
    expect(gameBoxes([cell], 3)).not.toEqual(gameBoxes([cell], 4));
  });

  it("keeps every box inside its cell, without overlaps along the shelf", () => {
    for (const seed of [1, 2, 3, 4, 5]) {
      const boxes = gameBoxes(BOOKCASE_CELLS, seed);
      for (const g of boxes) {
        const c = BOOKCASE_CELLS[g.cell];
        const [x0, x1, y0, y1, z0, z1] = g.box;
        expect(x0).toBeGreaterThanOrEqual(c.x0 - 1e-9);
        expect(x1).toBeLessThanOrEqual(c.x1 + 1e-9);
        expect(y0).toBeGreaterThanOrEqual(c.y0 - 1e-9);
        expect(y1).toBeLessThanOrEqual(c.y1 + 1e-9);
        expect(z0).toBeGreaterThanOrEqual(c.z0 - 1e-9);
        expect(z1).toBeLessThanOrEqual(c.z1 + 1e-9);
      }
      // footprints of boxes standing on the shelf floor never overlap
      for (let ci = 0; ci < BOOKCASE_CELLS.length; ci++) {
        const floor = boxes.filter((g) => g.cell === ci && Math.abs(g.box[4] - BOOKCASE_CELLS[ci].z0) < 1e-9).sort((a, b) => a.box[2] - b.box[2]);
        for (let k = 1; k < floor.length; k++) expect(floor[k].box[2]).toBeGreaterThanOrEqual(floor[k - 1].box[3] - 1e-9);
      }
    }
  });

  it("upright boxes share one height per shelf, and some cells have a horizontal stack", () => {
    const boxes = gameBoxes(BOOKCASE_CELLS, 7);
    for (let ci = 0; ci < BOOKCASE_CELLS.length; ci++) {
      const upright = boxes.filter((g) => g.cell === ci && !g.flat);
      const heights = new Set(upright.map((g) => (g.box[5] - g.box[4]).toFixed(4)));
      expect(heights.size).toBeLessThanOrEqual(1);
    }
    expect(boxes.some((g) => g.flat)).toBe(true);
    expect(boxes.filter((g) => g.flat).length).toBeLessThan(boxes.length / 3);
  });

  it("fills the shelves (dozens of games) using palette colors", () => {
    const boxes = gameBoxes(BOOKCASE_CELLS, 7);
    expect(boxes.length).toBeGreaterThan(60);
    for (const g of boxes) expect(GAME_PALETTE).toContain(g.color);
  });
});

describe("gameLabels", () => {
  it("puts a band and a stripe on each upright spine and a patch on each wide flat box, standing out of the box", () => {
    const boxes = gameBoxes(BOOKCASE_CELLS, 7);
    const labels = gameLabels(boxes);
    const upright = boxes.filter((b) => !b.flat && b.box[3] - b.box[2] >= 0.03).length;
    const flat = boxes.filter((b) => b.flat && b.box[3] - b.box[2] >= 0.08).length;
    expect(labels.length).toBe(upright * 2 + flat);
    for (const l of labels) {
      const host = boxes.find((b) => l.box[2] >= b.box[2] && l.box[3] <= b.box[3] && l.box[4] >= b.box[4] && l.box[5] <= b.box[5])!;
      expect(host).toBeDefined();
      expect(l.box[0]).toBeLessThan(host.box[0]);
      expect(l.box[1]).toBeGreaterThan(host.box[1]);
    }
  });
  it("a light box gets a dark label", () => {
    const [band] = gameLabels([{ cell: 0, box: [0, 0.3, 0, 0.06, 0, 0.3], color: 0xf1e9da, flat: false }]);
    expect(band.color).not.toBe(0xf1e9da);
  });
});
