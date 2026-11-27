/**
 * Gestures on a lamp in 3D: pressed and dragged up or down it sets the brightness (the room does not turn), dragged
 * sideways it turns the room as anywhere else, held still it opens its panel. Pure: which gesture a movement is,
 * and the brightness a vertical drag gives.
 */

/** Movement (px) before a press becomes a drag; under it, it is still a tap or a long press. */
export const DRAG_THRESHOLD = 8;
/** How much more vertical than horizontal a drag must be to set the brightness. */
export const VERTICAL_RATIO = 1.5;

export type DragKind = "pending" | "brightness" | "orbit";

/** What a press that moved (dx, dy px from where it went down) is: still undecided, a brightness drag, or an orbit. */
export function classifyDrag(dx: number, dy: number, threshold = DRAG_THRESHOLD): DragKind {
  if (Math.hypot(dx, dy) < threshold) return "pending";
  return Math.abs(dy) >= VERTICAL_RATIO * Math.abs(dx) ? "brightness" : "orbit";
}

/** Pixels for the whole 0..100 % range: half the stage's height, between 120 and 300 px. */
export const dragSpan = (stageHeight: number) => Math.max(120, Math.min(300, stageHeight / 2));

/** The brightness (0..100 %) after dragging `dy` px (down is positive, so up brightens) from `start` %. */
export function dragPct(start: number, dy: number, stageHeight: number): number {
  return Math.max(0, Math.min(100, Math.round(start - (dy / dragSpan(stageHeight)) * 100)));
}
