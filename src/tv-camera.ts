/**
 * Security camera on the 3D TV (display only): HA's MJPEG proxy (`/api/camera_proxy_stream/<entity>`)
 * read with the frontend's authenticated fetch, so the token never goes in a URL (fallback: a path signed
 * with `auth/sign_path`). JPEG frames are cut from the multipart stream by their SOI/EOI markers and
 * decoded at most `fps` times per second; the stream is aborted when the option is off or the card is
 * hidden. Network errors reconnect with backoff; 401/403 stop for good (HA bans IPs after failed logins).
 */
import type { Hass, HassEntity } from "./types";

/** The 3D TV source id of the camera (next to the show ids). */
export const CAMERA_TV_ID = "camara";

/** `camera:` resolved: the camera entity shown on the 3D TV and its optional tile name. */
export interface CameraConfig {
  entity: string;
  name?: string;
}

/** Validates `camera:` (`camera.x` or `{ entity: camera.x, name }`); omitted = no camera tile. */
export function resolveCamera(cfg: unknown): CameraConfig | null {
  if (cfg === undefined || cfg === null || cfg === false) return null;
  const isCam = (v: unknown): v is string => typeof v === "string" && /^camera\.[a-z0-9_]+$/.test(v);
  if (typeof cfg === "string") {
    if (!isCam(cfg)) throw new Error("`camera` must be a camera entity (camera.*) or { entity: camera.*, name }");
    return { entity: cfg };
  }
  if (typeof cfg !== "object" || Array.isArray(cfg)) throw new Error("`camera` must be a camera entity (camera.*) or { entity: camera.*, name }");
  const { entity, name } = cfg as Record<string, unknown>;
  if (!isCam(entity)) throw new Error("`camera.entity` must be a camera entity (camera.*)");
  if (name !== undefined && (typeof name !== "string" || !name.trim())) throw new Error("`camera.name` must be a text");
  return name !== undefined ? { entity, name } : { entity };
}

/** The camera tile's name: the configured one, else the entity's friendly_name, else `fallback` ("Cámara"). */
export function cameraName(cam: CameraConfig, states: Record<string, HassEntity>, fallback = "Cámara"): string {
  const friendly = states[cam.entity]?.attributes.friendly_name;
  return cam.name ?? (typeof friendly === "string" && friendly.trim() ? friendly : fallback);
}

/** What the 3D TV shows (`tv`: a show id, the camera, or nothing) and what it showed before the camera. */
export interface TvState {
  tv?: string;
  before?: string;
}

/** Menu choice (a show id, the camera, or null for Apagar TV): the camera toggles back to what was on. */
export function selectTv(cur: TvState, choice: string | null): TvState {
  if (choice !== CAMERA_TV_ID) return { tv: choice ?? undefined };
  if (cur.tv === CAMERA_TV_ID) return { tv: cur.before };
  return { tv: CAMERA_TV_ID, before: cur.tv };
}

export function cameraStreamPath(entity: string): string {
  if (!/^camera\.[a-z0-9_]+$/.test(entity)) throw new Error(`Not a camera entity: ${entity}`);
  return `/api/camera_proxy_stream/${entity}`;
}

export class CameraError extends Error {
  /** 401/403: do not retry (repeated auth failures get the IP banned) */
  readonly fatal: boolean;
  constructor(readonly status = 0) {
    super(status ? `HTTP ${status}` : "No camera API");
    this.fatal = status === 401 || status === 403;
  }
}

/** Opens the MJPEG stream: authenticated fetch (header) if the frontend has it, else a signed path. */
export async function openCameraStream(hass: Hass, entity: string, signal: AbortSignal, fetchFn: typeof fetch = (...a) => fetch(...a)): Promise<Response> {
  const path = cameraStreamPath(entity);
  let res: Response;
  if (hass.fetchWithAuth) res = await hass.fetchWithAuth(path, { signal });
  else if (hass.callWS && hass.hassUrl) {
    const signed = await hass.callWS<{ path: string }>({ type: "auth/sign_path", path, expires: 30 });
    res = await fetchFn(hass.hassUrl(signed.path), { signal });
  } else throw new CameraError();
  if (!res.ok) throw new CameraError(res.status);
  return res;
}

const SOI1 = 0xd8;
const EOI1 = 0xd9;

/** Cuts complete JPEGs (FFD8 … FFD9) out of `buf`; `rest` is the unfinished tail to prepend to the next chunk. */
export function extractJpegs(buf: Uint8Array, maxFrame = 4 << 20): { frames: Uint8Array[]; rest: Uint8Array } {
  const frames: Uint8Array[] = [];
  let i = 0;
  let start = -1;
  for (; i < buf.length - 1; i++) {
    if (buf[i] !== 0xff) continue;
    if (start < 0 && buf[i + 1] === SOI1) start = i++;
    else if (start >= 0 && buf[i + 1] === EOI1) {
      frames.push(buf.slice(start, i + 2));
      start = -1;
      i++;
    }
  }
  if (start >= 0) {
    const rest = buf.subarray(start);
    return { frames, rest: rest.length > maxFrame ? new Uint8Array() : rest };
  }
  // no open frame: keep a trailing 0xFF (it may start the next SOI)
  return { frames, rest: buf.length && buf[buf.length - 1] === 0xff && i < buf.length ? buf.subarray(buf.length - 1) : new Uint8Array() };
}

/** Reconnect delay: 2 s, 4 s, 8 s, 16 s, then 30 s. */
export const retryDelay = (attempt: number) => Math.min(30_000, 2000 * 2 ** attempt);

export type CameraStatus = "connecting" | "live" | "retrying" | "denied";


export interface CameraFeedOptions<T> {
  open: (signal: AbortSignal) => Promise<Response>;
  decode: (jpeg: Uint8Array) => Promise<T>;
  onFrame: (frame: T) => void;
  onStatus: (status: CameraStatus) => void;
  fps: number;
  now?: () => number;
  schedule?: (fn: () => void, ms: number) => () => void;
}

/** One MJPEG connection at a time: decode the latest frame (≤ fps), reconnect with backoff, stop cleanly. */
export class CameraFeed<T = ImageBitmap> {
  private ctrl?: AbortController;
  private cancelRetry?: () => void;
  private attempt = 0;
  private last = -Infinity;
  private status?: CameraStatus;
  fps: number;

  constructor(private readonly o: CameraFeedOptions<T>) {
    this.fps = o.fps;
  }

  get running() {
    return !!this.ctrl;
  }

  start() {
    if (this.ctrl) return;
    this.connect();
  }

  stop() {
    this.cancelRetry?.();
    this.cancelRetry = undefined;
    this.ctrl?.abort();
    this.ctrl = undefined;
    this.status = undefined;
  }

  private setStatus(s: CameraStatus) {
    if (s === this.status) return;
    this.status = s;
    this.o.onStatus(s);
  }

  private connect() {
    const ctrl = new AbortController();
    this.ctrl = ctrl;
    this.cancelRetry = undefined;
    this.setStatus("connecting");
    void this.read(ctrl).catch((e) => {
      if (ctrl.signal.aborted || this.ctrl !== ctrl) return;
      if (e instanceof CameraError && e.fatal) {
        this.setStatus("denied");
        return;
      }
      this.retry(ctrl);
    });
  }

  private async read(ctrl: AbortController) {
    const res = await this.o.open(ctrl.signal);
    const reader = res.body?.getReader();
    if (!reader) throw new CameraError(res.status);
    const now = this.o.now ?? (() => performance.now());
    let rest: Uint8Array = new Uint8Array();
    for (;;) {
      const { done, value } = await reader.read();
      if (ctrl.signal.aborted) return;
      if (done) break;
      const buf = new Uint8Array(rest.length + value.length);
      buf.set(rest);
      buf.set(value, rest.length);
      const cut = extractJpegs(buf);
      rest = cut.rest;
      const latest = cut.frames.at(-1);
      const t = now();
      if (!latest || t - this.last < 1000 / this.fps) continue;
      this.last = t;
      const frame = await this.o.decode(latest);
      if (ctrl.signal.aborted) return (frame as { close?: () => void })?.close?.();
      this.attempt = 0;
      this.setStatus("live");
      this.o.onFrame(frame);
    }
    this.retry(ctrl);
  }

  private retry(ctrl: AbortController) {
    if (this.ctrl !== ctrl) return;
    this.setStatus("retrying");
    const schedule = this.o.schedule ?? ((fn, ms) => ((id) => () => clearTimeout(id))(setTimeout(fn, ms)));
    this.cancelRetry = schedule(() => this.ctrl === ctrl && this.connect(), retryDelay(this.attempt++));
  }
}
