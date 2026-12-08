/**
 * `quick_actions:` a row of buttons always visible over the room (no menu to open), for the few things used
 * most right now: a celebration's scenes and programs, a party mode, a goodnight scene.
 *
 *     quick_actions:
 *       title: Navidad              # optional label at the start of the row
 *       icon: mdi:pine-tree         # optional icon of that label
 *       items:                      # same keys as `actions` (scenes, scripts, button.press), plus:
 *         - name: Música navideña
 *           icon: mdi:music
 *           service: script.turn_on
 *           target: { entity_id: script.musica_navidena }
 *           stop_with: script.musica_navidena_detener
 *           active: media_player.sala_luces   # lit while this entity is on or playing
 *           stop_name: Detener música          # its text while lit (a tap stops it)
 *
 * A bare list (no title) works too. A script button is lit while the script runs or its `active` entity is
 * on/playing; a tap on a lit script stops it (its `stop_with`, else script.turn_off). Scenes just run.
 */
import { resolveActions, type ActionConfig, type ServiceAction } from "./actions";
import type { HassEntity } from "./types";

export interface QuickAction extends ServiceAction {
  /** an entity whose on/playing state lights the button (e.g. the speaker a music script plays on) */
  active?: string;
  /** the button's text while lit (a tap stops it); default «Detener «name»» */
  stopName?: string;
}

export interface QuickBar {
  title?: string;
  icon?: string;
  items: QuickAction[];
}

const BAR_KEYS = ["title", "icon", "items"];
const ACTIVE_STATES = ["on", "playing"];

const isMapping = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);

/** `quick_actions` from the card YAML: null when omitted, false or empty. Throws on invalid input. */
export function resolveQuickActions(cfg: unknown): QuickBar | null {
  if (cfg === undefined || cfg === null || cfg === false) return null;
  let raw: unknown;
  const bar: Omit<QuickBar, "items"> = {};
  if (Array.isArray(cfg)) raw = cfg;
  else if (isMapping(cfg)) {
    for (const k of Object.keys(cfg)) if (!BAR_KEYS.includes(k)) throw new Error(`quick_actions.${k} is unknown (use ${BAR_KEYS.join(", ")})`);
    for (const k of ["title", "icon"] as const) {
      const v = cfg[k];
      if (v === undefined) continue;
      if (typeof v !== "string" || !v.trim()) throw new Error(`quick_actions.${k} must be a text`);
      bar[k] = v;
    }
    raw = cfg.items ?? [];
    if (!Array.isArray(raw)) throw new Error("quick_actions.items must be a list");
  } else throw new Error("`quick_actions` must be a list of actions or { title, icon, items }");
  const list = raw as Record<string, unknown>[];
  if (!list.length) return null;
  const base = (() => {
    try {
      return resolveActions(list.map((a) => (isMapping(a) ? (({ active: _a, stop_name: _s, ...rest }) => rest)(a) : a)) as ActionConfig[]);
    } catch (e) {
      throw new Error(String((e as Error).message).replace(/^actions\[/, "quick_actions.items["));
    }
  })();
  const items = base.map((a, i): QuickAction => {
    const where = `quick_actions.items[${i}]`;
    const src = list[i];
    if (a.kind !== "service") throw new Error(`${where} must run a scene or script (view effects live in the Vista menu)`);
    if (a.panel) throw new Error(`${where}.panel is not offered here (open it from the Escenas menu)`);
    const out: QuickAction = { ...a };
    if (src.active !== undefined) {
      if (typeof src.active !== "string" || !/^[a-z_]+\.[a-z0-9_]+$/.test(src.active)) throw new Error(`${where}.active must be an entity id (e.g. media_player.sala)`);
      out.active = src.active;
    }
    if (src.stop_name !== undefined) {
      if (typeof src.stop_name !== "string" || !src.stop_name.trim()) throw new Error(`${where}.stop_name must be a text`);
      if (a.service !== "script.turn_on") throw new Error(`${where}.stop_name is only for script.turn_on`);
      out.stopName = src.stop_name;
    }
    return out;
  });
  return { ...bar, items };
}

/** Lit: its script runs, or its `active` entity is on or playing. */
export function quickActive(q: QuickAction, states: Record<string, HassEntity>): boolean {
  if (q.service === "script.turn_on" && states[q.target.entity_id]?.state === "on") return true;
  return !!q.active && ACTIVE_STATES.includes(states[q.active]?.state ?? "");
}

/** What a tap does now: stop a running script (or a lit one with a `stop_with`), else run it. */
export function quickTap(q: QuickAction, states: Record<string, HassEntity>): "run" | "stop" {
  if (q.service !== "script.turn_on") return "run";
  if (states[q.target.entity_id]?.state === "on") return "stop";
  return q.stopWith && quickActive(q, states) ? "stop" : "run";
}
