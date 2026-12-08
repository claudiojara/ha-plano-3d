/**
 * Christmas mode (`xmas:`): a room-wide switch for the Christmas extras (presents piling up under the tree,
 * snow and frost on the windows, a countdown chip). Every date here is read in Home Assistant's time zone, never
 * the browser's, so every screen counts the same day. Pure functions only (the 3D and the chip use them).
 *
 * `xmas: true` follows the date (1-30 Dec, the same window as `seasonal: xmas`); `xmas: { entity }` follows an
 * on/off entity instead (e.g. an input_boolean that an automation turns on for the season and anyone can turn
 * off); `music:` names the media player that plays the Christmas music (or a binary_sensor that is on while it plays).
 */
import { seasonFor } from "./season";

export interface XmasConfig {
  /** on/off entity that switches the mode (input_boolean, switch, binary_sensor); omitted: by date */
  entity?: string;
  /** media player of the Christmas music (or a binary_sensor on while it plays): while it plays, the Christmas lights pulse */
  music?: string;
  /** lights whose halo pulses with the Christmas lights while the music plays */
  halos?: string[];
  /**
   * the shared midnight signal (an input_button, an input_datetime, or a timestamp sensor with the press time, e.g. a
   * mirrored one): each new value sends the sleigh over the roof
   */
  moment?: string;
  /** sensor with the halo lights' real colors while the music plays (live-color.ts); drawn instead of their HA state */
  live_color?: string;
  /**
   * the prefix a mirrored house puts before the halo lights' object ids: a halo light.<prefix><object> takes the
   * live_color sample of light.<object> (the source house's id) when the sensor has none under its own id
   */
  live_color_prefix?: string;
}

const ENTITY = /^(input_boolean|switch|binary_sensor)\.[a-z0-9_]+$/;
const MUSIC = /^(media_player|binary_sensor)\.[a-z0-9_]+$/;
const LIGHT = /^light\.[a-z0-9_]+$/;
const MOMENT = /^(input_button|input_datetime|button|sensor)\.[a-z0-9_]+$/;
const SENSOR = /^sensor\.[a-z0-9_]+$/;
const PREFIX = /^[a-z0-9_]+$/;
const XMAS_KEYS = ["entity", "music", "halos", "moment", "live_color", "live_color_prefix"];

/** `xmas:` from the YAML: omitted / false = off, true = by date, { entity?, music? }. Throws on invalid input. */
export function resolveXmas(v: unknown): XmasConfig | null {
  if (v === undefined || v === null || v === false) return null;
  if (v === true) return {};
  if (typeof v !== "object" || Array.isArray(v)) throw new Error("`xmas` must be true, false or { entity, music, halos, moment, live_color, live_color_prefix }");
  const o = v as Record<string, unknown>;
  const bad = Object.keys(o).filter((k) => !XMAS_KEYS.includes(k));
  if (bad.length) throw new Error(`\`xmas\` only takes ${XMAS_KEYS.join(", ")} (not ${bad.join(", ")})`);
  const out: XmasConfig = {};
  if (o.entity !== undefined) {
    if (typeof o.entity !== "string" || !ENTITY.test(o.entity)) throw new Error("`xmas.entity` must be an input_boolean, switch or binary_sensor");
    out.entity = o.entity;
  }
  if (o.music !== undefined) {
    if (typeof o.music !== "string" || !MUSIC.test(o.music)) throw new Error("`xmas.music` must be a media_player or a binary_sensor");
    out.music = o.music;
  }
  if (o.halos !== undefined) {
    if (!Array.isArray(o.halos) || !o.halos.length || !o.halos.every((h) => typeof h === "string" && LIGHT.test(h))) throw new Error("`xmas.halos` must be a list of lights (light.*)");
    out.halos = [...(o.halos as string[])];
  }
  if (o.moment !== undefined) {
    if (typeof o.moment !== "string" || !MOMENT.test(o.moment)) throw new Error("`xmas.moment` must be an input_button, input_datetime, button or (timestamp) sensor");
    out.moment = o.moment;
  }
  if (o.live_color !== undefined) {
    if (typeof o.live_color !== "string" || !SENSOR.test(o.live_color)) throw new Error("`xmas.live_color` must be a sensor");
    out.live_color = o.live_color;
  }
  if (o.live_color_prefix !== undefined) {
    if (typeof o.live_color_prefix !== "string" || !PREFIX.test(o.live_color_prefix)) throw new Error("`xmas.live_color_prefix` must be an object-id prefix (lowercase letters, digits, _)");
    out.live_color_prefix = o.live_color_prefix;
  }
  return out;
}

/**
 * Does the Christmas music play: a media player in `playing`, or a binary_sensor in `on` (for a house that only sees
 * the music through a mirrored sensor, e.g. an MQTT bridge that carries no media players). Off without `music`.
 */
export function musicPlaying(music: string | undefined, states: Record<string, { state: string } | undefined>): boolean {
  if (!music) return false;
  return states[music]?.state === (music.startsWith("binary_sensor.") ? "on" : "playing");
}

/**
 * The song the Christmas music plays: the `music` entity's media_title / media_artist while it plays, whatever its
 * domain (a mirrored binary_sensor can carry them as attributes). Null while it does not play or has no title.
 */
export function musicNow(music: string | undefined, states: Record<string, { state: string; attributes?: Record<string, unknown> } | undefined>): { title: string; artist?: string } | null {
  if (!music || !musicPlaying(music, states)) return null;
  const a = states[music]?.attributes ?? {};
  const title = typeof a.media_title === "string" ? a.media_title.trim() : "";
  if (!title) return null;
  const artist = typeof a.media_artist === "string" ? a.media_artist.trim() : "";
  return artist ? { title, artist } : { title };
}

/** Is the mode on: the entity's explicit "on", or (without one) a date between 1 and 30 Dec. */
export function xmasOn(cfg: XmasConfig | null, states: Record<string, { state: string } | undefined>, date: Date, timeZone?: string): boolean {
  if (!cfg) return false;
  if (cfg.entity) return states[cfg.entity]?.state === "on";
  return seasonFor(date, { timeZone }) === "xmas";
}

interface Parts {
  y: number;
  m: number;
  d: number;
  hh: number;
  mm: number;
  ss: number;
}

/** Calendar date and time of day of `date` in `timeZone` (the browser's when omitted or unknown). */
function partsIn(date: Date, timeZone?: string): Parts {
  if (timeZone) {
    try {
      const f = new Intl.DateTimeFormat("en-US", { timeZone, year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric", second: "numeric", hourCycle: "h23" });
      const p: Record<string, number> = {};
      for (const x of f.formatToParts(date)) if (x.type !== "literal") p[x.type] = Number(x.value);
      if (p.year && p.month && p.day) return { y: p.year, m: p.month, d: p.day, hh: p.hour % 24, mm: p.minute, ss: p.second };
    } catch {
      // unknown time zone: the browser's
    }
  }
  return { y: date.getFullYear(), m: date.getMonth() + 1, d: date.getDate(), hh: date.getHours(), mm: date.getMinutes(), ss: date.getSeconds() };
}

/** "YYYY-MM-DD" in HA's time zone: changes exactly at HA's midnight (to know when to redraw by date). */
export function dayKey(date: Date, timeZone?: string): string {
  const p = partsIn(date, timeZone);
  return `${p.y}-${String(p.m).padStart(2, "0")}-${String(p.d).padStart(2, "0")}`;
}

export type Countdown = { kind: "days"; days: number } | { kind: "clock"; seconds: number } | { kind: "christmas" };

/**
 * What the chip says: whole days left to midnight between the 24th and the 25th ("Faltan 17 días" on 8 Dec), the
 * seconds left during the last hour (shown as mm:ss), Christmas Day itself, and nothing after it.
 */
export function countdown(date: Date, timeZone?: string): Countdown | null {
  const p = partsIn(date, timeZone);
  if (p.m === 12 && p.d === 25) return { kind: "christmas" };
  if (p.m === 12 && p.d > 25) return null;
  const days = Math.round((Date.UTC(p.y, 11, 25) - Date.UTC(p.y, p.m - 1, p.d)) / 86_400_000);
  if (days === 1 && p.hh === 23) return { kind: "clock", seconds: 3600 - (p.mm * 60 + p.ss) };
  return { kind: "days", days };
}

/** 90 -> "01:30" (the last hour's clock). */
export function formatClock(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  return `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
}

/** A Christmas tree's size against the default one: `width` across (branches and the presents around it), `height` up. */
export interface TreeSize {
  width: number;
  height: number;
}

/**
 * The scale of a tree's root (`tree`) and the correction for the presents group inside it (`gifts`): the tree takes
 * `base` (0.32 on furniture, else 1) times its size, width across and height up; the presents end up scaled by the
 * width alone on every axis, so their rings follow the narrower branches and the boxes keep their shape.
 */
export function treeScale(size: TreeSize | undefined, base: number): { tree: [number, number, number]; gifts: [number, number, number] } {
  const w = base * (size?.width ?? 1);
  const h = base * (size?.height ?? 1);
  return { tree: [w, h, w], gifts: [1, w / h, 1] };
}

export interface Gifts {
  count: number;
  opened: boolean;
}

/** Presents under the tree: one more each day of December up to 24, all opened from the 25th; null out of December. */
export function giftsFor(date: Date, timeZone?: string): Gifts | null {
  const p = partsIn(date, timeZone);
  if (p.m !== 12 || p.d > 30) return null;
  return p.d >= 25 ? { count: 24, opened: true } : { count: p.d, opened: false };
}

export interface GiftSpot {
  /** centre on the floor (tree-local metres; the tree stands at 0,0) and the height it rests at */
  x: number;
  z: number;
  y: number;
  /** box size */
  w: number;
  h: number;
  d: number;
  /** turn about the vertical axis (radians) */
  rot: number;
  /** palette indexes: paper and ribbon */
  color: number;
  ribbon: number;
}

/** Deterministic 0..1 from an index (no Math.random: every screen draws the same pile). */
const hash = (i: number, salt: number) => {
  const s = Math.sin(i * 127.1 + salt * 311.7) * 43758.5453;
  return s - Math.floor(s);
};

// ring slots, in an order that keeps a small pile balanced round the tree
const INNER = [0, 4, 2, 6, 1, 5, 3, 7];
const OUTER = [0, 5, 8, 3, 10, 1, 6, 9, 4, 2, 7];
const STACK = [0, 2, 4, 6, 8];
export const GIFT_COLORS = [0xc23030, 0x2f5fc0, 0x2e8a4a, 0xe8c25a, 0x8a3fb0, 0xd8dde4];
export const RIBBON_COLORS = [0xf0d070, 0xf4f4f4, 0xe04040, 0x2e8a4a];

/**
 * Where each present goes (the first `count` of a fixed pile, so yesterday's presents keep their place): 8 round
 * the pot, 11 further out under the lowest branches, then 5 stacked on the outer ones.
 */
export function giftLayout(count: number): GiftSpot[] {
  const out: GiftSpot[] = [];
  const box = (i: number, x: number, z: number, y: number, scale: number): GiftSpot => ({
    x,
    z,
    y,
    w: (0.11 + hash(i, 1) * 0.08) * scale,
    h: (0.07 + hash(i, 2) * 0.09) * scale,
    d: (0.1 + hash(i, 3) * 0.07) * scale,
    rot: (hash(i, 4) - 0.5) * 1.4,
    color: Math.floor(hash(i, 5) * GIFT_COLORS.length),
    ribbon: Math.floor(hash(i, 6) * RIBBON_COLORS.length),
  });
  const ring = (n: number, r: number, slot: number, offset: number) => {
    const a = offset + (slot / n) * Math.PI * 2;
    return [Math.cos(a) * r, Math.sin(a) * r] as const;
  };
  for (let i = 0; i < Math.min(count, 24); i++) {
    if (i < 8) {
      const [x, z] = ring(8, 0.44, INNER[i], Math.PI / 2);
      out.push(box(i, x, z, 0, 1));
    } else if (i < 19) {
      const [x, z] = ring(11, 0.68, OUTER[i - 8], Math.PI / 2 + 0.2);
      out.push(box(i, x, z, 0, 1.05));
    } else {
      const base = out[8 + STACK[i - 19]];
      out.push(box(i, base.x, base.z, base.h + 0.018, 0.7)); // on its lid
    }
  }
  return out;
}

export interface GiftBox {
  kind: "paper" | "ribbon" | "lid" | "tissue";
  /** size (x, y, z) and centre (tree-local metres), and the turn about the vertical axis */
  size: [number, number, number];
  pos: [number, number, number];
  rot: number;
}

/**
 * The boxes of one present: wrapped (paper, a ribbon cross and the lid on top), or opened on Christmas Day (no
 * ribbon over the top, tissue paper sticking out and the lid on the floor beside it).
 */
export function giftBoxes(g: GiftSpot, opened: boolean): GiftBox[] {
  const { x, y, z, w, h, d, rot } = g;
  const paper: GiftBox = { kind: "paper", size: [w, h, d], pos: [x, y + h / 2, z], rot };
  const lidSize: [number, number, number] = [w + 0.012, 0.02, d + 0.012];
  if (!opened)
    return [
      paper,
      { kind: "ribbon", size: [w + 0.004, h + 0.004, 0.022], pos: [x, y + h / 2, z], rot },
      { kind: "ribbon", size: [0.022, h + 0.004, d + 0.004], pos: [x, y + h / 2, z], rot },
      { kind: "lid", size: lidSize, pos: [x, y + h + 0.008, z], rot },
    ];
  // local +x turned by `rot` about the vertical axis
  const dist = w / 2 + lidSize[0] / 2 + 0.02;
  return [
    paper,
    { kind: "tissue", size: [w * 0.6, 0.04, d * 0.6], pos: [x, y + h + 0.012, z], rot: rot + 0.3 },
    { kind: "lid", size: lidSize, pos: [x + Math.cos(rot) * dist, 0.01, z - Math.sin(rot) * dist], rot: rot + 0.5 },
  ];
}

/** The chip's aria-live: polite, but off while it counts seconds (a screen reader would read it every second). */
export function countdownLive(c: Countdown | null): "polite" | "off" {
  return c?.kind === "clock" ? "off" : "polite";
}

const NO_VALUE = ["unavailable", "unknown", ""];

/** How old a press may be and still fly the sleigh (ms): a screen that wakes up later draws nothing. */
export const MOMENT_FRESH_MS = 90_000;

/** A Home Assistant timestamp with its offset (an input_button's state: when it was pressed). */
const STAMP = /^\d{4}-\d\d-\d\dT\d\d:\d\d(:\d\d(\.\d+)?)?([+-]\d\d:\d\d|Z)$/;

/**
 * The midnight signal fired: its entity changed from a value seen before to a new real one (a press of the
 * input_button, a new input_datetime). Never on first sight (a page opened later) nor back from unavailable, so
 * every open screen draws the sleigh once, together, and none of them acts on Home Assistant. With `now`, only a
 * fresh change: the value's own time (an input_button's press), else the entity's `changedAt` (last_changed),
 * within MOMENT_FRESH_MS either way (a tablet whose connection dropped gets the press hours later: no sleigh).
 */
export function momentFired(prev: string | undefined, next: string | undefined, now?: number, changedAt?: string): boolean {
  if (prev === undefined || next === undefined || prev === next) return false;
  if (NO_VALUE.includes(prev) || NO_VALUE.includes(next)) return false;
  if (now === undefined) return true;
  const at = STAMP.test(next) ? Date.parse(next) : changedAt ? Date.parse(changedAt) : Number.NaN;
  return Math.abs(now - at) < MOMENT_FRESH_MS;
}

/** How long the sleigh takes to cross (ms). */
export const SLEIGH_MS = 20000;

/** Where in the flight (fraction of SLEIGH_MS) the sleigh passes over the tree: its star flashes, the presents open. */
export const FINALE_K = 0.45;

/**
 * The presents while the sleigh flies on the 25th: still wrapped until its finale over the tree, opened from then
 * on (`launchedAt`: when that flight started). `awaiting`: the midnight press is due and no flight has started
 * yet (see awaitingMoment), so they stay wrapped. Any other day, or without a flight, they are what giftsFor says.
 */
export function giftsDuringMoment(g: Gifts | null, launchedAt: number | undefined, now: number, awaiting = false): Gifts | null {
  if (!g?.opened) return g;
  const shut = { count: 24, opened: false };
  if (launchedAt === undefined) return awaiting ? shut : g;
  const t = now - launchedAt;
  return t >= 0 && t < FINALE_K * SLEIGH_MS ? shut : g;
}

/** The first two minutes of Christmas Day (HA's time zone): the midnight automation is about to send the sleigh. */
export function awaitingMoment(date: Date, timeZone?: string): boolean {
  const p = partsIn(date, timeZone);
  return p.m === 12 && p.d === 25 && p.hh === 0 && p.mm < 2;
}
