/**
 * Daylight near the windows: by day every window lets in soft skylight, not only the one the sun shines
 * through, so the floor in front of each window is a little brighter (a north window too, and on a cloudy day).
 * Pure: each window's glow is a quad on the floor, from the wall into the room, a bit wider than the open part of
 * the window; the scene draws them as one static additive mesh with a gradient fading away from the wall and at
 * the sides. Nothing on the window's own wall (the light goes in, it does not light the wall around it).
 */
import type { WallName } from "./room";
import type { LitWindow, Vec2 } from "./sun-patch";
import { wallPoint } from "./sun-patch";

export interface WindowGlow {
  wall: WallName;
  /** floor quad (room x, y): along the wall (start, end), then into the room (end, start) */
  points: [Vec2, Vec2, Vec2, Vec2];
  /** 0..1: sky × the open part of the window */
  strength: number;
}

/** cool, neutral daylight (sRGB 0..255) */
export const SKY_COLOR: [number, number, number] = [222, 233, 255];

const INWARD: Record<WallName, Vec2> = { north: [0, 1], south: [0, -1], east: [-1, 0], west: [1, 0] };

/**
 * How much skylight the weather lets in (weather.* state): clear 1, partly cloudy 0.85, cloudy 0.7, rain,
 * snow, hail and fog 0.5; unknown or no weather entity: 1.
 */
export function skyThrough(condition: string | undefined): number {
  if (!condition || ["sunny", "clear-night", "windy", "exceptional", "unknown", "unavailable"].includes(condition)) return 1;
  if (condition === "partlycloudy") return 0.85;
  if (condition === "cloudy" || condition === "windy-variant") return 0.7;
  return 0.5;
}

/** below this the skylight is the dawn / dusk minimum; from FULL_SKY it is full */
const DAWN = 0.35;
const FULL_SKY = 15;

/**
 * Weak at dawn and dusk, full from FULL_SKY degrees of sun elevation up. Unknown elevation (no sun.sun with
 * the Día view forced): full; a sun below the horizon (Día forced at night): the dawn minimum.
 */
export function skyRamp(elevation: number): number {
  if (!Number.isFinite(elevation)) return 1;
  const k = Math.max(0, Math.min(1, elevation / FULL_SKY));
  return Math.round((DAWN + (1 - DAWN) * k * k * (3 - 2 * k)) * 1000) / 1000;
}

/** Inputs rounded so the glow is rebuilt only when it changes visibly (the elevation matters only up to FULL_SKY). */
export function skyKey(elevation: number, through: number): string {
  const el = Number.isFinite(elevation) ? Math.round(Math.max(-1, Math.min(FULL_SKY, elevation))) : "?";
  return `${el}|${through}`;
}

/**
 * One glow per lit window (litWindows: covers already applied), `sky` = skyThrough × skyRamp. The quad is the
 * open part of the window widened by up to 0.25 m a side (inside the wall), and reaches 1.2–1.6 m into the room
 * (taller openings reach further), at most 60 % of the room's depth that way.
 */
export function windowGlows(room: { size: { length: number; depth: number } }, windows: LitWindow[], sky: number): WindowGlow[] {
  if (!(sky > 0)) return [];
  const { length: L, depth: D } = room.size;
  const out: WindowGlow[] = [];
  for (const { wall, o, open } of windows) {
    const width = o.u1 - o.u0;
    const span = wall === "north" || wall === "south" ? L : D;
    const across = wall === "north" || wall === "south" ? D : L;
    const margin = Math.min(0.25, width * 0.3);
    const a = Math.max(0, o.u0 - margin);
    const b = Math.min(span, o.u1 + margin);
    const depth = Math.min(Math.max(1.2, Math.min(1.6, 1 + 0.4 * (o.v1 - o.v0))), across * 0.6);
    const [ix, iy] = INWARD[wall];
    const p = (u: number, d: number): Vec2 => {
      const [x, y] = wallPoint(wall, u, 0, L, D);
      return [x + ix * d, y + iy * d];
    };
    const strength = Math.round(sky * open * 1000) / 1000;
    if (b - a < 0.05 || strength <= 0) continue;
    out.push({ wall, points: [p(a, 0), p(b, 0), p(b, depth), p(a, depth)], strength });
  }
  return out;
}
