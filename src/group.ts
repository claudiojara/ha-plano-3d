/**
 * Several lamps at once («Seleccionar» in the Luces menu, or Shift/⌘ + click on a lamp): which controls the group
 * panel offers (each one acts on the lamps that have it), the values it starts from, and the per-lamp calls. Pure.
 */
import { controlsFor } from "./capabilities";
import { brightnessCall, colorCall, colorTempCall, toggleCall } from "./payload";
import type { HassEntity, ServiceCall } from "./types";

export interface GroupCaps {
  /** lamps in the group, and how many of them can be reached (online) */
  total: number;
  online: number;
  /** how many online lamps have each control */
  brightness: number;
  color: number;
  /** the colour temperature range for those that have it: their common range, or all of them when they share none */
  colorTemp: { min: number; max: number; count: number } | null;
}

/** What the group panel can offer for these lamps. */
export function groupCapabilities(states: Record<string, HassEntity>, entities: readonly string[]): GroupCaps {
  const cs = entities.map((e) => controlsFor(states[e])).filter((c) => c.available);
  const ct = cs.map((c) => c.colorTemp).filter((r): r is { min: number; max: number } => !!r);
  let colorTemp: GroupCaps["colorTemp"] = null;
  if (ct.length) {
    const lo = Math.max(...ct.map((r) => r.min));
    const hi = Math.min(...ct.map((r) => r.max));
    colorTemp = lo < hi ? { min: lo, max: hi, count: ct.length } : { min: Math.min(...ct.map((r) => r.min)), max: Math.max(...ct.map((r) => r.max)), count: ct.length };
  }
  return { total: entities.length, online: cs.length, brightness: cs.filter((c) => c.brightness).length, color: cs.filter((c) => c.color).length, colorTemp };
}

/** The group's brightness to show: the mean of the lit lamps that have one (0 with all off). */
export function groupBrightness(states: Record<string, HassEntity>, entities: readonly string[]): number {
  const lit = entities.map((e) => states[e]).filter((s) => s?.state === "on" && typeof s.attributes.brightness === "number");
  if (!lit.length) return 0;
  return Math.round(lit.reduce((sum, s) => sum + (s!.attributes.brightness as number) / 2.55, 0) / lit.length);
}

/** Adds the lamp to the selection, or takes it out (keeping the order they were picked in). */
export const toggleMember = (list: readonly string[], entity: string): string[] => (list.includes(entity) ? list.filter((e) => e !== entity) : [...list, entity]);

export type GroupChange = { on: boolean } | { brightness: number } | { hue: number; sat: number } | { kelvin: number };

/** One call per lamp that can take the change (offline lamps and those without the control are skipped). */
export function groupCalls(states: Record<string, HassEntity>, entities: readonly string[], change: GroupChange): ServiceCall[] {
  const out: ServiceCall[] = [];
  for (const e of entities) {
    const st = states[e];
    const c = controlsFor(st);
    if (!st || !c.available) continue;
    if ("on" in change) out.push(toggleCall(st, change.on));
    else if ("brightness" in change) {
      if (c.brightness) out.push(brightnessCall(e, change.brightness));
    } else if ("hue" in change) {
      if (c.color) out.push(colorCall(st, change.hue, change.sat));
    } else if (c.colorTemp) out.push(colorTempCall(st, change.kelvin));
  }
  return out;
}
