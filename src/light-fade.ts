/**
 * Smooth light changes in the scene. HA reports a light's target state as soon as a transition
 * starts, while the real bulb fades towards it, so the scene interpolates the displayed color and
 * brightness over the same time instead of snapping. A running script action can declare that time
 * (`fade:` in seconds, e.g. 8 for a slow color rotation, 0 for instant scares).
 * Colors are interpolated in linear RGB; brightness linearly.
 */
import type { Action } from "./actions";
import type { DisplayColor } from "./color";
import { runningScripts } from "./exclusive";
import type { HassEntity, Rgb } from "./types";

export const FADE_DEFAULT_MS = 300;

/**
 * Fade length for light changes seen now: the `fade` of a running script action that declares one, else
 * the default. With several, the first one in the config's order wins (they normally never overlap,
 * since starting one stops the others).
 */
export function fadeMsFor(actions: readonly Action[], states: Record<string, HassEntity>): number {
  const a = runningScripts(actions, states).find((x) => x.fade !== undefined);
  return a?.fade !== undefined ? a.fade * 1000 : FADE_DEFAULT_MS;
}

export interface Fade {
  /** what was shown when the fade started (returned as is at t = 0) */
  origin: DisplayColor;
  /** exact final state (returned as is when done) */
  target: DisplayColor;
  /** lit endpoints used for interpolation */
  from: DisplayColor;
  to: DisplayColor;
  start: number;
  ms: number;
}

const toLin = (c: number) => {
  const v = c / 255;
  return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
};
const toSrgb = (v: number) => Math.round(255 * Math.max(0, Math.min(1, v <= 0.0031308 ? v * 12.92 : 1.055 * Math.pow(v, 1 / 2.4) - 0.055)));

/** Starts a fade from what is shown now. An unlit end takes the other end's color at zero brightness. */
export function startFade(current: DisplayColor, target: DisplayColor, now: number, ms: number): Fade {
  const from: DisplayColor = current.lit ? current : { lit: true, rgb: target.rgb, level: 0 };
  const to: DisplayColor = target.lit ? target : { lit: true, rgb: from.rgb, level: 0 };
  // off -> off has nothing to fade
  return { origin: current, target, from, to, start: now, ms: current.lit || target.lit ? ms : 0 };
}

/** Color to show at `now`; exactly the target once done. */
export function sampleFade(f: Fade, now: number): { color: DisplayColor; done: boolean } {
  const t = f.ms > 0 ? (now - f.start) / f.ms : 1;
  if (t >= 1) return { color: f.target, done: true };
  if (t <= 0) return { color: f.origin, done: false };
  const rgb = [0, 1, 2].map((i) => toSrgb(toLin(f.from.rgb[i]) + (toLin(f.to.rgb[i]) - toLin(f.from.rgb[i])) * t)) as Rgb;
  return { color: { lit: true, rgb, level: f.from.level + (f.to.level - f.from.level) * t }, done: false };
}
