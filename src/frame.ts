/**
 * Reframing the 3D view around what covers part of the card (the phone's bar, a menu, a sheet, a light's
 * panel): pure math for SalonScene.setFrameInsets, which applies it with PerspectiveCamera.setViewOffset.
 */
/** Space panels take from each edge of the card, in CSS px. */
export interface FrameInsets {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

/**
 * View offset (px) and zoom that center the room in the free part of a `width` × `height` card: the projection
 * moves by the distance between the card's center and the free area's center, and zooms out to the free
 * area's size (never below 0.55). A free area under 30 % of the card is not worth reframing for (a full sheet).
 */
export function frameFor(width: number, height: number, i: FrameInsets): { x: number; y: number; zoom: number } {
  const fw = width - i.left - i.right;
  const fh = height - i.top - i.bottom;
  if (width <= 0 || height <= 0 || fw <= 0 || fh <= 0 || (fw * fh) / (width * height) < 0.3 || (i.top === 0 && i.right === 0 && i.bottom === 0 && i.left === 0)) return { x: 0, y: 0, zoom: 1 };
  const cx = i.left + fw / 2;
  const cy = i.top + fh / 2;
  // the offset is applied after the zoom (in the zoomed image), so it is a plain pixel shift
  const zoom = Math.max(0.55, Math.min(1, Math.min(fw / width, fh / height) * 1.08));
  return { x: Math.round(width / 2 - cx), y: Math.round(height / 2 - cy), zoom: Math.round(zoom * 1000) / 1000 };
}
