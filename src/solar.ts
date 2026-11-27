/**
 * Where the sun is at any moment (not only now, which is all sun.sun says), and when it shines through one window
 * for the rest of today: «Si la abres, entra sol hasta las 11:20» in a blind's or curtain's panel.
 *
 * The position is NOAA's general solar position approximation (fractional-year series for the equation of time
 * and the declination; good to a fraction of a degree, plenty to say when a patch of sun leaves a room). The
 * patch itself is sun-patch.ts's geometry with that window fully open and every other one closed.
 */
import { MIN_ELEVATION, sunPatches, type WindowShades } from "./sun-patch";
import type { Opening, WallName } from "./room";

const RAD = Math.PI / 180;

/** The sun's elevation above the horizon and azimuth (clockwise from north), in degrees, at `ms` (epoch) seen from lat, lon. */
export function solarPosition(ms: number, lat: number, lon: number): { elevation: number; azimuth: number } {
  const d = new Date(ms);
  const start = Date.UTC(d.getUTCFullYear(), 0, 1);
  const doy = Math.floor((ms - start) / 86400_000) + 1;
  const hours = d.getUTCHours() + d.getUTCMinutes() / 60 + d.getUTCSeconds() / 3600;
  const days = (Date.UTC(d.getUTCFullYear() + 1, 0, 1) - start) / 86400_000;
  const g = ((2 * Math.PI) / days) * (doy - 1 + (hours - 12) / 24);
  const eqtime = 229.18 * (0.000075 + 0.001868 * Math.cos(g) - 0.032077 * Math.sin(g) - 0.014615 * Math.cos(2 * g) - 0.040849 * Math.sin(2 * g));
  const decl = 0.006918 - 0.399912 * Math.cos(g) + 0.070257 * Math.sin(g) - 0.006758 * Math.cos(2 * g) + 0.000907 * Math.sin(2 * g) - 0.002697 * Math.cos(3 * g) + 0.00148 * Math.sin(3 * g);
  // true solar time (minutes) and the hour angle (degrees; 0 at solar noon)
  const tst = hours * 60 + eqtime + 4 * lon;
  const ha = (tst / 4 - 180) * RAD;
  const phi = lat * RAD;
  const cosZ = Math.max(-1, Math.min(1, Math.sin(phi) * Math.sin(decl) + Math.cos(phi) * Math.cos(decl) * Math.cos(ha)));
  const elevation = 90 - Math.acos(cosZ) / RAD;
  const az = Math.atan2(Math.sin(ha), Math.cos(ha) * Math.sin(phi) - Math.tan(decl) * Math.cos(phi)) / RAD + 180;
  return { elevation, azimuth: ((az % 360) + 360) % 360 };
}

/** Milliseconds from `ms` to the next midnight in that time zone (the browser's when unknown or invalid). */
export function msToMidnight(ms: number, timeZone?: string): number {
  let h: number, m: number, s: number;
  try {
    const parts = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23", ...(timeZone ? { timeZone } : {}) }).formatToParts(new Date(ms));
    const get = (t: string) => Number(parts.find((p) => p.type === t)?.value);
    [h, m, s] = [get("hour"), get("minute"), get("second")];
    if (![h, m, s].every(Number.isFinite)) throw new Error("parts");
  } catch {
    const d = new Date(ms);
    [h, m, s] = [d.getHours(), d.getMinutes(), d.getSeconds()];
  }
  return Math.max(60_000, 86400_000 - ((h * 60 + m) * 60 + s) * 1000);
}

export type WindowSun =
  /** the sun is down: nothing to say */
  | { kind: "night" }
  /** sun comes in now, until `until` (epoch ms) */
  | { kind: "now"; until: number }
  /** no sun now, but later today from `from` to `until` */
  | { kind: "later"; from: number; until: number }
  /** no more sun through this window today */
  | { kind: "none" };

/**
 * How much sun counts as «entra sol»: the patches' area (m², floor and walls) weighted by their strength. A high
 * or grazing sun leaves a thin, faint sliver by the wall that nobody would call sun in the room.
 */
export const SUN_AREA = 0.15;

const polyArea = (p: readonly [number, number][]) => Math.abs(p.reduce((s, a, i) => s + a[0] * p[(i + 1) % p.length]![1] - p[(i + 1) % p.length]![0] * a[1], 0)) / 2;
const STEP = 5 * 60_000;

type SunRoom = { size: { length: number; depth: number; height?: number }; walls: Record<WallName, Opening[]> };

/**
 * Whether the sun reaches into the room through one window (by its wall and index in the room's lists) at a moment
 * (epoch ms), with that window fully open and the room's other windows closed: on the floor or a wall, at least
 * SUN_AREA. `orientation`: sun.orientation (where the plan's north wall really faces).
 */
export function windowSunny(room: SunRoom, wall: WallName, index: number, orientation: number, lat: number, lon: number): (t: number) => boolean {
  const shades: WindowShades = {};
  for (const w of Object.keys(room.walls) as WallName[])
    room.walls[w].forEach((o, i) => {
      if (o.fill === "window") shades[`${w}:${i}`] = { style: "blind", open: w === wall && i === index ? 1 : 0 };
    });
  return (t: number) => {
    const p = solarPosition(t, lat, lon);
    if (p.elevation < MIN_ELEVATION) return false;
    return sunPatches(room, p.elevation, p.azimuth, orientation, shades).reduce((sum, s) => sum + polyArea(s.points) * s.strength, 0) >= SUN_AREA;
  };
}

/**
 * Sun through one window from `now` to `end` (epoch ms, e.g. midnight), in 5-minute steps (windowSunny).
 */
export function windowSunToday(room: SunRoom, wall: WallName, index: number, orientation: number, lat: number, lon: number, now: number, end: number): WindowSun {
  if (solarPosition(now, lat, lon).elevation < 0) return { kind: "night" };
  const sunny = windowSunny(room, wall, index, orientation, lat, lon);
  let from: number | null = sunny(now) ? now : null;
  for (let t = now + STEP; t <= end; t += STEP) {
    const s = sunny(t);
    if (from === null && s) from = t;
    else if (from !== null && !s) return from === now ? { kind: "now", until: t } : { kind: "later", from, until: t };
  }
  return from === null ? { kind: "none" } : from === now ? { kind: "now", until: end } : { kind: "later", from, until: end };
}
