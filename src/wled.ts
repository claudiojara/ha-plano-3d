/**
 * WLED helpers: live-view frame parsing, LED resampling, companion entities (speed, intensity,
 * palette, LED count, IP) and a small live-view WebSocket client with backoff and clean close.
 */
import type { DisplayColor } from "./color";
import { resolveEffect, usesPalette } from "./effects";
import type { HassEntity } from "./types";
import { paletteAverage } from "./wled-palettes";

export interface LiveFrame {
  count: number;
  rgb: Uint8Array;
  width?: number;
  height?: number;
}

/** Binary live view frame: byte0 'L' (0x4C), byte1 version; v2 adds width/height bytes; then RGB triplets. */
export function parseLiveFrame(buf: ArrayBuffer): LiveFrame | null {
  const b = new Uint8Array(buf);
  if (b.length < 2 || b[0] !== 0x4c) return null;
  const v = b[1];
  const off = v >= 2 ? 4 : 2;
  if (b.length < off) return null;
  const count = Math.floor((b.length - off) / 3);
  const f: LiveFrame = { count, rgb: b.slice(off, off + count * 3) };
  if (v >= 2) {
    f.width = b[2];
    f.height = b[3];
  }
  return f;
}

/** GET /json/live -> {"leds": ["RRGGBB", ...], "n": step}. */
export function parseJsonLive(j: unknown): LiveFrame | null {
  const leds = (j as { leds?: unknown })?.leds;
  if (!Array.isArray(leds)) return null;
  const rgb = new Uint8Array(leds.length * 3);
  leds.forEach((h, i) => {
    const v = parseInt(String(h).slice(-6), 16) || 0;
    rgb[i * 3] = (v >> 16) & 255;
    rgb[i * 3 + 1] = (v >> 8) & 255;
    rgb[i * 3 + 2] = v & 255;
  });
  return { count: leds.length, rgb };
}

/** Maps `count` source LEDs (bytes) onto `n` segments (0..1), averaging or repeating. */
export function resample(src: Uint8Array, count: number, n: number, out: Float32Array = new Float32Array(n * 3)): Float32Array {
  if (count <= 0) return out.fill(0);
  for (let s = 0; s < n; s++) {
    const a = Math.floor((s * count) / n);
    const b = Math.max(a + 1, Math.floor(((s + 1) * count) / n));
    let r = 0;
    let g = 0;
    let bl = 0;
    for (let i = a; i < b; i++) {
      r += src[i * 3];
      g += src[i * 3 + 1];
      bl += src[i * 3 + 2];
    }
    const k = 255 * (b - a);
    out[s * 3] = r / k;
    out[s * 3 + 1] = g / k;
    out[s * 3 + 2] = bl / k;
  }
  return out;
}

/**
 * WebSocket URL of the live view for a page loaded over `protocol`. Browsers block ws:// from an https page,
 * so there it needs a TLS proxy in front of the WLED (secureHost); without one there is no live view.
 */
export const liveUrl = (p: Pick<WledParams, "host" | "secureHost">, protocol: string) =>
  protocol === "https:" ? (p.secureHost ? `wss://${p.secureHost}/ws` : undefined) : p.host ? `ws://${p.host}/ws` : undefined;

export function companionEntities(lightId: string) {
  const o = lightId.replace(/^light\./, "");
  return {
    speed: `number.${o}_speed`,
    intensity: `number.${o}_intensity`,
    palette: `select.${o}_color_palette`,
    leds: `sensor.${o}_led_count`,
    ip: `sensor.${o}_ip`,
  };
}

export interface WledParams {
  speed: number;
  intensity: number;
  palette: string;
  leds: number;
  host: string | undefined;
  secureHost: string | undefined;
}

const num = (s: HassEntity | undefined, d: number) => {
  const v = Number(s?.state);
  return s && Number.isFinite(v) ? v : d;
};
const ok = (s: HassEntity | undefined) => (s && s.state !== "unavailable" && s.state !== "unknown" ? s.state : undefined);

/** Segments drawn for a WLED light (its palette select exists) whose LED count sensor is missing or disabled. */
export const WLED_FALLBACK_LEDS = 60;

export function wledParams(lightId: string, states: Record<string, HassEntity>, cfg: { leds?: number; wled_host?: string; wled_secure_host?: string }): WledParams {
  const c = companionEntities(lightId);
  return {
    speed: num(states[c.speed], 128),
    intensity: num(states[c.intensity], 128),
    palette: ok(states[c.palette]) ?? "Default",
    leds: cfg.leds ?? num(states[c.leds], states[c.palette] ? WLED_FALLBACK_LEDS : 0),
    host: cfg.wled_host ?? ok(states[c.ip]),
    secureHost: cfg.wled_secure_host,
  };
}

/**
 * Marker / panel swatch of a WLED light: while an effect runs on a known palette the strip shows the
 * palette, not rgb_color, so use the palette's mean color. Anything else keeps displayColor().
 */
export function wledSwatch(lightId: string, states: Record<string, HassEntity>, d: DisplayColor): DisplayColor {
  if (!d.lit) return d;
  const fx = resolveEffect(states[lightId]?.attributes.effect as string | undefined);
  const palette = ok(states[companionEntities(lightId).palette]);
  // "*" palettes come from the light's colors; HA only exposes color 1 (rgb_color)
  if (!fx || !usesPalette(fx.id) || !palette || palette.startsWith("*")) return d;
  const avg = paletteAverage(palette, [d.rgb, [0, 0, 0], [0, 0, 0]]);
  return avg ? { ...d, rgb: avg } : d;
}

interface AddrState {
  effect?: string;
  on: boolean;
  params: WledParams;
}

/** Whether an addressable light changed in a way the marker / panel shows (effect, on, live host, palette swatch). */
export const addressableChanged = (prev: AddrState, next: AddrState) =>
  prev.effect !== next.effect || prev.on !== next.on || prev.params.host !== next.params.host || prev.params.secureHost !== next.params.secureHost || prev.params.palette !== next.params.palette;

/** WLED live view over WebSocket. Opened only while needed; WLED has few ws slots, so always closes cleanly. */
export class WledLive {
  onFrame?: (f: LiveFrame) => void;
  onStatus?: (live: boolean) => void;
  private ws?: WebSocket;
  private wanted = false;
  private retry = 0;
  private timer?: ReturnType<typeof setTimeout>;
  private live = false;

  constructor(readonly url: string) {}

  get isLive() {
    return this.live;
  }

  start() {
    if (this.wanted) return;
    this.wanted = true;
    this.open();
  }

  stop() {
    this.wanted = false;
    clearTimeout(this.timer);
    const ws = this.ws;
    this.ws = undefined;
    this.setLive(false);
    if (ws) {
      try {
        if (ws.readyState === WebSocket.OPEN) {
          ws.send('{"lv":false}');
          ws.close(1000);
        } else if (ws.readyState === WebSocket.CONNECTING) ws.onopen = () => ws.close(1000);
      } catch {
        /* already closed */
      }
    }
  }

  private setLive(v: boolean) {
    if (v !== this.live) {
      this.live = v;
      this.onStatus?.(v);
    }
  }

  private open() {
    if (!this.wanted) return;
    let ws: WebSocket;
    try {
      ws = new WebSocket(this.url);
    } catch {
      this.schedule();
      return;
    }
    ws.binaryType = "arraybuffer";
    this.ws = ws;
    ws.onopen = () => ws.send('{"lv":true}');
    ws.onmessage = (e) => {
      if (typeof e.data === "string") return; // state JSON, ignored
      const f = parseLiveFrame(e.data as ArrayBuffer);
      if (!f) return;
      this.retry = 0;
      this.setLive(true);
      this.onFrame?.(f);
    };
    ws.onclose = ws.onerror = () => {
      if (this.ws !== ws) return;
      this.ws = undefined;
      this.setLive(false);
      this.schedule();
    };
  }

  private schedule() {
    if (!this.wanted) return;
    clearTimeout(this.timer);
    const delay = Math.min(30000, 2000 * 2 ** this.retry++);
    this.timer = setTimeout(() => this.open(), delay);
  }
}
