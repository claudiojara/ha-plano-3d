/**
 * "Elegir jugador inicial": panel logic around the user's roulette script (the `panel: starting_player`
 * action). The script has no fields: it may read the player count from an input_number (`count`) and the
 * colors from an input_select (`colors`, first N). It returns nothing, so the chosen color is detected
 * from the lights: at the end it paints every roulette light (`lights`) with the final color.
 */
import type { ServiceAction } from "./actions";
import { rgbToHs } from "./color";
import type { HassEntity, Rgb } from "./types";

/** One roulette: its script, optional helpers and the lights it paints. */
export interface Roulette {
  script: string;
  /** input_number the script reads the player count from (set before running it) */
  count?: string;
  /** input_select with the players' colors (first N) */
  colors?: string;
  lights: string[];
}

/** The roulette behind a `panel: starting_player` action; its lights default to all the card's lights. */
export function rouletteFor(a: ServiceAction, cardLights: string[]): Roulette {
  return {
    script: a.target.entity_id,
    ...(a.count ? { count: a.count } : {}),
    ...(a.colors ? { colors: a.colors } : {}),
    lights: a.lights ?? [...cardLights],
  };
}

/** HA color_name (CSS names) -> rgb and Spanish label (the card shows i18n `color.<name>`). */
const COLOR_NAMES: Record<string, [Rgb, string]> = {
  red: [[255, 0, 0], "Rojo"],
  green: [[0, 128, 0], "Verde"],
  blue: [[0, 0, 255], "Azul"],
  yellow: [[255, 255, 0], "Amarillo"],
  purple: [[128, 0, 128], "Morado"],
  orange: [[255, 165, 0], "Naranja"],
  pink: [[255, 192, 203], "Rosa"],
  cyan: [[0, 255, 255], "Cian"],
  white: [[255, 255, 255], "Blanco"],
  magenta: [[255, 0, 255], "Magenta"],
  lime: [[0, 255, 0], "Lima"],
};

/** The rgb of an HA colour name (CSS names the roulette knows), or undefined. */
export const colorRgb = (name: string): Rgb | undefined => COLOR_NAMES[name.toLowerCase()]?.[0];

export interface Player {
  index: number;
  color: string;
  label: string;
  rgb: Rgb;
}

export interface Range {
  min: number;
  max: number;
  value: number;
}

const num = (v: unknown, d: number) => (typeof v === "number" && Number.isFinite(v) ? v : Number.isFinite(Number(v)) && v !== "" && v != null ? Number(v) : d);

/** Allowed player counts: from the count helper's min/max (2..8 without one); `last` (this browser) first. */
export function playerRange(states: Record<string, HassEntity>, last: number | null, count?: string): Range {
  const h = count ? states[count] : undefined;
  const min = Math.round(num(h?.attributes.min, 2));
  const max = Math.round(num(h?.attributes.max, 8));
  const value = Math.round(last ?? num(h?.state, 4));
  return { min, max, value: Math.max(min, Math.min(max, value)) };
}

/** The first `n` colors of the colors helper, or of a list of colour names (the built-in list without either). */
export function players(states: Record<string, HassEntity>, n: number, colors?: string | readonly string[], label?: (color: string) => string | undefined): Player[] {
  const helper = typeof colors === "string" ? states[colors] : undefined;
  const opts: readonly string[] = Array.isArray(colors) ? colors : Array.isArray(helper?.attributes.options) ? helper.attributes.options : Object.keys(COLOR_NAMES).slice(0, 9);
  return opts.slice(0, n).map((color, index) => {
    const [rgb, name] = COLOR_NAMES[color.toLowerCase()] ?? [[200, 200, 200] as Rgb, color];
    return { index, color, label: label?.(color.toLowerCase()) ?? name, rgb };
  });
}

export interface Call {
  domain: string;
  service: string;
  data: Record<string, unknown>;
}

/** Sets the count helper the script reads (when there is one), then runs the script unchanged. */
export function startCalls(n: number, r: Pick<Roulette, "script" | "count">): Call[] {
  return [
    ...(r.count ? [{ domain: "input_number", service: "set_value", data: { entity_id: r.count, value: n } }] : []),
    { domain: "script", service: "turn_on", data: { entity_id: r.script } },
  ];
}

const hueDist = (a: number, b: number) => Math.min(Math.abs(a - b), 360 - Math.abs(a - b));

/** Player whose color covers most roulette lights (>= 5 lit with the same hue), else null. */
export function detectResult(states: Record<string, HassEntity>, ps: Player[], lights: readonly string[]): Player | null {
  const lit = lights.map((id) => states[id]).filter((s) => s?.state === "on" && Array.isArray(s.attributes.rgb_color));
  if (lit.length < 5) return null;
  const hs = lit.map((s) => rgbToHs(s.attributes.rgb_color as Rgb));
  let best: Player | null = null;
  let bestVotes = 0;
  for (const p of ps) {
    const [ph, psat] = rgbToHs(p.rgb);
    const white = psat < 15;
    const votes = hs.filter(([h, s]) => (white ? s < 25 : s >= 25 && hueDist(h, ph) <= 22)).length;
    if (votes > bestVotes) {
      bestVotes = votes;
      best = p;
    }
  }
  return bestVotes >= Math.max(5, Math.ceil(lit.length * 0.6)) ? best : null;
}

export type Phase = "idle" | "starting" | "running" | "done" | "finished";

/** Panel phase from the script state ("on" while running) and the detected result. */
export function nextPhase(phase: Phase, scriptState: string | undefined, result: Player | null): Phase {
  if (phase === "starting") return scriptState === "on" ? "running" : "starting";
  if (phase === "running") {
    if (result) return "done";
    return scriptState === "on" ? "running" : "finished";
  }
  return phase;
}
