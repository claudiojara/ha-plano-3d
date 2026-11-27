/**
 * The last 24 hours of a sensor, for its panel: a small line chart of a number (temperature, humidity, light…)
 * and, for a door or window, when it was last opened plus an open/closed strip. Read from Home Assistant's
 * recorder over the WebSocket (`history/history_during_period`, minimal, without attributes, significant
 * changes only), only when a panel that shows it opens, and kept for a few minutes. Read-only, so it is asked
 * for even while simulating. No chart library: the chart is one SVG path.
 */
import type { Hass } from "./types";

/** One change: when (epoch ms) and the new state. */
export interface HistPoint {
  t: number;
  s: string;
}

export const HISTORY_HOURS = 24;
export const HISTORY_TTL = 5 * 60_000;

/** The WebSocket message for these entities between two times. */
export function historyRequest(entities: readonly string[], start: number, end: number): Record<string, unknown> {
  return {
    type: "history/history_during_period",
    start_time: new Date(start).toISOString(),
    end_time: new Date(end).toISOString(),
    entity_ids: [...entities],
    minimal_response: true,
    no_attributes: true,
    significant_changes_only: true,
  };
}

const num = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

/**
 * One entity's changes from the answer, oldest first. Accepts the compressed rows HA sends for this request
 * (`{ s, lu, lc? }`, times in epoch seconds) and the long ones (`{ state, last_changed, last_updated }`, ISO).
 * Anything unreadable is skipped.
 */
export function parseHistory(resp: unknown, entity: string): HistPoint[] {
  const rows = resp && typeof resp === "object" ? (resp as Record<string, unknown>)[entity] : undefined;
  if (!Array.isArray(rows)) return [];
  const out: HistPoint[] = [];
  for (const r of rows) {
    if (!r || typeof r !== "object") continue;
    const o = r as Record<string, unknown>;
    let t = Number.NaN;
    let s: unknown;
    if ("s" in o) {
      s = o.s;
      t = num(o.lc) ? o.lc * 1000 : num(o.lu) ? o.lu * 1000 : Number.NaN;
    } else {
      s = o.state;
      t = Date.parse(String(o.last_changed ?? o.last_updated ?? ""));
    }
    if (typeof s === "string" && Number.isFinite(t)) out.push({ t, s });
  }
  return out.sort((a, b) => a.t - b.t);
}

/** The numeric values only (unavailable, unknown and text states are gaps, not zeros). */
export function numericSeries(points: readonly HistPoint[]): { t: number; v: number }[] {
  return points.flatMap((p) => {
    const v = p.s.trim() === "" ? Number.NaN : Number(p.s);
    return Number.isFinite(v) ? [{ t: p.t, v }] : [];
  });
}

export interface Sparkline {
  /** the line, in a w × h box (y down) */
  line: string;
  /** the same, closed down to the bottom (a soft fill under it) */
  area: string;
  min: number;
  max: number;
}

/**
 * A step-free line through the values over [t0, t1] in a w × h box with `pad` px above and below; the last value
 * runs on to t1 (it still holds now). Null with no value at all. A flat series sits in the middle.
 */
export function sparkline(series: readonly { t: number; v: number }[], t0: number, t1: number, w: number, h: number, pad = 4): Sparkline | null {
  if (!series.length || !(t1 > t0)) return null;
  const vals = series.map((p) => p.v);
  const min = Math.min(...vals);
  const max = Math.max(...vals);
  const x = (t: number) => (Math.max(0, Math.min(1, (t - t0) / (t1 - t0))) * w).toFixed(1);
  const y = (v: number) => (max === min ? h / 2 : pad + (1 - (v - min) / (max - min)) * (h - 2 * pad)).toFixed(1);
  const pts = series.map((p) => `${x(p.t)},${y(p.v)}`);
  const last = series[series.length - 1]!;
  pts.push(`${x(t1)},${y(last.v)}`);
  const first = `${x(series[0]!.t)}`;
  return { line: `M${pts.join("L")}`, area: `M${first},${h}L${pts.join("L")}L${x(t1)},${h}Z`, min, max };
}

/**
 * Stretches of [t0, t1] as fractions 0..1, open or not, the same state twice in a row joined (the state before the
 * first change is unknown: left out).
 */
export function openSegments(points: readonly HistPoint[], t0: number, t1: number, isOpen = (s: string) => s === "on"): { from: number; to: number; open: boolean }[] {
  const out: { from: number; to: number; open: boolean }[] = [];
  const f = (t: number) => Math.max(0, Math.min(1, (t - t0) / (t1 - t0)));
  points.forEach((p, i) => {
    const end = points[i + 1]?.t ?? t1;
    if (end <= t0 || p.t >= t1) return;
    const from = f(p.t);
    const to = f(end);
    if (to <= from) return;
    const open = isOpen(p.s);
    const prev = out[out.length - 1];
    // the same state reported again (an attribute or a restart) continues the stretch
    if (prev && prev.open === open && Math.abs(prev.to - from) < 1e-9) prev.to = to;
    else out.push({ from, to, open });
  });
  return out;
}

/** When it was last opened within the history (start of its last open stretch, epoch ms), or null. */
export function lastOpened(points: readonly HistPoint[], isOpen = (s: string) => s === "on"): number | null {
  for (let i = points.length - 1; i >= 0; i--) {
    if (!isOpen(points[i]!.s)) continue;
    // back to where this open stretch began
    let j = i;
    while (j > 0 && isOpen(points[j - 1]!.s)) j--;
    return points[j]!.t;
  }
  return null;
}

export type HistoryState = { status: "loading" } | { status: "ok"; points: Record<string, HistPoint[]>; start: number; end: number } | { status: "error" };

/**
 * The history per set of entities, asked for once and kept for HISTORY_TTL (a failed read is retried after a
 * minute). `get` starts the read when needed and returns what there is now; `onDone` runs when an answer arrives.
 */
export class HistoryCache {
  private entries = new Map<string, { at: number; state: HistoryState; busy?: object }>();
  constructor(private onDone: (key: string) => void) {}

  /** What there is for these entities; a missing or stale answer is asked for again (a stale one is shown meanwhile). */
  get(hass: Pick<Hass, "callWS"> | undefined, entities: readonly string[], now = Date.now()): HistoryState {
    const key = [...entities].sort().join(",");
    const hit = this.entries.get(key);
    const ttl = hit?.state.status === "error" ? 60_000 : HISTORY_TTL;
    if (hit && (hit.busy || now - hit.at < ttl)) return hit.state;
    if (!hass?.callWS || !entities.length) {
      const state: HistoryState = { status: "error" };
      this.entries.set(key, { at: now, state });
      return state;
    }
    const start = now - HISTORY_HOURS * 3600_000;
    // an older answer stays on screen while the new one loads (no «Cargando…» flash every few minutes)
    const shown: HistoryState = hit?.state.status === "ok" ? hit.state : { status: "loading" };
    const busy = {};
    this.entries.set(key, { at: hit?.at ?? now, state: shown, busy });
    hass
      .callWS(historyRequest(entities, start, now))
      .then((resp) => ({ status: "ok", start, end: now, points: Object.fromEntries(entities.map((e) => [e, parseHistory(resp, e)])) }) as HistoryState)
      .catch(() => (shown.status === "ok" ? shown : { status: "error" }) as HistoryState)
      .then((state) => {
        if (this.entries.get(key)?.busy !== busy) return; // cleared meanwhile
        this.entries.set(key, { at: Date.now(), state });
        this.onDone(key);
      });
    return shown;
  }

  clear() {
    this.entries.clear();
  }
}
