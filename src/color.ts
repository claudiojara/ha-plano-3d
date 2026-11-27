import type { HassEntity, Rgb } from "./types";

const clampByte = (v: number) => Math.max(0, Math.min(255, Math.round(v)));

/** Black-body approximation (Tanner Helland), the same curve Home Assistant uses. */
export function kelvinToRgb(kelvin: number): Rgb {
  const t = Math.max(1000, Math.min(40000, kelvin)) / 100;
  const r = t <= 66 ? 255 : 329.698727446 * Math.pow(t - 60, -0.1332047592);
  const g = t <= 66 ? 99.4708025861 * Math.log(t) - 161.1195681661 : 288.1221695283 * Math.pow(t - 60, -0.0755148492);
  const b = t >= 66 ? 255 : t <= 19 ? 0 : 138.5177312231 * Math.log(t - 10) - 305.0447927307;
  return [clampByte(r), clampByte(g), clampByte(b)];
}

/** Hue in degrees, saturation 0..100, full value. */
export function hsToRgb(h: number, s: number): Rgb {
  const hue = (((h % 360) + 360) % 360) / 60;
  const sat = Math.max(0, Math.min(100, s)) / 100;
  const c = sat;
  const x = c * (1 - Math.abs((hue % 2) - 1));
  const m = 1 - c;
  const [r, g, b] =
    hue < 1 ? [c, x, 0] : hue < 2 ? [x, c, 0] : hue < 3 ? [0, c, x] : hue < 4 ? [0, x, c] : hue < 5 ? [x, 0, c] : [c, 0, x];
  return [clampByte((r + m) * 255), clampByte((g + m) * 255), clampByte((b + m) * 255)];
}

export function rgbToHs([r, g, b]: Rgb): [number, number] {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const d = max - min;
  if (max === 0 || d === 0) return [0, 0];
  let h: number;
  if (max === r) h = ((g - b) / d) % 6;
  else if (max === g) h = (b - r) / d + 2;
  else h = (r - g) / d + 4;
  h *= 60;
  if (h < 0) h += 360;
  return [h, (d / max) * 100];
}

/** CIE 1931 xy (Y = 1) to sRGB, normalised so the largest channel is 255 (as Home Assistant does). */
export function xyToRgb(x: number, y: number): Rgb {
  if (y === 0) return [0, 0, 0];
  const Y = 1;
  const X = (Y / y) * x;
  const Z = (Y / y) * (1 - x - y);
  const lin = [
    X * 1.656492 - Y * 0.354851 - Z * 0.255038,
    -X * 0.707196 + Y * 1.655397 + Z * 0.036152,
    X * 0.051713 - Y * 0.121364 + Z * 1.01153,
  ];
  const gam = lin.map((v) => Math.max(0, v <= 0.0031308 ? 12.92 * v : 1.055 * Math.pow(v, 1 / 2.4) - 0.055));
  const top = Math.max(...gam);
  if (top <= 0) return [0, 0, 0];
  return [clampByte((gam[0] / top) * 255), clampByte((gam[1] / top) * 255), clampByte((gam[2] / top) * 255)];
}

const lin = (c: number) => {
  const v = c / 255;
  return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
};

/** Relative luminance Y (0..1) of an sRGB color. */
export const luminance = ([r, g, b]: Rgb) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);

/**
 * Chromatic adaptation for color-temperature whites: eyes adapt, so a 2700 K bulb looks cream rather
 * than the saturated orange of its raw black-body color. Blends `k` of the way towards white.
 */
export const adaptWhite = ([r, g, b]: Rgb, k = 0.25): Rgb => [clampByte(r + (255 - r) * k), clampByte(g + (255 - g) * k), clampByte(b + (255 - b) * k)];

export interface DisplayColor {
  lit: boolean;
  rgb: Rgb;
  /** 0..1 from HA brightness (0..255). */
  level: number;
}

const WARM_WHITE = 2700;

/** The color a light should glow with in the scene, from its live state. */
export function displayColor(entity: HassEntity | undefined): DisplayColor {
  if (!entity || entity.state !== "on") return { lit: false, rgb: [0, 0, 0], level: 0 };
  const a = entity.attributes ?? {};
  const level = typeof a.brightness === "number" ? Math.max(0, Math.min(255, a.brightness)) / 255 : 1;
  let rgb: Rgb;
  // in color_temp mode HA also reports an rgb_color; the kelvin (adapted) is what the eye sees
  if (a.color_mode === "color_temp" && typeof a.color_temp_kelvin === "number") rgb = adaptWhite(kelvinToRgb(a.color_temp_kelvin));
  else if (Array.isArray(a.rgb_color) && a.rgb_color.length === 3) rgb = [a.rgb_color[0], a.rgb_color[1], a.rgb_color[2]];
  else if (typeof a.color_temp_kelvin === "number") rgb = adaptWhite(kelvinToRgb(a.color_temp_kelvin));
  else if (Array.isArray(a.hs_color)) rgb = hsToRgb(a.hs_color[0], a.hs_color[1]);
  else if (Array.isArray(a.xy_color)) rgb = xyToRgb(a.xy_color[0], a.xy_color[1]);
  else rgb = adaptWhite(kelvinToRgb(WARM_WHITE));
  return { lit: true, rgb, level };
}

export const rgbCss = ([r, g, b]: Rgb) => `rgb(${r}, ${g}, ${b})`;

/**
 * Mixes a linear (0..1) color towards its own luminance (Rec. 709): `k` = 0.18 keeps 82 % of the saturation at
 * the same brightness. What a colored lamp throws on walls and floor goes through it, so a pure red or blue
 * tints the room without wiping out its materials (the lamp itself keeps the pure color).
 */
export function desaturate([r, g, b]: [number, number, number], k: number): [number, number, number] {
  const y = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return [r + (y - r) * k, g + (y - g) * k, b + (y - b) * k];
}
