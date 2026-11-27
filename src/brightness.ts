/**
 * Brightness model: HA brightness (0..255) -> what the scene draws.
 *
 * physical = (brightness / 255) ^ gamma      linear light output of the lamp
 * perceived = physical ^ (1 / 2.2)           how bright it looks (display gamma)
 *
 * With gamma 2.2 (dimmable bulbs: Hue, WiZ and the like dim perceptually) the perceived level equals the
 * HA brightness fraction. Light intensity and emissive use the physical (linear) value because the
 * renderer works in linear light; glow sprites and floor patches are drawn as perceived values.
 */
import { luminance } from "./color";
import type { Rgb } from "./types";

export const DISPLAY_GAMMA = 2.2;
export const DEFAULT_GAMMA = 2.2;
/** WLED with "gamma correct brightness" (cfg light.gc.bri) uses gamma 2.8. */
export const WLED_GAMMA = 2.8;

export interface LightOutput {
  /** point light intensity (candela-like units) */
  intensity: number;
  /** emissive multiplier for the fixture shade (linear) */
  emissive: number;
  glowOpacity: number;
  /** glow sprite scale factor (multiplies the per-kind size) */
  glowScale: number;
  poolOpacity: number;
  /** 0..1 perceived level */
  perceived: number;
}

const OFF: LightOutput = { intensity: 0, emissive: 0, glowOpacity: 0, glowScale: 0, poolOpacity: 0, perceived: 0 };

export function outputFromPerceived(perceived: number, max: number): LightOutput {
  const p = Math.max(0, Math.min(1, perceived));
  if (p <= 0) return { ...OFF };
  const physical = Math.pow(p, DISPLAY_GAMMA);
  return {
    intensity: max * physical,
    emissive: 0.15 + 2.2 * physical,
    glowOpacity: 0.95 * p,
    glowScale: 0.45 + 0.55 * p,
    poolOpacity: 0.6 * p,
    perceived: p,
  };
}

export function lightOutput(o: { lit: boolean; brightness: number | undefined | null; max: number; gamma?: number }): LightOutput {
  if (!o.lit) return { ...OFF };
  const b = typeof o.brightness === "number" ? Math.max(0, Math.min(255, o.brightness)) / 255 : 1;
  if (b <= 0) return { ...OFF };
  const physical = Math.pow(b, o.gamma ?? DEFAULT_GAMMA);
  return outputFromPerceived(Math.pow(physical, 1 / DISPLAY_GAMMA), o.max);
}

/**
 * Light cast on the room scales with the color's luminance: saturated blue lights a room far less than
 * white at the same brightness. The fixture itself (emissive, perceived) keeps its brightness.
 */
export function byLuminance(o: LightOutput, rgb: Rgb): LightOutput {
  const k = 0.35 + 0.65 * Math.min(1, luminance(rgb));
  return { ...o, intensity: o.intensity * k, poolOpacity: o.poolOpacity * k };
}
