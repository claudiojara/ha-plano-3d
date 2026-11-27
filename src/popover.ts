/**
 * «Panel pegado al objeto»: on a wide card a device's panel opens as a popover next to what was tapped in 3D, with a
 * small pointer towards it, and follows it when the camera moves. Pure placement math in stage pixels; the card
 * measures the panel, reads the object's projected position and applies the result.
 */

/** Below this stage width the panel stays docked (a phone's bottom sheet, a narrow column's side panel). */
export const ANCHOR_MIN_WIDTH = 740;

export type PopoverSide = "left" | "right";

export interface PopoverInput {
  /** the object's projected position in the stage (px) */
  ax: number;
  ay: number;
  /** whether that position is in front of the camera and inside the view */
  visible: boolean;
  /** the panel's size */
  w: number;
  h: number;
  /** the stage's size */
  W: number;
  H: number;
  /** room kept free at the top (the menu bar) and at the bottom (the readings strip) */
  top: number;
  bottom: number;
  /** from the stage's left and right edges */
  margin?: number;
  /** between the object and the panel (the pointer sits in it) */
  gap?: number;
  /** the side it was on: kept while it still fits, so it does not flip back and forth as the camera turns */
  prev?: PopoverSide;
}

export interface PopoverPlace {
  left: number;
  top: number;
  side: PopoverSide;
  /** the pointer's height inside the panel (px from its top), or null when it cannot point at the object */
  pointer: number | null;
}

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

/**
 * Beside the object (right by default, or the side it was on), flipping when that side has no room; vertically
 * centred on it and kept between the bars. When neither side fits, or the object is out of view, the panel is
 * clamped inside the stage and the pointer is hidden.
 */
export function placePopover(i: PopoverInput): PopoverPlace {
  const margin = i.margin ?? 10;
  const gap = i.gap ?? 24;
  const ax = clamp(i.ax, 0, i.W);
  const ay = clamp(i.ay, 0, i.H);
  const right = ax + gap;
  const leftSide = ax - gap - i.w;
  const fitsRight = right + i.w <= i.W - margin;
  const fitsLeft = leftSide >= margin;
  const order: PopoverSide[] = i.prev === "left" ? ["left", "right"] : ["right", "left"];
  let side: PopoverSide | null = null;
  for (const s of order) if ((s === "right" && fitsRight) || (s === "left" && fitsLeft)) {
    side = s;
    break;
  }
  const fits = side !== null;
  // no room on either side: the side with more room, clamped (it may cover the object a little)
  side ??= i.W - ax >= ax ? "right" : "left";
  const left = clamp(side === "right" ? right : leftSide, margin, Math.max(margin, i.W - margin - i.w));
  const lo = i.top;
  const hi = Math.max(lo, i.H - i.bottom - i.h);
  const top = clamp(ay - i.h / 2, lo, hi);
  const py = ay - top;
  const pointer = fits && i.visible && i.ax >= 0 && i.ax <= i.W && i.ay >= 0 && i.ay <= i.H && py >= 14 && py <= i.h - 14 ? py : null;
  return { left, top, side, pointer };
}
