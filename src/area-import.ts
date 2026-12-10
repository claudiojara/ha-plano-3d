/**
 * «Traer lo del área»: what a Home Assistant area has that the card can draw (lights, blinds, door and window sensors,
 * climate, fans and switches, a TV, temperature and humidity sensors), as a checklist the editor shows, and the config
 * that adds the picked ones in one go: lights spread over the room (not stacked in the middle) with a fixture type
 * guessed from the name, covers and sensors on free windows and doors. Pure: no DOM, no Home Assistant calls.
 */
import type { Hass, HassEntityEntry, LightKind, RoomPosition } from "./types";
import { entityArea, hiddenEntry } from "./registry";
import type { RoomSpec } from "./room";
import { placeLight, placementOptions, placementOf, editorDevices, editorLights, type RawConfig, type RawDevice } from "./editor-model";
import type { DeviceKey } from "./devices";

type HassLike = Pick<Hass, "states" | "entities" | "devices">;

/** Hidden, disabled, or a config/diagnostic entity (a device's settings, not the device). */
export const notShown = (e: HassEntityEntry | undefined): boolean => hiddenEntry(e) || !!e?.entity_category;

/** Where an entity goes in the config. */
export type ImportKind = "light" | DeviceKey | "tv" | "readings";
export const IMPORT_KINDS: readonly ImportKind[] = ["light", "covers", "openings", "climate", "switches", "tv", "readings"];

export interface AreaCandidate {
  entity: string;
  name: string;
  kind: ImportKind;
  /** ticked by default (a light group whose lights are in the list, a plain switch, a second TV: not) */
  checked: boolean;
  /** why it is not ticked or cannot be added */
  note?: "group" | "switch" | "tv_taken" | "no_window" | "no_door" | "sensor";
  /** lights: the fixture type guessed from the name; openings: a door or a window */
  light?: LightKind;
  opening?: "door" | "window";
  /** covers: curtains (device_class curtain) */
  curtain?: boolean;
}

/** A fixture type from a light's name (Spanish and English words), a bulb when nothing matches. */
export function guessLightKind(name: string): LightKind {
  const n = name.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
  if (/\b(tira|strip|lightstrip|neon|cinta)\b|led ?strip/.test(n)) return "strip";
  if (/\b(aplique|apliques|pared|wall|sconce)\b/.test(n)) return "sconce";
  if (/\b(techo|ceiling|plafon|plafonier|colgante|pendant|lampara de techo|candelabro|chandelier)\b/.test(n)) return "ceiling";
  if (/\b(pie|floor|pedestal|standing)\b/.test(n)) return "pedestal";
  if (/\b(barra|bar|play|gradient)\b/.test(n)) return "bar";
  if (/\b(velador|mesita|bedside|nightstand|escritorio|desk|cubo|cube)\b/.test(n)) return "cube";
  return "bulb";
}

const nameOf = (hass: HassLike, id: string): string => {
  const n = hass.states[id]?.attributes?.friendly_name;
  return typeof n === "string" && n.trim() ? n : id;
};

/** The entities the config already uses (lights, devices, TV, readings), so a second import skips them. */
function configured(raw: RawConfig): Set<string> {
  const ids = new Set<string>();
  for (const l of editorLights(raw)) ids.add(l.entity);
  for (const key of ["covers", "openings", "climate", "switches"] as const) for (const d of editorDevices(raw, key)) if (typeof d.entity === "string") ids.add(d.entity);
  const tv = raw.tv as { entity?: unknown } | undefined;
  if (tv && typeof tv.entity === "string") ids.add(tv.entity);
  if (Array.isArray(raw.readings))
    for (const r of raw.readings as { entity?: unknown; entities?: unknown }[]) {
      if (typeof r?.entity === "string") ids.add(r.entity);
      if (Array.isArray(r?.entities)) for (const e of r.entities) if (typeof e === "string") ids.add(e);
    }
  return ids;
}

/** What one entity of the area becomes, or undefined when the card has nothing for it. */
function classify(id: string, hass: HassLike): Omit<AreaCandidate, "entity" | "name" | "checked"> | undefined {
  const domain = id.split(".")[0];
  const attrs = hass.states[id]?.attributes ?? {};
  const dc = typeof attrs.device_class === "string" ? attrs.device_class : "";
  const name = nameOf(hass, id);
  switch (domain) {
    case "light":
      return { kind: "light", light: guessLightKind(name) };
    case "cover":
      if (dc === "garage" || dc === "door" || dc === "gate") return { kind: "openings", opening: "door" };
      return { kind: "covers", ...(dc === "curtain" ? { curtain: true } : {}) };
    case "binary_sensor":
      if (dc === "door" || dc === "garage_door") return { kind: "openings", opening: "door" };
      if (dc === "window") return { kind: "openings", opening: "window" };
      if (dc === "opening") return { kind: "openings", opening: /ventana|window/i.test(`${id} ${name}`) ? "window" : "door" };
      return undefined;
    case "climate":
      return { kind: "climate" };
    case "fan":
      return { kind: "switches" };
    case "switch":
      return { kind: "switches", note: "switch" };
    case "media_player":
      // a TV by its class, or by its name when it has no class (a speaker named «TV sala» is not one)
      return dc === "tv" || (!dc && /\b(tv|tele|televis)/i.test(`${id} ${name}`)) ? { kind: "tv" } : undefined;
    case "sensor":
      return dc === "temperature" || dc === "humidity" ? { kind: "readings" } : undefined;
    default:
      return undefined;
  }
}

/**
 * The checklist for an area: every entity of it the card can draw and does not draw yet, by kind, then name.
 * A light group is unticked when lights of the area are in it (else they would be drawn twice); a plain switch
 * is unticked (an area has many: the user picks); a TV only when the card has none yet; covers and sensors are
 * unticked when the room has no free window or door left for them.
 */
export function areaCandidates(raw: RawConfig, area: string, hass: HassLike | undefined, room: RoomSpec, locale = "es"): AreaCandidate[] {
  if (!hass) return [];
  const have = configured(raw);
  const out: AreaCandidate[] = [];
  for (const id of Object.keys(hass.states)) {
    if (have.has(id) || entityArea(id, hass) !== area || notShown(hass.entities?.[id])) continue;
    const c = classify(id, hass);
    if (c?.kind === "tv" && !room.tv) continue; // a room without a TV spot draws no TV
    if (c) out.push({ entity: id, name: nameOf(hass, id), checked: !c.note, ...c });
  }
  // light groups (HA groups list their members in entity_id; Hue rooms in lights) whose members are here too
  const lights = new Set(out.filter((c) => c.kind === "light").map((c) => c.entity));
  for (const c of out) {
    if (c.kind !== "light") continue;
    const members = hass.states[c.entity]?.attributes?.entity_id;
    if (Array.isArray(members) && members.some((m) => lights.has(m) || have.has(m))) {
      c.checked = false;
      c.note = "group";
    }
  }
  // a room thermometer reports temperature and humidity from one device; a printer's bed, a target or a lone
  // temperature of some appliance is left for the user to tick
  const kindsOf = new Map<string, Set<string>>();
  for (const c of out) {
    const dev = hass.entities?.[c.entity]?.device_id;
    if (c.kind !== "readings" || !dev) continue;
    kindsOf.set(dev, (kindsOf.get(dev) ?? new Set()).add(String(hass.states[c.entity]?.attributes?.device_class)));
  }
  for (const c of out) {
    if (c.kind !== "readings") continue;
    const dev = hass.entities?.[c.entity]?.device_id;
    const room = !!dev && kindsOf.get(dev)?.has("temperature") === true && kindsOf.get(dev)?.has("humidity") === true;
    if (!room || /target|objetivo|nozzle|boquilla|\bbed\b|cama|cpu|bateria|battery/i.test(`${c.entity} ${c.name}`)) Object.assign(c, { checked: false, note: "sensor" });
  }
  // one TV
  const tvSet = !!(raw.tv && typeof raw.tv === "object");
  let tvSeen = tvSet;
  out.sort((a, b) => IMPORT_KINDS.indexOf(a.kind) - IMPORT_KINDS.indexOf(b.kind) || a.name.localeCompare(b.name, locale));
  for (const c of out) {
    if (c.kind !== "tv") continue;
    if (tvSeen) {
      c.checked = false;
      c.note = "tv_taken";
    }
    tvSeen = true;
  }
  // what does not fit (more covers than free windows, more sensors than free doors or windows) starts unticked
  const over = overflow(out.filter((c) => c.checked), raw, room);
  for (const c of out) if (over.has(c.entity)) Object.assign(c, { checked: false, note: over.get(c.entity) });
  return out;
}

/**
 * Of these ticked candidates, the covers and door/window sensors that find no free window or door, in list order
 * (entity → why). The editor recomputes it on every tick, so unticking one frees its place for another.
 */
export function overflow(ticked: readonly AreaCandidate[], raw: RawConfig, room: RoomSpec): Map<string, "no_window" | "no_door"> {
  const free = freeOpenings(raw, room);
  const out = new Map<string, "no_window" | "no_door">();
  for (const c of ticked) {
    if (c.kind === "covers") {
      if (free.coverWindows.length) free.coverWindows.shift();
      else out.set(c.entity, "no_window");
    } else if (c.kind === "openings") {
      const list = c.opening === "window" ? free.windows : free.doors;
      if (list.length) list.shift();
      else out.set(c.entity, c.opening === "window" ? "no_window" : "no_door");
    }
  }
  return out;
}

/** The room's windows without a blind, and its doors and windows without a sensor, as placement values. */
function freeOpenings(raw: RawConfig, room: RoomSpec): { coverWindows: string[]; windows: string[]; doors: string[] } {
  const coverTaken = new Set(editorDevices(raw, "covers").map(placementOf));
  const openTaken = new Set(editorDevices(raw, "openings").map(placementOf));
  const opts = placementOptions(room, "openings");
  return {
    coverWindows: placementOptions(room, "covers").filter((w) => !coverTaken.has(w)),
    windows: opts.filter((o) => o.startsWith("window:") && !openTaken.has(o)),
    doors: opts.filter((o) => o.startsWith("door:") && !openTaken.has(o)),
  };
}

const round = (n: number) => Math.round(n * 100) / 100;

/**
 * Where the i-th of n new lights goes: points on an ellipse around the middle of the room (a different angle each),
 * then the usual drop rule for its type (a ceiling lamp under the ceiling, a sconce on the nearest wall, a floor
 * lamp on the floor). Points closer than 35 cm to a light already there are nudged along the ellipse.
 */
export function spreadLights(kinds: readonly LightKind[], room: RoomSpec, taken: readonly RoomPosition[] = []): RoomPosition[] {
  const { length: L, depth: D } = room.size;
  const used: RoomPosition[] = [...taken];
  const out: RoomPosition[] = [];
  const n = kinds.length;
  kinds.forEach((kind, i) => {
    let best: RoomPosition | undefined;
    for (let tries = 0; tries < 12; tries++) {
      const a = (2 * Math.PI * (i + tries / 12)) / Math.max(n, 1) + Math.PI / 4;
      // sconces and strips aim at the walls; the rest stay inside the room
      const r = kind === "sconce" ? 0.49 : kind === "strip" ? 0.45 : 0.3;
      const x = L / 2 + Math.cos(a) * L * r;
      const y = D / 2 + Math.sin(a) * D * r;
      const surface = kind === "ceiling" || kind === "bulb" || kind === "beam" || kind === "pendant" ? "ceiling" : "floor";
      const p = placeLight(kind, { position: [round(x), round(y), 0], surface }, room);
      best = p;
      if (used.every((q) => Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]) >= 0.35)) break;
    }
    used.push(best!);
    out.push(best!);
  });
  return out;
}

/** A heater by its name (a floor unit; other climate entities are split units high on a wall). */
const HEATER = /estufa|calefactor|radiador|calefaccion|heater|radiator|stove/i;

/** A spot for the i-th new climate unit or switch: split units high on the north wall, heaters and the rest on the floor. */
function devicePosition(key: "climate" | "switches", i: number, room: RoomSpec, name = ""): RoomPosition {
  const { length: L, depth: D, height: H } = room.size;
  const step = Math.min(1, L / 4);
  const x = round(Math.min(L - 0.3, 0.8 + i * step));
  if (key === "climate" && !HEATER.test(name.normalize("NFD").replace(/[\u0300-\u036f]/g, ""))) return [x, 0, round(Math.min(2.1, H - 0.3))];
  if (key === "climate") return [0.3, round(Math.min(D - 0.4, 0.8 + i * 0.7)), 0];
  return [round(Math.min(L - 0.3, L / 2 - 0.6 + i * 0.6)), round(D * 0.62), 0];
}

export interface ImportResult {
  raw: RawConfig;
  /** indexes in `lights` of the lights just added (the editor offers to place them one by one) */
  newLights: number[];
  /** how many of each kind went in */
  added: Partial<Record<ImportKind, number>>;
}

/**
 * Adds the picked candidates (by entity) to the config: lights spread over the room, covers and door/window sensors
 * on free windows and doors (one each; what does not fit stays out), climate units and switches on spots of their
 * own, the first TV, temperature and humidity sensors as one reading named after the area. Sets `area` when it is
 * not set (the Escenas menu then shows the area's scenes). Nothing else in the config changes.
 */
export function importArea(raw: RawConfig, area: string, areaLabel: string, picked: readonly AreaCandidate[], room: RoomSpec): ImportResult {
  const next: RawConfig = { ...raw };
  const added: Partial<Record<ImportKind, number>> = {};
  const count = (k: ImportKind) => (added[k] = (added[k] ?? 0) + 1);
  // lights
  const lights = picked.filter((c) => c.kind === "light");
  const oldLights = editorLights(raw);
  const spots = spreadLights(
    lights.map((c) => c.light ?? "bulb"),
    room,
    oldLights.map((l) => l.position),
  );
  const newLights = lights.map((_, i) => oldLights.length + i);
  if (lights.length) {
    next.lights = [...oldLights.map((l) => ({ ...l })), ...lights.map((c, i) => ({ entity: c.entity, position: spots[i], kind: c.light ?? "bulb" }))];
    lights.forEach(() => count("light"));
  }
  // covers and openings on free windows and doors
  const free = freeOpenings(raw, room);
  const push = (key: DeviceKey, d: RawDevice) => {
    next[key] = [...editorDevices(next, key).map((x) => ({ ...x })), d];
    count(key);
  };
  for (const c of picked) {
    if (c.kind === "covers") {
      const w = free.coverWindows.shift();
      if (w) push("covers", { entity: c.entity, window: w.slice("window:".length), ...(c.curtain ? { style: "curtain" } : {}) });
    } else if (c.kind === "openings") {
      const list = c.opening === "window" ? free.windows : free.doors;
      const o = list.shift();
      if (o) {
        const [kind, ...name] = o.split(":");
        push("openings", { entity: c.entity, [kind]: name.join(":") });
      }
    }
  }
  // climate and switches
  for (const key of ["climate", "switches"] as const) {
    const start = editorDevices(raw, key).length;
    picked.filter((c) => c.kind === key).forEach((c, i) => push(key, { entity: c.entity, position: devicePosition(key, start + i, room, c.name) }));
  }
  // the TV (one)
  const tv = picked.find((c) => c.kind === "tv");
  if (tv && !(raw.tv && typeof raw.tv === "object")) {
    next.tv = { entity: tv.entity };
    count("tv");
  }
  // temperature and humidity: one reading for the area
  const sensors = picked.filter((c) => c.kind === "readings").map((c) => c.entity);
  if (sensors.length) {
    const old = Array.isArray(raw.readings) ? (raw.readings as unknown[]) : [];
    next.readings = [...old, { name: areaLabel, entities: sensors }];
    added.readings = sensors.length;
  }
  if (!(typeof raw.area === "string" && raw.area)) next.area = area;
  return { raw: next, newLights, added };
}
