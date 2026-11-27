/**
 * `fun:` — the playful parts of the card in one switch. `fun: false` turns off the residents, the card's own
 * roulette, the seasonal decoration, the Simon game and Modo vivo (its random events are play too). What the
 * person configured as their own Home Assistant actions stays: a `panel: starting_player` script roulette
 * is their script and keeps working.
 */

/** `fun:` from the YAML: omitted = true. Throws on anything but a boolean. */
export function resolveFun(v: unknown): boolean {
  if (v === undefined || v === null) return true;
  if (typeof v !== "boolean") throw new Error("`fun` must be true or false");
  return v;
}

export interface FunInput {
  fun: boolean;
  residents: number;
  /** the card's own roulette: null = `roulette: false`; auto = offered unless a script roulette exists */
  roulette: { offered: "auto" | "always" } | null;
  /** the config has a `panel: starting_player` (script) action */
  scriptRoulette: boolean;
  /** colour lights the card's roulette could paint */
  paintable: number;
  simulating: boolean;
  /** lights to play Simon with */
  simonPads: number;
}

export interface FunParts {
  residents: boolean;
  roulette: boolean;
  simon: boolean;
  live: boolean;
}

/** Which playful parts are on (the seasonal decoration has its own resolver, seasonShown). */
export function funParts(i: FunInput): FunParts {
  if (!i.fun) return { residents: false, roulette: false, simon: false, live: false };
  return {
    residents: i.residents > 0,
    roulette: !!i.roulette && i.paintable >= 1 && (i.roulette.offered === "always" || !i.scriptRoulette),
    simon: i.simulating && i.simonPads >= 2,
    live: true,
  };
}
