/**
 * Cheap fake shading (no shadow maps): soft contact-shadow quads under the furniture that stands on the
 * floor, and per-face tints so merged boxes read as separate pieces.
 */
import type { Box, FurnitureItem } from "./room";
import type { LightKind, RoomPosition } from "./types";

export interface ShadowQuad {
  name: string;
  x0: number;
  x1: number;
  y0: number;
  y1: number;
}


const bbox = (boxes: Box[]) => ({
  x0: Math.min(...boxes.map((b) => b[0])),
  x1: Math.max(...boxes.map((b) => b[1])),
  y0: Math.min(...boxes.map((b) => b[2])),
  y1: Math.max(...boxes.map((b) => b[3])),
});

const near = (a: Box, b: Box, gap: number) => a[0] - gap <= b[1] && b[0] - gap <= a[1] && a[2] - gap <= b[3] && b[2] - gap <= a[3];

/** Groups boxes that touch (within `gap`) into pieces. */
function clusters(boxes: Box[], gap = 0.1): Box[][] {
  const groups: Box[][] = [];
  for (const b of boxes) {
    const hits = groups.filter((g) => g.some((x) => near(x, b, gap)));
    const merged = [b, ...hits.flat()];
    for (const h of hits) groups.splice(groups.indexOf(h), 1);
    groups.push(merged);
  }
  return groups;
}

/** Floor quads (room coordinates) under each piece with a `shadow` (furniture config), grown by `margin`; "cluster" splits a piece into its groups of touching boxes (the chairs). */
export function contactShadows(furniture: FurnitureItem[], margin = 0.12): ShadowQuad[] {
  const out: ShadowQuad[] = [];
  for (const f of furniture) {
    const mode = f.shadow;
    if (!mode) continue;
    for (const piece of mode === "cluster" ? clusters(f.boxes) : [f.boxes]) {
      const b = bbox(piece);
      out.push({ name: f.name, x0: b.x0 - margin, x1: b.x1 + margin, y0: b.y0 - margin, y1: b.y1 + margin });
    }
  }
  return out;
}

/** Multiplier for a face by its normal's vertical component: tops +6 %, sides −4 %, bottoms −10 %. */
export const faceShade = (ny: number) => (ny > 0.5 ? 1.06 : ny < -0.5 ? 0.9 : 0.96);

/** Lamps that stand on the floor (a foot on it) and the radius (m) of their soft contact shadow. */
const FLOOR_LAMPS: Partial<Record<LightKind, number>> = { pedestal: 0.32, ufo: 0.34, bar: 0.24 };

export interface LampShadow {
  x: number;
  y: number;
  r: number;
}

/** A soft round shadow on the floor under each floor-standing lamp (pedestal, ufo, bar), at its foot (room x, y). */
export function lampShadows(lights: { position: RoomPosition; kind: LightKind }[]): LampShadow[] {
  return lights.flatMap((l) => {
    const r = FLOOR_LAMPS[l.kind];
    return r ? [{ x: l.position[0], y: l.position[1], r }] : [];
  });
}
