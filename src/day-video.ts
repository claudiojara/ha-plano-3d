/**
 * «Repetir el día» › Grabar video: the replayed day recorded in the browser. Each rendered frame of the 3D canvas is
 * drawn onto a 2D canvas together with a burned-in overlay (the time «14:30», the date, the sky — a sun or a moon and
 * the weather — and a small «Plano 3D» mark; DOM overlays are not captured), and that canvas is recorded with
 * `captureStream()` + `MediaRecorder`. The choices (format, bitrate, size, texts) are pure and tested; DayRecorder
 * is the thin browser part.
 */

/** Frames per second of the recording (the scene renders every frame while it lasts). */
export const RECORD_FPS = 30;

/** What this browser can record: MediaRecorder and canvas.captureStream. */
export const canRecord = (): boolean =>
  typeof MediaRecorder !== "undefined" && typeof HTMLCanvasElement !== "undefined" && typeof HTMLCanvasElement.prototype.captureStream === "function";

/**
 * The container and codec: MP4 when the browser records it (Safari, recent Chrome), else WebM (VP9, VP8, any).
 * Null when it records none of them.
 */
export function pickRecordingMime(supported: (mime: string) => boolean): { mime: string; ext: "mp4" | "webm" } | null {
  const tries: [string, "mp4" | "webm"][] = [
    ["video/mp4;codecs=avc1", "mp4"],
    ["video/mp4", "mp4"],
    ["video/webm;codecs=vp9", "webm"],
    ["video/webm;codecs=vp8", "webm"],
    ["video/webm", "webm"],
  ];
  for (const [mime, ext] of tries) {
    try {
      if (supported(mime)) return { mime, ext };
    } catch {
      /* a browser that throws for an unknown type: try the next */
    }
  }
  return null;
}

/**
 * Bits per second for a size: ~0.12 bit per pixel per frame (the room is mostly still, smooth gradients), between
 * 2.5 and 12 Mbit/s: 1280×720 at 30 fps → ~3.3 Mbit/s, 1920×1080 → ~7.5 Mbit/s.
 */
export function recordBitrate(width: number, height: number, fps = RECORD_FPS): number {
  const bps = width * height * fps * 0.12;
  return Math.round(Math.max(2_500_000, Math.min(12_000_000, bps)) / 100_000) * 100_000;
}

/** The recorded size: the canvas's, scaled down to at most `max` on its long side, both sides even (H.264 needs it). */
export function recordSize(width: number, height: number, max = 1920): { width: number; height: number } {
  const w = Math.max(2, width);
  const h = Math.max(2, height);
  const k = Math.min(1, max / Math.max(w, h));
  const even = (n: number) => Math.max(2, Math.floor((n * k) / 2) * 2);
  return { width: even(w), height: even(h) };
}

/**
 * The video's background: the card's colour, or `fallback` when it is empty or transparent (the recording canvas is
 * opaque: a transparent fill would leave the previous frame under the next one).
 */
export function opaqueColor(color: string | undefined | null, fallback = "#161922"): string {
  const c = (color ?? "").trim();
  if (!c || c === "transparent" || /^rgba\(.*,\s*0(\.0+)?\s*\)$/i.test(c) || /^#[0-9a-f]{6}00$/i.test(c)) return fallback;
  return c;
}

export interface OverlayInput {
  /** the replayed time (ms) */
  t: number;
  /** HA's time zone (or the browser's when undefined) */
  timeZone?: string;
  /** the language for the date («sáb 14 nov» / «Sat, Nov 14») */
  lang: string;
  /** the weather's condition in words («lluvia»), when there is a weather entity */
  weather?: string;
  /** the sun's elevation at that time (degrees), when the location is known */
  sunElevation?: number;
}

export interface OverlayText {
  time: string;
  date: string;
  /** sun above the horizon, below it (moon), or unknown (no icon) */
  sky: "sun" | "moon" | null;
  /** the weather in words, capitalised (empty without one) */
  weather: string;
  mark: string;
}

const dtf = (lang: string, opts: Intl.DateTimeFormatOptions, timeZone?: string) => {
  try {
    return new Intl.DateTimeFormat(lang, { ...opts, ...(timeZone ? { timeZone } : {}) });
  } catch {
    return new Intl.DateTimeFormat(lang, opts);
  }
};

/** The overlay's texts for a time. */
export function overlayText(i: OverlayInput): OverlayText {
  const d = new Date(i.t);
  const time = dtf("en-GB", { hour: "2-digit", minute: "2-digit", hourCycle: "h23" }, i.timeZone).format(d);
  const date = dtf(i.lang, { weekday: "short", day: "numeric", month: "short", year: "numeric" }, i.timeZone).format(d);
  const w = (i.weather ?? "").trim();
  return {
    time,
    date,
    sky: i.sunElevation === undefined || !Number.isFinite(i.sunElevation) ? null : i.sunElevation > -0.833 ? "sun" : "moon",
    weather: w ? w[0]!.toLocaleUpperCase(i.lang) + w.slice(1) : "",
    mark: "Plano 3D",
  };
}

/** Draws the overlay on a 2D context of `w`×`h` (bottom left: time, date and sky; bottom right: the mark). */
export function drawOverlay(ctx: CanvasRenderingContext2D, w: number, h: number, o: OverlayText) {
  const u = Math.max(0.6, Math.min(w, h) / 540); // 1 at 540 px
  const pad = Math.round(18 * u);
  const font = "system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif";
  ctx.save();
  // a soft shade under the texts so they read on a bright room
  const g = ctx.createLinearGradient(0, h - 120 * u, 0, h);
  g.addColorStop(0, "rgba(0,0,0,0)");
  g.addColorStop(1, "rgba(0,0,0,0.55)");
  ctx.fillStyle = g;
  ctx.fillRect(0, h - 120 * u, w, 120 * u);
  ctx.textBaseline = "alphabetic";
  ctx.shadowColor = "rgba(0,0,0,0.6)";
  ctx.shadowBlur = 6 * u;
  ctx.fillStyle = "#f6f3ee";
  ctx.font = `700 ${Math.round(44 * u)}px ${font}`;
  ctx.textAlign = "left";
  const timeY = h - pad - 26 * u;
  ctx.fillText(o.time, pad, timeY);
  const tw = ctx.measureText(o.time).width;
  // the sky: a sun (disc and rays) or a moon (crescent), beside the time
  if (o.sky) {
    const r = 11 * u;
    const cx = pad + tw + 16 * u + r;
    const cy = timeY - 15 * u;
    ctx.shadowBlur = 0;
    if (o.sky === "sun") {
      ctx.fillStyle = "#ffc45c";
      ctx.beginPath();
      ctx.arc(cx, cy, r * 0.62, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "#ffc45c";
      ctx.lineWidth = 2.2 * u;
      ctx.lineCap = "round";
      for (let k = 0; k < 8; k++) {
        const a = (k * Math.PI) / 4;
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(a) * r * 0.9, cy + Math.sin(a) * r * 0.9);
        ctx.lineTo(cx + Math.cos(a) * r * 1.3, cy + Math.sin(a) * r * 1.3);
        ctx.stroke();
      }
    } else {
      ctx.fillStyle = "#dfe6f5";
      ctx.beginPath();
      ctx.arc(cx, cy, r, Math.PI * 0.35, Math.PI * 1.65, false);
      ctx.arc(cx + r * 0.55, cy - r * 0.15, r * 0.85, Math.PI * 1.45, Math.PI * 0.55, true);
      ctx.closePath();
      ctx.fill();
    }
    ctx.shadowBlur = 6 * u;
  }
  ctx.font = `500 ${Math.round(17 * u)}px ${font}`;
  ctx.fillStyle = "rgba(246,243,238,0.92)";
  ctx.fillText(o.weather ? `${o.date} · ${o.weather}` : o.date, pad, h - pad);
  ctx.font = `600 ${Math.round(13 * u)}px ${font}`;
  ctx.textAlign = "right";
  ctx.fillStyle = "rgba(246,243,238,0.7)";
  ctx.fillText(o.mark, w - pad, h - pad);
  ctx.restore();
}

/**
 * The recording: a 2D canvas the size of the recorded video, fed with `frame()` right after each render of the 3D
 * canvas (in the same task, so the WebGL buffer is still there without preserveDrawingBuffer), captured at
 * RECORD_FPS. The recorder starts a couple of frames after `start()` (one opened on a blank track gets a black
 * first key frame, and a realtime encoder then keeps «unchanged» dark blocks from it for the whole video); for the
 * same reason the background is always opaque (opaqueColor). `stop()` gives the
 * file; `cancel()` throws it away; `error` is set when the browser refuses to record.
 */
export class DayRecorder {
  readonly canvas: HTMLCanvasElement;
  readonly mime: string;
  readonly ext: "mp4" | "webm";
  readonly bitrate: number;
  error?: Error;
  private ctx: CanvasRenderingContext2D;
  private rec?: MediaRecorder;
  private stream?: MediaStream;
  private chunks: Blob[] = [];
  private armed = false;
  private warm = 0;
  private paused = false;
  private settle?: { resolve: (b: Blob) => void; reject: (e: Error) => void };
  private done?: Promise<Blob>;

  constructor(
    source: HTMLCanvasElement,
    private background: string,
  ) {
    const fmt = pickRecordingMime((m) => MediaRecorder.isTypeSupported(m));
    if (!fmt) throw new Error("this browser records no video format");
    this.mime = fmt.mime;
    this.ext = fmt.ext;
    const size = recordSize(source.width, source.height);
    this.canvas = document.createElement("canvas");
    this.canvas.width = size.width;
    this.canvas.height = size.height;
    const ctx = this.canvas.getContext("2d", { alpha: false });
    if (!ctx) throw new Error("no 2D canvas");
    this.ctx = ctx;
    this.background = opaqueColor(background);
    this.bitrate = recordBitrate(size.width, size.height);
  }

  /** Records from the next frame on. */
  start() {
    this.armed = true;
    this.done = new Promise<Blob>((resolve, reject) => (this.settle = { resolve, reject }));
    this.done.catch(() => {}); // (read by stop(); a cancel leaves it unread)
  }

  private begin() {
    try {
      // the track first, fed for a couple of frames; the recorder after, so its first (key) frame is a real one
      if (!this.stream) {
        this.stream = this.canvas.captureStream(RECORD_FPS);
        return;
      }
      if (++this.warm < 2) return;
      this.armed = false;
      const rec = new MediaRecorder(this.stream, { mimeType: this.mime, videoBitsPerSecond: this.bitrate });
      rec.ondataavailable = (e) => e.data.size && this.chunks.push(e.data);
      rec.onstop = () => this.settle?.resolve(new Blob(this.chunks, { type: this.mime.split(";")[0] }));
      rec.onerror = (e) => this.fail((e as unknown as { error?: Error }).error ?? new Error("recording failed"));
      rec.start(1000);
      this.rec = rec;
      if (this.paused) rec.pause();
    } catch (e) {
      this.armed = false;
      this.fail(e instanceof Error ? e : new Error(String(e)));
    }
  }

  private fail(e: Error) {
    this.error = e;
    this.settle?.reject(e);
  }

  /** One frame: the 3D canvas (letterboxed into the video's size, on the card's background) and the overlay. */
  frame(source: HTMLCanvasElement, overlay: OverlayText) {
    const { width: W, height: H } = this.canvas;
    const c = this.ctx;
    c.fillStyle = this.background;
    c.fillRect(0, 0, W, H);
    if (source.width && source.height) {
      const k = Math.min(W / source.width, H / source.height);
      const w = source.width * k;
      const h = source.height * k;
      c.drawImage(source, (W - w) / 2, (H - h) / 2, w, h);
    }
    drawOverlay(c, W, H, overlay);
    if (this.armed) this.begin();
  }

  pause(on: boolean) {
    this.paused = on;
    if (on && this.rec?.state === "recording") this.rec.pause();
    else if (!on && this.rec?.state === "paused") this.rec.resume();
  }

  /** Ends the recording: the file. */
  async stop(): Promise<Blob> {
    try {
      if (!this.rec) throw this.error ?? new Error("no frame was recorded");
      if (this.rec.state !== "inactive") this.rec.stop();
      return await this.done!;
    } finally {
      this.stream?.getTracks().forEach((t) => t.stop());
    }
  }

  /** Ends it without a file. */
  cancel() {
    this.armed = false;
    if (this.rec) {
      this.rec.ondataavailable = null;
      this.rec.onstop = null;
      this.rec.onerror = null;
      if (this.rec.state !== "inactive") this.rec.stop();
    }
    this.stream?.getTracks().forEach((t) => t.stop());
    this.chunks = [];
  }
}

/** Saves a blob as a file (an `<a download>` click; works inside a Home Assistant dashboard). */
export function downloadBlob(blob: Blob, name: string, parent: Node = document.body) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.rel = "noopener";
  a.style.display = "none";
  parent.appendChild(a);
  a.click();
  a.remove();
  // let the download start before the URL goes
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}
