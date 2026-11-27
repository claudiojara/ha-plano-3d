/**
 * Sensor readings ("21,4 °C · 55 %"), shown as a compact strip under the room: display only. Each reading
 * joins one or more entities (its `position`, from when they floated in the room, is still accepted); a `weather.*` entity shows its temperature and condition.
 * Readings whose entities do not exist in this Home Assistant are not shown. Tapping one opens its panel: the
 * last 24 hours as a small chart per sensor (history.ts) and a button to Home Assistant's own more-info dialog.
 */
import { DICTIONARIES, t, type Key } from "./i18n";
import type { HassEntity, RoomPosition } from "./types";

export interface ReadingConfig {
  name: string;
  /** optional since the strip (stage 2): kept when given, validated, not drawn */
  position?: RoomPosition;
  entities: string[];
}

const isPos = (p: unknown): p is RoomPosition => Array.isArray(p) && p.length === 3 && p.every((n) => typeof n === "number" && Number.isFinite(n));
const isEntity = (v: unknown): v is string => typeof v === "string" && /^(sensor|weather|input_number|number)\.[a-z0-9_]+$/.test(v);

/** `readings: [{ name, entities, position? }]` from the YAML; omitted or `false` = none. Throws on invalid input. */
export function resolveReadings(cfg: unknown): ReadingConfig[] {
  if (cfg === undefined || cfg === false || cfg === null) return [];
  if (!Array.isArray(cfg)) throw new Error("`readings` must be a list of {name, position, entities} or false");
  return cfg.map((r, i) => {
    if (!r || typeof r !== "object") throw new Error(`readings[${i}] must be {name, position, entities}`);
    const ents = r.entities ?? (r.entity ? [r.entity] : undefined);
    if (!Array.isArray(ents) || !ents.length || !ents.every(isEntity)) throw new Error(`readings[${i}].entities must list sensor or weather entities`);
    if (r.position !== undefined && !isPos(r.position)) throw new Error(`readings[${i}].position must be [x, y, z] in metres (or left out)`);
    const name = typeof r.name === "string" && r.name ? r.name : ents[0];
    return r.position === undefined ? { name, entities: [...ents] } : { name, position: [r.position[0], r.position[1], r.position[2]], entities: [...ents] };
  });
}

export interface FormatOptions {
  /** number locale (HA's number format, see i18n.numberLocale); default Spanish */
  locale?: string | string[];
  /** a weather state as words ("lluvia"); default the Spanish ones */
  condition?: (state: string) => string | undefined;
}

const spanishCondition = (state: string) => (`weather.${state}` in DICTIONARIES.es ? t("es", `weather.${state}` as Key) : undefined);

/** A number with a fixed number of decimals in the given locale ("21,4" in Spanish); never "-0". */
export function formatNumber(n: number, decimals: number, locale: string | string[] | undefined = "es"): string {
  const opts: Intl.NumberFormatOptions = { minimumFractionDigits: decimals, maximumFractionDigits: decimals };
  let out: string;
  try {
    out = new Intl.NumberFormat(locale, opts).format(n);
  } catch {
    out = new Intl.NumberFormat(undefined, opts).format(n);
  }
  // a value that rounds to zero is "0,0", not "-0,0"
  return /^[-\u2212]/.test(out) && !/[1-9]/.test(out) ? out.slice(1) : out;
}

const DECIMALS: Record<string, number> = { temperature: 1, humidity: 0, illuminance: 0, pm25: 0, power: 0, carbon_dioxide: 0 };

/** One entity's value as text ("21,4 °C"), or null when it has no usable value. */
export function formatEntity(e: HassEntity | undefined, o: FormatOptions = {}): string | null {
  const locale = o.locale ?? "es";
  if (!e) return null;
  const a = e.attributes ?? {};
  if (e.entity_id.startsWith("weather.")) {
    if (typeof a.temperature !== "number") return null;
    const cond = (o.condition ?? spanishCondition)(e.state);
    return `${formatNumber(a.temperature, 1, locale)} ${a.temperature_unit ?? "°C"}${cond ? ` · ${cond}` : ""}`;
  }
  const n = Number(e.state);
  if (e.state === "" || !Number.isFinite(n)) return null;
  return formatValue(n, a, locale);
}

/** A sensor's number with its unit, as many decimals as its kind shows ("21,4 °C", "56 %"); the history's too. */
export function formatValue(n: number, attributes: Record<string, unknown>, locale: string | string[] | undefined = "es"): string {
  const d = DECIMALS[attributes.device_class as string] ?? (Number.isInteger(n) ? 0 : 1);
  const unit = typeof attributes.unit_of_measurement === "string" ? attributes.unit_of_measurement : "";
  return unit ? `${formatNumber(n, d, locale)} ${unit}` : formatNumber(n, d, locale);
}

export interface ReadingView {
  text: string;
  /** every entity has a value */
  ok: boolean;
  /** none of its entities exists in this HA: not shown */
  missing: boolean;
}

export function readingView(r: ReadingConfig, states: Record<string, HassEntity>, o: FormatOptions = {}): ReadingView {
  const vals = r.entities.map((id) => formatEntity(states[id], o));
  return {
    text: vals.every((v) => v === null) ? "—" : vals.map((v) => v ?? "—").join(" · "),
    ok: vals.every((v) => v !== null),
    missing: r.entities.every((id) => !states[id]),
  };
}
