/**
 * Card config: validation and the room the scene draws (room.ts). Everything comes from the config: no
 * room means the generic one, and no lights, presence, readings or TV are ever filled in. A full example
 * config, room included, lives under src/examples/.
 */
import { resolveActions, type Action } from "./actions";
import { resolveQuickActions, type QuickBar } from "./quick-actions";
import { type DayNight, resolveDayNight } from "./daylight";
import { liveEvents, resolveLive, resolveLiveScenes, type LiveConfig } from "./live-mode";
import { resolveCamera, type CameraConfig } from "./tv-camera";
import { resolveAmbience, type Ambience } from "./ambience";
import { resolveMenu, resolvePanelPosition, resolveTapAction, type MenuConfig, type PanelPosition, type TapAction } from "./menu-config";
import { resolvePresence, type PresenceSensor } from "./presence";
import { resolveReadings, type ReadingConfig } from "./readings";
import { resolveTv, type TvConfig } from "./tv-media";
import { resolveSun, type SunConfig } from "./sun-patch";
import { resolveWeather } from "./weather";
import { resolveDevices, type DeviceConfig } from "./devices";
import { resolveFun } from "./fun";
import { resolveResidents, type Resident } from "./residents";
import { resolveRoulette, type RouletteConfig } from "./roulette";
import { resolveSeasonal, type SeasonalConfig } from "./season";
import { resolveXmas, type XmasConfig } from "./xmas";
import { resolveStyle, type CardStyle } from "./blueprint";
import { resolveTimerScript } from "./off-timer";
import { resolveViewMode, type ViewMode } from "./top-view";
import { resolveAlerts, resolveRainSensor } from "./rain-alert";
import { resolvePower } from "./power";
import type { RoomSpec } from "./room";
import { insideRoom, resolveRoom, roomElement } from "./room-config";
import { fixtureFrame, resolveParts } from "./elements";
import type { CardConfig, LightConfig, LightKind, RoomPosition } from "./types";

export const LIGHT_KINDS: readonly LightKind[] = ["sconce", "ceiling", "strip", "bar", "cube", "ufo", "pedestal", "bulb", "beam", "pendant"];

const DEFAULT_HEIGHT = 420;

export interface ResolvedConfig {
  lights: LightConfig[];
  presence: PresenceSensor[];
  brightnessGamma?: number;
  height: string;
  title?: string;
  /** "Ambiente" defaults (each browser can override them) */
  ambience: Ambience;
  /** "Modo ahorro" default (each browser can override it) */
  powerSaving: boolean;
  /** Day / night default (each browser can override it) */
  dayNight: DayNight;
  /** real TV (null: none) */
  tv: TvConfig | null;
  /** sensor readings in the room */
  readings: ReadingConfig[];
  /** the room the scene draws */
  room: RoomSpec;
  /** the Escenas actions as configured (none when omitted; the zones toggle is added by withViewToggles) */
  actions: Action[];
  /** with `actions` omitted: the HA area whose scenes make the menu (read from hass by the card) */
  area?: string;
  /** real lights that follow the 3D TV picture (empty: the option is not offered) */
  tvLights: string[];
  /** camera shown on the 3D TV (null: none) */
  camera: CameraConfig | null;
  /** real scene per Modo vivo event (empty: "Modo vivo → luces reales" is not offered) */
  liveScenes: Record<string, string>;
  /** Modo vivo board games and pets */
  live: LiveConfig;
  /** which parts of the menus are offered (all by default) */
  menu: MenuConfig;
  /** the always-visible row of buttons over the room (`quick_actions`); null = none */
  quickActions: QuickBar | null;
  /** what tapping a lamp does, for the lights without their own `tap_action` */
  tapAction: TapAction;
  /** weather entity whose condition the windows show (rain, snow, fog); null: none */
  weather: string | null;
  /** sunlight through the windows (sun.sun): the plan's orientation; null: off */
  sun: SunConfig | null;
  /** blinds, doors and windows, climate and switches (`covers`, `openings`, `climate`, `switches`); empty: none */
  devices: DeviceConfig[];
  /** the playful parts (residents, own roulette, seasonal decoration, Simon, Modo vivo); false: all off */
  fun: boolean;
  /** pets living in the room, reacting to the real states (empty: none) */
  residents: Resident[];
  /** the card's own starting-player roulette (null: `roulette: false`) */
  roulette: { offered: "auto" | "always"; config: RouletteConfig } | null;
  /** seasonal decoration: auto by date (default), off, or a forced season */
  seasonal: SeasonalConfig;
  /** Christmas mode (`xmas:`): presents, window snow and frost, countdown; null: off */
  xmas: XmasConfig | null;
  /** the look: normal, blueprint («Plano técnico») or blueprint_night (blueprint only at night), see blueprint.ts */
  style: CardStyle;
  /** the HA script behind «Apagar en…» (null: no timer offered), see off-timer.ts */
  timerScript: string | null;
  /** where a panel opens on a wide card (`panel_position`): next to the tapped object, or at the side */
  panelPosition: PanelPosition;
  /** how the room is looked at by default (`view_mode`): the orbiting 3D view or straight down (top), see top-view.ts */
  viewMode: ViewMode;
  /** «Abierta y está lloviendo» on open windows and doors (`alerts: false` turns it off), see rain-alert.ts */
  alerts: boolean;
  /** `rain_sensor`: a binary sensor on while it rains (wins over the weather's condition); null: the weather decides */
  rainSensor: string | null;
  /** EXPERIMENTAL `experimental_style: pixel` (only set when on); it wins over `style` */
  experimentalStyle?: "pixel";
}

/** `experimental_style`: omitted or "normal" is the usual look; "pixel" the pixel-art proof of concept. */
export function resolveExperimentalStyle(v: unknown): "pixel" | undefined {
  if (v === undefined || v === null || v === "normal") return undefined;
  if (v === "pixel") return "pixel";
  throw new Error("`experimental_style` must be pixel (an experimental pixel-art look) or normal");
}

const isPos = (p: unknown): p is RoomPosition => Array.isArray(p) && p.length === 3 && p.every((n) => typeof n === "number" && Number.isFinite(n));

/** Validates the card config (a light's kind defaults to "bulb"). Throws on invalid input. */
export function resolveConfig(config: CardConfig): ResolvedConfig {
  if (config.lights !== undefined && !Array.isArray(config.lights)) {
    throw new Error("`lights` must be a list of {entity, position, kind}");
  }
  const room = resolveRoom(config.room);
  const lights = (config.lights ?? []).map((l, i): LightConfig => {
    if (!l || typeof l.entity !== "string" || !l.entity.startsWith("light.")) {
      throw new Error(`lights[${i}].entity must be a light entity (light.*)`);
    }
    const { position } = l;
    if (!isPos(position)) throw new Error(`lights[${i}] (${l.entity}) needs a position [x, y, z] in metres`);
    if (!insideRoom(position, room)) {
      const { length, depth, height } = room.size;
      throw new Error(`lights[${i}] (${l.entity}) is outside the room: x 0..${length}, y 0..${depth}, z 0..${height} m`);
    }
    const kind = l.kind ?? "bulb";
    if (!LIGHT_KINDS.includes(kind)) throw new Error(`lights[${i}].kind must be one of ${LIGHT_KINDS.join(", ")}`);
    const out: LightConfig = { entity: l.entity, position: [position[0], position[1], position[2]], kind };
    if (l.name) out.name = l.name;
    if (l.leds !== undefined) {
      if (!Number.isInteger(l.leds) || l.leds < 1 || l.leds > 2048) throw new Error(`lights[${i}].leds must be an integer 1..2048`);
      out.leds = l.leds;
    }
    for (const [k, lo, hi] of [["brightness_gamma", 0.5, 4], ["max_intensity", 0, 100]] as const) {
      const v = l[k];
      if (v === undefined) continue;
      if (typeof v !== "number" || !(v >= lo && v <= hi)) throw new Error(`lights[${i}].${k} must be a number ${lo}..${hi}`);
      out[k] = v;
    }
    for (const k of ["wled_host", "wled_secure_host"] as const) {
      const v = l[k];
      if (v === undefined) continue;
      if (typeof v !== "string" || !/^[a-z0-9.\-:\[\]]+$/i.test(v)) throw new Error(`lights[${i}].${k} must be a host name or IP`);
      out[k] = v;
    }
    const tap = resolveTapAction(l.tap_action, `lights[${i}].tap_action`);
    if (tap) out.tap_action = tap;
    const power = resolvePower(l.power, `lights[${i}]`);
    if (power) out.power = power;
    if (l.fixture !== undefined) {
      if (typeof l.fixture !== "string" || !l.fixture) throw new Error(`lights[${i}].fixture must be the name of an element (its look)`);
      out.fixture = l.fixture;
      const def = roomElement(room, l.fixture, `lights[${i}].fixture`);
      if (def) out.fixtureParts = resolveParts(def.parts, fixtureFrame(out.position, room.size.height), def.color, `lights[${i}].fixture (${l.fixture})`);
    }
    return out;
  });
  const h = config.height ?? DEFAULT_HEIGHT;
  const height = typeof h === "number" ? `${h}px` : /^\d+$/.test(h) ? `${h}px` : h;
  const g = config.brightness_gamma;
  if (g !== undefined && (typeof g !== "number" || !(g >= 0.5 && g <= 4))) throw new Error("`brightness_gamma` must be a number 0.5..4");
  const ps = config.power_saving;
  if (ps !== undefined && typeof ps !== "boolean") throw new Error("`power_saving` must be true or false");
  const presence = resolvePresence(config.presence);
  const readings = resolveReadings(config.readings);
  presence.forEach((p, i) => {
    if (!insideRoom(p.position, room, 0.2)) throw new Error(`presence[${i}] is outside the room`);
  });
  readings.forEach((r, i) => {
    if (r.position && !insideRoom(r.position, room, 0.2)) throw new Error(`readings[${i}] (${r.name}) is outside the room`);
  });
  const tv = resolveTv(config.tv);
  const tvl = config.tv_lights;
  if (tvl !== undefined && (!Array.isArray(tvl) || !tvl.every((l) => typeof l === "string" && l.startsWith("light.")))) {
    throw new Error("`tv_lights` must be a list of light entities (light.*)");
  }
  const live = resolveLive(config.live);
  const res: ResolvedConfig = { lights, height, presence, ambience: resolveAmbience(config.ambience), powerSaving: ps ?? false, dayNight: resolveDayNight(config.day_night), tv: room.tv ? tv : null, readings, room, actions: resolveActions(config.actions), tvLights: [...(tvl ?? [])], camera: resolveCamera(config.camera), liveScenes: resolveLiveScenes(config.live_scenes, liveEvents(live).map((e) => e.id), config.live === undefined), live, menu: resolveMenu(config.menu), quickActions: resolveQuickActions(config.quick_actions), tapAction: resolveTapAction(config.tap_action) ?? "panel", weather: resolveWeather(config.weather), sun: resolveSun(config.sun), devices: resolveDevices(config, room), fun: resolveFun(config.fun), residents: resolveResidents(config.residents, live), roulette: resolveRoulette(config.roulette), seasonal: resolveSeasonal(config.seasonal), xmas: resolveXmas(config.xmas), style: resolveStyle(config.style), timerScript: resolveTimerScript(config.timer_script), panelPosition: resolvePanelPosition(config.panel_position), viewMode: resolveViewMode(config.view_mode), alerts: resolveAlerts(config.alerts), rainSensor: resolveRainSensor(config.rain_sensor) };
  // `view:` on an action names one of the room's views
  const viewIds = new Set(room.views.map((v) => v.id));
  const checkView = (list: { view?: string }[], where: string) =>
    list.forEach((a, i) => {
      if (a.view !== undefined && !viewIds.has(a.view)) throw new Error(`${where}[${i}].view "${a.view}" is not one of the room's views (${[...viewIds].join(", ") || "none"})`);
    });
  checkView(res.actions as { view?: string }[], "actions");
  checkView(res.quickActions?.items ?? [], "quick_actions.items");
  if (resolveExperimentalStyle(config.experimental_style)) res.experimentalStyle = "pixel";
  if (g !== undefined) res.brightnessGamma = g;
  if (config.title) res.title = config.title;
  if (config.area !== undefined) {
    if (typeof config.area !== "string" || !config.area.trim()) throw new Error("`area` must be the id of a Home Assistant area");
    // explicit `actions` (even []) win: the area does not change the menu then
    if (config.actions === undefined) res.area = config.area;
  }
  return res;
}
