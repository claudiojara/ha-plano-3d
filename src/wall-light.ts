/**
 * "Luz en paredes": where each light tints the walls. Pure geometry in room coordinates; the scene
 * draws one additive radial decal per entry and colors it with the light's current output.
 */
import type { LightKind, RoomPosition } from "./types";

/** Room size in metres (x length, y depth, z height). */
export type RoomSize = { readonly length: number; readonly depth: number; readonly height: number };

export type WallName = "north" | "south" | "east" | "west";

export interface WallDecal {
  wall: WallName;
  /** point on the inner face of the wall, room coordinates */
  center: RoomPosition;
  /** decal side in metres (farther lights spread wider) */
  size: number;
  /** 0..1 multiplier of the light's pool opacity (weaker with distance) */
  strength: number;
}

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

/** Up to `max` nearest walls of a room of `size` within `reach` metres of the light, nearest first. */
export function wallDecals([x, y, z]: RoomPosition, size: RoomSize, reach = 1.6, max = 2): WallDecal[] {
  const { length: L, depth: D, height: H } = size;
  const zc = clamp(z, 0.4, H - 0.2);
  const walls: { wall: WallName; d: number; center: RoomPosition }[] = [
    { wall: "north", d: y, center: [clamp(x, 0.3, L - 0.3), 0, zc] },
    { wall: "south", d: D - y, center: [clamp(x, 0.3, L - 0.3), D, zc] },
    { wall: "west", d: x, center: [0, clamp(y, 0.3, D - 0.3), zc] },
    { wall: "east", d: L - x, center: [L, clamp(y, 0.3, D - 0.3), zc] },
  ];
  return walls
    .filter((w) => w.d <= reach)
    .sort((a, b) => a.d - b.d)
    .slice(0, max)
    .map((w) => ({ wall: w.wall, center: w.center, size: 0.9 + Math.max(0, w.d) * 1.3, strength: 1 - 0.75 * (Math.max(0, w.d) / reach) }));
}

export interface LightDecal {
  wall: WallName | "ceiling";
  center: RoomPosition;
  size: number;
  strength: number;
  /** "fan": upward wash starting just below the fixture (sconces on their own wall) */
  shape: "radial" | "fan";
  /** height / width of the decal */
  aspect: number;
}

/** Fixtures whose light goes mostly up (frosted bowls, open drums, the UFO lamp). */
const UPLIGHTS: LightKind[] = ["sconce", "pedestal", "ufo"];

/**
 * All decals of one light: its nearest walls (a sconce's own wall gets an asymmetric upward fan, like
 * the real frosted quarter-sphere sconces) plus, for up-lights, a pool on the ceiling above it.
 */
export function lightDecals(p: RoomPosition, kind: LightKind, size: RoomSize): LightDecal[] {
  const out: LightDecal[] = wallDecals(p, size).map((d) => {
    const own = kind === "sconce" && d.strength > 0.95;
    // soft round decal, squashed so it does not spill far above the wall top
    if (!own) return { ...d, shape: "radial" as const, aspect: Math.max(0.25, Math.min(1.2, (2 * (size.height - d.center[2]) + 0.5) / d.size)) };
    // fan: bottom 10 cm below the fixture, reaching up to the ceiling (the ceiling decal continues it)
    const fan = 1.1;
    const bottom = p[2] - 0.1;
    const aspect = Math.max(0.3, Math.min(1.6, (size.height - 0.01 - bottom) / fan));
    const zc = bottom + (fan * aspect) / 2;
    return { ...d, center: [d.center[0], d.center[1], zc] as RoomPosition, size: fan, strength: 1, shape: "fan" as const, aspect };
  });
  if (UPLIGHTS.includes(kind)) {
    const gap = Math.max(0.1, size.height - p[2]);
    // a wall sconce throws its pool a little into the room, not onto the wall line
    const own = kind === "sconce" ? wallDecals(p, size)[0] : undefined;
    const push = 0.35;
    const cx = own?.wall === "west" ? p[0] + push : own?.wall === "east" ? p[0] - push : p[0];
    const cy = own?.wall === "north" ? p[1] + push : own?.wall === "south" ? p[1] - push : p[1];
    out.push({ wall: "ceiling", center: [cx, cy, size.height], size: 0.8 + gap * 1.4, strength: kind === "sconce" ? 0.85 : 0.7, shape: "radial", aspect: 1 });
  }
  return out;
}
