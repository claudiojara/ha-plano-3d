import { hsToRgb } from "./color";
import { controlsFor } from "./capabilities";
import type { HassEntity, ServiceCall } from "./types";

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

export function toggleCall(entity: HassEntity, on: boolean): ServiceCall {
  return { domain: "light", service: on ? "turn_on" : "turn_off", data: { entity_id: entity.entity_id } };
}

/** 0 % turns the light off; otherwise brightness_pct 1..100. */
export function brightnessCall(entityId: string, pct: number): ServiceCall {
  const v = Math.round(pct);
  if (v <= 0) return { domain: "light", service: "turn_off", data: { entity_id: entityId } };
  return { domain: "light", service: "turn_on", data: { entity_id: entityId, brightness_pct: clamp(v, 1, 100) } };
}

/**
 * Color from the picker (hue degrees, saturation 0..100). hs/xy lights get hs_color (HA converts to xy);
 * rgb/rgbw/rgbww-only lights get rgb_color.
 */
export function colorCall(entity: HassEntity, hue: number, sat: number): ServiceCall {
  const modes: string[] = entity.attributes?.supported_color_modes ?? [];
  if (!controlsFor(entity).color) throw new Error(`${entity.entity_id} does not support color`);
  const h = ((Math.round(hue) % 360) + 360) % 360;
  const s = clamp(Math.round(sat), 0, 100);
  if (modes.includes("hs") || modes.includes("xy")) {
    return { domain: "light", service: "turn_on", data: { entity_id: entity.entity_id, hs_color: [h, s] } };
  }
  return { domain: "light", service: "turn_on", data: { entity_id: entity.entity_id, rgb_color: hsToRgb(h, s) } };
}

export function colorTempCall(entity: HassEntity, kelvin: number): ServiceCall {
  const range = controlsFor(entity).colorTemp ?? { min: 2000, max: 6500 };
  const k = clamp(Math.round(kelvin), range.min, range.max);
  return { domain: "light", service: "turn_on", data: { entity_id: entity.entity_id, color_temp_kelvin: k } };
}

export function effectCall(entityId: string, effect: string): ServiceCall {
  return { domain: "light", service: "turn_on", data: { entity_id: entityId, effect } };
}
