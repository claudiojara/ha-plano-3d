/**
 * "Modo vivo": every few minutes something happens in the 3D room (display only): the printer prints,
 * a board game appears on the table, the TV turns on, someone reads on the sofa, a mug steams, a phone
 * lights up, or a pet walks in, sits on the rug and leaves. The board games and the pets come from the
 * `live:` config (a generic board game, a cat and a dog when omitted). Pure parts: the config, the seeded
 * scheduler and the pets' path. The scene builds each event lazily and disposes it after.
 */
import type { Rng } from "./simulation";

/** Board game looks: hex tiles (a settlers-like game), square tiles with an app tablet, an open scenario book with standees. */
export const GAME_MODELS = ["hex", "tiles", "book"] as const;
/** Pet looks: a long-haired cat, a small terrier, a tiny big-eared puppy. */
export const PET_MODELS = ["cat", "dog", "puppy"] as const;
export type GameModel = (typeof GAME_MODELS)[number];
export type PetModel = (typeof PET_MODELS)[number];

/** Built-in events, in menu order around the configured games and pets. */
export const BUILTIN_EVENTS = ["printer", "tv", "lectura", "taza", "telefono"] as const;

export type LiveEvent =
  | { id: string; kind: "builtin"; name?: undefined; icon?: undefined }
  | { id: string; kind: "game"; model: GameModel; name?: string; icon?: string }
  | { id: string; kind: "pet"; model: PetModel; name?: string; icon?: string };

export interface LiveConfig {
  games: Extract<LiveEvent, { kind: "game" }>[];
  pets: Extract<LiveEvent, { kind: "pet" }>[];
}

/** What `live:` omitted means: one board game, a cat and a dog (named in the card's language). */
export const DEFAULT_LIVE: LiveConfig = {
  games: [{ id: "game", kind: "game", model: "hex" }],
  pets: [
    { id: "cat", kind: "pet", model: "cat" },
    { id: "dog", kind: "pet", model: "dog" },
  ],
};

/** Every event in menu order: printer, the games, TV, reading, mug, phone, the pets. */
export function liveEvents(cfg: LiveConfig = DEFAULT_LIVE): LiveEvent[] {
  const b = (id: string): LiveEvent => ({ id, kind: "builtin" });
  return [b("printer"), ...cfg.games, b("tv"), b("lectura"), b("taza"), b("telefono"), ...cfg.pets];
}

const DEFAULT_IDS = liveEvents().map((e) => e.id);

/** Menu icons: the configured one, else by look. */
export function liveIcon(ev: LiveEvent): string {
  if (ev.icon) return ev.icon;
  if (ev.kind === "game") return { hex: "mdi:dice-multiple", tiles: "mdi:cards-outline", book: "mdi:sword-cross" }[ev.model];
  if (ev.kind === "pet") return { cat: "mdi:cat", dog: "mdi:dog", puppy: "mdi:dog-side" }[ev.model];
  return { printer: "mdi:printer-3d-nozzle", tv: "mdi:television-play", lectura: "mdi:book-open-page-variant", taza: "mdi:coffee", telefono: "mdi:cellphone-message" }[ev.id] ?? "mdi:home-heart";
}

const obj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);

/**
 * `live: { games: [{ id, name?, model, icon? }], pets: [{ id, name?, model, icon? }] }`. Omitted: DEFAULT_LIVE;
 * an omitted list: its default; an empty list: none. Ids are lowercase words, unique, not a built-in event's.
 */
export function resolveLive(cfg: unknown): LiveConfig {
  if (cfg === undefined || cfg === null) return DEFAULT_LIVE;
  if (!obj(cfg)) throw new Error("`live` must be a mapping { games: [...], pets: [...] }");
  for (const k of Object.keys(cfg)) if (k !== "games" && k !== "pets") throw new Error(`live.${k} is unknown (use games, pets)`);
  const seen = new Set<string>(BUILTIN_EVENTS);
  const list = <M extends string>(key: "games" | "pets", models: readonly M[]) => {
    const v = cfg[key];
    if (!Array.isArray(v)) throw new Error(`live.${key} must be a list of { id, name, model }`);
    return v.map((e, i) => {
      const at = `live.${key}[${i}]`;
      if (!obj(e)) throw new Error(`${at} must be { id, name, model }`);
      if (typeof e.id !== "string" || !/^[a-z0-9_]+$/.test(e.id)) throw new Error(`${at}.id must be a lowercase word (a-z, 0-9, _)`);
      if (seen.has(e.id)) throw new Error(`${at}.id "${e.id}" is already used (built-in events: ${BUILTIN_EVENTS.join(", ")})`);
      seen.add(e.id);
      if (!models.includes(e.model as M)) throw new Error(`${at}.model must be one of ${models.join(", ")}`);
      if (e.name !== undefined && (typeof e.name !== "string" || !e.name.trim())) throw new Error(`${at}.name must be a text`);
      if (e.icon !== undefined && (typeof e.icon !== "string" || !e.icon.includes(":"))) throw new Error(`${at}.icon must be an icon like mdi:cat`);
      return { id: e.id, model: e.model as M, ...(e.name !== undefined ? { name: e.name as string } : {}), ...(e.icon !== undefined ? { icon: e.icon as string } : {}) };
    });
  };
  return {
    games: cfg.games === undefined ? DEFAULT_LIVE.games : list("games", GAME_MODELS).map((g) => ({ ...g, kind: "game" as const })),
    pets: cfg.pets === undefined ? DEFAULT_LIVE.pets : list("pets", PET_MODELS).map((p) => ({ ...p, kind: "pet" as const })),
  };
}

export interface LiveContext {
  simulating: boolean;
  /** a script action of the card is running (not counting `stop_with` scripts) */
  busy: boolean;
  /** ms since the user last changed a mode/scene (or interacted) */
  sinceUserMs: number;
  /** the user started an Impresora print */
  printing: boolean;
  hidden: boolean;
  powerSaving: boolean;
  tvOn: boolean;
  /** Modo vivo is on (random events); false: only "Lanzar evento" runs (default true) */
  auto?: boolean;
  /** event ids this room has a place for (absent: the default events) */
  supported?: readonly string[];
}

export interface LiveAction {
  start?: { id: string; durationMs: number };
  stop?: string;
}

const MIN_DELAY = 3 * 60_000;
const SPREAD = 4 * 60_000;
const RETRY = 30_000;

/** One event at a time, every 3–7 min, lasting 60–180 s; deterministic for a given RNG. */
export class LiveScheduler {
  /** running event; `manual`: started from "Lanzar evento" */
  current?: { id: string; until: number; manual?: boolean };
  private nextAt: number;
  private lastTick: number;

  constructor(
    private rng: Rng,
    now: number,
  ) {
    this.nextAt = now + this.delay();
    this.lastTick = now;
  }

  private delay() {
    return MIN_DELAY + Math.round(this.rng() * SPREAD);
  }

  tick(now: number, ctx: LiveContext): LiveAction | null {
    const dt = Math.max(0, now - this.lastTick);
    this.lastTick = now;
    if (this.current) {
      const id = this.current.id;
      if (ctx.powerSaving || ctx.simulating || now >= this.current.until) {
        this.current = undefined;
        this.nextAt = now + this.delay();
        return { stop: id };
      }
      return null;
    }
    // paused: the countdown does not run while hidden, saving power or with Modo vivo off
    if (ctx.hidden || ctx.powerSaving || ctx.auto === false) {
      this.nextAt += dt;
      return null;
    }
    if (now < this.nextAt) return null;
    if (ctx.simulating || ctx.busy || ctx.sinceUserMs < 60_000) {
      this.nextAt = now + RETRY;
      return null;
    }
    const pool = (ctx.supported ?? DEFAULT_IDS).filter((id) => !(id === "printer" && ctx.printing) && !(id === "tv" && ctx.tvOn));
    if (!pool.length) {
      this.nextAt = now + this.delay();
      return null;
    }
    const id = pool[Math.min(pool.length - 1, Math.floor(this.rng() * pool.length))];
    const durationMs = this.duration();
    this.current = { id, until: now + durationMs };
    return { start: { id, durationMs } };
  }

  private duration() {
    return 60_000 + Math.round(this.rng() * 120) * 1000;
  }

  blocked(id: string, ctx: LiveContext): boolean {
    return liveBlocked(id, ctx);
  }

  /** "Lanzar evento": starts `id` now (normal duration), replacing the running one; it then ends like any event. */
  launch(id: string, now: number, ctx: LiveContext): LiveAction | null {
    if (this.blocked(id, ctx)) return null;
    const stop = this.current?.id;
    const durationMs = this.duration();
    this.current = { id, until: now + durationMs, manual: true };
    this.lastTick = now;
    return { stop, start: { id, durationMs } };
  }

  /** Ends the running event on request (tap it again); the countdown restarts. Returns its id. */
  end(now: number): string | null {
    const id = this.current?.id ?? null;
    if (!id) return null;
    this.current = undefined;
    this.nextAt = now + this.delay();
    return id;
  }

  /** The user did something: a random event ends (the scene fades it out); a launched one keeps going. Returns true if one ended. */
  interrupt(now: number): boolean {
    if (!this.current || this.current.manual) return false;
    return this.end(now) !== null;
  }
}

/** "Lanzar evento" cannot run it now: unknown, the printer/TV is in use, or tick() would stop it at once. */
export function liveBlocked(id: string, ctx: LiveContext): boolean {
  if (!(ctx.supported ?? DEFAULT_IDS).includes(id)) return true;
  if (ctx.simulating || ctx.powerSaving) return true;
  return (id === "printer" && ctx.printing) || (id === "tv" && ctx.tvOn);
}

/**
 * Validates `live_scenes:` ({ <event id>: scene.x }) against the events (`ids`): the real HA scene applied when
 * that event starts, only with "Modo vivo → luces reales". Omitted = none (and that option is not offered).
 * `lenient` (no `live:` in the config): an unknown id is dropped instead of rejected, so configs written when
 * the board games and pets were built in (their ids) keep loading.
 */
export function resolveLiveScenes(cfg: unknown, ids: readonly string[] = DEFAULT_IDS, lenient = false): Record<string, string> {
  if (cfg === undefined || cfg === null) return {};
  if (typeof cfg !== "object" || Array.isArray(cfg)) throw new Error("`live_scenes` must be a mapping { <Modo vivo event>: scene.* }");
  const out: Record<string, string> = {};
  for (const [id, scene] of Object.entries(cfg)) {
    if (!ids.includes(id)) {
      if (lenient && /^[a-z0-9_]+$/.test(id)) continue;
      throw new Error(`live_scenes.${id}: unknown Modo vivo event (one of ${ids.join(", ")})`);
    }
    if (typeof scene !== "string" || !scene.startsWith("scene.")) throw new Error(`live_scenes.${id} must be a scene entity (scene.*)`);
    out[id] = scene;
  }
  return out;
}

// ---------- pets ----------

const len = (a: [number, number], b: [number, number]) => Math.hypot(b[0] - a[0], b[1] - a[1]);
const pathLength = (path: [number, number][]) => path.slice(1).reduce((s, p, i) => s + len(path[i], p), 0);

function along(IN: [number, number][], PATH_LEN: number, s: number): { x: number; y: number; heading: number } {
  let rest = Math.max(0, Math.min(PATH_LEN, s));
  for (let i = 1; i < IN.length; i++) {
    const l = len(IN[i - 1], IN[i]);
    if (rest <= l || i === IN.length - 1) {
      const k = Math.min(1, rest / l);
      const [a, b] = [IN[i - 1], IN[i]];
      return { x: a[0] + (b[0] - a[0]) * k, y: a[1] + (b[1] - a[1]) * k, heading: Math.atan2(b[1] - a[1], b[0] - a[0]) };
    }
    rest -= l;
  }
  return { x: IN[0][0], y: IN[0][1], heading: 0 };
}

export interface PetPose {
  x: number;
  y: number;
  /** direction of travel in the room's x/y plane (radians) */
  heading: number;
  state: "walk" | "sit";
  /** gait phase (radians) for the leg swing; constant while sitting */
  gait: number;
}

const smooth = (x: number) => x * x * (3 - 2 * x);

/**
 * Where a pet is `t` ms into an event of `duration` ms along the room's `path` (waypoints from outside the
 * room to where it sits): walk in (30 %), sit (40 %), walk out (30 %).
 */
export function petPose(t: number, duration: number, path: [number, number][]): PetPose {
  const PATH_LEN = pathLength(path);
  const k = Math.max(0, Math.min(1, t / duration));
  if (k < 0.3) {
    const s = smooth(k / 0.3) * PATH_LEN;
    return { ...along(path, PATH_LEN, s), state: "walk", gait: s * 14 };
  }
  if (k <= 0.7) {
    const p = along(path, PATH_LEN, PATH_LEN);
    return { ...p, heading: Math.PI / 2 + 0.6, state: "sit", gait: PATH_LEN * 14 };
  }
  const s = (1 - smooth((k - 0.7) / 0.3)) * PATH_LEN;
  const p = along(path, PATH_LEN, s);
  return { ...p, heading: p.heading + Math.PI, state: "walk", gait: (2 * PATH_LEN - s) * 14 };
}
