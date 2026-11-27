/**
 * Small visual feedback on lamps: a brief pulse when a light changes from outside the card (another app, a
 * wall switch, an automation), never for what the card itself just did. Pure decision; the scene draws it.
 */
import type { DisplayColor } from "./color";

/** after the card sends anything to HA, light changes for this long are taken as its own (scenes land late) */
export const OWN_WINDOW_MS = 3000;
/** at most one pulse per lamp in this time (a light that changes in bursts does not flash) */
export const PULSE_GAP_MS = 1500;

export interface PulseInput {
  /** what the scene showed before and the new state (displayColor) */
  before: DisplayColor | undefined;
  after: DisplayColor;
  /** unavailable before or after: a connection change, not a light change */
  available: boolean;
  wasAvailable: boolean;
  /** time of the card's last call to HA (or to its simulator), and of the last user action in the card */
  lastOwn: number;
  now: number;
  /** the card simulates (every change comes from it) */
  simulating: boolean;
  /** a script from the card's menu is running (a light show changes lights many times a second) */
  scriptsRunning: boolean;
  /** an addressable strip (WLED…): its LEDs are redrawn by its own effect loop */
  addressable: boolean;
  /** when this lamp last pulsed */
  lastPulse?: number;
}

/** True when the displayed light visibly changed: on/off, brightness by ≥ 2 %, or color by more than a few steps. */
export function visiblyChanged(a: DisplayColor, b: DisplayColor): boolean {
  if (a.lit !== b.lit) return true;
  if (!a.lit) return false;
  if (Math.abs(a.level - b.level) >= 0.02) return true;
  return a.rgb.some((v, i) => Math.abs(v - b.rgb[i]!) > 6);
}

/** Whether a lamp's new state deserves the «changed from outside» pulse. */
export function shouldPulse(i: PulseInput): boolean {
  if (!i.before) return false; // first sight (load, new config)
  if (i.simulating || i.scriptsRunning || i.addressable) return false;
  if (!i.available || !i.wasAvailable) return false;
  if (i.now - i.lastOwn < OWN_WINDOW_MS) return false;
  if (i.lastPulse !== undefined && i.now - i.lastPulse < PULSE_GAP_MS) return false;
  return visiblyChanged(i.before, i.after);
}

/** Pulse ring 0..1 → scale (m) and opacity: grows fast, fades out. */
export function pulseFrame(k: number): { scale: number; opacity: number } {
  const t = Math.max(0, Math.min(1, k));
  const e = 1 - Math.pow(1 - t, 3);
  return { scale: 0.25 + 1.1 * e, opacity: 0.9 * Math.pow(1 - t, 1.5) };
}

/** Tap bounce 0..1 → scale of the lamp's shade: up ~7 % and back, with a small overshoot. */
export function bounceScale(k: number): number {
  const t = Math.max(0, Math.min(1, k));
  return 1 + 0.07 * Math.sin(t * Math.PI) * (1 - 0.35 * t) - 0.015 * Math.sin(t * Math.PI * 2) * t;
}

export const PULSE_MS = 900;
export const BOUNCE_MS = 320;

/**
 * Per-axis scale of an outline hull around a part of `size` (m, its bounding box), so the outline is `t`
 * metres thick on every side however thin the part is (a pole, a flat beam).
 */
export function hullScale(size: [number, number, number], t: number): [number, number, number] {
  return size.map((s) => 1 + (2 * t) / Math.max(s, 0.004)) as [number, number, number];
}
