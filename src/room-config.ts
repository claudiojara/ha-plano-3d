/**
 * `room:` in the card YAML: the built-in "generic" room or a room of one's own as a mapping
 * (size, walls, furniture and optional spots; see RoomSpec). Validation gives errors a person can act on,
 * and `roomSupports` tells which extras (printer, TV shows, board games, pets…) a room has a place for.
 */
import type { Box, Finish, FloorSpec, FurnitureItem, FurnitureShadow, Opening, PrinterSpot, RoomSpec, TvSpot, WallName } from "./room";
import type { ShelfCell } from "./shelf";
import { CATALOG } from "./catalog";
import { checkElement, elementFileLoaded, findElement, frameOf, placeElement, resolveParts, turnedBox, type ElementDef } from "./elements";
import type { LiveEvent } from "./live-mode";
import type { RoomPosition } from "./types";
import type { ViewPreset } from "./views";

/**
 * A plain 5 × 4 × 2.5 m living room: TV on the north wall, sofa against the south wall with the door
 * beside it, a window on the east wall, a rug and a coffee table. No printer, bookcase or photos.
 */
export const GENERIC_ROOM: RoomSpec = {
  size: { length: 5, depth: 4, height: 2.5 },
  walls: {
    north: [],
    south: [{ u0: 0.3, u1: 1.2, v0: 0, v1: 2.05, fill: "door" }],
    east: [{ u0: 1.0, u1: 3.0, v0: 0.9, v1: 2.15, fill: "window" }],
    west: [],
  },
  furniture: [
    { name: "mueble TV", finish: "wood", shadow: "whole", boxes: [[1.55, 3.45, 0.0, 0.45, 0.06, 0.5], [1.6, 3.4, 0.05, 0.4, 0, 0.06]] },
    { name: "TV", finish: "tv", boxes: [[1.75, 3.25, 0.0, 0.05, 0.9, 1.75]] },
    {
      name: "sofá",
      finish: "sofa",
      shadow: "whole",
      boxes: [
        [1.4, 3.6, 3.15, 3.95, 0, 0.42],
        [1.4, 3.6, 3.75, 3.95, 0.42, 0.85],
        [1.4, 1.62, 3.15, 3.75, 0.42, 0.65],
        [3.38, 3.6, 3.15, 3.75, 0.42, 0.65],
      ],
    },
    { name: "alfombra", finish: "rug", boxes: [[1.5, 3.5, 1.3, 2.9, 0, 0.012]] },
    { name: "mesa de centro", finish: "oak", boxes: [[1.95, 3.05, 1.8, 2.35, 0.36, 0.4], [2.0, 2.06, 1.85, 1.91, 0, 0.36], [2.94, 3.0, 1.85, 1.91, 0, 0.36], [2.0, 2.06, 2.24, 2.3, 0, 0.36], [2.94, 3.0, 2.24, 2.3, 0, 0.36]] },
  ],
  camera: { target: [0, 0.5, 0], dirWide: [4.8, 4.9, 6.4], dirTall: [7.0, 6.8, 3.4], radius: 2.9 },
  views: [
    { id: "tv", name: "TV", position: [2.5, 4.3, 2.3], target: [2.5, 0.3, 1.0] },
    { id: "sofa", name: "Sofá", position: [2.5, -0.4, 2.2], target: [2.5, 3.4, 0.6] },
  ],
  tv: {
    screen: [2.5, 0.053, 1.325],
    width: 1.42,
    height: 0.78,
    spillWall: { at: [2.5, 0.06, 1.3], size: [2.6, 1.7] },
    spillFloor: { at: [2.5, 1.1, 0.016], size: [2.6, 2.2] },
    hit: { at: [2.5, 0.1, 1.325], size: [1.7, 0.95, 0.2] },
    marker: [2.5, 0.06, 1.82],
  },
  table: [2.5, 2.075, 0.4],
  pumpkin: { spot: [2.9, 2.2], radius: 0.1 },
  sofa: { reader: [2.0, 3.45, 0.42], phone: [3.0, 3.4, 0.42] },
  mug: [2.15, 1.95, 0.4],
  petPath: [
    [0.75, 4.35],
    [0.85, 3.0],
    [1.25, 2.55],
    [1.7, 2.6],
  ],
};

export const BUILTIN_ROOMS: Readonly<Record<string, RoomSpec>> = { generic: GENERIC_ROOM };

const FINISHES: readonly Finish[] = ["wood", "dark", "white", "sofa", "metal", "tv", "water", "rug", "oak", "walnut", "light", "alu", "plate", "plant", "bloom"];
const FILLS: readonly Opening["fill"][] = ["door", "passage", "window", "glass"];
const WALL_NAMES: readonly WallName[] = ["north", "south", "east", "west"];

/** What `room:` assumes when omitted: an opening's bottom/top by type, and the pumpkin's radius (m). */
export const openingDefaults = (fill: Opening["fill"]): [number, number] => (fill === "window" ? [0.9, 2.1] : [0, 2.05]);
export const PUMPKIN_RADIUS = 0.1;

const num = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const isPos = (v: unknown): v is RoomPosition => Array.isArray(v) && v.length === 3 && v.every(num);
const isXY = (v: unknown): v is [number, number] => Array.isArray(v) && v.length === 2 && v.every(num);
const isBox = (v: unknown): v is Box => Array.isArray(v) && v.length === 6 && v.every(num) && v[1] > v[0] && v[3] > v[2];
/** A colour as the furniture and floor take it: "#rgb" or "#rrggbb" (written back as #rrggbb, lower case). */
export function hexColor(v: unknown): string | undefined {
  if (typeof v !== "string") return undefined;
  const m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(v.trim());
  if (!m) return undefined;
  const h = m[1].length === 3 ? [...m[1]].map((c) => c + c).join("") : m[1];
  return `#${h.toLowerCase()}`;
}

const obj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);

/** Inside the room, with a small margin (fixtures sit on the walls). */
export function insideRoom(p: RoomPosition, room: RoomSpec, margin = 0.05): boolean {
  const { length, depth, height } = room.size;
  return p[0] >= -margin && p[0] <= length + margin && p[1] >= -margin && p[1] <= depth + margin && p[2] >= -margin && p[2] <= height + margin;
}

/** `room:` from the YAML: omitted = the generic room, a built-in name, or a room mapping. Throws on invalid input. */
export function resolveRoom(cfg: unknown): RoomSpec {
  if (cfg === undefined) return GENERIC_ROOM;
  if (typeof cfg === "string") {
    const room = BUILTIN_ROOMS[cfg];
    if (!room) throw new Error(`room: "${cfg}" is unknown (use ${Object.keys(BUILTIN_ROOMS).join(", ")}, or describe the room as a mapping; full examples in docs/examples/)`);
    return room;
  }
  if (!obj(cfg)) throw new Error("`room` must be a room name or a mapping with size, walls and furniture");
  const where = (k: string) => `room.${k}`;

  const size = cfg.size;
  if (!Array.isArray(size) || size.length !== 3 || !size.every((n) => num(n) && n >= 1 && n <= 30)) {
    throw new Error(`${where("size")} must be [length, depth, height] in metres (each 1..30), e.g. [5, 4, 2.5]`);
  }
  const [length, depth, height] = size as [number, number, number];
  const room: RoomSpec = {
    size: { length, depth, height },
    walls: { north: [], south: [], east: [], west: [] },
    furniture: [],
    camera: defaultCamera(length, depth),
    views: [],
  };

  // walls: { north: [{ from, to, bottom?, top?, type }] } (from/to along the wall, metres)
  if (cfg.walls !== undefined) {
    if (!obj(cfg.walls)) throw new Error(`${where("walls")} must be a mapping like { north: [...], east: [...] }`);
    for (const [wall, list] of Object.entries(cfg.walls)) {
      if (!WALL_NAMES.includes(wall as WallName)) throw new Error(`${where("walls")}.${wall} is unknown (use north, south, east, west)`);
      if (!Array.isArray(list)) throw new Error(`${where(`walls.${wall}`)} must be a list of openings`);
      const len = wall === "north" || wall === "south" ? length : depth;
      room.walls[wall as WallName] = list.map((o, i) => {
        const at = where(`walls.${wall}[${i}]`);
        if (!obj(o)) throw new Error(`${at} must be { from, to, type } (and bottom/top for windows)`);
        const fill = (o.type ?? "door") as Opening["fill"];
        if (!FILLS.includes(fill)) throw new Error(`${at}.type must be one of ${FILLS.join(", ")}`);
        const u0 = o.from, u1 = o.to;
        if (!num(u0) || !num(u1) || u0 < 0 || u1 > len || u1 - u0 < 0.1) throw new Error(`${at}: from/to must lie along the wall (0..${len} m), from < to`);
        const [d0, d1] = openingDefaults(fill);
        const v0 = o.bottom ?? d0;
        const v1 = o.top ?? d1;
        if (!num(v0) || !num(v1) || v0 < 0 || v1 > height || v1 - v0 < 0.1) throw new Error(`${at}: bottom/top must lie between the floor and the ceiling (0..${height} m)`);
        return { u0, u1, v0, v1, fill };
      });
    }
  }

  // opens: { window: slide, door: swing }: how the room's windows and doors open when `openings:` draws their leaf
  if (cfg.opens !== undefined) {
    const msg = `${where("opens")} must be { window: swing | slide, door: swing | slide } (how the room's windows and doors open; each one is optional, swing by default)`;
    if (!obj(cfg.opens)) throw new Error(msg);
    const opens: NonNullable<RoomSpec["opens"]> = {};
    for (const [type, style] of Object.entries(cfg.opens)) {
      if ((type !== "window" && type !== "door") || (style !== "swing" && style !== "slide")) throw new Error(msg);
      opens[type] = style;
    }
    room.opens = opens;
  }

  // own elements: elements: { name: { size, parts } } and element_files: [/local/…json] (loaded by the card)
  const inline: Record<string, ElementDef> = {};
  if (cfg.elements !== undefined) {
    if (!obj(cfg.elements)) throw new Error(`${where("elements")} must be a mapping of element names to { size: [width, depth, height], parts: [...] }`);
    for (const [name, def] of Object.entries(cfg.elements)) inline[name] = checkElement(def, where(`elements.${name}`));
    room.elements = cfg.elements;
  }
  const files: string[] = [];
  if (cfg.element_files !== undefined) {
    const ok = (u: unknown) => typeof u === "string" && /^\/[^/\\\s][^\\\s]*\.json(\?[^\s]*)?$/.test(u);
    if (!Array.isArray(cfg.element_files) || !cfg.element_files.every(ok)) {
      throw new Error(`${where("element_files")} must be a list of JSON files on this Home Assistant starting with / (e.g. /local/plano-3d/elementos.json)`);
    }
    files.push(...(cfg.element_files as string[]));
    room.elementFiles = [...files];
  }
  if (cfg.curtains !== undefined) {
    if (typeof cfg.curtains !== "boolean") throw new Error(`${where("curtains")} must be true or false (fixed curtains at the east and west windows)`);
    if (!cfg.curtains) room.curtains = false;
  }
  if (cfg.light !== undefined) {
    if (cfg.light !== "lamps" && cfg.light !== "bright") throw new Error(`${where("light")} must be lamps (default: a dim fill, the lamps light the room) or bright (an even, warm daylight)`);
    room.light = cfg.light;
  }
  if (cfg.wall_color !== undefined) {
    const c = hexColor(cfg.wall_color);
    if (!c) throw new Error(`${where("wall_color")} must be a colour like "#f1e7d4"`);
    room.wallColor = c;
  }
  if (cfg.door_color !== undefined) {
    const c = hexColor(cfg.door_color);
    if (!c) throw new Error(`${where("door_color")} must be a colour like "#b5652a"`);
    room.doorColor = c;
  }
  if (cfg.cut_height !== undefined) {
    if (!num(cfg.cut_height) || cfg.cut_height < 0.05 || cfg.cut_height > 1.2) throw new Error(`${where("cut_height")} must be how high the walls stay solid when they fade, in metres (0.05..1.2)`);
    room.cutHeight = cfg.cut_height;
  }

  // furniture: [{ name, finish, boxes: [[x0, x1, y0, y1, z0, z1], ...] }], or an element placed, or own parts
  if (cfg.furniture !== undefined) {
    if (!Array.isArray(cfg.furniture)) throw new Error(`${where("furniture")} must be a list of { name, finish, boxes }`);
    const items: FurnitureItem[] = [];
    cfg.furniture.forEach((f, i) => {
      const at = where(`furniture[${i}]`);
      if (obj(f) && (f.element !== undefined || f.parts !== undefined)) {
        const item = resolvePiece(f, at, inline, files, room);
        if (item) items.push(item);
        else room.pending = true;
        return;
      }
      items.push(resolveBoxes(f, i, at));
    });
    room.furniture = items;
  }
  function resolveBoxes(f: unknown, i: number, at: string): FurnitureItem {
    {
      if (!obj(f)) throw new Error(`${at} must be { name, finish, boxes }`);
      const finish = (f.finish ?? "wood") as Finish;
      if (!FINISHES.includes(finish)) throw new Error(`${at}.finish must be one of ${FINISHES.join(", ")}`);
      const boxes = f.boxes ?? (f.box !== undefined ? [f.box] : undefined);
      if (!Array.isArray(boxes) || !boxes.length) throw new Error(`${at} needs boxes: [[x0, x1, y0, y1, z0, z1], ...] in metres`);
      const checked = boxes.map((b, j) => {
        if (!isBox(b) || b[5] < b[4]) throw new Error(`${at}.boxes[${j}] must be [x0, x1, y0, y1, z0, z1] with x0 < x1, y0 < y1, z0 <= z1`);
        if (b[0] < -0.5 || b[1] > length + 0.5 || b[2] < -0.5 || b[3] > depth + 0.5 || b[4] < 0 || b[5] > height) {
          throw new Error(`${at}.boxes[${j}] is outside the room (${length} × ${depth} × ${height} m)`);
        }
        return b;
      });
      if (f.shadow !== undefined && f.shadow !== "whole" && f.shadow !== "cluster") throw new Error(`${at}.shadow must be whole or cluster (a contact shadow under the piece, or one under each group of touching boxes)`);
      let color: string | undefined;
      if (f.color !== undefined) {
        color = hexColor(f.color);
        if (!color) throw new Error(`${at}.color must be a colour like "#1f9e9a" (it replaces the finish's colour)`);
      }
      return {
        name: typeof f.name === "string" && f.name ? f.name : `mueble ${i + 1}`,
        finish,
        boxes: checked,
        ...(f.shadow ? { shadow: f.shadow as FurnitureShadow } : {}),
        ...(color ? { color } : {}),
        ...(f.wall !== undefined ? { wall: wallOf(f.wall, at) } : {}),
      };
    }
  }

  // floor: parquet (default) | tiles | { style: tiles, color, tile }
  if (cfg.floor !== undefined) room.floor = resolveFloor(cfg.floor);

  // camera home (world coordinates: origin at the room's centre on the floor, x east, y up, z south)
  if (cfg.camera !== undefined) {
    const c = cfg.camera;
    const msg = `${where("camera")} must be { target: [x, y, z], wide: [x, y, z], tall: [x, y, z], radius } (world coordinates: origin at the room's centre, y up)`;
    if (!obj(c)) throw new Error(msg);
    const vec = (k: "target" | "wide" | "tall", fallback: [number, number, number], direction: boolean): [number, number, number] => {
      const v = c[k];
      if (v === undefined) return fallback;
      if (!isPos(v) || (direction && Math.hypot(...v) < 0.01)) throw new Error(`${where(`camera.${k}`)} must be [x, y, z] in world coordinates${direction ? " (a direction from the target, not zero)" : ""}`);
      return [v[0], v[1], v[2]];
    };
    const radius = c.radius ?? room.camera.radius;
    if (!num(radius) || radius < 0.5 || radius > 30) throw new Error(`${where("camera.radius")} must be the framing radius in metres (0.5..30)`);
    if (c.fit !== undefined && c.fit !== "room") throw new Error(`${where("camera.fit")} must be room (frame the whole room box at any card shape; omitted: the radius)`);
    room.camera = { target: vec("target", room.camera.target, false), dirWide: vec("wide", room.camera.dirWide, true), dirTall: vec("tall", room.camera.dirTall, true), radius, ...(c.fit ? { fit: "room" as const } : {}) };
  }

  // optional spots: each one turns an extra on
  const pos = (k: string, v: unknown): RoomPosition => {
    if (!isPos(v) || !insideRoom(v, room)) throw new Error(`${where(k)} must be [x, y, z] in metres inside the room`);
    return [v[0], v[1], v[2]];
  };
  if (cfg.table !== undefined) room.table = pos("table", cfg.table);
  if (cfg.mug !== undefined) room.mug = pos("mug", cfg.mug);
  if (cfg.sofa !== undefined) {
    if (!obj(cfg.sofa)) throw new Error(`${where("sofa")} must be { reader: [x, y, z], phone: [x, y, z] }`);
    room.sofa = { reader: pos("sofa.reader", cfg.sofa.reader), phone: pos("sofa.phone", cfg.sofa.phone) };
  }
  if (cfg.pumpkin !== undefined) {
    // [x, y] (radius 0.1 m) or { at: [x, y], radius }
    const p = cfg.pumpkin;
    const spot = obj(p) ? p.at : p;
    const radius = obj(p) ? p.radius ?? PUMPKIN_RADIUS : PUMPKIN_RADIUS;
    if (!isXY(spot) || spot[0] < 0 || spot[0] > length || spot[1] < 0 || spot[1] > depth) throw new Error(`${where("pumpkin")} must be [x, y] on the table (or { at: [x, y], radius })`);
    if (!num(radius) || radius < 0.03 || radius > 0.5) throw new Error(`${where("pumpkin.radius")} must be in metres (0.03..0.5)`);
    room.pumpkin = { spot: [spot[0], spot[1]], radius };
  }
  if (cfg.pets !== undefined) {
    if (!Array.isArray(cfg.pets) || cfg.pets.length < 2 || !cfg.pets.every(isXY)) throw new Error(`${where("pets")} must be a path of at least two [x, y] points (from a door to where they sit)`);
    room.petPath = (cfg.pets as [number, number][]).map(([x, y]) => [x, y]);
  }
  if (cfg.tv !== undefined) room.tv = resolveTvSpot(cfg.tv, room);
  if (cfg.views !== undefined) {
    if (!Array.isArray(cfg.views)) throw new Error(`${where("views")} must be a list of { name, position, target }`);
    room.views = cfg.views.map((v, i): ViewPreset => {
      if (!obj(v) || typeof v.name !== "string" || !isPos(v.position) || !isPos(v.target)) {
        throw new Error(`${where(`views[${i}]`)} must be { name, position: [x, y, z], target: [x, y, z] } (and an optional id)`);
      }
      if (v.id !== undefined && (typeof v.id !== "string" || !v.id)) throw new Error(`${where(`views[${i}].id`)} must be a non-empty text`);
      return { id: (v.id as string | undefined) ?? `v${i}`, name: v.name, position: [...v.position] as RoomPosition, target: [...v.target] as RoomPosition };
    });
    room.views.forEach((v, i) => {
      if (room.views.findIndex((w) => w.id === v.id) !== i) throw new Error(`${where(`views[${i}].id`)} "${v.id}" is repeated (each view needs its own id)`);
    });
  }
  if (cfg.places !== undefined) {
    const msg = `${where("places")} must be a list of { name, at: [x, y] } (where the residents can be sent, inside the room)`;
    if (!Array.isArray(cfg.places) || cfg.places.length > 16) throw new Error(`${msg}, at most 16`);
    room.places = cfg.places.map((pl, i) => {
      if (!obj(pl) || typeof pl.name !== "string" || !pl.name.trim() || !isXY(pl.at)) throw new Error(`${where(`places[${i}]`)}: ${msg}`);
      const [x, y] = pl.at;
      if (x < 0 || x > room.size.length || y < 0 || y > room.size.depth) throw new Error(`${where(`places[${i}].at`)} must be inside the room (0..${room.size.length}, 0..${room.size.depth})`);
      return { name: pl.name.trim(), at: [x, y] as [number, number] };
    });
  }
  if (cfg.climbs !== undefined) {
    const msg = `${where("climbs")} must be a list of { name, path: [[x, y, 0], …, [x, y, z]], facing?, jump? } (from the floor up to a place a resident climbs to, inside the room)`;
    if (!Array.isArray(cfg.climbs) || cfg.climbs.length > 8) throw new Error(`${msg}, at most 8`);
    room.climbs = cfg.climbs.map((c, i) => {
      const at = where(`climbs[${i}]`);
      if (!obj(c) || typeof c.name !== "string" || !c.name.trim() || !Array.isArray(c.path) || c.path.length < 2 || c.path.length > 16) throw new Error(`${at}: ${msg}`);
      const path = c.path.map((q, k) => {
        if (!Array.isArray(q) || q.length !== 3 || !q.every((v) => typeof v === "number" && Number.isFinite(v))) throw new Error(`${at}.path[${k}] must be [x, y, z] in metres`);
        const [x, y, z] = q as [number, number, number];
        if (x < 0 || x > room.size.length || y < 0 || y > room.size.depth || z < 0 || z > room.size.height - 0.3) throw new Error(`${at}.path[${k}] must be inside the room (0..${room.size.length}, 0..${room.size.depth}, z 0..${room.size.height - 0.3})`);
        return [x, y, z] as [number, number, number];
      });
      if (path[0][2] !== 0) throw new Error(`${at}.path must start on the floor (z 0)`);
      if (path[path.length - 1][2] < 0.1) throw new Error(`${at}.path must end up high (z of its last point 0.1 or more)`);
      if (c.facing !== undefined && (typeof c.facing !== "number" || !Number.isFinite(c.facing))) throw new Error(`${at}.facing must be degrees (0 east, 90 south)`);
      if (c.jump !== undefined && typeof c.jump !== "boolean") throw new Error(`${at}.jump must be true or false`);
      if (c.jump && path.length !== 2) throw new Error(`${at}.path must have two points with jump: true (where it takes off and where it lands)`);
      return { name: c.name.trim(), path, ...(c.jump ? { jump: true as const } : {}), ...(typeof c.facing === "number" ? { heading: (c.facing * Math.PI) / 180 } : {}) };
    });
  }
  if (cfg.printer !== undefined) room.printer = resolvePrinter(cfg.printer, room);
  if (cfg.shelf !== undefined) {
    const msg = `${where("shelf")} must be a list of { box: [x0, x1, y0, y1, z0, z1], stacks_only: true? } (bookcase cells filled with board-game boxes)`;
    if (!Array.isArray(cfg.shelf)) throw new Error(msg);
    room.shelf = cfg.shelf.map((c, i): ShelfCell => {
      const at = where(`shelf[${i}]`);
      if (!obj(c)) throw new Error(msg);
      const b = c.box;
      if (!isBox(b) || b[5] <= b[4]) throw new Error(`${at}.box must be [x0, x1, y0, y1, z0, z1] with x0 < x1, y0 < y1, z0 < z1`);
      if (!insideRoom([b[0], b[2], b[4]], room) || !insideRoom([b[1], b[3], b[5]], room)) throw new Error(`${at}.box is outside the room (${length} × ${depth} × ${height} m)`);
      if (c.stacks_only !== undefined && typeof c.stacks_only !== "boolean") throw new Error(`${at}.stacks_only must be true or false`);
      const [x0, x1, y0, y1, z0, z1] = b;
      return { x0, x1, y0, y1, z0, z1, ...(c.stacks_only ? { stacksOnly: true } : {}) };
    });
  }
  if (cfg.photos !== undefined) {
    // loaded as textures: only paths on this Home Assistant (no other site, no protocol-relative //host)
    const ok = (u: unknown) => typeof u === "string" && /^\/[^/\\\s][^\\\s]*$/.test(u);
    if (!Array.isArray(cfg.photos) || !cfg.photos.every(ok)) {
      throw new Error(`${where("photos")} must be a list of image paths on this Home Assistant starting with / (e.g. /local/foto-1.jpg), one per box of the furniture named "cuadros"`);
    }
    room.photos = [...(cfg.photos as string[])];
  }
  return room;
}

/** An element the room can use (its own, its files', the catalog's); undefined while its file loads. Throws if unknown. */
export function roomElement(room: RoomSpec, name: string, at: string): ElementDef | undefined {
  const inline: Record<string, ElementDef> = {};
  for (const [k, def] of Object.entries(room.elements ?? {})) inline[k] = checkElement(def, `room.elements.${k}`);
  const files = room.elementFiles ?? [];
  const def = findElement(name, inline, files, CATALOG);
  if (!def && !files.some((u) => !elementFileLoaded(u))) throw new Error(`${at}: there is no element "${name}" (not in room.elements, the element files or the catalog)`);
  return def;
}

function wallOf(v: unknown, at: string): WallName {
  if (!WALL_NAMES.includes(v as WallName)) throw new Error(`${at}.wall must be north, south, east or west (the wall it hangs on: it fades with it)`);
  return v as WallName;
}

/**
 * A piece made of parts: `{ element, at, size?, facing?, color?, z? }` (an own element or one of the catalog) or
 * `{ parts: [...] }` (own parts; in room coordinates, or in a frame with at/size/facing). Undefined while its
 * element's file is still loading.
 */
function resolvePiece(f: Record<string, unknown>, at: string, inline: Record<string, ElementDef>, files: string[], room: RoomSpec): FurnitureItem | undefined {
  const { length, depth, height } = room.size;
  let parts, bounds: Box;
  let name = typeof f.name === "string" && f.name ? f.name : "";
  if (f.element !== undefined) {
    if (typeof f.element !== "string") throw new Error(`${at}.element must be the name of an element`);
    const def = findElement(f.element, inline, files, CATALOG);
    if (!def) {
      if (files.some((u) => !elementFileLoaded(u))) return undefined;
      throw new Error(`${at}: there is no element "${f.element}" (not in room.elements, the element files or the catalog)`);
    }
    ({ parts, bounds } = placeElement(def, f, at));
    name ||= def.name ?? f.element;
  } else {
    if (!Array.isArray(f.parts) || !f.parts.length || !f.parts.every(obj)) throw new Error(`${at}.parts must be a list of parts ({ box: [...] }, { cylinder: {...} }, …)`);
    let color: string | undefined;
    if (f.color !== undefined) {
      color = hexColor(f.color);
      if (!color) throw new Error(`${at}.color must be a colour like "#1f9e9a"`);
    }
    if (f.at !== undefined) {
      if (f.size === undefined) throw new Error(`${at}: own parts placed with at also need size: [width, depth, height]`);
      ({ parts, bounds } = placeElement(
        {
          size: f.size as [number, number, number],
          parts: f.parts as Record<string, unknown>[],
          ...(color ? { color } : {}),
        },
        f,
        at,
      ));
    } else {
      parts = resolveParts(
        f.parts as Record<string, unknown>[],
        frameOf(0, length, 0, depth, 0, "S", {
          W: length,
          D: depth,
          H: height,
        }),
        color,
        at,
      );
      const xs = parts.flatMap((p) => [p.box?.[0] ?? p.at[0], p.box?.[1] ?? p.at[0]]);
      const ys = parts.flatMap((p) => [p.box?.[2] ?? p.at[1], p.box?.[3] ?? p.at[1]]);
      const zs = parts.flatMap((p) => [p.box?.[4] ?? p.at[2], p.box?.[5] ?? p.at[2]]);
      bounds = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys), Math.min(...zs), Math.max(...zs)];
    }
  }
  if (bounds[0] < -0.5 || bounds[1] > length + 0.5 || bounds[2] < -0.5 || bounds[3] > depth + 0.5 || bounds[4] < -0.01 || bounds[5] > height + 0.01) {
    throw new Error(`${at} is outside the room (${length} × ${depth} × ${height} m)`);
  }
  if (f.shadow !== undefined && f.shadow !== "whole" && f.shadow !== "cluster") throw new Error(`${at}.shadow must be whole or cluster`);
  // its solid boxes stand for it wherever the room needs boxes (pets walking around, contact shadows, devices on it)
  let boxes = parts.filter((p) => p.kind === "box" && !p.opacity && p.box).map((p) => p.box!);
  // turned (a pet ladder at an angle): drawn turned; its boxes are the room-aligned boxes around the turned ones
  let turn: FurnitureItem["turn"];
  if (f.turn !== undefined) {
    if (typeof f.turn !== "number" || !Number.isFinite(f.turn) || Math.abs(f.turn) > 360) throw new Error(`${at}.turn must be degrees between -360 and 360 (clockwise seen from above)`);
    if (!Array.isArray(f.at)) throw new Error(`${at}.turn needs at: [x, y] (it turns about the centre of its footprint)`);
    if (f.turn % 360 !== 0) {
      const [cx, cy] = f.at as [number, number];
      turn = { deg: f.turn, at: [cx, cy] };
      boxes = boxes.map((b) => turnedBox(b, f.turn as number, cx, cy));
      bounds = turnedBox(bounds, f.turn, cx, cy);
    }
  }
  return {
    name: name || "mueble",
    finish: "wood",
    boxes: boxes.length ? boxes : [[bounds[0], bounds[1], bounds[2], bounds[3], bounds[4], bounds[4]]],
    parts,
    ...(f.shadow ? { shadow: f.shadow as FurnitureShadow } : {}),
    ...(f.wall !== undefined ? { wall: wallOf(f.wall, at) } : {}),
    ...(turn ? { turn } : {}),
    source: f,
  };
}

/** `floor: parquet | tiles` or `{ style, color, tile }` (colour and tile side only for tiles). */
function resolveFloor(v: unknown): FloorSpec {
  const msg = 'room.floor must be parquet, tiles or { style: tiles, color: "#d8bf98", tile: 0.45, grout: "#c99f68" } (tile side in metres, 0.1..1.5)';
  const raw = obj(v) ? v : { style: v };
  if (raw.style !== "parquet" && raw.style !== "tiles") throw new Error(msg);
  if (raw.style === "parquet") {
    if (raw.color !== undefined || raw.tile !== undefined || raw.grout !== undefined) throw new Error(`${msg}; parquet takes no colour or tile`);
    return { style: "parquet" };
  }
  const floor: FloorSpec = { style: "tiles" };
  if (raw.color !== undefined) {
    const c = hexColor(raw.color);
    if (!c) throw new Error(msg);
    floor.color = c;
  }
  if (raw.tile !== undefined) {
    if (!num(raw.tile) || raw.tile < 0.1 || raw.tile > 1.5) throw new Error(msg);
    floor.tile = raw.tile;
  }
  if (raw.grout !== undefined) {
    const c = hexColor(raw.grout);
    if (!c) throw new Error(msg);
    floor.grout = c;
  }
  return floor;
}

/** The camera home a room mapping gets without `camera:`: from the south-east, framing the floor's diagonal. */
export function defaultCamera(length: number, depth: number): RoomSpec["camera"] {
  return { target: [0, 0.5, 0], dirWide: [4.8, 4.9, 6.4], dirTall: [7.0, 6.8, 3.4], radius: (Math.hypot(length, depth) / 2) * 0.92 };
}

/** The spill, tap target and marker of a TV screen, derived from its centre and size. */
export function deriveTvSpot([x, y, z]: RoomPosition, w: number, h: number): TvSpot {
  return {
    screen: [x, y, z],
    width: w,
    height: h,
    spillWall: { at: [x, y + 0.007, z - 0.025], size: [w * 1.75, h * 2.3] },
    spillFloor: { at: [x, y + 1.05, 0.016], size: [w * 1.75, 2.2] },
    hit: { at: [x, y + 0.05, z], size: [w + 0.2, h + 0.18, 0.2] },
    marker: [x, y + 0.007, z + h / 2 + 0.1],
  };
}

/**
 * `tv: { center: [x, y, z], width, height }`: a screen on the north wall (y ≈ 0), facing into the room.
 * Optional overrides for the derived parts: spill_wall / spill_floor { at, size: [w, h] }, hit { at, size: [x, z, y] }, marker.
 */
function resolveTvSpot(v: unknown, room: RoomSpec): TvSpot {
  if (!obj(v) || !isPos(v.center) || !num(v.width) || !num(v.height) || v.width <= 0.2 || v.height <= 0.1) {
    throw new Error("room.tv must be { center: [x, y, z], width, height } (metres; the screen on the north wall)");
  }
  const [x, y, z] = v.center;
  if (!insideRoom([x, y, z], room)) throw new Error("room.tv.center must be inside the room");
  const tv = deriveTvSpot([x, y, z], v.width, v.height);
  const at = (k: string, p: unknown): RoomPosition => {
    if (!isPos(p) || !insideRoom(p, room)) throw new Error(`room.tv.${k} must be [x, y, z] in metres inside the room`);
    return [p[0], p[1], p[2]];
  };
  const area = <N extends 2 | 3>(k: string, a: unknown, n: N): { at: RoomPosition; size: N extends 2 ? [number, number] : [number, number, number] } => {
    const sizes = n === 2 ? "[width, height]" : "[x, z, y]";
    if (!obj(a) || !Array.isArray(a.size) || a.size.length !== n || !a.size.every((s) => num(s) && s > 0 && s <= 30)) {
      throw new Error(`room.tv.${k} must be { at: [x, y, z], size: ${sizes} } in metres`);
    }
    return { at: at(`${k}.at`, a.at), size: [...a.size] as N extends 2 ? [number, number] : [number, number, number] };
  };
  if (v.spill_wall !== undefined) tv.spillWall = area("spill_wall", v.spill_wall, 2);
  if (v.spill_floor !== undefined) tv.spillFloor = area("spill_floor", v.spill_floor, 2);
  if (v.hit !== undefined) tv.hit = area("hit", v.hit, 3);
  if (v.marker !== undefined) tv.marker = at("marker", v.marker);
  return tv;
}

/** `printer: { bed, beam_height, light, view: { position, target } }`; its moving parts are furniture named "cama impresora", "cabezal impresora", "pórtico impresora". */
function resolvePrinter(v: unknown, room: RoomSpec): PrinterSpot {
  const msg = "room.printer must be { bed: [x, y, z], beam_height, light: light.x, view: { position: [x, y, z], target: [x, y, z] } }";
  if (!obj(v)) throw new Error(msg);
  if (!isPos(v.bed) || !insideRoom(v.bed, room)) throw new Error("room.printer.bed must be [x, y, z] inside the room (the bed's centre, z = its top)");
  const bed: RoomPosition = [v.bed[0], v.bed[1], v.bed[2]];
  const beamY = v.beam_height;
  if (!num(beamY) || beamY <= bed[2] || beamY > room.size.height) throw new Error(`room.printer.beam_height must be the X beam's height in metres, above the bed and below the ceiling (${room.size.height} m)`);
  if (typeof v.light !== "string" || !/^light\.[a-z0-9_]+$/.test(v.light)) throw new Error("room.printer.light must be the printer's light entity (light.*)");
  const view = v.view;
  if (!obj(view) || !isPos(view.position) || !isPos(view.target)) throw new Error(`room.printer.view must be { position: [x, y, z], target: [x, y, z] } (the close-up camera while it prints); ${msg}`);
  if (!insideRoom(view.target, room)) throw new Error("room.printer.view.target must be inside the room");
  return { bed, beamY, light: v.light, view: { position: [view.position[0], view.position[1], view.position[2]], target: [view.target[0], view.target[1], view.target[2]] } };
}

/** Whether the room has a place for a Modo vivo event (games need the table, pets the pets' path). */
export function eventSupported(room: RoomSpec, ev: LiveEvent): boolean {
  return roomSupports(room, ev.kind === "builtin" ? ev.id : ev.kind);
}

/** Modo vivo events (built-in ids, or "game" / "pet") and extras this room has a place for. */
export function roomSupports(room: RoomSpec, id: string): boolean {
  switch (id) {
    case "printer":
      return !!room.printer && room.furniture.some((f) => f.name === "cama impresora");
    case "tv":
      return !!room.tv;
    case "game":
      return !!room.table;
    case "lectura":
    case "telefono":
      return !!room.sofa;
    case "taza":
      return !!room.mug;
    case "pet":
      return (room.petPath?.length ?? 0) >= 2;
    case "pumpkin":
      return !!room.pumpkin && !!room.table;
    case "window_rain":
      return Object.values(room.walls).some((list) => list.some((o) => o.fill === "window"));
    default:
      return true;
  }
}
