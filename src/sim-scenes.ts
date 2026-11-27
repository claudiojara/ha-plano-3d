/**
 * Simulating the "Modos" (HA scenes and the "Apagar salón" script): their stored config, read through
 * the HA config API (admin only), is turned into light calls for the simulation overlay. Nothing in HA
 * is modified.
 */
import type { SimCall } from "./simulation";

const COLOR_KEYS = ["rgb_color", "hs_color", "xy_color", "color_temp_kelvin"] as const;

/** `config/scene/config/<id>` -> light calls that reproduce each light's stored state. */
export function sceneCalls(config: unknown): SimCall[] {
  const entities = (config as { entities?: Record<string, Record<string, unknown>> } | null)?.entities;
  if (!entities || typeof entities !== "object") return [];
  const out: SimCall[] = [];
  for (const [id, s] of Object.entries(entities)) {
    if (!id.startsWith("light.") || !s || typeof s !== "object") continue;
    if (s.state === "off") {
      out.push({ domain: "light", service: "turn_off", data: { entity_id: id } });
      continue;
    }
    if (s.state !== "on") continue;
    const data: Record<string, unknown> = { entity_id: id };
    if (typeof s.brightness === "number") data.brightness = s.brightness;
    // one color: the one matching color_mode when given, else the first present
    const byMode = s.color_mode === "color_temp" ? "color_temp_kelvin" : undefined;
    const key = byMode && s[byMode] != null ? byMode : COLOR_KEYS.find((k) => s[k] != null);
    if (key) data[key] = s[key];
    else if (typeof s.color_temp === "number" && s.color_temp > 0) data.color_temp_kelvin = Math.round(1e6 / s.color_temp);
    if (typeof s.effect === "string" && s.effect !== "off" && s.effect !== "None") data.effect = s.effect;
    out.push({ domain: "light", service: "turn_on", data });
  }
  return out;
}

const ids = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : typeof v === "string" ? [v] : []);

/** Lights a script config turns off (`light.turn_off` actions anywhere in it). */
export function scriptLightsOff(config: unknown): string[] {
  const out = new Set<string>();
  const walk = (o: unknown) => {
    if (Array.isArray(o)) return o.forEach(walk);
    if (!o || typeof o !== "object") return;
    const step = o as Record<string, any>;
    if (step.action === "light.turn_off" || step.service === "light.turn_off") {
      for (const id of [...ids(step.target?.entity_id), ...ids(step.data?.entity_id), ...ids(step.entity_id)]) if (id.startsWith("light.")) out.add(id);
    }
    Object.values(step).forEach(walk);
  };
  walk(config);
  return [...out];
}
