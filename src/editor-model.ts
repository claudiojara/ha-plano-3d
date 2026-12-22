/**
 * Pure helpers behind the card's visual editor: the editor works on the user's raw config (what is saved
 * in the dashboard) and only touches the keys it edits, so presence, readings and the rest stay as written
 * (in `actions`, only the fields of the row being edited). Also where a light lands when the user taps the preview ("Ubicar").
 */
import { VIEW_MODES, type ViewMode } from "./top-view";
import { areaActions, type ActionConfig } from "./actions";
import { LIGHT_KINDS } from "./layout";
import { BUILTIN_ROOMS, GENERIC_ROOM, PUMPKIN_RADIUS, defaultCamera, deriveTvSpot, openingDefaults, resolveRoom } from "./room-config";
import type { T } from "./i18n";
import { MENU_KEYS, type MenuConfig, type MenuKey, type TapAction } from "./menu-config";
import type { RoomSpec } from "./room";
import type { Hass, LightConfig, LightKind, RoomPosition } from "./types";
import { openingNames, resolveDevices, type DeviceKey } from "./devices";
import { STYLES, type CardStyle } from "./blueprint";

export type RawConfig = Record<string, unknown>;
export type RoomChoice = "generic" | "custom";

export const roomChoices = (t: T): { value: RoomChoice; label: string }[] => [
  { value: "generic", label: t("editor.room_generic") },
  { value: "custom", label: t("editor.room_custom") },
];

export function roomChoice(raw: RawConfig): RoomChoice {
  const r = raw.room;
  // a room mapping, or a name that is not built in (shown with its validation error)
  return r === undefined || r === "generic" ? "generic" : "custom";
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/**
 * A RoomSpec written back in the YAML format of `room:` (walls as from/to, boxes, spots): every part the
 * scene uses, so `resolveRoom(roomToConfig(room))` is the same room. What `room:` would derive anyway
 * (an opening's usual height, the default camera, a TV's spill and marker, view ids v0, v1…) is left out.
 */
export function roomToConfig(room: RoomSpec): RawConfig {
  const walls: RawConfig = {};
  for (const [name, list] of Object.entries(room.walls)) {
    if (!list.length) continue;
    walls[name] = list.map((o) => {
      const [d0, d1] = openingDefaults(o.fill);
      return { from: o.u0, to: o.u1, ...(o.v0 !== d0 || o.v1 !== d1 ? { bottom: o.v0, top: o.v1 } : {}), type: o.fill };
    });
  }
  const out: RawConfig = {
    size: [room.size.length, room.size.depth, room.size.height],
    walls,
    ...(room.opens ? { opens: { ...room.opens } } : {}),
    ...(room.floor
      ? {
          floor: room.floor.style === "parquet" || (!room.floor.color && !room.floor.tile && !room.floor.grout) ? room.floor.style : { ...room.floor },
        }
      : {}),
    ...(room.curtains === false ? { curtains: false } : {}),
    ...(room.light ? { light: room.light } : {}),
    ...(room.wallColor ? { wall_color: room.wallColor } : {}),
    ...(room.doorColor ? { door_color: room.doorColor } : {}),
    ...(room.cutHeight !== undefined ? { cut_height: room.cutHeight } : {}),
    ...(room.elements ? { elements: room.elements } : {}),
    ...(room.elementFiles ? { element_files: room.elementFiles } : {}),
    furniture: room.furniture.map(
      (f) =>
        f.source ?? {
          name: f.name,
          finish: f.finish,
          ...(f.color ? { color: f.color } : {}),
          ...(f.shadow ? { shadow: f.shadow } : {}),
          ...(f.wall ? { wall: f.wall } : {}),
          boxes: f.boxes,
        },
    ),
  };
  const { target, dirWide, dirTall, radius, fit } = room.camera;
  if (!same(room.camera, defaultCamera(room.size.length, room.size.depth))) out.camera = { target, wide: dirWide, tall: dirTall, radius, ...(fit ? { fit } : {}) };
  if (room.views.length) {
    out.views = room.views.map((v, i) => ({ ...(v.id !== `v${i}` ? { id: v.id } : {}), name: v.name, position: v.position, target: v.target }));
  }
  if (room.tv) {
    const tv = room.tv;
    const derived = deriveTvSpot(tv.screen, tv.width, tv.height);
    out.tv = {
      center: tv.screen,
      width: tv.width,
      height: tv.height,
      ...(same(tv.spillWall, derived.spillWall) ? {} : { spill_wall: tv.spillWall }),
      ...(same(tv.spillFloor, derived.spillFloor) ? {} : { spill_floor: tv.spillFloor }),
      ...(same(tv.hit, derived.hit) ? {} : { hit: tv.hit }),
      ...(same(tv.marker, derived.marker) ? {} : { marker: tv.marker }),
    };
  }
  if (room.table) out.table = room.table;
  if (room.pumpkin) out.pumpkin = room.pumpkin.radius === PUMPKIN_RADIUS ? room.pumpkin.spot : { at: room.pumpkin.spot, radius: room.pumpkin.radius };
  if (room.sofa) out.sofa = room.sofa;
  if (room.mug) out.mug = room.mug;
  if (room.petPath) out.pets = room.petPath;
  if (room.printer) {
    const p = room.printer;
    out.printer = { bed: p.bed, beam_height: p.beamY, light: p.light, view: { position: p.view.position, target: p.view.target } };
  }
  if (room.shelf) out.shelf = room.shelf.map((c) => ({ box: [c.x0, c.x1, c.y0, c.y1, c.z0, c.z1], ...(c.stacksOnly ? { stacks_only: true } : {}) }));
  if (room.photos) out.photos = room.photos;
  if (room.places) out.places = room.places.map((p) => ({ name: p.name, at: p.at }));
  if (room.climbs) out.climbs = room.climbs.map((c) => ({ name: c.name, path: c.path, ...(c.jump ? { jump: true } : {}), ...(c.heading !== undefined ? { facing: Math.round(((c.heading * 180) / Math.PI) * 100) / 100 } : {}) }));
  return out;
}

/** Switching room: a custom room starts from the generic one (to be edited); the lights stay as they are. */
export function setRoomChoice(raw: RawConfig, choice: RoomChoice): RawConfig {
  const next = { ...raw };
  if (choice === "generic") next.room = choice;
  else if (roomChoice(raw) !== "custom") next.room = editableCopy(BUILTIN_ROOMS.generic);
  return next;
}

/**
 * A room as a starting point to edit: like roomToConfig, minus the hand-tuned camera and TV spill, tap
 * target and marker, so they follow when the size or the TV's centre changes.
 */
function editableCopy(room: RoomSpec): RawConfig {
  const { camera: _camera, ...cfg } = roomToConfig(room);
  if (room.tv) cfg.tv = { center: room.tv.screen, width: room.tv.width, height: room.tv.height };
  return cfg;
}

/** The room the raw config draws, or the generic one when it does not validate yet (the editor still shows). */
export function roomOf(raw: RawConfig): RoomSpec {
  try {
    return resolveRoom(raw.room);
  } catch {
    return GENERIC_ROOM;
  }
}

/** The configured lights (none when `lights:` is omitted). */
export function editorLights(raw: RawConfig): LightConfig[] {
  return Array.isArray(raw.lights) ? (raw.lights as LightConfig[]) : [];
}

const round = (n: number) => Math.round(n * 100) / 100;

function setLights(raw: RawConfig, lights: LightConfig[]): RawConfig {
  return { ...raw, lights: lights.map((l) => ({ ...l })) };
}

/** A new light in the middle of the room, 2 m up (to be placed with "Ubicar"). */
export function addLight(raw: RawConfig, entity: string, room: RoomSpec = roomOf(raw)): RawConfig {
  const kind: LightKind = "bulb";
  const position: RoomPosition = [round(room.size.length / 2), round(room.size.depth / 2), round(Math.min(2, room.size.height - 0.3))];
  return setLights(raw, [...editorLights(raw), { entity, position, kind }]);
}

export function removeLight(raw: RawConfig, index: number): RawConfig {
  return setLights(
    raw,
    editorLights(raw).filter((_, i) => i !== index),
  );
}

export function updateLight(raw: RawConfig, index: number, patch: Partial<LightConfig>): RawConfig {
  return setLights(
    raw,
    editorLights(raw).map((l, i) => (i === index ? { ...l, ...patch } : l)),
  );
}

export type Surface = "floor" | "wall" | "ceiling" | "furniture";

/** Height above the floor for a light dropped on the floor, by fixture type. */
const FLOOR_HEIGHT: Record<LightKind, number> = { sconce: 2.0, ceiling: 2.2, strip: 0.05, bar: 0.85, cube: 0.65, ufo: 1.5, pedestal: 1.6, bulb: 1.2, beam: 2.1, pendant: 1.9 };

/** Snaps a point within `tol` of a wall onto that wall (fixtures hang on x = 0 / length or y = 0 / depth). */
export function snapToWall([x, y, z]: RoomPosition, room: RoomSpec, tol = 0.12): RoomPosition {
  const { length: L, depth: D } = room.size;
  const sx = x <= tol ? 0 : x >= L - tol ? L : x;
  const sy = y <= tol ? 0 : y >= D - tol ? D : y;
  return [sx, sy, z];
}

/** Where a light goes for a tap on a surface of the preview. */
export function placeLight(kind: LightKind, hit: { position: RoomPosition; surface: Surface }, room: RoomSpec): RoomPosition {
  const { length: L, depth: D, height: H } = room.size;
  let [x, y, z] = hit.position;
  // floor lamps stand on the floor even when the tap lands on the sofa or table next to them
  const standing = kind === "ufo" || kind === "pedestal" || kind === "bar";
  if (hit.surface === "ceiling") z = kind === "ceiling" ? Math.min(H - 0.18, 2.22) : kind === "pendant" ? Math.max(H - 0.55, 1.6) : H - 0.15;
  else if (hit.surface === "floor" || (hit.surface === "furniture" && standing)) z = Math.min(FLOOR_HEIGHT[kind], H - 0.15);
  else if (hit.surface === "furniture") z = z + (kind === "cube" ? 0.1 : kind === "strip" ? 0.01 : 0.15);
  if (kind === "sconce" && hit.surface !== "wall") {
    // a sconce goes on the nearest wall
    const d = [x, L - x, y, D - y];
    const m = d.indexOf(Math.min(...d));
    if (m === 0) x = 0;
    else if (m === 1) x = L;
    else if (m === 2) y = 0;
    else y = D;
  }
  // only wall-mounted fixtures (or a tap on a wall) snap onto the wall
  const p = hit.surface === "wall" || kind === "sconce" ? snapToWall([x, y, z], room) : ([x, y, z] as RoomPosition);
  return [round(Math.min(L, Math.max(0, p[0]))), round(Math.min(D, Math.max(0, p[1]))), round(Math.min(H, Math.max(0, p[2])))];
}

export const lightKindOptions = (t: T) => LIGHT_KINDS.map((k) => ({ value: k, label: t(`kind.${k}`) }));

/** A suggested config for "Add card": the generic room with no lights, whatever the home. */
export function stubConfig(): RawConfig {
  return { room: "generic" };
}

// ---------- Escenas: `area` and `actions` ----------

type HassLike = Pick<Hass, "states" | "entities" | "devices" | "areas">;

/** The configured area id, if any. */
export function editorArea(raw: RawConfig): string | undefined {
  return typeof raw.area === "string" && raw.area ? raw.area : undefined;
}

/** Sets or removes `area` (nothing else changes). */
export function setArea(raw: RawConfig, area: string | undefined): RawConfig {
  const next = { ...raw };
  if (area) next.area = area;
  else delete next.area;
  return next;
}

/** An area's display name (its id when the area is unknown). */
export function areaName(hass: HassLike | undefined, area: string): string {
  return hass?.areas?.[area]?.name ?? area;
}

/** The explicit `actions` list, or undefined while it is omitted (the menu then shows the area's scenes). */
export function editorActions(raw: RawConfig): ActionConfig[] | undefined {
  return Array.isArray(raw.actions) ? (raw.actions as ActionConfig[]) : undefined;
}

/** The scenes the card shows by itself for the configured area (none without an area or hass). */
export function detectedScenes(raw: RawConfig, hass: HassLike | undefined): ActionConfig[] {
  const area = editorArea(raw);
  if (!area || !hass) return [];
  return areaActions(area, hass).map((a) => ({ name: a.name, ...(a.icon ? { icon: a.icon } : {}), section: a.section, service: a.service, target: { entity_id: a.target.entity_id } }));
}

/** «Personalizar»: the detected list, written into `actions` as explicit config. */
export function personalize(raw: RawConfig, hass: HassLike | undefined): RawConfig {
  return { ...raw, actions: detectedScenes(raw, hass) };
}

/** «Volver a automático»: drops `actions`, so the area's scenes are shown again. */
export function automatic(raw: RawConfig): RawConfig {
  const next = { ...raw };
  delete next.actions;
  return next;
}

/** Indexes in `actions` of the rows the editor shows (service actions; `effect:` ones stay untouched). */
export function serviceRows(raw: RawConfig): number[] {
  return (editorActions(raw) ?? []).flatMap((a, i) => (a && typeof a === "object" && a.effect === undefined ? [i] : []));
}

function withActions(raw: RawConfig, actions: ActionConfig[]): RawConfig {
  return { ...raw, actions };
}

/** Swaps the row at `index` with the previous/next service row; `effect:` actions keep their places. */
export function moveAction(raw: RawConfig, index: number, dir: -1 | 1): RawConfig {
  const rows = serviceRows(raw);
  const k = rows.indexOf(index);
  const other = rows[k + dir];
  if (k < 0 || other === undefined) return raw;
  const list = [...editorActions(raw)!];
  [list[index], list[other]] = [list[other], list[index]];
  return withActions(raw, list);
}

export function removeAction(raw: RawConfig, index: number): RawConfig {
  return withActions(
    raw,
    (editorActions(raw) ?? []).filter((_, i) => i !== index),
  );
}

const domainOf = (entity: string) => entity.split(".")[0];
const SCRIPT_ONLY = ["mode", "stop_with", "fade"] as const;

/** Sets or removes `data.transition` (an emptied `data` is removed). */
function withTransition(a: ActionConfig, seconds: number | undefined): ActionConfig {
  const data: Record<string, unknown> = { ...(a.data ?? {}) };
  if (seconds === undefined || !Number.isFinite(seconds)) delete data.transition;
  else data.transition = seconds;
  const next: ActionConfig = { ...a, data };
  if (!Object.keys(data).length) delete next.data;
  return next;
}

export interface ActionPatch {
  entity?: string;
  name?: string;
  icon?: string;
  section?: string;
  /** seconds (scenes only); undefined removes it */
  transition?: number;
}

/**
 * Edits one row: only the patched fields change, every other key (mode, panel, count, colors, lights,
 * stop_with, fade, other `data` keys) stays as written. A new entity of another domain switches the service
 * (scene.turn_on / script.turn_on) and drops the keys the new kind cannot have. An empty name is ignored;
 * an empty icon or section is removed.
 */
export function updateAction(raw: RawConfig, index: number, patch: ActionPatch): RawConfig {
  return withActions(
    raw,
    (editorActions(raw) ?? []).map((a, i) => {
      if (i !== index) return a;
      let next: ActionConfig = { ...a };
      if ("entity" in patch && patch.entity && (patch.entity.startsWith("scene.") || patch.entity.startsWith("script."))) {
        const domain = domainOf(patch.entity);
        next.target = { ...(a.target ?? {}), entity_id: patch.entity };
        if (next.service !== `${domain}.turn_on`) {
          next.service = `${domain}.turn_on`;
          if (domain === "scene") for (const k of SCRIPT_ONLY) delete next[k];
          else next = withTransition(next, undefined);
        }
      }
      if ("name" in patch && patch.name && patch.name.trim()) next.name = patch.name;
      for (const k of ["icon", "section"] as const) {
        if (!(k in patch)) continue;
        const v = patch[k];
        if (v && v.trim()) next[k] = v;
        else delete next[k];
      }
      if ("transition" in patch) next = withTransition(next, patch.transition);
      return next;
    }),
  );
}

/** «Agregar una escena»: a scene (or script) at the end; service from its domain, name from its friendly name. */
export function addAction(raw: RawConfig, entity: string, hass: HassLike | undefined): RawConfig {
  const domain = domainOf(entity);
  if (domain !== "scene" && domain !== "script") return raw;
  const attrs = hass?.states[entity]?.attributes ?? {};
  const name = typeof attrs.friendly_name === "string" && attrs.friendly_name.trim() ? attrs.friendly_name : entity;
  const icon = typeof attrs.icon === "string" && attrs.icon ? attrs.icon : domain === "scene" ? "mdi:palette" : undefined;
  const action: ActionConfig = { name, ...(icon ? { icon } : {}), section: domain === "scene" ? "Modos" : "Acciones", service: `${domain}.turn_on`, target: { entity_id: entity } };
  return withActions(raw, [...(editorActions(raw) ?? []), action]);
}

// ---------- Menús: `menu:` and `tap_action:` ----------

/** The `menu:` switches as the editor shows them: every part on unless written `false`. */
export function editorMenu(raw: RawConfig): MenuConfig {
  const m = raw.menu && typeof raw.menu === "object" && !Array.isArray(raw.menu) ? (raw.menu as Record<string, unknown>) : {};
  return Object.fromEntries(MENU_KEYS.map((k) => [k, m[k] !== false])) as MenuConfig;
}

/** Shows or hides a part: only `false` is written (on is the default); an empty `menu:` is removed. */
export function setMenuPart(raw: RawConfig, key: MenuKey, on: boolean): RawConfig {
  const prev = raw.menu && typeof raw.menu === "object" && !Array.isArray(raw.menu) ? { ...(raw.menu as Record<string, unknown>) } : {};
  if (on) delete prev[key];
  else prev[key] = false;
  const next = { ...raw };
  if (Object.keys(prev).length) next.menu = prev;
  else delete next.menu;
  return next;
}

/** The card's `tap_action`: panel is the default, so it is not written. */
export function setTapAction(raw: RawConfig, value: TapAction | undefined): RawConfig {
  const next = { ...raw };
  if (value === "toggle") next.tap_action = value;
  else delete next.tap_action;
  return next;
}

/** The card's `panel_position`: anchored is the default, so it is not written. */
export function setPanelPosition(raw: RawConfig, value: "anchored" | "side"): RawConfig {
  const next = { ...raw };
  if (value === "side") next.panel_position = value;
  else delete next.panel_position;
  return next;
}

/** A light's own `tap_action` (undefined: the card's); every other key of the light stays as written. */
export function setLightTapAction(raw: RawConfig, index: number, value: TapAction | undefined): RawConfig {
  return setLights(
    raw,
    editorLights(raw).map((l, i) => {
      if (i !== index) return l;
      const { tap_action: _, ...rest } = l;
      return value ? { ...rest, tap_action: value } : rest;
    }),
  );
}

/** How many presence sensors and readings the config has (the Sensores section only shows them). */
export function sensorCounts(raw: RawConfig): { presence: number; readings: number } {
  return { presence: Array.isArray(raw.presence) ? raw.presence.length : 0, readings: Array.isArray(raw.readings) ? raw.readings.length : 0 };
}

/** Opciones › Ventanas y sol: the `weather:` entity and the `sun:` switch and orientation, as form data. */
export function outsideFields(raw: RawConfig): { weather?: string; sun_on: boolean; sun_orientation?: number } {
  const sun = raw.sun;
  const o = sun && typeof sun === "object" ? (sun as { orientation?: unknown }).orientation : undefined;
  return {
    ...(typeof raw.weather === "string" && raw.weather ? { weather: raw.weather } : {}),
    sun_on: sun !== false,
    ...(typeof o === "number" ? { sun_orientation: o } : {}),
  };
}

/** Writes the form back: no weather entity removes the key; the sun is omitted when on and facing 0°. */
export function setOutside(raw: RawConfig, v: { weather?: string; sun_on?: boolean; sun_orientation?: number }): RawConfig {
  const next = { ...raw };
  if (v.weather) next.weather = v.weather;
  else delete next.weather;
  if (v.sun_on === false) next.sun = false;
  else if (typeof v.sun_orientation === "number" && v.sun_orientation !== 0) next.sun = { orientation: v.sun_orientation };
  else delete next.sun;
  return next;
}

/** Opciones › Temporizador: the `timer_script:` entity as form data (a `false` reads as none). */
export function timerFields(raw: RawConfig): { timer_script?: string } {
  return typeof raw.timer_script === "string" && raw.timer_script ? { timer_script: raw.timer_script } : {};
}

/** Writes it back: no script removes the key (no timer is offered then). */
export function setTimerScript(raw: RawConfig, v: { timer_script?: string }): RawConfig {
  const next = { ...raw };
  if (v.timer_script) next.timer_script = v.timer_script;
  else delete next.timer_script;
  return next;
}

// ---------- Dispositivos: `covers`, `openings`, `climate`, `switches` ----------

export type RawDevice = Record<string, unknown>;

/** The rows of one device key as written (none when omitted). */
export function editorDevices(raw: RawConfig, key: DeviceKey): RawDevice[] {
  const v = raw[key];
  return Array.isArray(v) ? (v.filter((x) => x && typeof x === "object") as RawDevice[]) : [];
}

function setDevices(raw: RawConfig, key: DeviceKey, list: RawDevice[]): RawConfig {
  const next = { ...raw };
  if (list.length) next[key] = list.map((d) => ({ ...d }));
  else delete next[key];
  return next;
}

/** Where a device can go, as the editor's dropdown offers it: a window or a door by name, a piece of furniture, a point. */
export function placementOptions(room: RoomSpec, key: DeviceKey): string[] {
  const windows = openingNames(room, "window").map((o) => `window:${o.name}`);
  const doors = openingNames(room, "door").map((o) => `door:${o.name}`);
  if (key === "covers") return windows;
  if (key === "openings") return [...doors, ...windows];
  return ["position", ...room.furniture.map((f) => `furniture:${f.name}`)];
}

/** A device row's placement as one dropdown value ("window:east", "door:south", "furniture:sofá", "position"). */
export function placementOf(d: RawDevice): string {
  if (typeof d.window === "string") return `window:${d.window}`;
  if (typeof d.door === "string") return `door:${d.door}`;
  if (typeof d.furniture === "string") return `furniture:${d.furniture}`;
  return "position";
}

/** A device in the middle of the room: on the floor, or (climate) a split unit high on the north wall. */
const defaultPosition = (room: RoomSpec, key: DeviceKey): RoomPosition =>
  key === "climate" ? [round(Math.min(0.8, room.size.length / 2)), 0, round(Math.min(2.1, room.size.height - 0.3))] : [round(room.size.length / 2), round(room.size.depth / 2), 0];

/** Moves a device: only its placement keys change (window, door, furniture, position); a point keeps its old one. */
function placed(d: RawDevice, value: string, room: RoomSpec, key: DeviceKey): RawDevice {
  const { window: _w, door: _d, furniture: _f, position, ...rest } = d;
  const [kind, ...name] = value.split(":");
  if (kind === "window" || kind === "door" || kind === "furniture") return { ...rest, [kind]: name.join(":") };
  return { ...rest, position: Array.isArray(position) ? position : defaultPosition(room, key) };
}

/** A new device at the end of its list, in the first place the room offers (a window, a door, the middle). */
export function addDevice(raw: RawConfig, key: DeviceKey, entity: string, room: RoomSpec = roomOf(raw)): RawConfig {
  const options = placementOptions(room, key);
  // a window sensor goes on a window first
  const isWindow = key === "openings" && /window|ventana/.test(entity);
  const first = (isWindow ? options.find((o) => o.startsWith("window:")) : undefined) ?? options[0];
  if (!first) return raw; // a blind needs a window (the editor says so)
  return setDevices(raw, key, [...editorDevices(raw, key), placed({ entity }, first, room, key)]);
}

/**
 * A new virtual curtain (`{ virtual: true, window, style: curtain }`: in the 3D only) on the first window without a
 * blind or curtain yet (else the first window); unchanged when the room has no windows.
 */
export function addVirtualCover(raw: RawConfig, room: RoomSpec = roomOf(raw)): RawConfig {
  const windows = placementOptions(room, "covers");
  const taken = new Set(editorDevices(raw, "covers").map(placementOf));
  const place = windows.find((w) => !taken.has(w)) ?? windows[0];
  if (!place) return raw;
  return setDevices(raw, "covers", [...editorDevices(raw, "covers"), placed({ virtual: true, style: "curtain" }, place, room, "covers")]);
}

export function removeDevice(raw: RawConfig, key: DeviceKey, index: number): RawConfig {
  return setDevices(
    raw,
    key,
    editorDevices(raw, key).filter((_, i) => i !== index),
  );
}

/** Changes a device row: `place` moves it, the other fields are set (undefined removes them); the rest stays as written. */
export function updateDevice(raw: RawConfig, key: DeviceKey, index: number, patch: { place?: string } & Record<string, unknown>, room: RoomSpec = roomOf(raw)): RawConfig {
  return setDevices(
    raw,
    key,
    editorDevices(raw, key).map((d, i) => {
      if (i !== index) return d;
      const { place, ...fields } = patch;
      let next = place && place !== placementOf(d) ? placed(d, place, room, key) : { ...d };
      for (const [k, v] of Object.entries(fields)) {
        if (v === undefined || v === "") {
          const { [k]: _, ...rest } = next;
          next = rest;
        } else next[k] = v;
      }
      return next;
    }),
  );
}

/** The device keys' validation error (shown under Dispositivos), or undefined when they are fine. */
export function devicesError(raw: RawConfig): string | undefined {
  try {
    resolveDevices(raw, roomOf(raw));
    return undefined;
  } catch (e) {
    return (e as Error).message;
  }
}

// ---------- Opciones › Estilo: `style` ----------

/** Opciones › Estilo: the YAML `style` (normal when omitted or not one of the known values). */
export function styleField(raw: RawConfig): CardStyle {
  return (STYLES as readonly unknown[]).includes(raw.style) ? (raw.style as CardStyle) : "normal";
}

/** Writes `style` back, omitting the default (normal). */
export function setStyleField(raw: RawConfig, v: unknown): RawConfig {
  const next = { ...raw };
  if (v === undefined) return next;
  if (v === "normal" || !(STYLES as readonly unknown[]).includes(v)) delete next.style;
  else next.style = v;
  return next;
}

// ---------- Opciones › Vista inicial: `view_mode` ----------

/** Opciones › Vista inicial: the YAML `view_mode` (3d when omitted or unknown). */
export function viewModeField(raw: RawConfig): ViewMode {
  return (VIEW_MODES as readonly unknown[]).includes(raw.view_mode) ? (raw.view_mode as ViewMode) : "3d";
}

/** Writes `view_mode` back, omitting the default (3d). */
export function setViewModeField(raw: RawConfig, v: unknown): RawConfig {
  const next = { ...raw };
  if (v === undefined) return next;
  if (v === "3d" || !(VIEW_MODES as readonly unknown[]).includes(v)) delete next.view_mode;
  else next.view_mode = v;
  return next;
}

// ---------- Opciones › Lo lúdico: `fun`, `residents`, `roulette`, `seasonal` ----------

export type SeasonalChoice = "auto" | "off" | import("./season").Season;
export type RouletteChoice = "auto" | "on" | "off";

/** Opciones › Lo lúdico as form data: the switch, the residents (the Modo vivo pets living in the room), the roulette, the season. */
export function funFields(raw: RawConfig): { fun: boolean; residents: boolean; roulette: RouletteChoice; seasonal: SeasonalChoice } {
  const r = raw.residents;
  const s = raw.seasonal;
  const rl = raw.roulette;
  return {
    fun: raw.fun !== false,
    residents: r === true || (Array.isArray(r) && r.length > 0),
    roulette: rl === false ? "off" : rl === undefined || rl === null ? "auto" : "on",
    seasonal: s === false ? "off" : typeof s === "string" && s !== "auto" ? (s as SeasonalChoice) : "auto",
  };
}

/**
 * Writes Lo lúdico back, omitting defaults: `fun` only when false; residents on keeps a hand-written list (else
 * `true`), off removes the key; the roulette keeps a hand-written mapping while on; seasonal only when not auto.
 */
export function setFun(raw: RawConfig, v: Partial<ReturnType<typeof funFields>>): RawConfig {
  const next = { ...raw };
  if (v.fun !== undefined) {
    if (v.fun) delete next.fun;
    else next.fun = false;
  }
  if (v.residents !== undefined) {
    if (!v.residents) delete next.residents;
    else if (!(Array.isArray(raw.residents) && raw.residents.length)) next.residents = true;
  }
  if (v.roulette !== undefined) {
    if (v.roulette === "auto") delete next.roulette;
    else if (v.roulette === "off") next.roulette = false;
    else if (!(raw.roulette && typeof raw.roulette === "object")) next.roulette = true;
  }
  if (v.seasonal !== undefined) {
    if (v.seasonal === "auto") delete next.seasonal;
    else if (v.seasonal === "off") next.seasonal = false;
    else next.seasonal = v.seasonal;
  }
  return next;
}
