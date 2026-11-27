/**
 * Sunlight through the windows: where the sun (sun.sun's elevation and azimuth) projects each window onto
 * the floor. Pure geometry in room coordinates (metres: x east, y south, z up); the scene draws each patch as
 * one cheap additive polygon. Only windows on the sunny side, only with the sun up.
 *
 * Wall names are the plan's, not a compass: `orientation` is the real compass bearing (degrees, clockwise
 * from north) of the plan's «north» wall direction (0 when the plan's north is the real north).
 */
import type { Opening, WallName } from "./room";

export type Vec2 = [number, number];

/** Where a patch lands: the floor, or the inner face of a wall. */
export type Surface = "floor" | WallName;

export interface SunPatch {
  /** the floor, or the wall the light reaches past the floor's edge */
  surface: Surface;
  /**
   * convex polygon on that surface, counter-clockwise or clockwise as projected: on the floor room (x, y); on a
   * wall (u along it as `wallPoint` measures it, v up), the same coordinates its openings use
   */
  points: Vec2[];
  /** per point: where it falls in the window's projection (0..1 along the window's width and height) */
  uv: Vec2[];
  /** 0..1 strength (low sun and a slanted angle are weaker) */
  strength: number;
}

export const MIN_ELEVATION = 3;

/** Unit vector from the room towards the sun, in room coordinates. */
export function sunDirection(elevation: number, azimuth: number, orientation = 0): [number, number, number] {
  const el = (elevation * Math.PI) / 180;
  const a = ((azimuth - orientation) * Math.PI) / 180;
  return [Math.sin(a) * Math.cos(el), -Math.cos(a) * Math.cos(el), Math.sin(el)];
}

const OUTWARD: Record<WallName, [number, number]> = { north: [0, -1], south: [0, 1], east: [1, 0], west: [-1, 0] };

/** A point of a wall (u along it, v up) in room coordinates. */
export function wallPoint(wall: WallName, u: number, v: number, L: number, D: number): [number, number, number] {
  if (wall === "north") return [u, 0, v];
  if (wall === "south") return [u, D, v];
  if (wall === "east") return [L, u, v];
  return [0, u, v];
}

/**
 * A point of a surface in room coordinates: the floor's (x, y), or a wall's (u, v); `lift` moves it off the
 * surface into the room (metres), so a patch drawn there does not fight with the floor or the wall.
 */
export function surfacePoint(surface: Surface, a: number, b: number, L: number, D: number, lift = 0): [number, number, number] {
  if (surface === "floor") return [a, b, lift];
  const [x, y, z] = wallPoint(surface, a, b, L, D);
  const [ox, oy] = OUTWARD[surface];
  return [x - ox * lift, y - oy * lift, z];
}

/** Size of a surface's rectangle: the floor L × D, a wall its length × the room's height. */
const surfaceSize = (s: Surface, L: number, D: number, H: number): Vec2 => (s === "floor" ? [L, D] : s === "north" || s === "south" ? [L, H] : [D, H]);

export type CoverStyle = "blind" | "curtain";

/** A window's blind or curtain: its style and how open it is (0 closed .. 1 open), by `${wall}:${index}` in the room's lists. */
export type WindowShades = Record<string, { style: CoverStyle; open: number }>;

/** A window as the light sees it: the part a blind or curtain leaves open, and that part's fraction of the window. */
export interface LitWindow {
  wall: WallName;
  index: number;
  /** the open part (the whole window without a cover) */
  o: Opening;
  /** open area / window area, 0..1 */
  open: number;
}

/**
 * The part of a window a cover leaves open, or null when it is (nearly) closed. A blind rolls down from the
 * top (the lower part stays open: v0 .. v0 + height × open); a pair of curtains closes from both sides towards the
 * middle (as the 3D model draws them). An unknown position counts as open.
 */
export function shadeOpening(o: Opening, style: CoverStyle, open: number): Opening | null {
  const k = Number.isFinite(open) ? Math.max(0, Math.min(1, open)) : 1;
  if (k < 0.01) return null;
  if (style === "curtain") {
    const mid = (o.u0 + o.u1) / 2;
    const half = ((o.u1 - o.u0) / 2) * k;
    return { ...o, u0: mid - half, u1: mid + half };
  }
  return { ...o, v1: o.v0 + (o.v1 - o.v0) * k };
}

/** The room's windows (`fill: window`) with their covers applied; closed ones are left out. */
export function litWindows(room: { walls: Record<WallName, Opening[]> }, shades: WindowShades = {}): LitWindow[] {
  const out: LitWindow[] = [];
  for (const wall of Object.keys(OUTWARD) as WallName[]) {
    (room.walls[wall] ?? []).forEach((w, index) => {
      if (w.fill !== "window") return;
      const s = shades[`${wall}:${index}`];
      const o = s ? shadeOpening(w, s.style, s.open) : w;
      if (!o) return;
      const full = (w.u1 - w.u0) * (w.v1 - w.v0);
      const open = full > 0 ? Math.min(1, ((o.u1 - o.u0) * (o.v1 - o.v0)) / full) : 0;
      if (open > 0) out.push({ wall, index, o, open });
    });
  }
  return out;
}

/** Sutherland–Hodgman: a polygon clipped to the rectangle [0, L] × [0, D]. */
export function clipToRect(poly: Vec2[], L: number, D: number): Vec2[] {
  const edges: [(p: Vec2) => number, number][] = [
    [(p) => p[0], 0],
    [(p) => -p[0], -L],
    [(p) => p[1], 0],
    [(p) => -p[1], -D],
  ];
  let out = poly;
  for (const [f, min] of edges) {
    const inp = out;
    out = [];
    for (let i = 0; i < inp.length; i++) {
      const a = inp[i]!;
      const b = inp[(i + 1) % inp.length]!;
      const ia = f(a) >= min;
      const ib = f(b) >= min;
      if (ia) out.push(a);
      if (ia !== ib) {
        const t = (min - f(a)) / (f(b) - f(a));
        out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
      }
    }
    if (!out.length) return [];
  }
  return out;
}

const area = (p: Vec2[]) => Math.abs(p.reduce((s, a, i) => s + a[0] * p[(i + 1) % p.length]![1] - p[(i + 1) % p.length]![0] * a[1], 0)) / 2;

/**
 * The patches of sunlight each window throws into the room, clipped to each surface: first on the floor, and
 * where the beam runs past the floor's edge, on the walls it travels towards (never on the window's own wall).
 * In a box every ray from the window leaves through exactly one surface, so the patches tile the beam without
 * overlapping. `shades`: blinds and curtains narrow or close their window first (shadeOpening). Empty with the
 * sun below MIN_ELEVATION or behind every window. Per window, the floor patch comes first.
 */
export function sunPatches(
  room: { size: { length: number; depth: number; height?: number }; walls: Record<WallName, Opening[]> },
  elevation: number,
  azimuth: number,
  orientation = 0,
  shades: WindowShades = {},
): SunPatch[] {
  if (!(elevation >= MIN_ELEVATION) || !Number.isFinite(azimuth)) return [];
  const { length: L, depth: D } = room.size;
  const H = room.size.height ?? 2.6;
  const d = sunDirection(elevation, azimuth, orientation);
  const out: SunPatch[] = [];
  const low = Math.min(1, Math.sin((elevation * Math.PI) / 180) * 3);
  for (const { wall, o } of litWindows(room, shades)) {
    const [ox, oy] = OUTWARD[wall];
    // how squarely the sun faces this wall (0: grazing, 1: straight in), horizontally
    const facing = (d[0] * ox + d[1] * oy) / Math.max(1e-6, Math.hypot(d[0], d[1]));
    if (facing <= 0.05) continue;
    const strength = Math.round(low * Math.min(1, facing * 1.2) * 1000) / 1000;
    // the light travels along -d: the floor, and the walls whose outward side it moves towards
    const targets: Surface[] = ["floor", ...(Object.keys(OUTWARD) as WallName[]).filter((w) => w !== wall && -(d[0] * OUTWARD[w][0] + d[1] * OUTWARD[w][1]) > 1e-6)];
    for (const surface of targets) {
      // a window point P goes to P - d·t where it meets the surface's plane (t > 0), in that surface's 2D coordinates
      const proj = (u: number, v: number): Vec2 => {
        const [x, y, z] = wallPoint(wall, u, v, L, D);
        if (surface === "floor") {
          const t = z / d[2];
          return [x - d[0] * t, y - d[1] * t];
        }
        const [sx, sy] = OUTWARD[surface];
        // plane: x = 0 / L (west / east) or y = 0 / D (north / south)
        const t = sx !== 0 ? (x - (sx > 0 ? L : 0)) / d[0] : (y - (sy > 0 ? D : 0)) / d[1];
        const px = x - d[0] * t;
        const py = y - d[1] * t;
        const pz = z - d[2] * t;
        return [sx !== 0 ? py : px, pz];
      };
      const c0 = proj(o.u0, o.v0);
      const cu = proj(o.u1, o.v0);
      const cv = proj(o.u0, o.v1);
      const c1 = proj(o.u1, o.v1);
      if (![c0, cu, cv, c1].every((p) => Number.isFinite(p[0]) && Number.isFinite(p[1]))) continue;
      const [sw, sh] = surfaceSize(surface, L, D, H);
      const pts = clipToRect([c0, cu, c1, cv], sw, sh);
      if (pts.length < 3 || area(pts) < 0.01) continue;
      // uv: solve p - c0 = s * (cu - c0) + t * (cv - c0)
      const e1: Vec2 = [cu[0] - c0[0], cu[1] - c0[1]];
      const e2: Vec2 = [cv[0] - c0[0], cv[1] - c0[1]];
      const det = e1[0] * e2[1] - e1[1] * e2[0];
      if (Math.abs(det) < 1e-9) continue;
      const uv = pts.map(([px, py]): Vec2 => {
        const qx = px - c0[0];
        const qy = py - c0[1];
        return [(qx * e2[1] - qy * e2[0]) / det, (e1[0] * qy - e1[1] * qx) / det];
      });
      out.push({ surface, points: pts, uv, strength });
    }
  }
  return out;
}

/** Warm and golden near the horizon, a paler warm white with the sun high (sRGB 0..255). */
export function sunColor(elevation: number): [number, number, number] {
  const k = Math.max(0, Math.min(1, (elevation - 5) / 30));
  return [255, Math.round(205 + 39 * k), Math.round(140 + 85 * k)];
}

/**
 * How much the weather lets the patch through (weather.* state; unknown or no weather entity: clear).
 * Cloudy, rain, snow and fog: no sharp patch at all.
 */
export function sunThrough(condition: string | undefined): number {
  if (!condition) return 1;
  if (condition === "partlycloudy") return 0.55;
  return ["sunny", "clear-night", "windy", "windy-variant", "exceptional"].includes(condition) ? 1 : ["unknown", "unavailable"].includes(condition) ? 1 : 0;
}

/** Inputs rounded so a patch is rebuilt only when it moves visibly (HA updates sun.sun every few minutes anyway). */
export function sunKey(elevation: number, azimuth: number, through: number): string {
  return `${Math.round(elevation * 2) / 2}|${Math.round(azimuth * 2) / 2}|${through}`;
}

export interface SunConfig {
  /** compass bearing (degrees, clockwise from north) of the plan's «north» wall direction */
  orientation: number;
}

/** `sun:` from the YAML: omitted = on, orientation 0; `false` = no sun patch; `{ orientation: 90 }`. */
export function resolveSun(cfg: unknown): SunConfig | null {
  if (cfg === false) return null;
  if (cfg === undefined || cfg === null || cfg === true) return { orientation: 0 };
  if (typeof cfg !== "object" || Array.isArray(cfg)) throw new Error("`sun` must be false or { orientation: degrees }");
  const o = (cfg as Record<string, unknown>).orientation ?? 0;
  for (const k of Object.keys(cfg)) if (k !== "orientation") throw new Error(`sun.${k} is unknown (use orientation)`);
  if (typeof o !== "number" || !(o >= -360 && o <= 360)) throw new Error("`sun.orientation` must be a number of degrees (-360..360)");
  return { orientation: o };
}
