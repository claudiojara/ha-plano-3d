/**
 * «Repetir el día» › Descargar: the replayed day as a file (`plano-3d-dia-YYYY-MM-DD.json`) that redraws the room
 * with no Home Assistant: the card's resolved room config (without hosts, URLs, tokens nor the parts the 3D does not
 * draw), the time range, HA's time zone and the home's location (for the sun), the plan's orientation, the packed
 * per-entity tracks replay.ts builds (the weather's among them) and a small snapshot of the other attributes the
 * 3D reads (names, colour modes, WLED companions). `replayFromFile` reads it back, validated. Pure.
 *
 * It is the person's own file, but it holds the home's approximate location and its entity ids (README «Descargar»).
 */
import type { ResolvedConfig } from "./layout";
import { PLAY_RATE, ReplayStates, type Track } from "./replay";
import type { HassEntity } from "./types";
import { companionEntities } from "./wled";

export const DAY_FORMAT = "plano-3d-day";
export const DAY_VERSION = 1;

export interface DayFile {
  format: typeof DAY_FORMAT;
  version: typeof DAY_VERSION;
  /** when the file was made (ISO) */
  created: string;
  /** the replayed range, epoch ms */
  start: number;
  end: number;
  /** HA's time zone (core config), null when unknown: the times and the date are shown in it */
  time_zone: string | null;
  /** the user's number format in HA (`hass.locale.number_format`), for the same numbers and times */
  number_format: string | null;
  /** HA's language (es / en …) */
  language: string;
  /** the home's approximate location (HA core config, two decimals ≈ 1 km), for the sun at each time; null: no sun */
  location: { latitude: number; longitude: number } | null;
  /** the plan's orientation for the sunlight (`sun.orientation`, degrees); null: sun off */
  orientation: number | null;
  /** the weather entity whose track drives the windows (rain, snow, fog) and the overlay; null: none */
  weather: string | null;
  /** the rain sensor's entity (its track wins over the weather for «open in the rain») */
  rain_sensor: string | null;
  /** the card's resolved config (what it renders from), stripped of hosts, URLs, tokens and non-drawn parts */
  config: ResolvedConfig;
  /** other attributes the 3D reads and the tracks do not carry (names, colour modes, WLED companions), at export time */
  base: Record<string, { state: string; attributes: Record<string, unknown> }>;
  /** the packed tracks (replay.ts), one per entity with history */
  tracks: Record<string, Track>;
}

// ---------- stripping ----------

/** Key names that may hold a host, address, URL or credential (snake_case; camelCase keys are compared as snake). */
const SECRET_KEY = /(^|_)(url|urls|uri|href|host|hosts|hostname|ip|ip_address|address|port|token|tokens|password|passwd|pass|secret|secrets|key|api_key|apikey|auth|authorization|bearer|cookie|ssid|webhook|webhook_id|mac)$/;
const snake = (k: string) => k.replace(/([a-z0-9])([A-Z])/g, "$1_$2").toLowerCase();
/** A key name that may hold a secret or an address. */
export const isSecretKey = (k: string) => SECRET_KEY.test(snake(k));
/** A string that is (or carries) an address or a credential: a URL with a scheme, an IP, an HA API path, a token. */
export function isSecretValue(v: string): boolean {
  return (
    /^[a-z][a-z0-9+.-]*:\/\//i.test(v) ||
    /\b\d{1,3}(\.\d{1,3}){3}\b/.test(v) ||
    /^\/(api|auth|local|hacsfiles)\//i.test(v) ||
    /[?&]((?:access_)?token|authSig|api_key)=/i.test(v) ||
    /^(Bearer|Basic)\s/i.test(v) ||
    /^eyJ[\w-]{10,}\.[\w-]{10,}\./.test(v) // a JWT
  );
}

/** A deep copy without the keys and string values that may be hosts, URLs or credentials (array items are dropped, not blanked). */
export function stripSecrets<T>(value: T): T {
  const walk = (v: unknown): unknown => {
    if (typeof v === "string") return isSecretValue(v) ? undefined : v;
    if (Array.isArray(v)) return v.map(walk).filter((x) => x !== undefined);
    if (v && typeof v === "object") {
      const out: Record<string, unknown> = {};
      for (const [k, x] of Object.entries(v as Record<string, unknown>)) {
        if (isSecretKey(k)) continue;
        const w = walk(x);
        if (w !== undefined) out[k] = w;
      }
      return out;
    }
    if (typeof v === "number" && !Number.isFinite(v)) return undefined;
    return v;
  };
  return walk(value) as T;
}

/**
 * The config that goes into the file: everything the scene draws from, without what only talks to Home Assistant
 * or another host (the camera, the Escenas actions and their scripts, real lights that follow the TV, Modo vivo's
 * scenes, the timer script) and with every host / URL / token-like key or value removed (WLED hosts above all).
 */
export function dayConfig(config: ResolvedConfig): ResolvedConfig {
  const { camera: _camera, actions: _actions, area: _area, tvLights: _tvLights, liveScenes: _liveScenes, timerScript: _timerScript, ...rest } = config;
  const kept: ResolvedConfig = { ...rest, camera: null, actions: [], tvLights: [], liveScenes: {}, timerScript: null };
  return stripSecrets(JSON.parse(JSON.stringify(kept)) as ResolvedConfig);
}

/** The attributes of the export-time snapshot (what the 3D, the markers and the panels read besides the tracks). */
export const BASE_ATTRS = [
  "friendly_name",
  "supported_color_modes",
  "supported_features",
  "device_class",
  "min_color_temp_kelvin",
  "max_color_temp_kelvin",
  "min_mireds",
  "max_mireds",
  "unit_of_measurement",
  "hvac_modes",
  "min",
  "max",
  "step",
  "icon",
] as const;

/** The entities whose snapshot goes into the file: the tracked ones and each light's WLED companions (not its IP). */
export function baseEntities(config: Pick<ResolvedConfig, "lights">, tracked: readonly string[]): string[] {
  const out = new Set(tracked);
  for (const l of config.lights) {
    const c = companionEntities(l.entity);
    for (const e of [c.speed, c.intensity, c.palette, c.leds]) out.add(e);
  }
  return [...out];
}

function baseSnapshot(ids: readonly string[], states: Record<string, HassEntity>): DayFile["base"] {
  const out: DayFile["base"] = {};
  for (const id of ids) {
    const st = states[id];
    if (!st) continue;
    const attributes: Record<string, unknown> = {};
    for (const k of BASE_ATTRS) if (st.attributes?.[k] !== undefined && st.attributes[k] !== null) attributes[k] = st.attributes[k];
    out[id] = stripSecrets({ state: isSecretValue(st.state) ? "unknown" : st.state, attributes });
  }
  return out;
}

export interface DayInput {
  config: ResolvedConfig;
  tracks: Record<string, Track>;
  start: number;
  end: number;
  /** the states the card shows live (for the snapshot) */
  states: Record<string, HassEntity>;
  timeZone?: string | null;
  numberFormat?: string | null;
  language?: string;
  latitude?: number;
  longitude?: number;
  /** now (ms), for `created` */
  now: number;
}

/** The file for a replayed day. */
export function buildDayFile(i: DayInput): DayFile {
  // two decimals (~1 km): enough for the sun, not the house's exact spot
  const r2 = (n: number) => Math.round(n * 100) / 100;
  const loc = typeof i.latitude === "number" && typeof i.longitude === "number" && Number.isFinite(i.latitude) && Number.isFinite(i.longitude) ? { latitude: r2(i.latitude), longitude: r2(i.longitude) } : null;
  const tracks: Record<string, Track> = {};
  for (const [id, tr] of Object.entries(i.tracks)) tracks[id] = { t: [...tr.t], s: tr.s.map((s) => (isSecretValue(s) ? "unknown" : s)), a: tr.a.map((a) => (a ? stripSecrets({ ...a }) : null)) };
  return {
    format: DAY_FORMAT,
    version: DAY_VERSION,
    created: new Date(i.now).toISOString(),
    start: i.start,
    end: i.end,
    time_zone: i.timeZone ?? null,
    number_format: i.numberFormat ?? null,
    language: i.language || "en",
    location: loc,
    orientation: i.config.sun ? i.config.sun.orientation : null,
    weather: i.config.weather,
    rain_sensor: i.config.rainSensor,
    config: dayConfig(i.config),
    base: baseSnapshot(baseEntities(i.config, Object.keys(tracks)), i.states),
    tracks,
  };
}

// ---------- reading ----------

const fail = (msg: string): never => {
  throw new Error(`Not a Plano 3D day file: ${msg}`);
};
const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const finite = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

function readTrack(id: string, v: unknown): Track {
  if (!isObj(v) || !Array.isArray(v.t) || !Array.isArray(v.s) || !Array.isArray(v.a)) return fail(`tracks["${id}"] must be { t: [...], s: [...], a: [...] }`);
  const { t, s, a } = v as { t: unknown[]; s: unknown[]; a: unknown[] };
  if (!t.length) return fail(`tracks["${id}"] is empty`);
  if (s.length !== t.length || a.length !== t.length) return fail(`tracks["${id}"]: t, s and a must have the same length`);
  for (let k = 0; k < t.length; k++) {
    if (!finite(t[k])) return fail(`tracks["${id}"].t[${k}] must be a time in ms`);
    if (k && (t[k] as number) < (t[k - 1] as number)) return fail(`tracks["${id}"].t must be in order`);
    if (typeof s[k] !== "string") return fail(`tracks["${id}"].s[${k}] must be a state (text)`);
    if (a[k] !== null && !isObj(a[k])) return fail(`tracks["${id}"].a[${k}] must be an object or null`);
  }
  return { t: t as number[], s: s as string[], a: a as (Record<string, unknown> | null)[] };
}

function checkConfig(c: unknown): ResolvedConfig {
  if (!isObj(c)) return fail("`config` is missing");
  const room = c.room;
  if (!isObj(room) || !isObj(room.size) || !finite(room.size.length) || !finite(room.size.depth) || !finite(room.size.height)) return fail("`config.room.size` must give length, depth and height");
  if (!isObj(room.camera)) return fail("`config.room.camera` is missing");
  if (!Array.isArray(c.lights)) return fail("`config.lights` must be a list");
  c.lights.forEach((l, i) => {
    if (!isObj(l) || typeof l.entity !== "string" || !Array.isArray(l.position) || l.position.length !== 3 || !l.position.every(finite) || typeof l.kind !== "string") fail(`config.lights[${i}] must be { entity, position: [x, y, z], kind }`);
  });
  for (const k of ["devices", "presence", "readings", "residents"] as const) if (!Array.isArray(c[k])) return fail(`\`config.${k}\` must be a list`);
  for (const k of ["ambience", "menu", "live", "dayNight"] as const) if (c[k] === undefined) return fail(`\`config.${k}\` is missing`);
  return c as unknown as ResolvedConfig;
}

export interface LoadedDay {
  day: DayFile;
  /** the replayed states at any time of the range */
  replay: ReplayStates;
  /** the snapshot as entities (what the card overlays the tracks on) */
  baseStates: Record<string, HassEntity>;
}

/**
 * Reads a day file (its text or the parsed object), validated: a clear error names what is wrong. A newer version
 * than this card knows is refused (it may mean something else).
 */
export function replayFromFile(json: unknown): LoadedDay {
  let v = json;
  if (typeof v === "string") {
    try {
      v = JSON.parse(v);
    } catch (e) {
      return fail(`it is not JSON (${(e as Error).message})`);
    }
  }
  if (!isObj(v)) return fail("expected an object");
  if (v.format !== DAY_FORMAT) return fail(`\`format\` must be "${DAY_FORMAT}"`);
  if (!finite(v.version) || !Number.isInteger(v.version) || v.version < 1) return fail("`version` must be a whole number");
  if (v.version > DAY_VERSION) return fail(`version ${v.version} is newer than this card reads (${DAY_VERSION}); update the card`);
  if (!finite(v.start) || !finite(v.end) || v.end <= v.start) return fail("`start` and `end` must be times in ms, start before end");
  if (v.end - v.start > 7 * 24 * 3600_000) return fail("the range is longer than a week");
  const tz = v.time_zone ?? null;
  if (tz !== null && typeof tz !== "string") return fail("`time_zone` must be text or null");
  if (typeof tz === "string") {
    try {
      new Intl.DateTimeFormat("en", { timeZone: tz });
    } catch {
      return fail(`unknown time zone "${tz}"`);
    }
  }
  const loc = v.location ?? null;
  if (loc !== null && (!isObj(loc) || !finite(loc.latitude) || !finite(loc.longitude) || Math.abs(loc.latitude) > 90 || Math.abs(loc.longitude) > 180)) return fail("`location` must be { latitude, longitude } or null");
  const orientation = v.orientation ?? null;
  if (orientation !== null && !finite(orientation)) return fail("`orientation` must be a number or null");
  const config = checkConfig(v.config);
  if (!isObj(v.tracks)) return fail("`tracks` must be an object");
  const tracks: Record<string, Track> = {};
  for (const [id, tr] of Object.entries(v.tracks)) {
    if (!/^[a-z_]+\.[a-z0-9_]+$/.test(id)) return fail(`"${id}" is not an entity id`);
    tracks[id] = readTrack(id, tr);
  }
  const base: DayFile["base"] = {};
  if (v.base !== undefined) {
    if (!isObj(v.base)) return fail("`base` must be an object");
    for (const [id, b] of Object.entries(v.base)) {
      if (!isObj(b) || typeof b.state !== "string" || !isObj(b.attributes)) return fail(`base["${id}"] must be { state, attributes }`);
      base[id] = { state: b.state, attributes: b.attributes };
    }
  }
  const str = (x: unknown) => (typeof x === "string" && x ? x : null);
  const day: DayFile = {
    format: DAY_FORMAT,
    version: DAY_VERSION,
    created: typeof v.created === "string" ? v.created : new Date(v.end).toISOString(),
    start: v.start,
    end: v.end,
    time_zone: tz,
    number_format: str(v.number_format),
    language: str(v.language) ?? "en",
    location: loc ? { latitude: loc.latitude as number, longitude: loc.longitude as number } : null,
    orientation,
    weather: str(v.weather),
    rain_sensor: str(v.rain_sensor),
    config,
    base,
    tracks,
  };
  const at = new Date(day.start).toISOString();
  const baseStates: Record<string, HassEntity> = {};
  for (const [id, b] of Object.entries(base)) baseStates[id] = { entity_id: id, state: b.state, attributes: { ...b.attributes }, last_changed: at, last_updated: at };
  return { day, replay: new ReplayStates(tracks, day.start, day.end), baseStates };
}

// ---------- names and times ----------

/** The calendar date (YYYY-MM-DD) of `ms` in a time zone (the browser's when none or unknown). */
export function dateIn(ms: number, timeZone?: string | null): string {
  const fmt = (tz?: string) => {
    const p = new Intl.DateTimeFormat("en-CA", { year: "numeric", month: "2-digit", day: "2-digit", ...(tz ? { timeZone: tz } : {}) }).formatToParts(new Date(ms));
    const g = (k: string) => p.find((x) => x.type === k)?.value ?? "";
    return `${g("year")}-${g("month")}-${g("day")}`;
  };
  try {
    return fmt(timeZone ?? undefined);
  } catch {
    return fmt();
  }
}

/** `plano-3d-dia-YYYY-MM-DD.<ext>`: the date the replayed range ends (the day it was downloaded), in HA's time zone. */
export const dayFileName = (end: number, timeZone: string | null | undefined, ext: string) => `plano-3d-dia-${dateIn(end, timeZone)}.${ext}`;

/** The day's video length (ms) at the replay's speed (one hour every two seconds: 24 h → 48 s). */
export const dayDuration = (start: number, end: number) => Math.round((end - start) / PLAY_RATE);

/** The replayed time at `ms` into the video (clamped to the range). */
export const dayTimeAt = (start: number, end: number, ms: number) => Math.max(start, Math.min(end, start + Math.max(0, ms) * PLAY_RATE));
