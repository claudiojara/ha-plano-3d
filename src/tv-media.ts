/**
 * The real TV (a media_player) on the 3D TV: what its screen shows while the real TV is on, the controls
 * its panel offers (only the features the entity really supports), the service calls those controls send,
 * and the same calls applied to a simulated state (SIMULACIÓN). A show or the camera the user picks in the
 * menu always wins; the real TV is what the 3D screen shows otherwise.
 *
 * `media` are companion players of the same TV (e.g. Music Assistant's player on the LG): when one is
 * playing, its title and artwork are shown, but power and volume always go to `entity`.
 */
import type { SimCall } from "./simulation";
import type { HassEntity } from "./types";

/** Id of the "real TV" picture in the scene (next to the show ids and the camera). */
export const REAL_TV_ID = "real";

export interface TvConfig {
  entity: string;
  media: string[];
  /** script that turns the TV on when the media_player cannot (e.g. an IR blaster); run with script.turn_on */
  power_on?: string;
  /** remote-control keys through webostv.button: true / false, or omitted = only for webOS TVs */
  remote?: boolean;
}

const isPlayer = (v: unknown): v is string => typeof v === "string" && /^media_player\.[a-z0-9_]+$/.test(v);

/** `tv: { entity, media? }` from the YAML; omitted or `false` = no real TV. Throws on invalid input. */
export function resolveTv(cfg: unknown): TvConfig | null {
  if (cfg === undefined || cfg === false || cfg === null) return null;
  if (typeof cfg !== "object" || Array.isArray(cfg)) throw new Error("`tv` must be { entity: media_player.x } or false");
  const c = cfg as Record<string, unknown>;
  if (!isPlayer(c.entity)) throw new Error("tv.entity must be a media_player entity");
  const media = c.media ?? [];
  if (!Array.isArray(media) || !media.every(isPlayer)) throw new Error("tv.media must be a list of media_player entities");
  const out: TvConfig = { entity: c.entity, media: [...media] };
  if (c.remote !== undefined) {
    if (typeof c.remote !== "boolean") throw new Error("tv.remote must be true or false");
    out.remote = c.remote;
  }
  if (c.power_on !== undefined) {
    if (typeof c.power_on !== "string" || !/^script\.[a-z0-9_]+$/.test(c.power_on)) throw new Error("tv.power_on must be a script entity");
    out.power_on = c.power_on;
  }
  return out;
}

// MediaPlayerEntityFeature bits (homeassistant/components/media_player/const.py)
export const MP = {
  PAUSE: 1,
  VOLUME_SET: 4,
  VOLUME_MUTE: 8,
  PREVIOUS_TRACK: 16,
  NEXT_TRACK: 32,
  TURN_ON: 128,
  TURN_OFF: 256,
  VOLUME_STEP: 1024,
  SELECT_SOURCE: 2048,
  STOP: 4096,
  PLAY: 16384,
} as const;

const OFF_STATES = ["off", "standby", "unavailable", "unknown"];
const PLAYING = ["playing", "buffering"];

export interface MediaControls {
  /** HA can reach the TV (webOS reports `unavailable` while the TV is off) */
  available: boolean;
  on: boolean;
  playing: boolean;
  canTurnOn: boolean;
  canTurnOff: boolean;
  canPlayPause: boolean;
  canPrevNext: boolean;
  canVolume: boolean;
  canStepVolume: boolean;
  canMute: boolean;
  sources: string[] | null;
  source?: string;
  /** 0..100 */
  volume?: number;
  muted: boolean;
}

export function mediaControls(e: HassEntity | undefined): MediaControls {
  const a = e?.attributes ?? {};
  const f = typeof a.supported_features === "number" ? a.supported_features : 0;
  const has = (bit: number) => (f & bit) !== 0;
  const on = !!e && !OFF_STATES.includes(e.state);
  const live = (bit: number) => on && has(bit);
  return {
    available: !!e && e.state !== "unavailable" && e.state !== "unknown",
    on,
    playing: !!e && PLAYING.includes(e.state),
    canTurnOn: !!e && !on && has(MP.TURN_ON),
    canTurnOff: live(MP.TURN_OFF),
    canPlayPause: live(MP.PAUSE) && live(MP.PLAY),
    canPrevNext: live(MP.PREVIOUS_TRACK) && live(MP.NEXT_TRACK),
    canVolume: live(MP.VOLUME_SET),
    canStepVolume: live(MP.VOLUME_STEP),
    canMute: live(MP.VOLUME_MUTE),
    sources: live(MP.SELECT_SOURCE) && Array.isArray(a.source_list) && a.source_list.length ? [...a.source_list] : null,
    source: typeof a.source === "string" ? a.source : undefined,
    volume: typeof a.volume_level === "number" ? Math.round(a.volume_level * 100) : undefined,
    muted: a.is_volume_muted === true,
  };
}

export interface NowPlaying {
  title: string;
  subtitle: string;
  /** same-origin picture path (HA's media_player_proxy); absolute URLs are dropped (they would taint the canvas) */
  picture?: string;
  playing: boolean;
  /** changes whenever what the screen shows changes */
  key: string;
}

const str = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : "");

/** What the 3D screen shows for the real TV, or null while it is off. */
export function nowPlaying(states: Record<string, HassEntity>, cfg: TvConfig): NowPlaying | null {
  const tv = states[cfg.entity];
  if (!tv || OFF_STATES.includes(tv.state)) return null;
  // a companion that is playing (or paused on something) tells more than the TV's app name
  const busy = cfg.media.map((id) => states[id]).find((m) => m && (PLAYING.includes(m.state) || m.state === "paused") && str(m.attributes.media_title));
  const src = busy ?? tv;
  const a = src.attributes ?? {};
  const app = str(tv.attributes.app_name) || str(tv.attributes.source);
  const title = str(a.media_title) || app || "TV encendida";
  const who = str(a.media_artist) || str(a.media_series_title) || str(a.media_album_name);
  const subtitle = [who, title === app ? "" : app].filter(Boolean).join(" · ");
  const pic = str(a.entity_picture);
  const picture = pic.startsWith("/") ? pic : undefined;
  const playing = PLAYING.includes(src.state);
  return { title, subtitle, picture, playing, key: JSON.stringify([title, subtitle, picture ?? "", playing]) };
}

/**
 * How to turn the TV on, or null when it cannot be done from HA: the media_player's own turn_on (TURN_ON bit),
 * else the configured `power_on` script when it exists in this HA. Null while the TV is already on.
 */
export function powerOnCall(cfg: TvConfig, states: Record<string, HassEntity>): SimCall | null {
  const tv = states[cfg.entity];
  const c = mediaControls(tv);
  if (!tv || c.on) return null;
  if (c.canTurnOn) return mediaCall(cfg.entity, "turn_on");
  if (cfg.power_on && states[cfg.power_on]) return { domain: "script", service: "turn_on", data: { entity_id: cfg.power_on } };
  return null;
}

/** Keys of the panel's remote (webostv.button names). */
export const REMOTE_KEYS = ["UP", "DOWN", "LEFT", "RIGHT", "ENTER", "BACK", "HOME", "MENU", "INFO", "EXIT", "VOLUMEUP", "VOLUMEDOWN"] as const;
export type RemoteKey = (typeof REMOTE_KEYS)[number];

/** Whether the panel offers the remote: forced by `tv.remote`, otherwise only for the webOS integration. */
export function hasRemote(cfg: TvConfig, platform: string | undefined): boolean {
  return cfg.remote ?? platform === "webostv";
}

/** One remote key press, sent over the network by HA's webOS integration (the TV must be on). */
export function remoteCall(entity: string, key: RemoteKey): SimCall {
  return { domain: "webostv", service: "button", data: { entity_id: entity, button: key } };
}

/** Keyboard on the focused D-pad → remote key (Enter/space = OK, Backspace = Atrás). */
export function keyToRemote(key: string): RemoteKey | null {
  const map: Record<string, RemoteKey> = { ArrowUp: "UP", ArrowDown: "DOWN", ArrowLeft: "LEFT", ArrowRight: "RIGHT", Enter: "ENTER", " ": "ENTER", Backspace: "BACK" };
  return map[key] ?? null;
}

export type MediaAction = "turn_on" | "turn_off" | "play_pause" | "previous" | "next" | "volume" | "mute" | "source";

/** Service call for a panel control. `value`: volume 0..100, mute true/false, source name. */
export function mediaCall(entity: string, action: MediaAction, value?: number | boolean | string): SimCall {
  const c = (service: string, extra: Record<string, unknown> = {}): SimCall => ({ domain: "media_player", service, data: { entity_id: entity, ...extra } });
  switch (action) {
    case "turn_on":
      return c("turn_on");
    case "turn_off":
      return c("turn_off");
    case "play_pause":
      return c("media_play_pause");
    case "previous":
      return c("media_previous_track");
    case "next":
      return c("media_next_track");
    case "volume":
      return c("volume_set", { volume_level: Math.max(0, Math.min(100, Math.round(Number(value)))) / 100 });
    case "mute":
      return c("volume_mute", { is_volume_muted: value === true });
    case "source":
      return c("select_source", { source: String(value) });
  }
}

/** SIMULACIÓN: the same calls applied to a copy of the entity (returns the same object when nothing changes). */
export function applyMediaCall(e: HassEntity, service: string, data: Record<string, any>): HassEntity {
  const next = (state: string, attrs: Record<string, any> = {}): HassEntity => {
    const now = new Date().toISOString();
    return { ...e, state, attributes: { ...e.attributes, ...attrs }, last_changed: state === e.state ? e.last_changed : now, last_updated: now };
  };
  const on = !OFF_STATES.includes(e.state);
  switch (service) {
    case "turn_on":
      return on ? e : next("on");
    case "turn_off":
      return on ? next("off") : e;
    case "media_play_pause":
      return !on ? e : next(PLAYING.includes(e.state) ? "paused" : "playing");
    case "media_play":
      return on ? next("playing") : e;
    case "media_pause":
      return on ? next("paused") : e;
    case "volume_set":
      return typeof data.volume_level === "number" ? next(e.state, { volume_level: data.volume_level }) : e;
    case "volume_mute":
      return next(e.state, { is_volume_muted: data.is_volume_muted === true });
    case "select_source":
      return typeof data.source === "string" ? next(e.state, { source: data.source }) : e;
    default:
      return e;
  }
}

/** Draws the "now playing" screen: artwork (if loaded) on the left, title and subtitle, a play/pause mark. */
export function drawNowPlaying(g: CanvasRenderingContext2D, w: number, h: number, np: NowPlaying, art?: CanvasImageSource & { width: number; height: number }) {
  const bg = g.createLinearGradient(0, 0, w, h);
  bg.addColorStop(0, "#141a2a");
  bg.addColorStop(1, "#2a1730");
  g.fillStyle = bg;
  g.fillRect(0, 0, w, h);
  const pad = h * 0.12;
  let x = pad;
  if (art && art.width && art.height) {
    const s = h - 2 * pad;
    const k = Math.min(s / art.width, s / art.height);
    const aw = art.width * k;
    const ah = art.height * k;
    g.drawImage(art, pad + (s - aw) / 2, pad + (s - ah) / 2, aw, ah);
    x = pad * 2 + s;
  }
  const maxW = w - x - pad;
  const fit = (text: string, px: number, weight: string) => {
    g.font = `${weight} ${px}px system-ui, sans-serif`;
    let t = text;
    while (t.length > 1 && g.measureText(t).width > maxW) t = t.slice(0, -2) + "…";
    return t;
  };
  g.textAlign = "left";
  g.textBaseline = "alphabetic";
  g.fillStyle = "#f2f4f8";
  g.fillText(fit(np.title, Math.round(h * 0.14), "600"), x, h * 0.48);
  if (np.subtitle) {
    g.fillStyle = "#aab3c2";
    g.fillText(fit(np.subtitle, Math.round(h * 0.08), "400"), x, h * 0.63);
  }
  // play / pause mark
  g.fillStyle = "#f2f4f8";
  const m = h * 0.06;
  const my = h * 0.78;
  if (np.playing) {
    g.beginPath();
    g.moveTo(x, my - m);
    g.lineTo(x + m * 1.6, my);
    g.lineTo(x, my + m);
    g.closePath();
    g.fill();
  } else {
    g.fillRect(x, my - m, m * 0.55, m * 2);
    g.fillRect(x + m, my - m, m * 0.55, m * 2);
  }
}
