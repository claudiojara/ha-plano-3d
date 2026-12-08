/**
 * "Escenas" menu actions: the real HA scripts/scenes listed in `actions`, or (with `actions` omitted) the
 * scenes of the configured HA `area`, grouped in sections, plus view actions (focus the lit lights,
 * show/hide presence zones).
 */
import type { Hass, HassEntity } from "./types";
import { entityArea, hiddenEntry } from "./registry";

export type VisualEffect = "focus" | "zones";

export interface ServiceAction {
  kind: "service";
  name: string;
  icon?: string;
  section: string;
  service: "script.turn_on" | "scene.turn_on" | "button.press";
  target: { entity_id: string };
  /** opens a panel before running (player count for the starting-player roulette) */
  panel?: "starting_player";
  /** extra service data (e.g. a scene's transition in seconds) */
  data?: Record<string, unknown>;
  /** a script that sets a lighting mode like a scene does (simulated from its config, like a scene) */
  mode?: true;
  /** starting-player roulette: the player-count helper, the colors helper, the lights it paints */
  count?: string;
  colors?: string;
  lights?: string[];
  /** script.turn_on only: the script that stops this one cleanly (otherwise it is stopped with script.turn_off) */
  stopWith?: string;
  /** script.turn_on only: while this script runs, light changes in the scene fade over this many seconds */
  fade?: number;
  /** after running it, the camera flies to this room view (its id in the room's `views`) */
  view?: string;
}

export interface VisualAction {
  kind: "visual";
  name: string;
  icon?: string;
  section: string;
  effect: VisualEffect;
}

export type Action = ServiceAction | VisualAction;

export interface ActionConfig {
  name?: string;
  icon?: string;
  section?: string;
  service?: string;
  target?: { entity_id?: string };
  /** extra service data merged into the call (e.g. { transition: 3 }) */
  data?: Record<string, unknown>;
  /** script.turn_on only: the script sets a lighting mode like a scene does */
  mode?: boolean;
  effect?: VisualEffect;
  panel?: "starting_player";
  /** panel: starting_player only: the player-count helper, the colors helper and the lights it paints */
  count?: string;
  colors?: string;
  lights?: string[];
  /** script.turn_on only: the script that stops this one cleanly (e.g. one that also restores the lights) */
  stop_with?: string;
  /** script.turn_on only: seconds light changes fade over in the scene while this script runs (0..60) */
  fade?: number;
  /** after running it, the camera flies to this room view (an id of the room's `views`) */
  view?: string;
}

/** Built-in section titles (config data, shown translated): scenes, the light programs, actions without a section. */
export const MODES = "Modos";
export const PROGRAMS = "Programas";
export const DEFAULT_SECTION = "Acciones";

/** Sections shown first, in this order; the rest follow in config order. */
export const SECTION_ORDER = [MODES, "Vista"];

/** Built-in Vista toggle, offered whenever the card has presence sensors. */
export const ZONES_TOGGLE: VisualAction = { kind: "visual", name: "Zonas de presencia", icon: "mdi:map-marker-radius", section: "Vista", effect: "zones" };

/** The configured actions plus the built-in zones toggle (with presence sensors, unless the config lists one). */
export function withViewToggles(actions: Action[], hasPresence: boolean): Action[] {
  const listed = actions.some((a) => a.kind === "visual" && a.effect === "zones");
  return hasPresence && !listed ? [...actions, ZONES_TOGGLE] : actions;
}

const isMapping = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);

/**
 * Validates the `actions` list. Nothing is detected: omitted means no service actions at all.
 * `states` is not read (kept so callers can pass the current states).
 */
export function resolveActions(cfg: ActionConfig[] | undefined, _states?: Record<string, HassEntity>): Action[] {
  if (cfg === undefined) return [];
  if (!Array.isArray(cfg)) throw new Error("`actions` must be a list");
  return cfg.map((a, i): Action => {
    if (!a || typeof a.name !== "string" || !a.name.trim()) throw new Error(`actions[${i}] needs a name`);
    const icon = typeof a.icon === "string" ? { icon: a.icon } : {};
    if (a.effect !== undefined) {
      if (a.effect !== "focus" && a.effect !== "zones") throw new Error(`actions[${i}].effect must be focus or zones`);
      return { kind: "visual", name: a.name, ...icon, section: a.section ?? "Vista", effect: a.effect };
    }
    // button.press: e.g. a script mirrored from another Home Assistant (MQTT Mirror shares scripts as buttons)
    if (a.service !== "script.turn_on" && a.service !== "scene.turn_on" && a.service !== "button.press") {
      throw new Error(`actions[${i}].service must be script.turn_on, scene.turn_on or button.press`);
    }
    const id = a.target?.entity_id;
    const domain = a.service.split(".")[0];
    if (typeof id !== "string" || !id.startsWith(`${domain}.`)) throw new Error(`actions[${i}].target.entity_id must be a ${domain}.* entity`);
    if (a.panel !== undefined && a.panel !== "starting_player") throw new Error(`actions[${i}].panel must be starting_player`);
    if (a.data !== undefined && !isMapping(a.data)) throw new Error(`actions[${i}].data must be a mapping (e.g. { transition: 3 })`);
    if (a.mode !== undefined) {
      if (typeof a.mode !== "boolean") throw new Error(`actions[${i}].mode must be true or false`);
      if (a.mode && a.service !== "script.turn_on") throw new Error(`actions[${i}].mode is only for script.turn_on (scenes are modes already)`);
    }
    const roulette = rouletteKeys(a, i);
    if (a.stop_with !== undefined) {
      if (a.service !== "script.turn_on") throw new Error(`actions[${i}].stop_with is only for script.turn_on`);
      if (typeof a.stop_with !== "string" || !a.stop_with.startsWith("script.")) throw new Error(`actions[${i}].stop_with must be a script.* entity`);
      if (a.stop_with === id) throw new Error(`actions[${i}].stop_with must be another script`);
    }
    if (a.fade !== undefined) {
      if (a.service !== "script.turn_on") throw new Error(`actions[${i}].fade is only for script.turn_on`);
      if (typeof a.fade !== "number" || !Number.isFinite(a.fade) || a.fade < 0 || a.fade > 60) throw new Error(`actions[${i}].fade must be a number of seconds (0 to 60)`);
    }
    if (a.view !== undefined && (typeof a.view !== "string" || !a.view.trim())) throw new Error(`actions[${i}].view must be the id of one of the room's views`);
    return {
      kind: "service",
      name: a.name,
      ...icon,
      section: a.section ?? DEFAULT_SECTION,
      service: a.service,
      target: { entity_id: id },
      ...(a.panel ? { panel: a.panel } : {}),
      ...(a.data !== undefined ? { data: { ...a.data } } : {}),
      ...(a.mode ? { mode: true } : {}),
      ...roulette,
      ...(a.stop_with !== undefined ? { stopWith: a.stop_with } : {}),
      ...(a.fade !== undefined ? { fade: a.fade } : {}),
      ...(a.view !== undefined ? { view: a.view } : {}),
    };
  });
}

/** The roulette keys (count, colors, lights), only on a panel: starting_player action. */
function rouletteKeys(a: ActionConfig, i: number): Pick<ServiceAction, "count" | "colors" | "lights"> {
  const out: Pick<ServiceAction, "count" | "colors" | "lights"> = {};
  for (const [k, domain] of [["count", "input_number"], ["colors", "input_select"]] as const) {
    const v = a[k];
    if (v === undefined) continue;
    if (a.panel !== "starting_player") throw new Error(`actions[${i}].${k} is only for panel: starting_player`);
    if (typeof v !== "string" || !v.startsWith(`${domain}.`)) throw new Error(`actions[${i}].${k} must be a ${domain}.* entity`);
    out[k] = v;
  }
  if (a.lights !== undefined) {
    if (a.panel !== "starting_player") throw new Error(`actions[${i}].lights is only for panel: starting_player`);
    if (!Array.isArray(a.lights) || !a.lights.length || !a.lights.every((l) => typeof l === "string" && l.startsWith("light."))) {
      throw new Error(`actions[${i}].lights must be a list of light entities (light.*)`);
    }
    out.lights = [...a.lights];
  }
  return out;
}

/**
 * The scenes of a Home Assistant area as Modos actions (what the menu shows when `actions` is omitted and
 * `area` is set): a scene belongs to the area if its registry entry says so, or, with no area of its own,
 * if its device is in the area. Hidden or disabled entries are skipped. Sorted by name (in `locale`).
 */
export function areaActions(area: string, hass: Pick<Hass, "states" | "entities" | "devices">, locale = "es"): ServiceAction[] {
  const out: ServiceAction[] = [];
  for (const [id, st] of Object.entries(hass.states)) {
    if (!id.startsWith("scene.")) continue;
    if (hiddenEntry(hass.entities?.[id]) || entityArea(id, hass) !== area) continue;
    const name = typeof st.attributes?.friendly_name === "string" && st.attributes.friendly_name.trim() ? st.attributes.friendly_name : id;
    const icon = typeof st.attributes?.icon === "string" && st.attributes.icon ? st.attributes.icon : "mdi:palette";
    out.push({ kind: "service", name, icon, section: MODES, service: "scene.turn_on", target: { entity_id: id } });
  }
  return out.sort((a, b) => a.name.localeCompare(b.name, locale));
}

export interface ActionSection {
  title: string;
  items: Action[];
}

/** Modos and Vista first, then the other sections in config order. */
export function groupActions(actions: Action[]): ActionSection[] {
  const map = new Map<string, Action[]>();
  for (const a of actions) map.set(a.section, [...(map.get(a.section) ?? []), a]);
  const titles = [...SECTION_ORDER.filter((t) => map.has(t)), ...[...map.keys()].filter((t) => !SECTION_ORDER.includes(t))];
  return titles.map((title) => ({ title, items: map.get(title)! }));
}

/** Scripts report state "on" while they run; scenes are instantaneous. */
export function actionRunning(a: Action, states: Record<string, HassEntity>): boolean {
  return a.kind === "service" && a.service === "script.turn_on" && states[a.target.entity_id]?.state === "on";
}
