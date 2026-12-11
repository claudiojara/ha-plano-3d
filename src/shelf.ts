/**
 * Board-game bookcase contents: tidy rows of upright game boxes (one height per shelf) plus a few
 * horizontal stacks, generated deterministically from a seed for the room's `shelf` cells. Rendered as one
 * InstancedMesh.
 */
import { hash } from "./effects";
import type { Box } from "./room";

/** A bookcase cell to fill with game boxes (room coordinates; `room: shelf: [{ box, stacks_only }]`). */
export interface ShelfCell {
  x0: number;
  x1: number;
  y0: number;
  y1: number;
  z0: number;
  z1: number;
  /** only horizontal stacks (top of the bookcase) */
  stacksOnly?: boolean;
}

/** Harmonious, varied box colors (muted jewel tones + a few light ones). */
export const GAME_PALETTE = [0x2f4b7c, 0x665191, 0xa05195, 0xd45087, 0xf95d6a, 0xff7c43, 0xffa600, 0x3a7d44, 0x2a9d8f, 0xe9c46a, 0x264653, 0xe76f51, 0xf1e9da, 0x8ab6d6, 0x5c3d2e, 0x1d3557];

export interface GameBox {
  cell: number;
  box: Box;
  color: number;
  flat: boolean;
}

export function gameBoxes(cells: ShelfCell[], seed = 1): GameBox[] {
  const out: GameBox[] = [];
  let r = 0;
  const rnd = (a: number, b: number) => a + (b - a) * hash(seed, r++, 97);
  const color = () => GAME_PALETTE[Math.floor(hash(seed, r++, 13) * GAME_PALETTE.length)];

  const stack = (ci: number, c: ShelfCell, y: number, width: number) => {
    const levels = Math.max(1, Math.min(3, Math.floor((c.z1 - c.z0) / 0.075)));
    const count = c.stacksOnly ? 1 + Math.floor(rnd(0, levels)) : Math.max(2, Math.min(levels, 2 + Math.floor(rnd(0, 2))));
    let z = c.z0;
    for (let k = 0; k < count; k++) {
      const th = rnd(0.05, 0.075);
      if (z + th > c.z1) break;
      const d = Math.min(c.x1 - c.x0, rnd(0.28, 0.36));
      const inset = rnd(0, 0.02);
      const y0 = y + inset / 2;
      out.push({ cell: ci, box: [c.x1 - d, c.x1, y0, Math.min(y0 + width - inset, c.y1), z, z + th], color: color(), flat: true });
      z += th;
    }
  };

  cells.forEach((c, ci) => {
    if (c.stacksOnly) {
      let y = c.y0;
      while (y + 0.22 <= c.y1) {
        const w = Math.min(c.y1 - y, rnd(0.22, 0.34));
        stack(ci, c, y, w);
        y += w + rnd(0.02, 0.08);
      }
      return;
    }
    const h = (c.z1 - c.z0) * rnd(0.8, 0.93);
    const wantStack = ci % 4 === 0;
    const stackAtStart = hash(seed, ci, 6) < 0.5;
    let y = c.y0;
    let yEnd = c.y1;
    if (wantStack) {
      const w = Math.min(0.3, (c.y1 - c.y0) * 0.5);
      if (stackAtStart) {
        stack(ci, c, y, w);
        y += w + 0.004;
      } else {
        stack(ci, c, yEnd - w, w);
        yEnd -= w + 0.004;
      }
    }
    for (;;) {
      const th = rnd(0.045, 0.1);
      if (y + th > yEnd) break;
      const d = Math.min(c.x1 - c.x0, rnd(0.26, 0.36));
      out.push({ cell: ci, box: [c.x1 - d, c.x1, y, y + th, c.z0, c.z0 + h], color: color(), flat: false });
      y += th + 0.003;
    }
  });
  return out;
}

/** A label on a game box's spine: a band across an upright box, a patch on the side of a flat one. */
export interface GameLabel {
  box: Box;
  color: number;
}

const LIGHT_LABEL = 0xf1e9da;
const DARK_LABEL = 0x264653;
const STRIPE = 0x1d1d1d;

/** sRGB luminance (0..1) of a 0xRRGGBB colour */
const luma = (c: number) => (0.2126 * ((c >> 16) & 255) + 0.7152 * ((c >> 8) & 255) + 0.0722 * (c & 255)) / 255;

/**
 * The labels of the game boxes (drawn on both faces across the shelf, so it does not matter which way the bookcase
 * faces; they stand out 1.5 mm): on an upright box a light band at two thirds of its height and a thin dark
 * stripe near the foot; on a flat one a patch in the middle of its side. A light box gets a dark label.
 */
export function gameLabels(boxes: GameBox[]): GameLabel[] {
  const out: GameLabel[] = [];
  const e = 0.0015;
  for (const g of boxes) {
    const [x0, x1, y0, y1, z0, z1] = g.box;
    const w = y1 - y0;
    const h = z1 - z0;
    const label = luma(g.color) > 0.62 ? DARK_LABEL : LIGHT_LABEL;
    if (g.flat) {
      if (w < 0.08) continue;
      out.push({ box: [x0 - e, x1 + e, y0 + w * 0.28, y1 - w * 0.28, z0 + h * 0.3, z1 - h * 0.3], color: label });
      continue;
    }
    if (w < 0.03) continue;
    out.push({ box: [x0 - e, x1 + e, y0 + 0.004, y1 - 0.004, z0 + h * 0.6, z0 + h * 0.74], color: label });
    out.push({ box: [x0 - e, x1 + e, y0 + 0.004, y1 - 0.004, z0 + h * 0.1, z0 + h * 0.13], color: STRIPE });
  }
  return out;
}
