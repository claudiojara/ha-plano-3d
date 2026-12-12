/**
 * The real weather on the windows: `weather: weather.home` (a weather entity) turns its condition into the
 * window effect (rain on the glass, a thunderstorm's lightning, snow falling outside, fog, a clear sky with the sun
 * or the stars) and tells the sun patch how much light gets in.
 *
 * Precedence with the manual «Lluvia en ventana» switch (Escenas › 3D): switched on, it always shows rain
 * (an explicit choice wins over the forecast); switched off it does not hide the real weather (off is also
 * the default, so it cannot mean «no weather»): to stop the automatic weather, remove `weather:`. Modo ahorro
 * turns the automatic weather off (the manual rain stays, as a still frame, as before).
 */
export type WindowWeather = "rain" | "storm" | "snow" | "fog" | "clear";

const KIND: Record<string, WindowWeather> = {
  rainy: "rain",
  pouring: "rain",
  hail: "rain",
  "lightning-rainy": "storm",
  lightning: "storm",
  snowy: "snow",
  "snowy-rainy": "snow",
  fog: "fog",
  sunny: "clear",
  "clear-night": "clear",
};

/** The window effect for a weather.* state (HA's condition names); null for cloudy, partly cloudy, wind, unknown… */
export function weatherKind(condition: string | undefined): WindowWeather | null {
  return (condition && KIND[condition]) || null;
}

/** `weather:` from the YAML: a weather.* entity id, or omitted / false (none). Throws on invalid input. */
export function resolveWeather(cfg: unknown): string | null {
  if (cfg === undefined || cfg === null || cfg === false) return null;
  if (typeof cfg !== "string" || !/^weather\.[a-z0-9_]+$/.test(cfg)) throw new Error("`weather` must be a weather entity (weather.*) or false");
  return cfg;
}

export type WindowEffects = Record<"rain" | "storm" | "snow" | "fog" | "clear" | "frost", boolean>;

/**
 * What the windows show: the manual rain wins; then Christmas mode (`xmas:`), whose snow is decorative (in Chile
 * December is summer: it never depends on the weather) and stays, as a still frame, in Modo ahorro; then the real
 * weather, never in Modo ahorro. A thunderstorm is rain on the glass plus its lightning (the lightning also over the
 * manual rain); a clear sky (sunny, clear night) shows the sky outside. `frost` (white corners on the glass) follows
 * Christmas mode alone.
 */
export function windowEffects(o: { manualRain: boolean; auto: WindowWeather | null; powerSaving: boolean; xmas?: boolean }): WindowEffects {
  const xmas = !!o.xmas;
  const auto = o.powerSaving || xmas ? null : o.auto;
  const own = !o.manualRain;
  return {
    rain: o.manualRain || auto === "rain" || auto === "storm",
    storm: auto === "storm",
    snow: own && (xmas || auto === "snow"),
    fog: own && auto === "fog",
    clear: own && auto === "clear",
    frost: xmas,
  };
}

const ICONS: Record<string, string> = {
  "clear-night": "mdi:weather-night",
  cloudy: "mdi:weather-cloudy",
  exceptional: "mdi:alert-circle-outline",
  fog: "mdi:weather-fog",
  hail: "mdi:weather-hail",
  lightning: "mdi:weather-lightning",
  "lightning-rainy": "mdi:weather-lightning-rainy",
  partlycloudy: "mdi:weather-partly-cloudy",
  pouring: "mdi:weather-pouring",
  rainy: "mdi:weather-rainy",
  snowy: "mdi:weather-snowy",
  "snowy-rainy": "mdi:weather-snowy-rainy",
  sunny: "mdi:weather-sunny",
  windy: "mdi:weather-windy",
  "windy-variant": "mdi:weather-windy-variant",
};

/** The icon HA shows for a weather condition (a partly cloudy sky for an unknown one). */
export function weatherIcon(condition: string | undefined): string {
  return (condition && ICONS[condition]) || "mdi:weather-partly-cloudy";
}

/**
 * Lightning: when each flash of a thunderstorm happens. A storm strikes every 3.5 to 10 s, in one or two quick
 * pulses (the first one the brightest, with the bolt; never more than two flashes in a second, for people sensitive
 * to flashing light, and none with reduced motion); `rand` in [0, 1). Pure, for the scene's effect and the tests.
 */
export class LightningClock {
  private next: number;
  private pulses: { at: number; k: number }[] = [];
  /** the strike's bolt: which window (0..1, the effect picks one) and where across it, and its shape seed */
  bolt = { pane: 0, x: 0.5, seed: 0, at: -Infinity };

  constructor(
    private rand: () => number,
    start = 0,
  ) {
    this.next = start + 1.2 + rand() * 2.5;
  }

  /** The flash's strength (0..1) at time `t` (seconds, never going back). */
  at(t: number): number {
    if (t >= this.next) {
      const n = 1 + Math.floor(this.rand() * 2);
      let at = this.next;
      this.pulses = [];
      for (let i = 0; i < n; i++) {
        this.pulses.push({ at, k: i === 0 ? 1 : 0.45 + this.rand() * 0.4 });
        at += 0.09 + this.rand() * 0.16;
      }
      this.bolt = { pane: this.rand(), x: 0.2 + this.rand() * 0.6, seed: Math.floor(this.rand() * 1000), at: this.next };
      this.next += 3.5 + this.rand() * 6.5;
    }
    let f = 0;
    for (const p of this.pulses) {
      const d = t - p.at;
      if (d >= 0 && d < 0.6) f = Math.max(f, p.k * Math.exp(-d / 0.07));
    }
    return f;
  }

  /** How much of the bolt shows at `t` (it lasts a bit longer than its flash). */
  boltAt(t: number): number {
    const d = t - this.bolt.at;
    return d >= 0 && d < 0.35 ? 1 - d / 0.35 : 0;
  }
}
