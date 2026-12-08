/**
 * The real weather on the windows: `weather: weather.home` (a weather entity) turns its condition into the
 * window effect (rain on the glass, snow falling outside, fog) and tells the sun patch how much light gets in.
 *
 * Precedence with the manual «Lluvia en ventana» switch (Escenas › 3D): switched on, it always shows rain
 * (an explicit choice wins over the forecast); switched off it does not hide the real weather (off is also
 * the default, so it cannot mean «no weather»): to stop the automatic weather, remove `weather:`. Modo ahorro
 * turns the automatic weather off (the manual rain stays, as a still frame, as before).
 */
export type WindowWeather = "rain" | "snow" | "fog";

const KIND: Record<string, WindowWeather> = {
  rainy: "rain",
  pouring: "rain",
  "lightning-rainy": "rain",
  hail: "rain",
  snowy: "snow",
  "snowy-rainy": "snow",
  fog: "fog",
};

/** The window effect for a weather.* state (HA's condition names); null for clear, cloudy, wind, unknown… */
export function weatherKind(condition: string | undefined): WindowWeather | null {
  return (condition && KIND[condition]) || null;
}

/** `weather:` from the YAML: a weather.* entity id, or omitted / false (none). Throws on invalid input. */
export function resolveWeather(cfg: unknown): string | null {
  if (cfg === undefined || cfg === null || cfg === false) return null;
  if (typeof cfg !== "string" || !/^weather\.[a-z0-9_]+$/.test(cfg)) throw new Error("`weather` must be a weather entity (weather.*) or false");
  return cfg;
}

/**
 * What the windows show: the manual rain wins; then Christmas mode (`xmas:`), whose snow is decorative (in Chile
 * December is summer: it never depends on the weather) and stays, as a still frame, in Modo ahorro; then the real
 * weather, never in Modo ahorro. `frost` (white corners on the glass) follows Christmas mode alone.
 */
export function windowEffects(o: { manualRain: boolean; auto: WindowWeather | null; powerSaving: boolean; xmas?: boolean }): Record<WindowWeather | "frost", boolean> {
  const xmas = !!o.xmas;
  const auto = o.powerSaving || xmas ? null : o.auto;
  return { rain: o.manualRain || auto === "rain", snow: !o.manualRain && (xmas || auto === "snow"), fog: !o.manualRain && auto === "fog", frost: xmas };
}
