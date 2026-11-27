/**
 * The room's windows as things to tap: every `fill: window` opening, with what the card has on it (a contact sensor
 * under `openings:`, a blind or curtain under `covers:`, real or virtual). Each window has one id: its contact
 * sensor's entity when it has one (the sensor's marker, menu tile and panel become the window's), else
 * `window:<wall>:<index>`. Pure.
 */
import { domainOf, type DeviceConfig, type OpeningRef } from "./devices";
import type { Opening, WallName } from "./room";

export const WINDOW_PREFIX = "window:";

export interface RoomWindow {
  /** the selection id: the contact sensor's entity, or `window:<wall>:<index>` */
  id: string;
  ref: OpeningRef;
  /** which of the windows on that wall (1-based), and how many that wall has (for «Ventana este 2») */
  nth: number;
  ofWall: number;
  /** its contact sensor (`openings:` with a binary_sensor) */
  sensor?: DeviceConfig;
  /** a motorised window (`openings:` with a cover entity) */
  motor?: DeviceConfig;
  /** its blind or curtain (`covers:`) */
  cover?: DeviceConfig;
}

const WALLS: WallName[] = ["north", "east", "south", "west"];

const onRef = (d: DeviceConfig, wall: WallName, index: number) => d.opening?.type === "window" && d.opening.wall === wall && d.opening.index === index;

/** Every window of the room, north, east, south, west, each wall in its own order. */
export function roomWindows(room: { walls: Record<WallName, Opening[]> }, devices: readonly DeviceConfig[]): RoomWindow[] {
  const out: RoomWindow[] = [];
  for (const wall of WALLS) {
    const list = room.walls[wall] ?? [];
    const idx = list.map((o, i) => (o.fill === "window" ? i : -1)).filter((i) => i >= 0);
    idx.forEach((index, k) => {
      const on = devices.filter((d) => onRef(d, wall, index));
      const sensor = on.find((d) => d.kind === "opening" && domainOf(d.entity) === "binary_sensor");
      const motor = on.find((d) => d.kind === "opening" && domainOf(d.entity) !== "binary_sensor");
      const cover = on.find((d) => d.kind === "cover");
      out.push({
        id: sensor?.entity ?? `${WINDOW_PREFIX}${wall}:${index}`,
        ref: { wall, index, type: "window" },
        nth: k + 1,
        ofWall: idx.length,
        ...(sensor ? { sensor } : {}),
        ...(motor ? { motor } : {}),
        ...(cover ? { cover } : {}),
      });
    });
  }
  return out;
}

/** The window a selection id stands for (a `window:` id, or a window's contact sensor). */
export function windowById(windows: readonly RoomWindow[], id: string | undefined): RoomWindow | undefined {
  return id ? windows.find((w) => w.id === id) : undefined;
}

/** The window a device sits on (a blind's, a curtain's, a motorised window's), for a «Sol hoy» shortcut. */
export function windowOfDevice(windows: readonly RoomWindow[], d: DeviceConfig | undefined): RoomWindow | undefined {
  const o = d?.opening;
  if (!o || o.type !== "window") return undefined;
  return windows.find((w) => w.ref.wall === o.wall && w.ref.index === o.index);
}

export type Compass = "n" | "ne" | "e" | "se" | "s" | "sw" | "w" | "nw";
const COMPASS: Compass[] = ["n", "ne", "e", "se", "s", "sw", "w", "nw"];
const BEARING: Record<WallName, number> = { north: 0, east: 90, south: 180, west: 270 };

/** Where a window on this wall really looks out to (eight points), with `orientation` the plan north's bearing (sun.orientation). */
export function facing(wall: WallName, orientation: number): Compass {
  const b = (((BEARING[wall] + orientation) % 360) + 360) % 360;
  return COMPASS[Math.round(b / 45) % 8]!;
}
