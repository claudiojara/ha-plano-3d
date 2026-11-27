/**
 * «Sol hoy» in a window's panel: when the sun geometrically reaches into the room through that window over the
 * whole local day (solar.ts's windowSunny: the window fully open, the others closed, at least SUN_AREA), what the
 * sky actually was meanwhile (the `weather` entity's history), and the one sentence that sums it up («Hoy entró sol
 * de 06:50 a 11:40», «…pero estuvo nublado», «Todavía puede entrar sol hasta las 18:10»). Pure: the card reads the
 * history and formats the times.
 */
import type { HistPoint } from "./history";
import { solarPosition } from "./solar";

/** A stretch of time (epoch ms). */
export interface Span {
  from: number;
  to: number;
}

/** What the sky did, from a `weather` condition: sun, sun and clouds, cloudy (or fog), rain or snow; else unknown. */
export type Sky = "sun" | "partly" | "cloudy" | "rainy" | "unknown";

export interface SkySpan extends Span {
  sky: Sky;
}

const SKIES: Record<string, Sky> = {
  sunny: "sun",
  "clear-night": "sun",
  windy: "sun",
  partlycloudy: "partly",
  "windy-variant": "partly",
  cloudy: "cloudy",
  fog: "cloudy",
  rainy: "rainy",
  pouring: "rainy",
  "lightning-rainy": "rainy",
  lightning: "rainy",
  hail: "rainy",
  snowy: "rainy",
  "snowy-rainy": "rainy",
};

/** A weather entity's state as a Sky (unknown, unavailable and anything else: no data, not «clear»). */
export const skyOf = (condition: string | undefined): Sky => (condition && SKIES[condition]) || "unknown";

const STEP = 5 * 60_000;
const DAY = 86400_000;

/** Today's local day (midnight to midnight) around `now`, given the ms left to midnight (solar.ts's msToMidnight). */
export function dayAround(now: number, toMidnight: number): Span {
  // msToMidnight counts whole seconds (at least a minute): floored to the minute, the same day keeps the same ends
  const end = Math.floor((now + toMidnight) / 60_000) * 60_000;
  return { from: end - DAY, to: end };
}

/** First minute in (a, b] where `f` turns to `f(b)` (f(a) !== f(b)), by halving down to a minute. */
function edge(f: (t: number) => boolean, a: number, b: number): number {
  const fb = f(b);
  while (b - a > 60_000) {
    const m = Math.round((a + b) / 2 / 60_000) * 60_000;
    if (m <= a || m >= b) break;
    if (f(m) === fb) b = m;
    else a = m;
  }
  return b;
}

/** Sunrise and sunset (the sun's centre crossing the horizon) within the day, to the minute; null when it does not. */
export function sunriseSunset(day: Span, lat: number, lon: number): { rise: number | null; set: number | null } {
  const up = (t: number) => solarPosition(t, lat, lon).elevation > 0;
  let rise: number | null = null;
  let set: number | null = null;
  let prev = up(day.from);
  for (let t = day.from + STEP; t <= day.to; t += STEP) {
    const u = up(t);
    if (u && !prev && rise === null) rise = edge(up, t - STEP, t);
    if (!u && prev) set = edge(up, t - STEP, t);
    prev = u;
  }
  return { rise, set };
}

/**
 * When `sunny(t)` holds within the day: 5-minute scan, edges refined to the minute. Usually one stretch (an east
 * window in the morning), but a window can get two (early and late, when the sun rises and sets on its side).
 */
export function sunSpans(sunny: (t: number) => boolean, day: Span): Span[] {
  const out: Span[] = [];
  let from: number | null = null;
  let prev = false;
  for (let t = day.from; t <= day.to; t += STEP) {
    const s = sunny(t);
    if (s && !prev) from = t === day.from ? t : edge(sunny, t - STEP, t);
    if (!s && prev && from !== null) {
      out.push({ from, to: edge(sunny, t - STEP, t) });
      from = null;
    }
    prev = s;
  }
  if (from !== null) out.push({ from, to: day.to });
  return out;
}

/** The weather history as stretches of sky between two times (the state before the first point: unknown). */
export function skySpans(points: readonly HistPoint[], from: number, to: number): SkySpan[] {
  const out: SkySpan[] = [];
  points.forEach((p, i) => {
    const a = Math.max(from, p.t);
    const b = Math.min(to, points[i + 1]?.t ?? to);
    if (b <= a) return;
    const sky = skyOf(p.s);
    const prev = out[out.length - 1];
    if (prev && prev.sky === sky && prev.to === a) prev.to = b;
    else out.push({ from: a, to: b, sky });
  });
  return out;
}

/** How long each sky lasted while the sun reached in (only the given spans' overlap counts). */
export function skyOver(spans: readonly Span[], skies: readonly SkySpan[]): Record<Sky, number> {
  const out: Record<Sky, number> = { sun: 0, partly: 0, cloudy: 0, rainy: 0, unknown: 0 };
  let covered = 0;
  let total = 0;
  for (const s of spans) {
    total += s.to - s.from;
    for (const k of skies) {
      const ms = Math.min(s.to, k.to) - Math.max(s.from, k.from);
      if (ms > 0) {
        out[k.sky] += ms;
        covered += ms;
      }
    }
  }
  out.unknown += Math.max(0, total - covered);
  return out;
}

/** The sky over those hours in one word: mostly sun, sun at times, cloudy, rainy; or null without enough history. */
export function skyVerdict(d: Record<Sky, number>): "sun" | "partly" | "cloudy" | "rainy" | null {
  const known = d.sun + d.partly + d.cloudy + d.rainy;
  if (known <= 0 || known < 0.3 * (known + d.unknown)) return null;
  const sunShare = (d.sun + 0.5 * d.partly) / known;
  if (sunShare >= 0.7) return "sun";
  if (sunShare <= 0.2) return d.rainy >= d.cloudy ? "rainy" : "cloudy";
  return "partly";
}

/** One sentence of the summary: an i18n key under `winsun.` and its times (epoch ms). */
export interface SunLine {
  key:
    | "none"
    | "later"
    | "geo"
    | "came"
    | "came_partly"
    | "blocked_cloudy"
    | "blocked_rainy"
    | "now"
    | "now_geo"
    | "now_partly"
    | "now_cloudy"
    | "now_rainy"
    | "again";
  from?: number;
  until?: number;
}

/**
 * The summary of a window's day: what already happened (with the sky when there is history) and what can still
 * come. `skies`: the weather's stretches up to now, or null without a weather entity (geometry only).
 *
 * - no sun through it today → none;
 * - all of it still to come → later (from … to …);
 * - the sun is in now → now* (since … ; until …), by the sky so far;
 * - it was earlier → came / came_partly / blocked_* (geo without a sky), then «again» if another stretch is to come.
 */
export function sunSummary(spans: readonly Span[], now: number, skies: readonly SkySpan[] | null): SunLine[] {
  if (!spans.length) return [{ key: "none" }];
  const past = spans.filter((s) => s.from < now).map((s) => ({ from: s.from, to: Math.min(s.to, now) }));
  const future = spans.filter((s) => s.to > now);
  if (!past.length) return [{ key: "later", from: future[0]!.from, until: future[future.length - 1]!.to }];
  const verdict = skies ? skyVerdict(skyOver(past, skies)) : null;
  const first = past[0]!.from;
  const current = future.find((s) => s.from <= now);
  if (current) {
    const until = future[future.length - 1]!.to;
    const key = verdict === null ? "now_geo" : verdict === "sun" ? "now" : verdict === "partly" ? "now_partly" : verdict === "cloudy" ? "now_cloudy" : "now_rainy";
    return [{ key, from: current.from, until }];
  }
  const until = past[past.length - 1]!.to;
  const key = verdict === null ? "geo" : verdict === "sun" ? "came" : verdict === "partly" ? "came_partly" : verdict === "cloudy" ? "blocked_cloudy" : "blocked_rainy";
  const out: SunLine[] = [{ key, from: first, until }];
  if (future.length) out.push({ key: "again", from: future[0]!.from, until: future[future.length - 1]!.to });
  return out;
}

/** A stretch as fractions of [a, b] (for the timeline), or null when it falls outside. */
export function frac(s: Span, a: number, b: number): { left: number; width: number } | null {
  if (b <= a) return null;
  const l = Math.max(0, Math.min(1, (s.from - a) / (b - a)));
  const r = Math.max(0, Math.min(1, (s.to - a) / (b - a)));
  return r > l ? { left: l, width: r - l } : null;
}
