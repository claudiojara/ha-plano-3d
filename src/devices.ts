/**
 * Stage 3 devices: blinds and curtains (`covers:`), doors and windows that open (`openings:`), heating and
 * cooling (`climate:`) and on/off things (`switches:`: switch, fan, input_boolean). All optional: without these
 * keys nothing new appears. This module is pure: config validation, what the scene should show for a state,
 * the service calls the panels send, and how the simulator (and the harness) applies them.
 *
 * Where a device sits reuses the room's geometry: `window: east` / `door: south` name an opening of that wall
 * (`east:2` is its second window, counting in the order the room lists them), `furniture: <name>` a piece of
 * furniture, `position: [x, y, z]` a point in metres.
 */
import { resolvePower } from "./power";
import type { FurnitureItem, Opening, RoomSpec, WallName } from "./room";
import { resolveTapAction, type TapAction } from "./menu-config";
import type { HassEntity, RoomPosition } from "./types";
import type { TreeSize } from "./xmas";

export type DeviceKind = "cover" | "opening" | "climate" | "switch";
export type CoverStyle = "blind" | "curtain";
/**
 * How a switch is drawn: a plug or a puck (default); a Christmas tree whose lights are the switch (`xmas_tree`);
 * Christmas lights outside the house (`xmas_lights`): a string along the eaves of some walls, optionally a
 * curtain of stars on one wall and a lit reindeer on the roof; or a warm white icicle string along the top of a
 * window, inside, on its curtain rod (`xmas_window`).
 */
export type SwitchStyle = "plug" | "xmas_tree" | "xmas_lights" | "xmas_window";
export const SWITCH_STYLES: readonly SwitchStyle[] = ["plug", "xmas_tree", "xmas_lights", "xmas_window"];
export type ClimateUnit = "ac" | "heater";
export type OpeningType = "window" | "door";
/** How a door or window opens: a leaf turning on its hinge (default) or a leaf sliding along the wall. */
export type OpeningStyle = "swing" | "slide";
export const OPENING_STYLES: readonly OpeningStyle[] = ["swing", "slide"];

/** An opening of the room: the wall and its index in `room.walls[wall]` (the room's own order). */
export interface OpeningRef {
  wall: WallName;
  index: number;
  type: OpeningType;
}

export interface DeviceConfig {
  kind: DeviceKind;
  /** the HA entity; a virtual cover's is made up (virtualCoverId) and never reaches Home Assistant */
  entity: string;
  /** covers only: drawn and moved in the 3D only (no Home Assistant entity) */
  virtual?: true;
  name?: string;
  /** covers and openings: the window or door it belongs to */
  opening?: OpeningRef;
  /** climate and switches: on (or as) a piece of furniture, by name */
  furniture?: string;
  /** climate and switches: a point in the room (m) */
  position?: RoomPosition;
  /** covers: a roller blind (default) or a pair of curtains */
  style?: CoverStyle;
  /** climate: a wall split unit or a floor heater (default by height: ac from 1.2 m up) */
  unit?: ClimateUnit;
  /** switches (not fans): drawn as a Christmas tree (`style: xmas_tree`), lights outside the house (`style: xmas_lights`) or along a window (`style: xmas_window`) */
  look?: "xmas_tree" | "xmas_lights" | "xmas_window";
  /** xmas_tree: its size against the default tree (omitted: 1 × 1); width shrinks the branches and the presents' rings */
  size?: TreeSize;
  /** xmas_window: the window whose top (inside, along the curtain rod) carries the string */
  window?: OpeningRef;
  /** xmas_lights: the walls whose eaves (outside, along the top) carry the string, in order */
  walls?: WallName[];
  /** xmas_lights: the wall a curtain of stars hangs on (outside) */
  stars?: WallName;
  /** xmas_lights: where a lit reindeer stands on the roof line, [x, y] in metres */
  reindeer?: [number, number];
  /** switches: what a tap does (default: the card's tap_action) */
  tap_action?: TapAction;
  /** openings: "slide" when the leaf slides along the wall (the YAML's `style`, else the room's `opens`); omitted: it swings */
  opens?: "slide";
  /** openings with a binary sensor: how far "on" draws the leaf, 0..1 of its full travel (omitted: 1) */
  openAmount?: number;
  /** its power sensor (sensor.*, W or kW), see power.ts */
  power?: string;
}

/** The YAML keys, the kind each one makes and the entity domains it accepts. */
export const DEVICE_KEYS = {
  covers: { kind: "cover", domains: ["cover"] },
  openings: { kind: "opening", domains: ["binary_sensor", "cover"] },
  climate: { kind: "climate", domains: ["climate"] },
  switches: { kind: "switch", domains: ["switch", "fan", "input_boolean"] },
} as const satisfies Record<string, { kind: DeviceKind; domains: readonly string[] }>;
export type DeviceKey = keyof typeof DEVICE_KEYS;
export const DEVICE_KEY_LIST = Object.keys(DEVICE_KEYS) as DeviceKey[];

const WALLS: readonly WallName[] = ["north", "south", "east", "west"];
const num = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const obj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
export const domainOf = (entity: string) => entity.split(".")[0];

/** The openings of one type, as the names `window:` / `door:` accept: "east", "east:2"… (config order). */
export function openingNames(room: RoomSpec, type: OpeningType): { name: string; ref: OpeningRef }[] {
  const out: { name: string; ref: OpeningRef }[] = [];
  for (const wall of WALLS) {
    let n = 0;
    room.walls[wall].forEach((o, index) => {
      if (o.fill !== type) return;
      n++;
      out.push({ name: n === 1 ? wall : `${wall}:${n}`, ref: { wall, index, type } });
    });
  }
  return out;
}

/** `east`, `east:2` (also `east:1`) to that wall's opening of `type`; undefined when there is none. */
export function findOpening(room: RoomSpec, type: OpeningType, name: string): OpeningRef | undefined {
  const m = /^\s*(north|south|east|west)\s*(?::\s*(\d+))?\s*$/.exec(name);
  if (!m) return undefined;
  const nth = m[2] ? Number(m[2]) : 1;
  return openingNames(room, type).filter((o) => o.ref.wall === m[1])[nth - 1]?.ref;
}

/** The `window:` / `door:` value for an opening (inverse of findOpening). */
export function openingName(room: RoomSpec, ref: OpeningRef): string {
  return openingNames(room, ref.type).find((o) => o.ref.wall === ref.wall && o.ref.index === ref.index)?.name ?? ref.wall;
}

export const openingOf = (room: RoomSpec, ref: OpeningRef): Opening | undefined => room.walls[ref.wall][ref.index];

/**
 * Where an indicator or a small device sits on a piece of furniture (m): the middle of the piece, on the
 * highest box under that point (a sofa's seat, not its backrest), else on its highest box.
 */
export function furnitureTop(f: FurnitureItem): RoomPosition {
  const xs = f.boxes.flatMap((b) => [b[0], b[1]]);
  const ys = f.boxes.flatMap((b) => [b[2], b[3]]);
  const x = (Math.min(...xs) + Math.max(...xs)) / 2;
  const y = (Math.min(...ys) + Math.max(...ys)) / 2;
  const under = f.boxes.filter((b) => b[0] <= x && x <= b[1] && b[2] <= y && y <= b[3]);
  const z = Math.max(...(under.length ? under : f.boxes).map((b) => b[5]));
  return [x, y, z];
}

const list = (names: string[]) => (names.length ? names.join(", ") : "none");

/** The made-up entity domain of virtual covers (Home Assistant has no such integration). */
export const VIRTUAL_DOMAIN = "plano_3d";

/** A virtual cover's entity id, from its window's name ("south" → plano_3d.cover_south, "east:2" → plano_3d.cover_east_2). */
export const virtualCoverId = (window: string) => `${VIRTUAL_DOMAIN}.cover_${window.replace(/[^a-z0-9]+/g, "_")}`;

/** Whether an entity id is a virtual cover's (it must never be sent to Home Assistant). */
export const isVirtualEntity = (entity: unknown) => typeof entity === "string" && entity.startsWith(`${VIRTUAL_DOMAIN}.`);

/**
 * The four device keys from the card YAML, validated against the room, as one list. Throws an error a
 * person can act on (it names the valid windows, doors or furniture).
 */
export function resolveDevices(cfg: Partial<Record<DeviceKey, unknown>>, room: RoomSpec): DeviceConfig[] {
  const out: DeviceConfig[] = [];
  for (const key of DEVICE_KEY_LIST) {
    const v = cfg[key];
    if (v === undefined || v === null || v === false) continue;
    const { kind, domains } = DEVICE_KEYS[key];
    if (!Array.isArray(v)) throw new Error(`\`${key}\` must be a list of { entity, … } (see the README)`);
    v.forEach((item, i) => {
      const at = `${key}[${i}]`;
      if (!obj(item)) throw new Error(`${at} must be a mapping like { entity: ${domains[0]}.x, … }`);
      if (item.virtual !== undefined && item.virtual !== false) {
        if (kind !== "cover") throw new Error(`${at}.virtual is only for covers (a blind or curtain shown in the 3D only)`);
        if (item.virtual !== true) throw new Error(`${at}.virtual must be true (a blind or curtain in the 3D only) or left out`);
        if (item.entity !== undefined) throw new Error(`${at}: use entity (a real cover) or virtual: true (in the 3D only), not both`);
      }
      const virtual = item.virtual === true;
      const entity = item.entity;
      if (!virtual && (typeof entity !== "string" || !domains.includes(domainOf(entity) as never) || !/^[a-z_]+\.[a-z0-9_]+$/.test(entity))) {
        throw new Error(`${at}.entity must be a ${domains.map((d) => `${d}.*`).join(" or ")} entity${kind === "cover" ? " (or virtual: true for a blind or curtain in the 3D only)" : ""}`);
      }
      const d: DeviceConfig = { kind, entity: virtual ? "" : (entity as string) };
      if (virtual) d.virtual = true;
      if (item.name !== undefined) {
        if (typeof item.name !== "string" || !item.name.trim()) throw new Error(`${at}.name must be a text`);
        d.name = item.name;
      }
      if (kind === "cover" || kind === "opening") placeOnOpening(d, item, room, at, kind);
      else if (kind === "switch" && item.style === "xmas_lights") placeOutside(d, item, room, at);
      else if (kind === "switch" && item.style === "xmas_window") placeOnWindowTop(d, item, room, at);
      else placeInRoom(d, item, room, at);
      if (virtual) d.entity = virtualCoverId(openingName(room, d.opening!));
      if (kind === "cover") {
        const s = item.style ?? "blind";
        if (s !== "blind" && s !== "curtain") throw new Error(`${at}.style must be blind or curtain`);
        d.style = s;
      }
      if (kind === "opening") resolveOpeningStyle(d, item, room, at);
      if (kind === "climate") {
        const u = item.type;
        if (u !== undefined && u !== "ac" && u !== "heater") throw new Error(`${at}.type must be ac (a wall unit) or heater (a floor heater)`);
        d.unit = (u as ClimateUnit | undefined) ?? (d.position && d.position[2] < 1.2 ? "heater" : "ac");
      }
      if (kind === "switch") {
        const tap = resolveTapAction(item.tap_action, `${at}.tap_action`);
        if (tap) d.tap_action = tap;
        if (item.style !== undefined && item.style !== "plug") {
          if (item.style !== "xmas_tree" && item.style !== "xmas_lights" && item.style !== "xmas_window") throw new Error(`${at}.style must be ${SWITCH_STYLES.join(", ")}`);
          if (domainOf(d.entity) === "fan") throw new Error(`${at}.style: ${item.style} is for a switch or input_boolean (its lights), not a fan`);
          d.look = item.style;
        }
        if (item.size !== undefined) {
          if (d.look !== "xmas_tree") throw new Error(`${at}.size is only for style: xmas_tree`);
          const size = resolveTreeSize(item.size, `${at}.size`);
          if (size) d.size = size;
        }
      }
      if (!virtual) {
        const power = resolvePower(item.power, at);
        if (power) d.power = power;
      } else if (item.power !== undefined) throw new Error(`${at}.power: a virtual cover draws nothing`);
      // (a virtual cover's made-up id is its window's: the check below says it better)
      if (!virtual && out.some((o) => o.entity === d.entity)) throw new Error(`${at}: ${d.entity} is already on the card (each device once)`);
      // one blind and one leaf per opening (a blind and a window sensor on the same window is fine)
      const same = d.opening && out.find((o) => o.kind === kind && o.opening?.wall === d.opening!.wall && o.opening.index === d.opening!.index);
      if (same) throw new Error(`${at}: that ${d.opening!.type} already has ${same.virtual ? "a virtual cover" : same.entity} under ${key}`);
      out.push(d);
    });
  }
  return out;
}

/** Smallest and largest factor for a tree's `size` (a twig or a giant would only look broken). */
const TREE_SIZE_MIN = 0.3;
const TREE_SIZE_MAX = 2;

/** `size: 0.8` (both ways) or `size: { width, height }`; 1 × 1 resolves to nothing (the default tree). */
function resolveTreeSize(raw: unknown, at: string): TreeSize | undefined {
  const factor = (v: unknown) => typeof v === "number" && Number.isFinite(v) && v >= TREE_SIZE_MIN && v <= TREE_SIZE_MAX;
  const range = `a number from ${TREE_SIZE_MIN} to ${TREE_SIZE_MAX}`;
  let size: TreeSize;
  if (typeof raw === "number") {
    if (!factor(raw)) throw new Error(`${at} must be ${range} (or { width, height })`);
    size = { width: raw, height: raw };
  } else if (raw && typeof raw === "object" && !Array.isArray(raw)) {
    const { width, height } = raw as Record<string, unknown>;
    if (!factor(width) || !factor(height)) throw new Error(`${at} needs width and height, each ${range}`);
    size = { width: width as number, height: height as number };
  } else throw new Error(`${at} must be ${range} or { width, height }`);
  return size.width === 1 && size.height === 1 ? undefined : size;
}

function placeOnOpening(d: DeviceConfig, item: Record<string, unknown>, room: RoomSpec, at: string, kind: "cover" | "opening") {
  const types: OpeningType[] = kind === "cover" ? ["window"] : ["window", "door"];
  const given = types.filter((t) => item[t] !== undefined);
  if (kind === "cover" && item.door !== undefined) throw new Error(`${at}: a blind or curtain goes on a window (window: east); a garage or door cover goes under openings: with door:`);
  if (given.length !== 1) {
    const what = kind === "cover" ? "window: <wall>" : "window: <wall> or door: <wall>";
    throw new Error(`${at} needs ${what} (windows: ${list(openingNames(room, "window").map((o) => o.name))}${kind === "opening" ? `; doors: ${list(openingNames(room, "door").map((o) => o.name))}` : ""})`);
  }
  const type = given[0];
  const name = item[type];
  const ref = typeof name === "string" ? findOpening(room, type, name) : undefined;
  if (!ref) throw new Error(`${at}.${type}: "${String(name)}" is not a ${type} of the room (${type}s: ${list(openingNames(room, type).map((o) => o.name))}; "east:2" is the east wall's second one)`);
  d.opening = ref;
}

/**
 * An opening's `style` (swing | slide; else the room's `opens` for its type; else swing) and `open_amount` (a
 * binary sensor's "on" as a fraction of the leaf's full travel; a cover follows its position instead).
 */
function resolveOpeningStyle(d: DeviceConfig, item: Record<string, unknown>, room: RoomSpec, at: string) {
  const s = item.style;
  if (s !== undefined && !OPENING_STYLES.includes(s as OpeningStyle)) throw new Error(`${at}.style must be swing (a leaf on its hinge) or slide (a leaf sliding along the wall)`);
  const style = (s as OpeningStyle | undefined) ?? room.opens?.[d.opening!.type] ?? "swing";
  if (style === "slide") d.opens = "slide";
  const a = item.open_amount;
  if (a === undefined) return;
  if (domainOf(d.entity) !== "binary_sensor") throw new Error(`${at}.open_amount is for a binary_sensor (a cover's leaf follows its current_position)`);
  if (!num(a) || a < 0.05 || a > 1) throw new Error(`${at}.open_amount must be 0.05..1 (how far "open" draws the leaf, a fraction of its full travel)`);
  d.openAmount = a;
}

function placeInRoom(d: DeviceConfig, item: Record<string, unknown>, room: RoomSpec, at: string) {
  const { length, depth, height } = room.size;
  if (item.furniture !== undefined) {
    const names = room.furniture.map((f) => f.name);
    if (typeof item.furniture !== "string" || !names.includes(item.furniture)) {
      throw new Error(`${at}.furniture: "${String(item.furniture)}" is not a piece of furniture of the room (${list(names)})`);
    }
    d.furniture = item.furniture;
  }
  if (item.position !== undefined) {
    const p = item.position;
    if (!Array.isArray(p) || p.length !== 3 || !p.every(num)) throw new Error(`${at}.position must be [x, y, z] in metres`);
    if (p[0] < -0.05 || p[0] > length + 0.05 || p[1] < -0.05 || p[1] > depth + 0.05 || p[2] < 0 || p[2] > height) {
      throw new Error(`${at}.position is outside the room: x 0..${length}, y 0..${depth}, z 0..${height} m`);
    }
    d.position = [p[0], p[1], p[2]];
  }
  if (!d.furniture && !d.position) throw new Error(`${at} needs furniture: <name> or position: [x, y, z] (furniture: ${list(room.furniture.map((f) => f.name))})`);
  if (d.furniture && d.position) throw new Error(`${at}: use furniture or position, not both`);
}

/** xmas_lights: on the outside of the walls (`walls`, `stars`) and on the roof (`reindeer`), never inside the room. */
function placeOutside(d: DeviceConfig, item: Record<string, unknown>, room: RoomSpec, at: string) {
  if (item.position !== undefined || item.furniture !== undefined) throw new Error(`${at}: xmas_lights go outside, along walls: [${WALLS.join(", ")}]; not position or furniture`);
  const ws = item.walls;
  if (!Array.isArray(ws) || !ws.length || !ws.every((w) => (WALLS as readonly unknown[]).includes(w))) throw new Error(`${at}.walls must be a list of walls (${WALLS.join(", ")}), the eaves the string runs along`);
  if (new Set(ws).size !== ws.length) throw new Error(`${at}.walls: each wall once`);
  d.walls = ws as WallName[];
  if (item.stars !== undefined) {
    if (!(WALLS as readonly unknown[]).includes(item.stars)) throw new Error(`${at}.stars must be a wall (${WALLS.join(", ")}): the one the curtain of stars hangs on`);
    d.stars = item.stars as WallName;
  }
  if (item.reindeer !== undefined) {
    const r = item.reindeer;
    const { length, depth } = room.size;
    if (!Array.isArray(r) || r.length !== 2 || !r.every(num)) throw new Error(`${at}.reindeer must be [x, y] in metres (where it stands on the roof)`);
    if (r[0] < -0.5 || r[0] > length + 0.5 || r[1] < -0.5 || r[1] > depth + 0.5) throw new Error(`${at}.reindeer is off the roof: x 0..${length}, y 0..${depth} m`);
    d.reindeer = [r[0], r[1]];
  }
}

/** xmas_window: on a window of the room (`window: east`, `east:2`), along its top inside; not a point nor furniture. */
function placeOnWindowTop(d: DeviceConfig, item: Record<string, unknown>, room: RoomSpec, at: string) {
  if (item.position !== undefined || item.furniture !== undefined) throw new Error(`${at}: xmas_window hangs on a window (window: east); not position or furniture`);
  const names = list(openingNames(room, "window").map((o) => o.name));
  if (item.window === undefined) throw new Error(`${at} needs window: <wall> (windows: ${names})`);
  const ref = typeof item.window === "string" ? findOpening(room, "window", item.window) : undefined;
  if (!ref) throw new Error(`${at}.window: "${String(item.window)}" is not a window of the room (windows: ${names}; "east:2" is the east wall's second one)`);
  d.window = ref;
}

/**
 * What a tap on a device does: switches, fans and input booleans follow their `tap_action` (else the card's);
 * blinds, doors and climate always open their panel (a tap must not move a blind or change a thermostat).
 */
export const tapActionOfDevice = (d: DeviceConfig, card: TapAction | undefined): TapAction => (d.kind === "switch" ? d.tap_action ?? card ?? "panel" : "panel");

// ---------- what the scene shows ----------

export const unavailable = (st: HassEntity | undefined) => !st || st.state === "unavailable" || st.state === "unknown";

/** Cover position 0..100 (100 open) from current_position, else from its state; null when unknown. */
export function coverPosition(st: HassEntity | undefined): number | null {
  if (unavailable(st)) return null;
  const p = st!.attributes.current_position;
  if (num(p)) return Math.max(0, Math.min(100, p));
  if (st!.state === "open" || st!.state === "opening") return 100;
  if (st!.state === "closed" || st!.state === "closing") return 0;
  return null;
}

/** How far the blind or curtain covers its window, 0 (open) .. 1 (closed). Unknown: open. */
export const coverClosed = (st: HassEntity | undefined) => 1 - (coverPosition(st) ?? 100) / 100;

/** How open a door or window is, 0..1: a binary sensor (on = open) or a cover (its position). */
export function openingOpen(st: HassEntity | undefined): number {
  if (unavailable(st)) return 0;
  if (domainOf(st!.entity_id) === "binary_sensor") return st!.state === "on" ? 1 : 0;
  return (coverPosition(st) ?? 0) / 100;
}

/**
 * How far an opening's leaf is drawn, 0..1 of its full travel (80° for a door, 35° for a window, the whole run of
 * a sliding leaf), from the visual's amount: a binary sensor's "on" goes `open_amount` of the way; a cover's
 * position is used as is.
 */
export const leafTravel = (d: DeviceConfig, amount: number): number => Math.max(0, Math.min(1, domainOf(d.entity) === "binary_sensor" ? amount * (d.openAmount ?? 1) : amount));

/** a sliding leaf overlaps the fixed one (and the jambs) by this much (m) */
export const SLIDE_OVERLAP = 0.04;

/**
 * A sliding opening `width` m wide, drawn as two leaves in the vano (a sliding window or a patio door): the
 * fixed one on the `to` side, the moving one starting on the `from` side and sliding towards `to` over it. Its
 * `travel` (0..1) gives where each leaf spans along the vano, from its `from` jamb (m); fully open, the moving
 * leaf sits over the fixed one and about half the vano is free.
 */
export function slideLeaves(width: number, travel: number): { fixed: [number, number]; moving: [number, number]; gap: number } {
  const leaf = Math.min(width, width / 2 + SLIDE_OVERLAP / 2);
  const run = width - leaf;
  const k = Math.max(0, Math.min(1, travel));
  const start = run * k;
  return { fixed: [width - leaf, width], moving: [start, start + leaf], gap: start };
}

/** Climate look: the colour family of its mode and whether it is working now (hvac_action, when reported). */
export type ClimateLook = "cool" | "heat" | "dry" | "fan" | "auto" | "off";
export function climateLook(st: HassEntity | undefined): { look: ClimateLook; active: boolean } {
  if (unavailable(st) || st!.state === "off") return { look: "off", active: false };
  const look: ClimateLook = st!.state === "cool" ? "cool" : st!.state === "heat" ? "heat" : st!.state === "dry" ? "dry" : st!.state === "fan_only" ? "fan" : "auto";
  const action = st!.attributes.hvac_action;
  const active = typeof action === "string" ? !["idle", "off"].includes(action) : true;
  // heat_cool / auto: the colour of what it is doing right now
  if (look === "auto" && action === "heating") return { look: "heat", active };
  if (look === "auto" && action === "cooling") return { look: "cool", active };
  return { look, active };
}

/** sRGB colour per climate look (the unit's LED and its soft glow). */
export const CLIMATE_COLORS: Record<ClimateLook, [number, number, number]> = {
  cool: [90, 180, 255],
  heat: [255, 138, 61],
  dry: [232, 211, 106],
  fan: [150, 224, 200],
  auto: [180, 140, 255],
  off: [70, 74, 82],
};

/** how often the string lights change (ms): a slow, cheap twinkle (~8 redraws a second while they are on) */
export const TWINKLE_MS = 125;

/**
 * A bulb's brightness at a time (0..1): each one breathes on its own phase, with a sharp sparkle now and then,
 * so the string never looks like a chase. Pure, so the video and the tests see the same thing.
 */
export function twinkle(t: number, phase: number): number {
  const a = 0.5 + 0.5 * Math.sin(t * 2.1 + phase * 6.283);
  const sparkle = Math.max(0, Math.sin(t * 0.9 + phase * 40)) ** 24;
  return Math.min(1, 0.3 + 0.7 * a * a + sparkle);
}

/** The bulb colours of an outdoor string: the classic multicolour one (sRGB). */
export const STRING_COLORS = [0xff3b30, 0x35d05a, 0xffc845, 0x3d8bff, 0xff8a2a];
/** The star curtain's colours (sRGB): pink, warm yellow, blue, red, white. */
export const STAR_COLORS = [0xff5ad8, 0xffd34a, 0x4a9bff, 0xff4a4a, 0xfff4e0];

/**
 * Points along a hanging string between hooks `span` metres apart, sagging `sag` metres at mid-span: the
 * offsets (u along, dv down from the hook line) of bulbs every `step` metres from 0 to `length`.
 */
export function stringBulbs(length: number, step = 0.12, span = 0.6, sag = 0.05): [number, number][] {
  const out: [number, number][] = [];
  const n = Math.max(1, Math.round(length / step));
  for (let i = 0; i <= n; i++) {
    const u = (i / n) * length;
    const k = (u % span) / span;
    out.push([u, sag * 4 * k * (1 - k)]);
  }
  return out;
}

/** xmas_window: the warm white of the bulbs (sRGB), like a 2700 K fairy string. */
export const WARM_WHITE = 0xffd9a0;

/**
 * An icicle string `length` metres long: bulbs along the rod (dv 0, every `step` m) and, every `strand` m, a short
 * strand dangling below with 2 to 4 bulbs, its length cycling so the fringe looks uneven. Offsets [u along, dv down].
 */
export function icicleBulbs(length: number, step = 0.08, strand = 0.16): [number, number][] {
  const out: [number, number][] = [];
  const n = Math.max(1, Math.round(length / step));
  for (let i = 0; i <= n; i++) out.push([(i / n) * length, 0]);
  const m = Math.max(1, Math.round(length / strand));
  const drops = [0.12, 0.2, 0.08, 0.16, 0.24, 0.1];
  for (let i = 0; i < m; i++) {
    const u = ((i + 0.5) / m) * length;
    const drop = drops[i % drops.length];
    const k = Math.max(2, Math.round(drop / 0.055));
    for (let j = 1; j <= k; j++) out.push([u, (drop * j) / k]);
  }
  return out;
}

export const switchOn = (st: HassEntity | undefined) => !unavailable(st) && st!.state === "on";

/** What a device looks like in 3D for a state (the scene animates between these). */
export interface DeviceVisual {
  available: boolean;
  /** covers: covered fraction; openings: open fraction; switches and climate: on (1) or off (0) */
  amount: number;
  /** climate: look and whether it works now */
  look?: ClimateLook;
  active?: boolean;
}

export function deviceVisual(d: DeviceConfig, st: HassEntity | undefined): DeviceVisual {
  const available = !unavailable(st);
  switch (d.kind) {
    case "cover":
      return { available, amount: coverClosed(st) };
    case "opening":
      return { available, amount: openingOpen(st) };
    case "climate": {
      const c = climateLook(st);
      return { available, amount: c.look === "off" ? 0 : 1, look: c.look, active: c.active };
    }
    default:
      return { available, amount: switchOn(st) ? 1 : 0 };
  }
}

export const sameVisual = (a: DeviceVisual | undefined, b: DeviceVisual) => !!a && a.available === b.available && Math.abs(a.amount - b.amount) < 0.001 && a.look === b.look && a.active === b.active;

// ---------- capabilities (from HA's attributes) ----------

/** CoverEntityFeature bits */
const COVER_OPEN = 1;
const COVER_CLOSE = 2;
const COVER_SET_POSITION = 4;
const COVER_STOP = 8;
/** FanEntityFeature bits */
const FAN_SET_SPEED = 1;
const FAN_OSCILLATE = 2;

const features = (st: HassEntity | undefined) => (num(st?.attributes.supported_features) ? (st!.attributes.supported_features as number) : 0);

export function coverControls(st: HassEntity | undefined) {
  const f = features(st);
  // no supported_features at all (a template cover written by hand): open and close
  const any = f === 0;
  return { open: any || !!(f & COVER_OPEN), close: any || !!(f & COVER_CLOSE), stop: !!(f & COVER_STOP), position: !!(f & COVER_SET_POSITION) };
}

export function fanControls(st: HassEntity | undefined) {
  const f = features(st);
  return { speed: !!(f & FAN_SET_SPEED), oscillate: !!(f & FAN_OSCILLATE) };
}

/** Climate panel: modes it offers, the target it takes (single, else none), its step and range, fan modes. */
export function climateControls(st: HassEntity | undefined) {
  const a = st?.attributes ?? {};
  const modes: string[] = Array.isArray(a.hvac_modes) ? a.hvac_modes.filter((m: unknown): m is string => typeof m === "string") : [];
  const fanModes: string[] = Array.isArray(a.fan_modes) ? a.fan_modes.filter((m: unknown): m is string => typeof m === "string") : [];
  const step = num(a.target_temp_step) && a.target_temp_step > 0 ? a.target_temp_step : a.temperature_unit === "°F" ? 1 : 0.5;
  return {
    modes,
    fanModes,
    target: num(a.temperature) ? a.temperature : null,
    /** heat_cool with a range (target_temp_low/high): shown, not changed from the card */
    range: num(a.target_temp_low) && num(a.target_temp_high) ? ([a.target_temp_low, a.target_temp_high] as [number, number]) : null,
    current: num(a.current_temperature) ? a.current_temperature : null,
    min: num(a.min_temp) ? a.min_temp : 7,
    max: num(a.max_temp) ? a.max_temp : 35,
    step,
  };
}

/** The next target temperature after a − / + press: one step, inside min..max, rounded to the step. */
export function stepTarget(current: number, dir: -1 | 1, c: { min: number; max: number; step: number }): number {
  const next = Math.round((current + dir * c.step) / c.step) * c.step;
  return Math.max(c.min, Math.min(c.max, Math.round(next * 100) / 100));
}

// ---------- service calls ----------

export interface DeviceCall {
  domain: string;
  service: string;
  data: Record<string, unknown>;
}

export type CoverCommand = "open" | "close" | "stop";
export const coverCall = (entity: string, cmd: CoverCommand): DeviceCall => ({ domain: "cover", service: `${cmd}_cover`, data: { entity_id: entity } });
export const coverPositionCall = (entity: string, position: number): DeviceCall => ({
  domain: "cover",
  service: "set_cover_position",
  data: { entity_id: entity, position: Math.round(Math.max(0, Math.min(100, position))) },
});
export const hvacModeCall = (entity: string, mode: string): DeviceCall => ({ domain: "climate", service: "set_hvac_mode", data: { entity_id: entity, hvac_mode: mode } });
export const temperatureCall = (entity: string, temperature: number): DeviceCall => ({ domain: "climate", service: "set_temperature", data: { entity_id: entity, temperature } });
/** ClimateEntityFeature bits */
const CLIMATE_TURN_OFF = 128;
const CLIMATE_TURN_ON = 256;
/**
 * The panel's on/off for a climate unit: climate.turn_on / turn_off where the entity declares them (HA rejects
 * them otherwise), else set_hvac_mode (off, or back on in its first other mode).
 */
export function climatePowerCall(entity: string, st: HassEntity | undefined, on: boolean): DeviceCall {
  const f = features(st);
  if (on && f & CLIMATE_TURN_ON) return { domain: "climate", service: "turn_on", data: { entity_id: entity } };
  if (!on && f & CLIMATE_TURN_OFF) return { domain: "climate", service: "turn_off", data: { entity_id: entity } };
  const modes = climateControls(st).modes;
  return hvacModeCall(entity, on ? modes.find((m) => m !== "off") ?? "heat" : "off");
}
export const fanModeCall = (entity: string, mode: string): DeviceCall => ({ domain: "climate", service: "set_fan_mode", data: { entity_id: entity, fan_mode: mode } });
/** switch / fan / input_boolean on or off */
export const switchCall = (entity: string, on: boolean): DeviceCall => ({ domain: domainOf(entity), service: on ? "turn_on" : "turn_off", data: { entity_id: entity } });
export const fanSpeedCall = (entity: string, percentage: number): DeviceCall => ({ domain: "fan", service: "set_percentage", data: { entity_id: entity, percentage: Math.round(percentage) } });
export const oscillateCall = (entity: string, on: boolean): DeviceCall => ({ domain: "fan", service: "oscillate", data: { entity_id: entity, oscillating: on } });

// ---------- simulation (also the harness's mock Home Assistant) ----------

export const DEVICE_DOMAINS = ["cover", "climate", "switch", "fan", "input_boolean"];

const stamp = (e: HassEntity, state: string, attributes: Record<string, unknown>): HassEntity => {
  const now = new Date().toISOString();
  return { ...e, state, attributes, last_updated: now, last_changed: state !== e.state ? now : e.last_changed };
};

/** The hvac_action a simulated climate reports for a mode (only when the entity reports one at all). */
const ACTIONS: Record<string, string> = { off: "off", cool: "cooling", heat: "heating", dry: "drying", fan_only: "fan", heat_cool: "idle", auto: "idle" };

/**
 * A cover, climate, switch, fan or input_boolean call applied to one entity as Home Assistant would report it
 * afterwards (covers land at once: the scene animates the move). Unknown calls return `e` unchanged.
 */
export function applyDeviceCall(e: HassEntity, domain: string, service: string, data: Record<string, unknown>): HassEntity {
  if (unavailable(e)) return e;
  const a: Record<string, unknown> = { ...e.attributes };
  if (domain === "cover") {
    const cur = coverPosition(e) ?? 0;
    const pos =
      service === "open_cover" ? 100 : service === "close_cover" ? 0 : service === "set_cover_position" && num(data.position) ? data.position : service === "toggle" ? (cur > 0 ? 0 : 100) : null;
    if (pos === null) return e; // stop_cover: it is not moving here
    if (num(e.attributes.current_position) || service === "set_cover_position") a.current_position = Math.round(pos);
    return stamp(e, pos > 0 ? "open" : "closed", a);
  }
  if (domain === "climate") {
    const modes: string[] = Array.isArray(a.hvac_modes) ? (a.hvac_modes as string[]) : [];
    let state = e.state;
    if (service === "set_hvac_mode" && typeof data.hvac_mode === "string") state = data.hvac_mode;
    else if (service === "turn_off") state = "off";
    else if (service === "turn_on") state = e.state !== "off" ? e.state : modes.find((m) => m !== "off") ?? "heat";
    else if (service === "set_temperature") {
      if (num(data.temperature)) a.temperature = data.temperature;
      if (typeof data.hvac_mode === "string") state = data.hvac_mode;
    } else if (service === "set_fan_mode" && typeof data.fan_mode === "string") a.fan_mode = data.fan_mode;
    else return e;
    if (typeof a.hvac_action === "string") a.hvac_action = ACTIONS[state] ?? "idle";
    return stamp(e, state, a);
  }
  if (domain === "fan") {
    let state = e.state;
    if (service === "turn_on") {
      state = "on";
      if (num(data.percentage)) a.percentage = data.percentage;
      else if (num(a.percentage) && a.percentage === 0) a.percentage = 100;
    } else if (service === "turn_off") state = "off";
    else if (service === "toggle") state = e.state === "on" ? "off" : "on";
    else if (service === "set_percentage" && num(data.percentage)) {
      a.percentage = data.percentage;
      state = data.percentage > 0 ? "on" : "off";
    } else if (service === "oscillate" && typeof data.oscillating === "boolean") a.oscillating = data.oscillating;
    else return e;
    return stamp(e, state, a);
  }
  if (domain === "switch" || domain === "input_boolean") {
    const state = service === "turn_on" ? "on" : service === "turn_off" ? "off" : service === "toggle" ? (e.state === "on" ? "off" : "on") : null;
    return state === null ? e : stamp(e, state, a);
  }
  return e;
}

// ---------- the fan's spin (a short burst; 0 fps at rest) ----------

/** a fan spins this long after it is switched on (it then stays still, its LED says it is on) */
export const FAN_SPIN_MS = 3500;
export const FAN_STOP_MS = 1500;

/**
 * Blade speed (turns per second) `t` ms into a burst: switched on, it spins up, runs and slows to a stop by
 * FAN_SPIN_MS; switched off, it slows from full speed to a stop by FAN_STOP_MS. 0 when the burst is over.
 */
export function fanSpeed(on: boolean, t: number): number {
  const full = 2.2;
  if (t < 0) return 0;
  if (!on) return t >= FAN_STOP_MS ? 0 : full * Math.pow(1 - t / FAN_STOP_MS, 2);
  if (t >= FAN_SPIN_MS) return 0;
  const up = Math.min(1, t / 500);
  const down = t > FAN_SPIN_MS - 1500 ? (FAN_SPIN_MS - t) / 1500 : 1;
  return full * up * down * down;
}

/** Ease for covers and doors moving between two states (0..1 → 0..1). */
export const easeInOut = (k: number) => {
  const t = Math.max(0, Math.min(1, k));
  return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
};
export const MOVE_MS = 700;
