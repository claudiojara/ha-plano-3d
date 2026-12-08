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
 *         - name: Siguiente canción          # only here: skip to the next track
 *           icon: mdi:skip-next
 *           service: media_player.media_next_track
 *           target: { entity_id: [media_player.grupo, media_player.parlante] }   # the first one playing
 *
 * A bare list (no title) works too. A script button is lit while the script runs or its `active` entity is
 * on/playing; a tap on a lit script stops it (its `stop_with`, else script.turn_off). Scenes just run.
 * `show_when: <entity>` (or a list) shows an item only while one of those entities is on or playing; a track
 * skip is shown only while one of its players plays, and offers the song playing (nowPlaying).
 */
import { resolveActions, type ActionConfig, type ServiceAction } from "./actions";
import type { HassEntity } from "./types";

/** The only service quick buttons add to the Escenas ones: skip to the next track. */
export const NEXT_TRACK = "media_player.media_next_track";

export interface QuickAction extends Omit<ServiceAction, "service"> {
  service: ServiceAction["service"] | typeof NEXT_TRACK;
  /** media_next_track: the players to skip on, in order (the first one playing wins); target is the first */
  targets?: string[];
  /** shown only while one of these entities is on or playing */
  showWhen?: string[];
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
const ENTITY_ID = /^[a-z_]+\.[a-z0-9_]+$/;
const asList = (v: unknown): unknown[] => (Array.isArray(v) ? v : [v]);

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
  // track skips are validated here; the Escenas validation sees a stand-in scene (keeps the item indexes)
  const isSkip = (a: unknown) => isMapping(a) && a.service === NEXT_TRACK;
  const base = (() => {
    try {
      return resolveActions(
        list.map((a) => {
          if (!isMapping(a)) return a;
          const { active: _a, stop_name: _s, show_when: _w, ...rest } = a;
          return isSkip(a) ? { ...rest, service: "scene.turn_on", target: { entity_id: "scene.skip" } } : rest;
        }) as ActionConfig[],
      );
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
    if (isSkip(src)) {
      const ids = asList((src.target as { entity_id?: unknown } | undefined)?.entity_id);
      if (!ids.length || !ids.every((id) => typeof id === "string" && id.startsWith("media_player.") && ENTITY_ID.test(id))) {
        throw new Error(`${where}.target.entity_id must be a media_player.* entity or a list of them`);
      }
      out.service = NEXT_TRACK;
      out.targets = ids as string[];
      out.target = { entity_id: out.targets[0] };
    }
    if (src.show_when !== undefined) {
      const ids = asList(src.show_when);
      if (!ids.length || !ids.every((id) => typeof id === "string" && ENTITY_ID.test(id))) throw new Error(`${where}.show_when must be an entity id (or a list of them)`);
      out.showWhen = ids as string[];
    }
    if (src.active !== undefined) {
      if (typeof src.active !== "string" || !ENTITY_ID.test(src.active)) throw new Error(`${where}.active must be an entity id (e.g. media_player.sala)`);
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

/** Narrowest cell of the phone row (a 44 px tap target plus room for a short label). */
export const QUICK_MIN_CELL = 64;

/**
 * The phone row: every button in one row of equal cells (icon over its label) when each gets at least
 * QUICK_MIN_CELL px of the stage width (8 px margins, the pill's 2 px padding); else the row scrolls sideways.
 * True before the stage is measured (width 0).
 */
export function quickFits(count: number, width: number): boolean {
  if (width <= 0 || count <= 0) return true;
  return (width - 16 - 4) / count >= QUICK_MIN_CELL;
}

/** The Escenas kind of button (scene, script, button.press): everything but a track skip. */
export function isServiceQuick(q: QuickAction): q is QuickAction & ServiceAction {
  return q.service !== NEXT_TRACK;
}

const isOn = (states: Record<string, HassEntity>, id: string) => ACTIVE_STATES.includes(states[id]?.state ?? "");

/** Shown now: no `show_when` (and not a track skip), or one of its entities (a skip's players) is on or playing. */
export function quickVisible(q: QuickAction, states: Record<string, HassEntity>): boolean {
  const when = q.showWhen ?? (q.service === NEXT_TRACK ? q.targets : undefined);
  return !when || when.some((id) => isOn(states, id));
}

/** The entity a tap acts on: a track skip's first player that is playing (else its first); else its target. */
export function quickTarget(q: QuickAction, states: Record<string, HassEntity>): string {
  if (q.service !== NEXT_TRACK || !q.targets) return q.target.entity_id;
  return q.targets.find((id) => states[id]?.state === "playing") ?? q.targets[0];
}

export interface NowPlaying {
  title: string;
  artist?: string;
}

/** The song a track skip would skip (its player's media_title / media_artist), only while it plays. */
export function nowPlaying(q: QuickAction, states: Record<string, HassEntity>): NowPlaying | null {
  if (q.service !== NEXT_TRACK) return null;
  const st = states[quickTarget(q, states)];
  if (st?.state !== "playing") return null;
  const title = st.attributes?.media_title;
  if (typeof title !== "string" || !title.trim()) return null;
  const artist = st.attributes?.media_artist;
  return typeof artist === "string" && artist.trim() ? { title, artist } : { title };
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
