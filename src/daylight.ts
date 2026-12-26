/**
 * Day / night ambience: "auto" follows the sun (sun.sun), "day" and "night" are fixed. Night softens the fill light so
 * the real lights pop and everything still reads; with every light off there is a little more of it, and cooler. The YAML value
 * (`day_night`) is the default and each browser can override it (Vista popover), like "Modo ahorro".
 */
export type DayNight = "auto" | "day" | "night";

export const DAY_NIGHT_KEY = "ha-plano-3d:dia-noche";
const ORDER: DayNight[] = ["auto", "day", "night"];

/** day fill with lights on (they still read), and with every light off: daylight alone has to light the room */
const FILL_DAY = 1.6;
const FILL_DAY_DARK = 2.6;
const FILL_NIGHT = 1.2;
/** night fill with every light off: a cool "moonlight" so the room still reads */
const FILL_NIGHT_DARK = 1.6;
/**
 * Colours of the fill light: from above (`sky`) and from below (`ground`), with lamps on and, as `cool` goes to 1, with
 * every light off. At night there is more from below, so what the lamps do not reach is not a black patch.
 */
export const FILL_COLORS = {
  day: { sky: 0xa4a3ad, ground: 0x4a3727, skyDark: 0xa4a3ad, groundDark: 0x4a3727 },
  night: { sky: 0xa4a3ad, ground: 0x6a5a4c, skyDark: 0xa9b8dc, groundDark: 0x4a5470 },
} as const;
/** total perceived light output (sum of 0..1 per light) from which the night fill is the plain dim one */
const LOW_LIGHT = 0.8;

const isDayNight = (v: unknown): v is DayNight => typeof v === "string" && (ORDER as string[]).includes(v);

export function resolveDayNight(value: unknown): DayNight {
  if (value === undefined) return "auto";
  if (!isDayNight(value)) throw new Error("`day_night` must be auto, day or night");
  return value;
}

/** `sunState` is sun.sun's state; anything but above_horizon (unknown, unavailable, missing) counts as night. */
export function isNight(mode: DayNight, sunState: string | undefined): boolean {
  if (mode === "day") return false;
  if (mode === "night") return true;
  return sunState !== "above_horizon";
}

export interface Fill {
  /** hemisphere light intensity */
  intensity: number;
  /** 0..1: how far its colors move to a cool moonlight tint */
  cool: number;
}

/**
 * Hemisphere (fill) light. Day: bright, and brighter the less light the room's own lamps give (a sunny room
 * with everything off must not look like dusk). Night: softer than the day so the real lights pop, but the less light the room has
 * (`output`: the lights' summed perceived output, brightness-weighted, 0 = all off), the more fill it gets,
 * tinted cool, up to a moonlit room with everything off. From LOW_LIGHT on (about one light at 80 %) it is the
 * plain night fill, so lit lights are never washed out.
 */
export function fillFor(night: boolean, output: number): Fill {
  const low = Math.max(0, Math.min(1, 1 - output / LOW_LIGHT));
  const k = low * low * (3 - 2 * low); // smooth near both ends
  if (!night) return { intensity: Math.round((FILL_DAY + (FILL_DAY_DARK - FILL_DAY) * k) * 1000) / 1000, cool: 0 };
  return { intensity: Math.round((FILL_NIGHT + (FILL_NIGHT_DARK - FILL_NIGHT) * k) * 1000) / 1000, cool: Math.round(k * 1000) / 1000 };
}

export function nextDayNight(mode: DayNight): DayNight {
  return ORDER[(ORDER.indexOf(mode) + 1) % ORDER.length]!;
}

type Store = Pick<Storage, "getItem"> & Partial<Pick<Storage, "setItem">>;

export function loadDayNight(fallback: DayNight, storage: Store | null | undefined): DayNight {
  try {
    const v = storage?.getItem(DAY_NIGHT_KEY);
    return isDayNight(v) ? v : fallback;
  } catch {
    return fallback;
  }
}

export function saveDayNight(mode: DayNight, storage: Store | null | undefined) {
  try {
    storage?.setItem?.(DAY_NIGHT_KEY, mode);
  } catch {
    /* private mode: ignore */
  }
}
