/**
 * «Repetir el día»: the room at another moment of the last 24 hours. A time slider (and play / pause, one hour per
 * two seconds) shows the sun and daylight for that time (sun position from solar.ts) and what the card's lights
 * (on / off, brightness, colour), covers, doors and windows, TV and weather were then, from Home Assistant's
 * recorder. Read once over the WebSocket when the mode starts (two `history/history_during_period` requests: the
 * lights and covers with their attributes, everything else without), packed into small per-entity tracks (only
 * the attributes the 3D draws are kept) and dropped when the mode ends.
 *
 * Read-only: nothing is sent to Home Assistant while it plays, live changes do not disturb it, and leaving gives
 * the live states back exactly (the card only overlays these states on top of the real ones). Pure.
 */
import { solarPosition } from "./solar";
import type { HassEntity } from "./types";

export const REPLAY_HOURS = 24;
/** the slider's step */
export const REPLAY_STEP_MS = 5 * 60_000;
/** play: one hour of the day every two seconds */
export const PLAY_RATE = 3_600_000 / 2_000;
/** play ticks: smooth, or (reduced motion) a quarter of an hour at a time, the same speed */
export const PLAY_TICK_MS = 200;
export const PLAY_TICK_REDUCED_MS = 500;

/** The attributes the 3D draws, per domain; everything else is left out of the request's answer when packed. */
export const REPLAY_ATTRS: Record<string, readonly string[]> = {
  light: ["brightness", "color_mode", "rgb_color", "hs_color", "xy_color", "color_temp_kelvin", "color_temp", "effect"],
  cover: ["current_position", "current_tilt_position"],
};

export const domainOf = (e: string) => e.split(".")[0]!;
/** Entities whose state alone is not enough (a light's brightness and colour, a cover's position). */
export const needsAttributes = (e: string) => domainOf(e) in REPLAY_ATTRS;

/** The two WebSocket messages for these entities between two times (ms): with attributes and without. Empty lists are left out. */
export function replayRequests(entities: readonly string[], start: number, end: number): Record<string, unknown>[] {
  const ids = [...new Set(entities)].filter((e) => /^[a-z_]+\.[a-z0-9_]+$/.test(e));
  const base = { type: "history/history_during_period", start_time: new Date(start).toISOString(), end_time: new Date(end).toISOString(), significant_changes_only: false };
  const rich = ids.filter(needsAttributes);
  const plain = ids.filter((e) => !needsAttributes(e));
  const out: Record<string, unknown>[] = [];
  // minimal_response would drop the attributes of every row but the first: the full rows, packed right away
  if (rich.length) out.push({ ...base, entity_ids: rich, minimal_response: false, no_attributes: false });
  if (plain.length) out.push({ ...base, entity_ids: plain, minimal_response: true, no_attributes: true });
  return out;
}

/** One entity's changes, oldest first: times (ms), states and the kept attributes (null for entities without). */
export interface Track {
  t: number[];
  s: string[];
  a: (Record<string, unknown> | null)[];
}

const num = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const pick = (a: unknown, keep: readonly string[]): Record<string, unknown> | undefined => {
  if (!a || typeof a !== "object") return undefined;
  const o = a as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  for (const k of keep) if (o[k] !== undefined && o[k] !== null) out[k] = o[k];
  return out;
};
const same = (x: Record<string, unknown> | null, y: Record<string, unknown> | null) => JSON.stringify(x) === JSON.stringify(y);

/**
 * One entity's track from the answer. Accepts HA's compressed rows (`{ s, a?, lu, lc? }`, epoch seconds; `lu` is
 * the time of an attribute-only change too) and the long ones (`{ state, attributes, last_updated }`). A row without
 * attributes keeps the previous ones; a row that changes nothing the 3D draws is dropped.
 */
export function parseTrack(resp: unknown, entity: string): Track {
  const rows = resp && typeof resp === "object" ? (resp as Record<string, unknown>)[entity] : undefined;
  const keep = REPLAY_ATTRS[domainOf(entity)];
  const tr: Track = { t: [], s: [], a: [] };
  if (!Array.isArray(rows)) return tr;
  const parsed: { t: number; s: string; a?: Record<string, unknown> }[] = [];
  for (const r of rows) {
    if (!r || typeof r !== "object") continue;
    const o = r as Record<string, unknown>;
    let t = Number.NaN;
    let s: unknown;
    let a: unknown;
    if ("s" in o) {
      s = o.s;
      a = o.a;
      t = num(o.lu) ? o.lu * 1000 : num(o.lc) ? o.lc * 1000 : Number.NaN;
    } else {
      s = o.state;
      a = o.attributes;
      t = Date.parse(String(o.last_updated ?? o.last_changed ?? ""));
    }
    if (typeof s !== "string" || !Number.isFinite(t)) continue;
    parsed.push({ t, s, ...(keep ? { a: pick(a, keep) } : {}) });
  }
  parsed.sort((x, y) => x.t - y.t);
  let prev: Record<string, unknown> | null = keep ? {} : null;
  for (const p of parsed) {
    const a = keep ? (p.a ?? prev) : null;
    const n = tr.t.length;
    if (n && tr.s[n - 1] === p.s && same(tr.a[n - 1]!, a)) continue;
    tr.t.push(p.t);
    tr.s.push(p.s);
    tr.a.push(a);
    prev = a;
  }
  return tr;
}

/** Every entity's track from the answers of replayRequests (merged). */
export function parseTracks(answers: readonly unknown[], entities: readonly string[]): Record<string, Track> {
  const out: Record<string, Track> = {};
  for (const e of new Set(entities)) {
    const ans = answers.find((r) => r && typeof r === "object" && Array.isArray((r as Record<string, unknown>)[e]));
    const tr = parseTrack(ans, e);
    if (tr.t.length) out[e] = tr;
  }
  return out;
}

/** Rows kept, over all tracks (to say how much is held). */
export const trackRows = (tracks: Record<string, Track>) => Object.values(tracks).reduce((n, tr) => n + tr.t.length, 0);

/** The row in force at `t` (the last one at or before it); the first row when `t` is before all of them; -1 for an empty track. */
export function indexAt(tr: Track, t: number): number {
  if (!tr.t.length) return -1;
  let lo = 0;
  let hi = tr.t.length - 1;
  if (t < tr.t[0]!) return 0;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (tr.t[mid]! <= t) lo = mid;
    else hi = mid - 1;
  }
  return lo;
}

/** The entity as it was at row `i`: the live one's other attributes (name, supported modes…) with the old state and drawn attributes. */
export function entityAt(entity: string, tr: Track, i: number, live: HassEntity | undefined): HassEntity {
  const keep = REPLAY_ATTRS[domainOf(entity)] ?? [];
  const attributes: Record<string, unknown> = { ...(live?.attributes ?? {}) };
  for (const k of keep) delete attributes[k];
  Object.assign(attributes, tr.a[i] ?? {});
  const at = new Date(tr.t[i]!).toISOString();
  return { entity_id: entity, state: tr.s[i]!, attributes, last_changed: at, last_updated: at } as HassEntity;
}

/**
 * The replayed states at a time, reusing the same objects while an entity's row does not change (so the card's
 * «did it change?» checks see only real changes while scrubbing).
 */
export class ReplayStates {
  private memo = new Map<string, { i: number; e: HassEntity }>();
  constructor(
    readonly tracks: Record<string, Track>,
    readonly start: number,
    readonly end: number,
  ) {}

  at(t: number, live: Record<string, HassEntity>): Record<string, HassEntity> {
    const out: Record<string, HassEntity> = {};
    for (const [id, tr] of Object.entries(this.tracks)) {
      const i = indexAt(tr, t);
      if (i < 0) continue;
      const m = this.memo.get(id);
      if (m && m.i === i) out[id] = m.e;
      else {
        const e = entityAt(id, tr, i, live[id]);
        this.memo.set(id, { i, e });
        out[id] = e;
      }
    }
    return out;
  }
}

/** sun.sun at a time from the location (elevation and azimuth computed, rising / setting kept from the live one). */
export function sunAt(t: number, lat: number, lon: number, live?: HassEntity): HassEntity {
  const p = solarPosition(t, lat, lon);
  const elevation = Math.round(p.elevation * 100) / 100;
  const azimuth = Math.round(p.azimuth * 100) / 100;
  const at = new Date(t).toISOString();
  return {
    entity_id: "sun.sun",
    state: elevation > -0.833 ? "above_horizon" : "below_horizon",
    attributes: { ...(live?.attributes ?? {}), elevation, azimuth },
    last_changed: at,
    last_updated: at,
  } as HassEntity;
}

/** A time on the slider's grid within [start, end]. */
export function snapTime(t: number, start: number, end: number, step = REPLAY_STEP_MS): number {
  const c = Math.max(start, Math.min(end, t));
  const s = start + Math.round((c - start) / step) * step;
  return Math.max(start, Math.min(end, s));
}

/** The next play time after `elapsed` ms of play (stops at the end). */
export function playNext(t: number, elapsedMs: number, end: number): { t: number; done: boolean } {
  const next = t + elapsedMs * PLAY_RATE;
  return next >= end ? { t: end, done: true } : { t: next, done: false };
}
