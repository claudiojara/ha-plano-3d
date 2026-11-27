/**
 * «Abierta y está lloviendo»: a window or door with a contact sensor (or a motorised one) under `openings:` that is
 * open while it rains. Rain is the `weather:` entity's condition (rainy, pouring, lightning-rainy, snowy,
 * snowy-rainy, hail) or, when given, `rain_sensor:` (a binary sensor, on = raining), which wins: a real sensor on
 * the roof knows better than the forecast. The window glows amber in 3D (a short pulse every few seconds while it
 * lasts; still amber in Modo ahorro or with reduced motion), its marker shows a warning and its panel says so.
 * `alerts: false` turns it off. Pure.
 */
import { domainOf, type DeviceConfig, type OpeningRef } from "./devices";
import type { HassEntity } from "./types";

/** weather conditions that count as rain (snow and hail get in through an open window too) */
export const RAIN_CONDITIONS: readonly string[] = ["rainy", "pouring", "lightning-rainy", "snowy", "snowy-rainy", "hail"];

/** How often (ms) the amber pulse repeats while a window is open in the rain, and how long one pulse lasts. */
export const ALERT_EVERY_MS = 4000;
export const ALERT_PULSE_MS = 900;

/** `alerts:` from the YAML: omitted / true = on, false = off. Throws on anything else. */
export function resolveAlerts(v: unknown): boolean {
  if (v === undefined || v === null || v === true) return true;
  if (v === false) return false;
  throw new Error("`alerts` must be true or false (false: no «window open in the rain» warning)");
}

/** `rain_sensor:` from the YAML: a binary_sensor.* entity (on = raining), or omitted / false. */
export function resolveRainSensor(v: unknown): string | null {
  if (v === undefined || v === null || v === false) return null;
  if (typeof v !== "string" || !/^binary_sensor\.[a-z0-9_]+$/.test(v)) throw new Error("`rain_sensor` must be a binary sensor (binary_sensor.*) that is on while it rains");
  return v;
}

const known = (st: HassEntity | undefined) => !!st && st.state !== "unavailable" && st.state !== "unknown";

/**
 * Whether it rains now: the rain sensor when the card has one and it reports (on / off), else the weather's
 * condition. Unknown either way: not raining.
 */
export function isRaining(weather: HassEntity | undefined, rainSensor: HassEntity | undefined): boolean {
  if (known(rainSensor)) return rainSensor!.state === "on";
  return known(weather) && RAIN_CONDITIONS.includes(weather!.state);
}

/** Whether an opening's entity says it is open: a contact sensor on, a cover open / opening / not fully closed. */
export function openingOpen(d: DeviceConfig, st: HassEntity | undefined): boolean {
  if (!known(st)) return false;
  if (domainOf(d.entity) === "binary_sensor") return st!.state === "on";
  if (st!.state === "open" || st!.state === "opening") return true;
  const p = Number(st!.attributes.current_position);
  return st!.state !== "closed" && Number.isFinite(p) && p > 0;
}

export interface RainAlert {
  /** the opening's entity (its marker and panel) */
  entity: string;
  ref: OpeningRef;
}

/** The windows and doors open in the rain right now (none when alerts are off or it does not rain). */
export function rainAlerts(o: { enabled: boolean; devices: readonly DeviceConfig[]; states: Record<string, HassEntity>; weather: string | null; rainSensor: string | null }): RainAlert[] {
  if (!o.enabled) return [];
  if (!isRaining(o.weather ? o.states[o.weather] : undefined, o.rainSensor ? o.states[o.rainSensor] : undefined)) return [];
  return o.devices.filter((d) => d.kind === "opening" && d.opening && openingOpen(d, o.states[d.entity])).map((d) => ({ entity: d.entity, ref: d.opening! }));
}

/** How the 3D shows it: a short pulse every few seconds, or steady (Modo ahorro, reduced motion). */
export function alertMotion(o: { decorativeMotion: boolean; reducedMotion: boolean }): "pulse" | "steady" {
  return o.decorativeMotion && !o.reducedMotion ? "pulse" : "steady";
}

/** The glow (0..1) at `ms` into a pulse: up and back down once (ease in-out), the steady level outside it. */
export function pulseLevel(ms: number, steady = 0.55): number {
  if (!(ms >= 0) || ms >= ALERT_PULSE_MS) return steady;
  const k = ms / ALERT_PULSE_MS;
  return steady + (1 - steady) * Math.sin(Math.PI * k) ** 2;
}
