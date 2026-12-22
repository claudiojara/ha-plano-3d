/**
 * The room the scene draws, as data: size, wall openings, furniture boxes and the "spots" where the
 * scene's extras live (the TV screen, the dining table, the printer, the sofa…). A spot that a room does
 * not define simply turns its extra off. Room coordinates are metres: x east, y south, z up.
 * Rooms come from the `room:` config (room-config.ts); the generic living room is the only built-in.
 */
import type { ResolvedPart } from "./elements";
import type { ShelfCell } from "./shelf";
import type { RoomPosition } from "./types";
import type { ViewPreset } from "./views";

/** Axis-aligned box in room coordinates: [x0, x1, y0, y1, z0, z1]. */
export type Box = [number, number, number, number, number, number];
export type Finish = "wood" | "dark" | "white" | "sofa" | "metal" | "tv" | "water" | "rug" | "oak" | "walnut" | "light" | "alu" | "plate" | "plant" | "bloom";

/** An opening in a wall, in metres along the wall (u) and up (v). */
export interface Opening {
  u0: number;
  u1: number;
  v0: number;
  v1: number;
  fill: "door" | "passage" | "window" | "glass";
}

export type WallName = "north" | "south" | "east" | "west";

/** A place up high and the way up (room.climbs). */
export interface Climb {
  name: string;
  path: [number, number, number][];
  /** radians, room x/y (0 = +x) */
  heading?: number;
  /** no ladder: it leaps from the first point to the last (and back down) */
  jump?: true;
}

/** A soft contact shadow on the floor under the piece: one for the whole piece, or one per cluster of touching boxes (chairs). */
export type FurnitureShadow = "whole" | "cluster";

export interface FurnitureItem {
  name: string;
  finish: Finish;
  boxes: Box[];
  /** contact shadow under it (none when omitted) */
  shadow?: FurnitureShadow;
  /** its own colour ("#rrggbb"), instead of the finish's (the finish still gives the surface) */
  color?: string;
  /** made of parts (an element, or its own parts): drawn from these instead of `boxes` (which keep its box parts) */
  parts?: ResolvedPart[];
  /** hangs on that wall: fades and hides with it (pictures, clocks, shelves) */
  wall?: WallName;
  /** the YAML it came from (element pieces and own parts are written back as they were) */
  source?: Record<string, unknown>;
  /** turned `deg` degrees (clockwise seen from above: east towards south) about `at`, the centre of its footprint;
   * `parts` are unturned (the scene turns them), `boxes` are the turned parts' room-aligned boxes */
  turn?: { deg: number; at: [number, number] };
}

/** What `floor: tiles` assumes: beige ceramic tiles of 45 cm. */
export const TILE_DEFAULTS = { color: "#d8bf98", tile: 0.45 };

/** The floor: dark parquet (the default) or square tiles of a colour and side (m). */
export interface FloorSpec {
  style: "parquet" | "tiles";
  /** tiles only: "#rrggbb" */
  color?: string;
  /** tiles only: side of a tile in metres */
  tile?: number;
  /** tiles only: the joints' colour ("#rrggbb"; omitted: a light grout) */
  grout?: string;
}

/** The TV on a wall: the screen faces into the room (+y, i.e. a TV on the north wall). */
export interface TvSpot {
  /** screen centre and size (m) */
  screen: RoomPosition;
  width: number;
  height: number;
  /** the picture's colour spilling on the wall behind and the floor in front: centre and size (m) */
  spillWall: { at: RoomPosition; size: [number, number] };
  spillFloor: { at: RoomPosition; size: [number, number] };
  /** invisible tap target (centre, size x/z/y in world order) and the marker anchor */
  hit: { at: RoomPosition; size: [number, number, number] };
  marker: RoomPosition;
}

/** A bed-slinger 3D printer built from furniture boxes named "cama impresora", "cabezal impresora" and "pórtico impresora". */
export interface PrinterSpot {
  /** where printed figures stand (bed centre, z = bed top) */
  bed: RoomPosition;
  /** world height of the X beam at home */
  beamY: number;
  /** the printer's own light entity, lit while it prints */
  light: string;
  /** close-up camera while a figure prints (room coordinates) */
  view: { position: RoomPosition; target: RoomPosition };
}

export interface RoomSpec {
  size: { length: number; depth: number; height: number };
  walls: Record<WallName, Opening[]>;
  /** how the room's windows and doors open when a device (`openings:`) draws their leaf; omitted: they swing */
  opens?: Partial<Record<"window" | "door", "swing" | "slide">>;
  furniture: FurnitureItem[];
  /** omitted: dark parquet */
  floor?: FloorSpec;
  /** the light: "lamps" (default; a dim fill where the lamps rule) or "bright" (an even, warm daylight fill and a sun) */
  light?: "lamps" | "bright";
  /** the walls' colour (omitted: warm grey) */
  wallColor?: string;
  /** the door leaves' colour */
  doorColor?: string;
  /** how high (m) the walls stay solid when they fade (default 0.16) */
  cutHeight?: number;
  /** own elements written in the room (`elements:`) and element files (`element_files:`), as in the YAML */
  elements?: Record<string, unknown>;
  elementFiles?: string[];
  /** some pieces wait for an element file still loading */
  pending?: boolean;
  /** false: no fixed curtains at the east and west windows */
  curtains?: boolean;
  /** camera home: orbit target (world coordinates), view directions for wide and tall cards, framing radius */
  camera: { target: [number, number, number]; dirWide: [number, number, number]; dirTall: [number, number, number]; radius: number; fit?: "room" };
  /** "Vistas" presets */
  views: ViewPreset[];
  /** places a resident can be sent to from its panel (the views' targets when omitted) */
  places?: { name: string; at: [number, number] }[];
  /**
   * places up high a resident reaches by a ramp or a pet ladder (a sofa): `path` goes from the floor (its first
   * point, z 0) to where it rests up there (the last), [x, y, z] in metres; `facing` the way it then looks (degrees,
   * room x/y: 0 east, 90 south; the last stretch's way when omitted). It walks the path up and back down.
   */
  climbs?: Climb[];
  tv?: TvSpot;
  /** dining table top (board games, the pumpkin's height) */
  table?: RoomPosition;
  /** "Calabaza" spot on the table (x, y) and radius */
  pumpkin?: { spot: [number, number]; radius: number };
  printer?: PrinterSpot;
  /** Modo vivo: someone reading on the sofa, a phone on it */
  sofa?: { reader: RoomPosition; phone: RoomPosition };
  /** Modo vivo: the steaming mug */
  mug?: RoomPosition;
  /** bookcase cells filled with board-game boxes */
  shelf?: ShelfCell[];
  /** photos on the furniture item named "cuadros" (one per box, top first) */
  photos?: string[];
  /** Modo vivo pets: waypoints (x, y) from outside the room to where they sit */
  petPath?: [number, number][];
}
