/**
 * The `xmas.halos` lights while the Christmas music plays. LedFx drives them outside Home Assistant (WLED over DDP,
 * Hue over Entertainment), so HA keeps reporting them "off" while they shine: drawn from that state alone, the halos
 * and the strip stay dark. While the music plays an off halo light is drawn on, with the WLED live frame's color when
 * the live view brings one, else a Christmas color. Pure, so the tests and the card see the same thing.
 */
import type { DisplayColor } from "./color";
import type { Rgb } from "./types";
import { frameEnergy } from "./pulse";
import { liveDisplay, type LiveSample } from "./live-color";

/** Red, green and gold: the stand-in colors, cycled by the light's place in `xmas.halos`. */
export const XMAS_COLORS: Rgb[] = [
  [230, 40, 40],
  [40, 200, 80],
  [255, 185, 60],
];

/** The stand-in brightness (0..1): bright, as the lights really are while LedFx plays. */
export const STAND_IN_LEVEL = 0.85;

/** Below this frame energy (0..1) a live frame counts as black (the live view may send only black during DDP). */
export const LIVE_MIN = 0.02;

/** The strip's simulated effect while its live frame is black: WLED's tricolor chase in the Christmas colors. */
export const XMAS_STRIP_EFFECT = "chase 3";

/**
 * What to draw for a light: its own state, or, while the music plays, a halo light's live color from the
 * `xmas.live_color` sensor (`sensor`, over any HA state: HA keeps the last scene's colors), else an off halo light
 * as on.
 */
export function haloDisplay(d: DisplayColor, s: { playing: boolean; halo: boolean; index: number; live?: Rgb | null; sensor?: LiveSample | null }): DisplayColor {
  if (!s.playing || !s.halo) return d;
  if (s.sensor) return liveDisplay(s.sensor);
  if (d.lit) return d;
  return { lit: true, level: STAND_IN_LEVEL, rgb: s.live ?? XMAS_COLORS[s.index % XMAS_COLORS.length] };
}

/** A live frame is black (or nearly). */
export function stripDark(rgb: Uint8Array, count: number): boolean {
  return frameEnergy(rgb, count) < LIVE_MIN;
}

/** The mean color of a live frame's lit LEDs, at full brightness; null for a black frame. */
export function frameColor(rgb: Uint8Array, count: number): Rgb | null {
  if (count <= 0 || stripDark(rgb, count)) return null;
  let r = 0;
  let g = 0;
  let b = 0;
  for (let i = 0; i < count; i++) {
    const R = rgb[i * 3];
    const G = rgb[i * 3 + 1];
    const B = rgb[i * 3 + 2];
    if (Math.max(R, G, B) < 16) continue;
    r += R;
    g += G;
    b += B;
  }
  const m = Math.max(r, g, b);
  if (m <= 0) return null;
  return [Math.round((r / m) * 255), Math.round((g / m) * 255), Math.round((b / m) * 255)];
}
