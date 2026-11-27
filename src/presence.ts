/** Presence sensors (Aqara FP2) and their zones: floor areas highlighted when occupied. Read-only. */
import type { HassEntity, RoomPosition } from "./types";

/** Floor rectangle in room metres: [x0, x1, y0, y1]. */
export type Area = [number, number, number, number];

export interface ZoneConfig {
  entity: string;
  area: Area;
  name?: string;
}

export interface PresenceConfig {
  name?: string;
  entity?: string;
  position?: RoomPosition;
  zones?: ZoneConfig[];
}

export interface Zone {
  entity: string;
  area: Area;
  name?: string;
}

export interface PresenceSensor {
  name: string;
  position: RoomPosition;
  zones: Zone[];
}

const isArea = (a: unknown): a is Area => Array.isArray(a) && a.length === 4 && a.every((n) => typeof n === "number" && Number.isFinite(n));
const isPos = (p: unknown): p is RoomPosition => Array.isArray(p) && p.length === 3 && p.every((n) => typeof n === "number" && Number.isFinite(n));

/** `presence: [{ name, position, zones: [{ entity, area }] }]` from the YAML; omitted = none. Throws on invalid input. */
export function resolvePresence(cfg: PresenceConfig[] | undefined): PresenceSensor[] {
  if (cfg === undefined) return [];
  if (!Array.isArray(cfg)) throw new Error("`presence` must be a list of {name, position, zones}");
  return cfg.map((s, i) => {
    if (!isPos(s.position)) throw new Error(`presence[${i}] needs a position [x, y, z] in metres`);
    const zones = (s.zones ?? []).map((z, j): Zone => {
      if (!z || typeof z.entity !== "string" || !z.entity.startsWith("binary_sensor.")) {
        throw new Error(`presence[${i}].zones[${j}].entity must be a binary_sensor`);
      }
      const area = z.area;
      if (!isArea(area)) throw new Error(`presence[${i}].zones[${j}] (${z.entity}) needs an area [x0, x1, y0, y1]`);
      const out: Zone = { entity: z.entity, area: [area[0], area[1], area[2], area[3]] };
      if (z.name) out.name = z.name;
      return out;
    });
    return { name: s.name ?? "Sensor de presencia", position: [s.position[0], s.position[1], s.position[2]], zones };
  });
}

export type ZoneStatus = "occupied" | "clear" | "unavailable";

/** Only an exact "on" lights a zone on the floor; off/unavailable/unknown never do. */
export const zoneHighlighted = (state: string | undefined) => state === "on";

export function zoneStatus(zone: Zone, states: Record<string, HassEntity>): ZoneStatus {
  const s = states[zone.entity]?.state;
  return zoneHighlighted(s) ? "occupied" : s === "off" ? "clear" : "unavailable";
}

/** "Presencia Sillón" -> "Sillón" ("Presence Sofa" -> "Sofa"). */
export function zoneLabel(friendly: string, locale?: string): string {
  const t = friendly.replace(/^(presencia|presence)\s+/i, "").trim();
  return t ? t[0].toLocaleUpperCase(locale) + t.slice(1) : friendly;
}

/** Large zones (the whole living area) are drawn very faint so smaller zones stay readable. */
export const isFaint = (z: Zone) => (z.area[1] - z.area[0]) * (z.area[3] - z.area[2]) > 6;

const overlaps = (a: Area, b: Area) => Math.min(a[1], b[1]) > Math.max(a[0], b[0]) && Math.min(a[3], b[3]) > Math.max(a[2], b[2]);

/**
 * Zones to light on the floor. A general zone (the whole living area) is lit only when it is on and
 * none of the smaller zones overlapping it are: "someone in the room, outside any named zone".
 * Otherwise its faint fill would cover zones that are empty (e.g. the sofa while someone is at the table).
 */
export function floorZones(sensor: PresenceSensor, states: Record<string, HassEntity>): Set<string> {
  const on = sensor.zones.filter((z) => zoneHighlighted(states[z.entity]?.state));
  const out = new Set<string>();
  for (const z of on) {
    if (isFaint(z) && on.some((o) => o !== z && !isFaint(o) && overlaps(o.area, z.area))) continue;
    out.add(z.entity);
  }
  return out;
}

/**
 * The time of last_changed as HH:MM ("20:07") in the given locale and time zone (HA's settings; undefined:
 * the browser's), or "" without a valid time. The card wraps it ("desde 20:07" / "since 20:07").
 */
export function sinceTime(iso: string | undefined, locale?: string | string[], timeZone?: string): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  try {
    return new Intl.DateTimeFormat(locale, { hour: "2-digit", minute: "2-digit", hourCycle: "h23", ...(timeZone ? { timeZone } : {}) }).format(d);
  } catch {
    return new Intl.DateTimeFormat(undefined, { hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(d);
  }
}
