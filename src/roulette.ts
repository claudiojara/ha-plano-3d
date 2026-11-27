/**
 * The card's own starting-player roulette (`roulette:`), no script needed: the card itself paints the
 * chosen lights with each player's colour in turn (`light.turn_on`), slowing down, and leaves the winner's
 * colour. It only starts from the «Comenzar» button; while simulating the same calls go to the simulator
 * (nothing reaches Home Assistant). When it ends the panel offers to put the lights back as they were.
 *
 * Pure parts: the config, the spin (steps, timing, winner), the calls of a step, the snapshot of the
 * lights and the calls that restore it. RouletteRun plays a spin with injected timers and a call sink.
 */
import { COLOR_MODES } from "./capabilities";
import type { SimCall } from "./simulation";
import { colorRgb, type Player } from "./starting-player";
import type { HassEntity, Rgb } from "./types";

/** Where the camera goes at the end: the table, a saved view of the room, or nowhere. */
export type RouletteView = { kind: "table" } | { kind: "view"; id: string } | { kind: "none" };

export interface RouletteConfig {
  /** lights it paints (empty: the card's colour lights) */
  lights: string[];
  /** HA colour names (the players' colours, in order), or an input_select with them */
  colors: string[] | string;
  view: RouletteView;
}

/** The built-in player colours (HA colour names). */
export const DEFAULT_ROULETTE_COLORS = ["red", "blue", "green", "yellow", "purple", "orange", "pink", "cyan"];

/**
 * `roulette:` from the YAML: omitted = auto (offered when no `panel: starting_player` action exists),
 * false = never, true = defaults, or `{ lights?, colors?, view? }`. Returns null for false.
 */
export function resolveRoulette(v: unknown): { offered: "auto" | "always"; config: RouletteConfig } | null {
  const defaults: RouletteConfig = { lights: [], colors: DEFAULT_ROULETTE_COLORS, view: { kind: "table" } };
  if (v === undefined || v === null) return { offered: "auto", config: defaults };
  if (v === false) return null;
  if (v === true) return { offered: "always", config: defaults };
  if (typeof v !== "object" || Array.isArray(v)) throw new Error("`roulette` must be true, false or { lights, colors, view }");
  const r = v as Record<string, unknown>;
  for (const k of Object.keys(r)) if (!["lights", "colors", "view"].includes(k)) throw new Error(`roulette.${k} is unknown (use lights, colors, view)`);
  const out: RouletteConfig = { ...defaults };
  if (r.lights !== undefined) {
    if (!Array.isArray(r.lights) || !r.lights.length || !r.lights.every((l) => typeof l === "string" && l.startsWith("light."))) throw new Error("roulette.lights must be a list of light entities (light.*)");
    out.lights = [...(r.lights as string[])];
  }
  if (r.colors !== undefined) {
    if (typeof r.colors === "string") {
      if (!r.colors.startsWith("input_select.")) throw new Error("roulette.colors must be a list of colour names or an input_select.* entity");
      out.colors = r.colors;
    } else if (Array.isArray(r.colors) && r.colors.length >= 2 && r.colors.length <= 8 && r.colors.every((c) => typeof c === "string" && colorRgb(c))) {
      out.colors = (r.colors as string[]).map((c) => c.toLowerCase());
    } else throw new Error(`roulette.colors must be 2 to 8 colour names (${DEFAULT_ROULETTE_COLORS.join(", ")}, white, magenta, lime) or an input_select.* entity`);
  }
  if (r.view !== undefined) {
    if (r.view === false || r.view === "none") out.view = { kind: "none" };
    else if (r.view === "table") out.view = { kind: "table" };
    else if (typeof r.view === "string" && /^[a-z0-9_]+$/.test(r.view)) out.view = { kind: "view", id: r.view };
    else throw new Error("roulette.view must be table, false or the id of one of the room's views");
  }
  return { offered: "always", config: out };
}

/** A light the roulette can paint: known, available and able to show a colour. */
export function canPaint(e: HassEntity | undefined): boolean {
  if (!e || e.state === "unavailable" || e.state === "unknown") return false;
  const modes: unknown = e.attributes?.supported_color_modes;
  return Array.isArray(modes) && modes.some((m) => (COLOR_MODES as readonly string[]).includes(m));
}

// ---------- the spin ----------

export interface SpinStep {
  /** ms from the start */
  at: number;
  /** index of the player whose colour every light shows */
  player: number;
}

export interface Spin {
  steps: SpinStep[];
  winner: number;
  /** ms from the start to the last step */
  duration: number;
}

/** At least this many colour changes (a few full turns with few players). */
export const MIN_STEPS = 10;
/** Time between changes: fast at first, slowing down (real lights need ~350 ms to follow). */
export const FIRST_GAP = 380;
export const LAST_GAP = 1000;

/**
 * The spin for `n` players: the winner from `rng`, then the colours in turn ending on it (at least
 * MIN_STEPS changes, slowing from FIRST_GAP to LAST_GAP ms). `reduced` (reduced motion): only the result.
 */
export function spinPlan(n: number, rng: () => number, reduced = false): Spin {
  const winner = Math.min(n - 1, Math.floor(rng() * n));
  if (reduced || n < 2) return { steps: [{ at: 0, player: winner }], winner, duration: 0 };
  // S changes, the last on the winner: (start + S - 1) % n === winner with start = 0
  let s = MIN_STEPS;
  while ((s - 1) % n !== winner) s++;
  const steps: SpinStep[] = [];
  let at = 0;
  for (let k = 0; k < s; k++) {
    steps.push({ at, player: k % n });
    const e = k / Math.max(1, s - 2);
    at += Math.round(FIRST_GAP + (LAST_GAP - FIRST_GAP) * e * e);
  }
  return { steps, winner, duration: steps[steps.length - 1].at };
}

/** One change: every roulette light to that player's colour, at full brightness, at once (one call). */
export function stepCall(lights: readonly string[], rgb: Rgb): SimCall {
  return { domain: "light", service: "turn_on", data: { entity_id: [...lights], rgb_color: [...rgb], brightness: 255, transition: 0 } };
}

// ---------- before and after ----------

export interface LightSnapshot {
  entity: string;
  on: boolean;
  brightness?: number;
  rgb?: Rgb;
  kelvin?: number;
  effect?: string;
  /**
   * the effect list's «no effect» entry («Solid», «None»…), when the light had none running: putting it back
   * also stops an effect started since (only undo photographs it; the roulette never changes effects)
   */
  neutralEffect?: string;
}

/** How the lights are now (what «Restaurar luces» puts back). Unknown lights are skipped. */
export function snapshotLights(states: Record<string, HassEntity>, lights: readonly string[]): LightSnapshot[] {
  const out: LightSnapshot[] = [];
  for (const entity of lights) {
    const e = states[entity];
    if (!e || (e.state !== "on" && e.state !== "off")) continue;
    if (e.state === "off") {
      out.push({ entity, on: false });
      continue;
    }
    const a = e.attributes ?? {};
    const s: LightSnapshot = { entity, on: true };
    if (typeof a.brightness === "number") s.brightness = a.brightness;
    if (a.color_mode === "color_temp" && typeof a.color_temp_kelvin === "number") s.kelvin = a.color_temp_kelvin;
    else if (Array.isArray(a.rgb_color) && a.rgb_color.length === 3) s.rgb = [a.rgb_color[0], a.rgb_color[1], a.rgb_color[2]];
    if (typeof a.effect === "string" && a.effect && !["none", "off", "solid"].includes(a.effect.toLowerCase())) s.effect = a.effect;
    out.push(s);
  }
  return out;
}

/** Calls that put the lights back: off ones turned off, on ones with their brightness and colour (or white). */
export function restoreCalls(snaps: readonly LightSnapshot[]): SimCall[] {
  const off = snaps.filter((s) => !s.on).map((s) => s.entity);
  const calls: SimCall[] = off.length ? [{ domain: "light", service: "turn_off", data: { entity_id: off } }] : [];
  for (const s of snaps) {
    if (!s.on) continue;
    const data: Record<string, unknown> = { entity_id: s.entity };
    if (s.brightness !== undefined) data.brightness = s.brightness;
    if (s.kelvin !== undefined) data.color_temp_kelvin = s.kelvin;
    else if (s.rgb) data.rgb_color = [...s.rgb];
    if (s.effect) data.effect = s.effect;
    else if (s.neutralEffect) data.effect = s.neutralEffect;
    calls.push({ domain: "light", service: "turn_on", data });
  }
  return calls;
}

// ---------- playing it ----------

export interface Timers {
  set(fn: () => void, ms: number): unknown;
  clear(handle: unknown): void;
}

export const realTimers: Timers = { set: (fn, ms) => setTimeout(fn, ms), clear: (h) => clearTimeout(h as ReturnType<typeof setTimeout>) };

/**
 * Plays a spin: one call per step through `send` (Home Assistant or the simulator, fixed when it starts),
 * then `onDone(winner)`. abort() stops it (no more calls). A failed call aborts with `onError`.
 */
export class RouletteRun {
  private handles: unknown[] = [];
  private stopped = false;
  done = false;

  constructor(
    private spin: Spin,
    private lights: readonly string[],
    private players: readonly Player[],
    private send: (c: SimCall) => Promise<unknown>,
    private timers: Timers = realTimers,
    private events: { onStep?: (player: number) => void; onDone?: (winner: number) => void; onError?: (e: unknown) => void } = {},
  ) {}

  start() {
    for (const st of this.spin.steps) {
      this.handles.push(
        this.timers.set(() => {
          if (this.stopped) return;
          this.events.onStep?.(st.player);
          this.send(stepCall(this.lights, this.players[st.player].rgb)).catch((e) => {
            if (this.stopped) return;
            this.abort();
            this.events.onError?.(e);
          });
          if (st === this.spin.steps[this.spin.steps.length - 1]) {
            this.done = true;
            this.events.onDone?.(this.spin.winner);
          }
        }, st.at),
      );
    }
  }

  get running(): boolean {
    return !this.stopped && !this.done;
  }

  abort() {
    this.stopped = true;
    for (const h of this.handles) this.timers.clear(h);
    this.handles = [];
  }
}
