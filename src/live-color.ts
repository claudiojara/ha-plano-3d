/**
 * `xmas.live_color`: a sensor with the colors the `xmas.halos` lights really show while the Christmas music plays.
 * LedFx drives those lights outside Home Assistant (WLED over DDP, Hue over Entertainment), so HA keeps the colors
 * of the last scene; a bridge reads LedFx and publishes them a few times a second as the sensor's `lights` attribute:
 * `{ "light.x": { rgb: [r, g, b], level: 0..1 } }`, state "on" while it plays, "off" when it stops. The card draws
 * those lights from it, fading between updates (LIVE_FADE_MS). Pure, so the tests and the card see the same thing.
 */
import type { DisplayColor } from "./color";
import type { Rgb } from "./types";

export interface LiveSample {
  /** the light's color at full brightness */
  rgb: Rgb;
  /** its brightness, 0..1 */
  level: number;
}

/** The fade between two updates of the sensor (it sends ~4.5 a second): each sample is reached as the next comes. */
export const LIVE_FADE_MS = 250;

const clampByte = (v: number) => Math.max(0, Math.min(255, Math.round(v)));

/** Light -> live sample, from the sensor's state; null while it is not "on" or brings no usable light. */
export function liveColors(st: { state: string; attributes: Record<string, unknown> } | undefined): Map<string, LiveSample> | null {
  if (!st || st.state !== "on") return null;
  const lights = st.attributes?.lights;
  if (!lights || typeof lights !== "object" || Array.isArray(lights)) return null;
  const out = new Map<string, LiveSample>();
  for (const [entity, v] of Object.entries(lights as Record<string, unknown>)) {
    if (!v || typeof v !== "object") continue;
    const { rgb, level } = v as { rgb?: unknown; level?: unknown };
    if (!Array.isArray(rgb) || rgb.length !== 3 || !rgb.every((c) => typeof c === "number" && Number.isFinite(c))) continue;
    if (typeof level !== "number" || !Number.isFinite(level)) continue;
    out.set(entity, { rgb: rgb.map(clampByte) as Rgb, level: Math.max(0, Math.min(1, level)) });
  }
  return out.size ? out : null;
}

/**
 * A light's live sample: under its own entity id, else (with `prefix`, for a house that sees the lights mirrored as
 * light.<prefix><object>) under the source house's light.<object>. An exact match wins. Null without one.
 */
export function liveSampleFor(samples: Map<string, LiveSample> | null, entity: string, prefix?: string): LiveSample | null {
  if (!samples) return null;
  const own = samples.get(entity);
  if (own) return own;
  if (!prefix) return null;
  const dot = entity.indexOf(".");
  const object = entity.slice(dot + 1);
  if (dot < 0 || !object.startsWith(prefix) || object.length === prefix.length) return null;
  return samples.get(`${entity.slice(0, dot)}.${object.slice(prefix.length)}`) ?? null;
}

/** How to draw a light from its live sample: lit with that color and level, or off on a dark beat. */
export function liveDisplay(s: LiveSample): DisplayColor {
  const lit = s.level > 0 && Math.max(...s.rgb) > 0;
  return { lit, rgb: s.rgb, level: lit ? s.level : 0 };
}
