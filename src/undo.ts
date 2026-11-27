/**
 * «Deshacer»: a photo of some entities just before the person changes them (a scene or mode, an on/off, a slider
 * in a panel), and the calls that bring back what the photo shows. Like the roulette's snapshot of its lights
 * (roulette.ts, plus the effect list's «no effect» entry so an effect started since
 * can be stopped), generalised to the things the card controls: lights (on/off, brightness, colour, effect), blinds
 * and curtains (position, or open/closed), switches, helpers and fans (on/off, fan speed) and the TV's power.
 *
 * Only what still differs from the photo is restored, so an entity the action did not touch (or that already
 * went back) gets no call. Pure: the card sends the calls (to HA, its simulator or a virtual cover).
 */
import { coverCall, coverPosition, coverPositionCall, domainOf, fanSpeedCall, isVirtualEntity, switchCall, unavailable } from "./devices";
import { restoreCalls, snapshotLights, type LightSnapshot } from "./roulette";
import type { SimCall } from "./simulation";
import type { HassEntity } from "./types";

export type UndoSnap =
  | { kind: "light"; entity: string; light: LightSnapshot }
  | { kind: "cover"; entity: string; position: number; exact: boolean }
  | { kind: "switch"; entity: string; on: boolean; percentage?: number }
  | { kind: "media"; entity: string; on: boolean };

/** Effect names that mean «no effect» (WLED's «Solid», Hue's «None», …). */
const NEUTRAL_EFFECTS = ["solid", "none", "off"];
const isNeutral = (fx: unknown) => typeof fx !== "string" || !fx || NEUTRAL_EFFECTS.includes(fx.toLowerCase());

/** The effect list's «no effect» entry, if it has one («Solid» before «None» before «Off»). */
export function neutralEffect(effectList: unknown): string | undefined {
  if (!Array.isArray(effectList)) return undefined;
  for (const n of NEUTRAL_EFFECTS) {
    const hit = effectList.find((x) => typeof x === "string" && x.toLowerCase() === n);
    if (hit) return hit as string;
  }
  return undefined;
}

const SWITCH_DOMAINS = ["switch", "input_boolean", "fan"];
const MEDIA_OFF = ["off", "standby"];

/** Whether the card can put this entity back as it was (a domain undo knows). */
export function undoable(entity: string): boolean {
  if (isVirtualEntity(entity)) return true;
  return ["light", "cover", "media_player", ...SWITCH_DOMAINS].includes(domainOf(entity));
}

/** The photo of these entities (unknown, unavailable and unsupported ones are left out). */
export function snapshotFor(states: Record<string, HassEntity>, entities: readonly string[]): UndoSnap[] {
  const out: UndoSnap[] = [];
  for (const entity of new Set(entities)) {
    const st = states[entity];
    if (unavailable(st) || !undoable(entity)) continue;
    const domain = isVirtualEntity(entity) ? "cover" : domainOf(entity);
    if (domain === "light") {
      const [light] = snapshotLights(states, [entity]);
      if (!light) continue;
      // no effect running now: remember how this light says «no effect», so undo can stop one started since
      if (light.on && !light.effect) {
        const n = neutralEffect(st!.attributes.effect_list);
        if (n) light.neutralEffect = n;
      }
      out.push({ kind: "light", entity, light });
    } else if (domain === "cover") {
      const p = coverPosition(st);
      if (p !== null) out.push({ kind: "cover", entity, position: Math.round(p), exact: typeof st!.attributes.current_position === "number" });
    } else if (domain === "media_player") {
      out.push({ kind: "media", entity, on: !MEDIA_OFF.includes(st!.state) });
    } else {
      const s: UndoSnap = { kind: "switch", entity, on: st!.state === "on" };
      if (domain === "fan" && typeof st!.attributes.percentage === "number") s.percentage = st!.attributes.percentage;
      out.push(s);
    }
  }
  return out;
}

const close = (a: unknown, b: unknown, tol: number) => typeof a === "number" && typeof b === "number" && Math.abs(a - b) <= tol;

/** Whether the entity is still as the photo shows it (nothing to undo there). */
export function unchanged(snap: UndoSnap, st: HassEntity | undefined): boolean {
  if (unavailable(st)) return true; // gone or offline: nothing can be sent anyway
  if (snap.kind === "light") {
    const l = snap.light;
    if ((st!.state === "on") !== l.on) return false;
    if (!l.on) return true;
    const a = st!.attributes;
    if ((l.effect ?? "") !== (isNeutral(a.effect) ? "" : a.effect)) return false;
    if (l.brightness !== undefined && !close(a.brightness, l.brightness, 2)) return false;
    if (l.kelvin !== undefined) return close(a.color_temp_kelvin, l.kelvin, 50);
    if (l.rgb) return Array.isArray(a.rgb_color) && l.rgb.every((c, i) => close(a.rgb_color[i], c, 6));
    return true;
  }
  if (snap.kind === "cover") return coverPosition(st) !== null && Math.abs(coverPosition(st)! - snap.position) <= 1;
  if (snap.kind === "media") return !MEDIA_OFF.includes(st!.state) === snap.on;
  if ((st!.state === "on") !== snap.on) return false;
  return !snap.on || snap.percentage === undefined || close(st!.attributes.percentage, snap.percentage, 1);
}

export interface UndoOptions {
  /** how this browser turns the TV on (its IR script, or the simulator): null when it cannot */
  mediaOn?: (entity: string) => SimCall | null;
  /**
   * put every photographed entity back, changed or not: a change the person just made from a panel may not have
   * reached HA yet (a debounced slider, a slow device), so «unchanged» is no proof there
   */
  force?: boolean;
}

/** The calls that put back every photographed entity that is no longer as it was (all of them with `force`). */
export function undoCalls(snaps: readonly UndoSnap[], states: Record<string, HassEntity>, o: UndoOptions = {}): SimCall[] {
  const todo = o.force ? snaps.filter((s) => !unavailable(states[s.entity])) : snaps.filter((s) => !unchanged(s, states[s.entity]));
  const calls: SimCall[] = restoreCalls(todo.flatMap((s) => (s.kind === "light" ? [s.light] : [])));
  for (const s of todo) {
    if (s.kind === "cover") calls.push(s.exact ? coverPositionCall(s.entity, s.position) : coverCall(s.entity, s.position > 0 ? "open" : "close"));
    else if (s.kind === "switch") {
      calls.push(switchCall(s.entity, s.on));
      if (s.on && s.percentage !== undefined && s.percentage > 0) calls.push(fanSpeedCall(s.entity, s.percentage));
    } else if (s.kind === "media") {
      const c = s.on ? (o.mediaOn?.(s.entity) ?? null) : { domain: "media_player", service: "turn_off", data: { entity_id: s.entity } };
      if (c) calls.push(c);
    }
  }
  return calls;
}
