/**
 * Programs that must not overlap, by one rule for every action: before the card starts a service action
 * (a scene, a `mode: true` script or any other script), every *other* script action of this card that is
 * running is stopped first: by running its `stop_with` script when it has one (e.g. one that also restores
 * the lights), else with script.turn_off. The card then waits until they are off and the `stop_with`
 * scripts have finished. Exceptions: starting a script that is some action's `stop_with` stops nothing,
 * and an action never stops itself. A running `stop_with` script is never turned off (it may be restoring
 * the lights): it is waited for instead.
 * The users' own scripts are never modified: only turned on/off through their normal services.
 */
import type { Action, ServiceAction } from "./actions";
import type { SimCall } from "./simulation";
import type { HassEntity } from "./types";

export interface Prep {
  /** what is being stopped, for messages */
  label: string;
  calls: SimCall[];
  /** true once it is safe to start the requested action */
  settled: (states: Record<string, HassEntity>) => boolean;
}

const isOn = (id: string, states: Record<string, HassEntity>) => states[id]?.state === "on";

/** The card's script actions. */
const scriptActions = (actions: readonly Action[]): ServiceAction[] =>
  actions.filter((a): a is ServiceAction => a.kind === "service" && a.service === "script.turn_on");

/** Every script some action names as its `stop_with`. */
export function stopTargets(actions: readonly Action[]): Set<string> {
  return new Set(scriptActions(actions).flatMap((a) => (a.stopWith ? [a.stopWith] : [])));
}

/** The script actions running now, not counting `stop_with` scripts (one per entity, in config order). */
export function runningScripts(actions: readonly Action[], states: Record<string, HassEntity>): ServiceAction[] {
  const stops = stopTargets(actions);
  const seen = new Set<string>();
  return scriptActions(actions).filter((a) => {
    const id = a.target.entity_id;
    if (stops.has(id) || seen.has(id) || !isOn(id, states)) return false;
    seen.add(id);
    return true;
  });
}

/** Calls to make (and the condition to wait for) before starting `target`; null if nothing has to stop. */
export function prepareFor(target: string, actions: readonly Action[], states: Record<string, HassEntity>, lang: "es" | "en" = "es"): Prep | null {
  const stops = stopTargets(actions);
  if (stops.has(target)) return null;
  const running = runningScripts(actions, states).filter((a) => a.target.entity_id !== target);
  const via = [...new Set(running.flatMap((a) => (a.stopWith ? [a.stopWith] : [])))];
  const off = running.filter((a) => !a.stopWith).map((a) => a.target.entity_id);
  // a stop_with script already running (still restoring): wait for it instead of turning it off
  const restoring = [...stops].filter((id) => id !== target && isOn(id, states) && !via.includes(id));
  if (!running.length && !restoring.length) return null;
  const calls: SimCall[] = via.map((id) => ({ domain: "script", service: "turn_on", data: { entity_id: id } }));
  if (off.length) calls.push({ domain: "script", service: "turn_off", data: { entity_id: off } });
  const nameOf = (id: string) => scriptActions(actions).find((a) => a.target.entity_id === id)?.name ?? id;
  const waited = [...running.map((a) => a.target.entity_id), ...via, ...restoring];
  return {
    // «A», «B» y «C» / “A”, “B” and “C”
    label: new Intl.ListFormat(lang, { type: "conjunction" }).format([...running.map((a) => a.target.entity_id), ...restoring].map((id) => (lang === "es" ? `«${nameOf(id)}»` : `“${nameOf(id)}”`))),
    calls,
    settled: (st) => !waited.some((id) => isOn(id, st)),
  };
}

/**
 * Resolves once `check()` is true, re-checking on every state update `listen` reports; rejects with
 * "timeout" after `timeoutMs`. Always stops listening.
 */
export function waitForStates(check: () => boolean, listen: (fn: () => void) => () => void, timeoutMs: number): Promise<void> {
  if (check()) return Promise.resolve();
  return new Promise((resolve, reject) => {
    let stop = () => {};
    const timer = setTimeout(() => {
      stop();
      reject(new Error("timeout"));
    }, timeoutMs);
    stop = listen(() => {
      if (!check()) return;
      clearTimeout(timer);
      stop();
      resolve();
    });
  });
}

/** «Detener» on a running program: its `stop_with` script when it has one (e.g. it restores the lights), else script.turn_off. */
export function stopCall(a: ServiceAction): SimCall {
  return a.stopWith ? { domain: "script", service: "turn_on", data: { entity_id: a.stopWith } } : { domain: "script", service: "turn_off", data: { entity_id: a.target.entity_id } };
}
