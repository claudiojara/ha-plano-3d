/**
 * Seasonal decoration (`seasonal:`): a small static object in the room on dates that mean something, chosen
 * from the date in Home Assistant's time zone, its country and its latitude (the hemisphere's spring).
 * Holidays win over the generic season. `seasonal: false` turns it off; a season name forces it (to try it out).
 */

export const SEASONS = ["halloween", "xmas", "newyear", "fiestas_patrias", "spring"] as const;
export type Season = (typeof SEASONS)[number];

/** `seasonal:` resolved: auto (by date), a forced season, or off. */
export type SeasonalConfig = { mode: "auto" } | { mode: "off" } | { mode: "force"; season: Season };

/** `seasonal: true | false | <season>`; omitted = auto. Throws on invalid input. */
export function resolveSeasonal(v: unknown): SeasonalConfig {
  if (v === undefined || v === null || v === true || v === "auto") return { mode: "auto" };
  if (v === false) return { mode: "off" };
  if (typeof v === "string" && (SEASONS as readonly string[]).includes(v)) return { mode: "force", season: v as Season };
  throw new Error(`\`seasonal\` must be true, false or one of ${SEASONS.join(", ")}`);
}

export interface Where {
  /** ISO 3166 country code (hass.config.country), e.g. "CL" */
  country?: string | null;
  /** hass.config.latitude: negative = southern hemisphere */
  latitude?: number | null;
  /** IANA time zone the date is read in (HA's); omitted: the browser's */
  timeZone?: string;
}

/** Month (1-12) and day of `date` in `timeZone` (the browser's when omitted or unknown). */
export function monthDay(date: Date, timeZone?: string): [number, number] {
  if (timeZone) {
    try {
      const parts = new Intl.DateTimeFormat("en-US", { timeZone, month: "numeric", day: "numeric" }).formatToParts(date);
      const m = Number(parts.find((p) => p.type === "month")?.value);
      const d = Number(parts.find((p) => p.type === "day")?.value);
      if (m && d) return [m, d];
    } catch {
      // unknown time zone: the browser's
    }
  }
  return [date.getMonth() + 1, date.getDate()];
}

/** [from, to] as month*100+day, inclusive; `from > to` wraps the year. */
const within = (md: number, from: number, to: number) => (from <= to ? md >= from && md <= to : md >= from || md <= to);

/**
 * The season for a date, or null on an ordinary day:
 * - halloween: 24 Oct – 1 Nov
 * - xmas: 1 – 30 Dec
 * - newyear: 31 Dec – 2 Jan
 * - fiestas_patrias: 14 – 20 Sep, only in Chile (country CL)
 * - spring: the first month of spring of the hemisphere (21 Mar – 20 Apr north, 21 Sep – 20 Oct south,
 *   from the latitude; north without one)
 */
export function seasonFor(date: Date, where: Where = {}): Season | null {
  const [m, d] = monthDay(date, where.timeZone);
  const md = m * 100 + d;
  if (within(md, 1024, 1101)) return "halloween";
  if (within(md, 1201, 1230)) return "xmas";
  if (within(md, 1231, 102)) return "newyear";
  if (where.country?.toUpperCase() === "CL" && within(md, 914, 920)) return "fiestas_patrias";
  const south = typeof where.latitude === "number" && where.latitude < 0;
  if (south ? within(md, 921, 1020) : within(md, 321, 420)) return "spring";
  return null;
}

/** What the room shows for a resolved `seasonal:` (and `fun:`): null = nothing. */
export function seasonShown(cfg: SeasonalConfig, fun: boolean, date: Date, where: Where = {}): Season | null {
  if (!fun || cfg.mode === "off") return null;
  return cfg.mode === "force" ? cfg.season : seasonFor(date, where);
}
