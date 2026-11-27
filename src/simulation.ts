/**
 * Simulation mode: every service call is applied to a local overlay of entity states instead of
 * Home Assistant. `routeCall` is the single gate all card actions go through; the Simulator holds
 * the overlay (same shape as hass.states). Only what is generic is simulated: light, helper and media
 * calls, and the scenes/mode scripts the card reproduces from their HA config. Other scripts are not.
 */
import { hsToRgb, kelvinToRgb, rgbToHs, xyToRgb } from "./color";
import { applyMediaCall } from "./tv-media";
import { applyDeviceCall, DEVICE_DOMAINS } from "./devices";
import type { Hass, HassEntity, Rgb } from "./types";

export type Overlay = Record<string, HassEntity>;

/** A service call, as the card sends it (and the simulator applies it). */
export interface SimCall {
  domain: string;
  service: string;
  data: Record<string, any>;
}

/** Random source in [0, 1) (injectable for tests). */
export type Rng = () => number;

/** Domains the card can change. */
const SEED_DOMAINS = ["light", "script", "input_number", "input_select", "select", "number", "media_player", ...DEVICE_DOMAINS];
const LIGHT_ATTRS = ["brightness", "rgb_color", "hs_color", "xy_color", "color_temp_kelvin", "color_mode"];
const COLOR_MODES = ["hs", "xy", "rgb", "rgbw", "rgbww"];

const stamp = (e: HassEntity, state: string, attributes: Record<string, any>): HassEntity => {
  const now = new Date().toISOString();
  return { ...e, state, attributes, last_updated: now, last_changed: state !== e.state ? now : e.last_changed };
};

function setColor(a: Record<string, any>, rgb: Rgb, hs?: [number, number]) {
  const modes: string[] = Array.isArray(a.supported_color_modes) ? a.supported_color_modes : [];
  a.color_mode = modes.find((m) => COLOR_MODES.includes(m)) ?? "hs";
  a.color_temp_kelvin = null;
  a.xy_color = null;
  a.rgb_color = rgb;
  a.hs_color = hs ?? rgbToHs(rgb).map((v) => Math.round(v * 10) / 10);
}

/** light.turn_on / turn_off applied to one light, as Home Assistant would report it afterwards. */
export function applyLightCall(e: HassEntity, service: string, data: Record<string, any>): HassEntity {
  if (e.state === "unavailable" || e.state === "unknown") return e;
  const a: Record<string, any> = { ...e.attributes };
  let state = service === "turn_off" ? "off" : service === "turn_on" ? "on" : e.state;
  if (state === "on") {
    if (typeof a.brightness !== "number") a.brightness = 255;
    if (typeof data.brightness === "number") a.brightness = Math.round(data.brightness);
    if (typeof data.brightness_pct === "number") a.brightness = Math.round((data.brightness_pct / 100) * 255);
    if (a.brightness <= 0) state = "off";
    if (Array.isArray(data.hs_color)) setColor(a, hsToRgb(data.hs_color[0], data.hs_color[1]), [data.hs_color[0], data.hs_color[1]]);
    if (Array.isArray(data.rgb_color)) setColor(a, [data.rgb_color[0], data.rgb_color[1], data.rgb_color[2]]);
    if (Array.isArray(data.xy_color)) {
      setColor(a, xyToRgb(data.xy_color[0], data.xy_color[1]));
      a.xy_color = [data.xy_color[0], data.xy_color[1]];
    }
    if (typeof data.color_temp_kelvin === "number") {
      a.color_mode = "color_temp";
      a.color_temp_kelvin = data.color_temp_kelvin;
      a.rgb_color = kelvinToRgb(data.color_temp_kelvin);
      a.hs_color = rgbToHs(a.rgb_color);
      a.xy_color = null;
    }
    if (typeof data.effect === "string") a.effect = data.effect;
    if (!Array.isArray(a.rgb_color)) setColor(a, kelvinToRgb(2700));
  }
  if (state === "off") for (const k of LIGHT_ATTRS) a[k] = null;
  return stamp(e, state, a);
}

/** Overlay seeded from the real states: lights, scripts, helpers, selects/numbers, media players and devices. */
export function seedOverlay(states: Record<string, HassEntity>): Overlay {
  const o: Overlay = {};
  for (const [id, e] of Object.entries(states)) if (SEED_DOMAINS.includes(id.split(".")[0])) o[id] = e;
  return o;
}

export const mergeStates = (real: Record<string, HassEntity>, overlay: Overlay): Record<string, HassEntity> => ({ ...real, ...overlay });

/** The one gate for service calls: Home Assistant normally, the simulator while simulating. */
export function routeCall(sim: { call(c: SimCall): void } | undefined, hass: Hass | undefined, c: SimCall): Promise<unknown> {
  if (sim) {
    sim.call(c);
    return Promise.resolve();
  }
  return hass ? hass.callService(c.domain, c.service, c.data) : Promise.resolve();
}

const ids = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : typeof v === "string" ? [v] : []);

/**
 * Generic simulation: light, helper, setting and media calls are applied to the overlay. Scripts are
 * not run (their steps live only in Home Assistant); `script.turn_off` just marks the script off.
 * Scenes and `mode: true` scripts are reproduced by the card from their HA config (see simulateMode).
 */
export class Simulator {
  /** Called once per batch of changes (a call). */
  onChange?: () => void;
  private overlay: Overlay;

  constructor(seed: Overlay) {
    this.overlay = { ...seed };
  }

  get states(): Overlay {
    return this.overlay;
  }

  call(c: SimCall) {
    if (this.apply(c)) this.emit();
  }

  /** Simulation off, card removed: no more notifications. The overlay is kept as is. */
  dispose() {
    this.onChange = undefined;
  }

  private emit() {
    this.onChange?.();
  }

  /** Returns true if the overlay changed. */
  private apply(c: SimCall): boolean {
    const targets = ids(c.data.entity_id);
    if (c.domain === "light") {
      let changed = false;
      for (const id of targets) {
        const e = this.overlay[id];
        if (!e) continue;
        const next = applyLightCall(e, c.service, c.data);
        if (next !== e) {
          this.overlay[id] = next;
          changed = true;
        }
      }
      return changed;
    }
    if (c.domain === "media_player" || DEVICE_DOMAINS.includes(c.domain)) {
      let changed = false;
      for (const id of targets) {
        const e = this.overlay[id];
        if (!e) continue;
        const next = c.domain === "media_player" ? applyMediaCall(e, c.service, c.data) : applyDeviceCall(e, c.domain, c.service, c.data);
        if (next !== e) {
          this.overlay[id] = next;
          changed = true;
        }
      }
      return changed;
    }
    if (c.service === "set_value" || c.service === "select_option") {
      const v = c.service === "set_value" ? c.data.value : c.data.option;
      let changed = false;
      for (const id of targets) {
        const e = this.overlay[id];
        if (!e || v === undefined) continue;
        this.overlay[id] = stamp(e, String(v), e.attributes);
        changed = true;
      }
      return changed;
    }
    if (c.domain === "script" && c.service === "turn_off") {
      let changed = false;
      for (const id of targets) {
        const e = this.overlay[id];
        if (!e || e.state === "off") continue;
        this.overlay[id] = stamp(e, "off", e.attributes);
        changed = true;
      }
      return changed;
    }
    return false; // script.turn_on, scenes and anything else: nothing generic to reproduce
  }
}
