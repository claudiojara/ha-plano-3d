/**
 * «Apagar en 15 / 30 / 60 min» for lights, the TV, switches and fans. The waiting is done by a Home Assistant
 * script (`timer_script: script.x`), not by the browser, so it keeps running when the dashboard is closed.
 *
 * The contract (README «Temporizador», docs/examples/timer-script.yaml):
 *   start:  script.turn_on { entity_id: <script>, variables: { entity_id: <entity>, minutes: 15 | 30 | 60 } }
 *   cancel: the same call with minutes: 0
 * Every run first fires the event `plano_3d_timer_cancel` with { entity_id }, which ends any earlier run waiting
 * for that entity (so a new time replaces the old one, and minutes 0 only cancels); then it waits for the minutes,
 * that event, or the entity turning off by itself, and turns the entity off only when the minutes ran out.
 * Cancelling is an ordinary service call like the card's others (firing an event directly may need an admin user).
 *
 * A script cannot say when each of its runs ends, so this browser remembers the timers it started (entity →
 * end time) to show «Se apaga a las 22:45» and «Cancelar». While simulating, the timer runs in the card instead.
 */
import { domainOf } from "./devices";
import type { SimCall } from "./simulation";
import type { HassEntity } from "./types";

export const TIMER_MINUTES = [15, 30, 60] as const;
export const TIMERS_KEY = "ha-plano-3d:temporizadores";
/** the event every run of the script fires first (and waits for), see docs/examples/timer-script.yaml */
export const TIMER_CANCEL_EVENT = "plano_3d_timer_cancel";

/** `timer_script:` from the YAML: a script entity, or nothing (omitted, empty or false: no timer offered). */
export function resolveTimerScript(v: unknown): string | null {
  if (v === undefined || v === null || v === false || v === "") return null;
  if (typeof v !== "string" || !/^script\.[a-z0-9_]+$/.test(v)) throw new Error("`timer_script` must be a script entity (script.x) that turns an entity off after some minutes; see the README");
  return v;
}

/** What the timer is offered for: lights, the TV and on/off things (not blinds, sensors or climate). */
export const timerFits = (entity: string) => ["light", "media_player", "switch", "fan", "input_boolean"].includes(domainOf(entity));

/** The script call that turns `entity` off in `minutes` (0: cancels its timer). */
export function timerCall(script: string, entity: string, minutes: number): SimCall {
  return { domain: "script", service: "turn_on", data: { entity_id: script, variables: { entity_id: entity, minutes: Math.max(0, Math.round(minutes)) } } };
}

/** The entity counts as on (a timer to turn it off makes sense, and one already set still applies). */
export function isOn(st: HassEntity | undefined): boolean {
  if (!st) return false;
  return domainOf(st.entity_id) === "media_player" ? !["off", "standby", "unavailable", "unknown"].includes(st.state) : st.state === "on";
}

export type Timers = Record<string, number>;

/**
 * The timers still running: not past their end, and for an entity that is still on (the script's run ended when it
 * went off, see above). Returns the same object when nothing was dropped.
 */
export function liveTimers(timers: Timers, states: Record<string, HassEntity>, now: number): Timers {
  const keep = Object.entries(timers).filter(([id, end]) => end > now && (!states[id] || isOn(states[id])));
  return keep.length === Object.keys(timers).length ? timers : Object.fromEntries(keep);
}

type Store = Pick<Storage, "getItem"> & Partial<Pick<Storage, "setItem">>;

/** The timers this browser started (unreadable or past ones left out). */
export function loadTimers(storage: Store | null | undefined, now: number): Timers {
  try {
    const v: unknown = JSON.parse(storage?.getItem(TIMERS_KEY) ?? "null");
    if (!v || typeof v !== "object" || Array.isArray(v)) return {};
    return Object.fromEntries(Object.entries(v).filter(([k, end]) => timerFits(k) && typeof end === "number" && end > now)) as Timers;
  } catch {
    return {};
  }
}

export function saveTimers(timers: Timers, storage: Store | null | undefined) {
  try {
    storage?.setItem?.(TIMERS_KEY, JSON.stringify(timers));
  } catch {
    /* private mode: ignore */
  }
}

/** The call that turns the entity off (the simulator's timer, when it runs out). */
export function offCall(entity: string): SimCall {
  return { domain: domainOf(entity), service: "turn_off", data: { entity_id: entity } };
}
