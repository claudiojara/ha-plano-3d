/**
 * Temperatura por zona: a soft tint on the floor, cool blue → neutral → warm orange, interpolated (inverse distance
 * weighting) between the readings that have a `position` and a temperature sensor (outdoor `weather.*` readings
 * do not count). One sensor: the whole floor gets its faint tint; none: nothing. Vista › Mostrar › «Temperatura»
 * (off by default, remembered in this browser) with a small legend (min / max). The scene draws it as one canvas
 * texture on a floor-sized plane, rebuilt only when a rounded temperature changes. Pure.
 */
import type { ReadingConfig } from "./readings";
import type { HassEntity } from "./types";

export const TEMP_SHOWN_KEY = "ha-plano-3d:temperatura";

export interface TempSource {
  /** room coordinates (m): x east, y south */
  x: number;
  y: number;
  /** °C */
  c: number;
  /** as the sensor reports it (its unit), for the legend */
  value: number;
  unit: string;
}

const isTempEntity = (st: HassEntity | undefined) => {
  if (!st) return false;
  const unit = String(st.attributes.unit_of_measurement ?? "");
  return st.attributes.device_class === "temperature" || unit === "°C" || unit === "°F";
};

/** The located readings' temperatures now (unknown / unavailable ones left out), in °C. */
export function tempSources(readings: readonly ReadingConfig[], states: Record<string, HassEntity>): TempSource[] {
  const out: TempSource[] = [];
  for (const r of readings) {
    if (!r.position) continue;
    const id = r.entities.find((e) => e.startsWith("sensor.") && isTempEntity(states[e]));
    const st = id ? states[id] : undefined;
    const v = st ? Number(st.state) : Number.NaN;
    if (!st || st.state.trim() === "" || !Number.isFinite(v)) continue;
    const unit = String(st.attributes.unit_of_measurement ?? "°C");
    out.push({ x: r.position[0], y: r.position[1], c: unit === "°F" ? ((v - 32) * 5) / 9 : v, value: v, unit });
  }
  return out;
}

/** Whether a config could ever show the tint: some reading has a position and a sensor (for the menu entry). */
export const hasTempReadings = (readings: readonly ReadingConfig[]) => readings.some((r) => r.position && r.entities.some((e) => e.startsWith("sensor.")));

/** Inverse distance weighting (power 2) at a room point; the source's own value on top of it. */
export function idw(points: readonly TempSource[], x: number, y: number): number {
  let num = 0;
  let den = 0;
  for (const p of points) {
    const d2 = (p.x - x) ** 2 + (p.y - y) ** 2;
    if (d2 < 1e-6) return p.c;
    num += p.c / d2;
    den += 1 / d2;
  }
  return den ? num / den : Number.NaN;
}

/** The interpolated temperature at each cell centre of a cols × rows grid over a length × depth floor (row-major, north row first). */
export function tempGrid(points: readonly TempSource[], length: number, depth: number, cols: number, rows: number): Float32Array {
  const g = new Float32Array(cols * rows);
  for (let j = 0; j < rows; j++)
    for (let i = 0; i < cols; i++) g[j * cols + i] = points.length === 1 ? points[0]!.c : idw(points, ((i + 0.5) / cols) * length, ((j + 0.5) / rows) * depth);
  return g;
}

/** neutral temperature (°C) and how far from it (°C) the tint is full */
export const NEUTRAL_C = 21;
export const SPAN_C = 4;
const COOL: [number, number, number] = [70, 145, 255];
const NEUTRAL: [number, number, number] = [235, 228, 210];
const WARM: [number, number, number] = [255, 135, 45];

/** The tint for a temperature (°C): colour and opacity (more away from neutral; `single` = one sensor, fainter). */
export function tempTint(c: number, single = false): { rgb: [number, number, number]; a: number } {
  const k = Math.max(-1, Math.min(1, (c - NEUTRAL_C) / SPAN_C));
  const to = k < 0 ? COOL : WARM;
  const f = Math.abs(k);
  const rgb = NEUTRAL.map((n, i) => Math.round(n + (to[i]! - n) * f)) as [number, number, number];
  const a = (0.04 + 0.46 * f ** 0.7) * (single ? 0.7 : 1);
  return { rgb, a };
}

/** RGBA pixels for a grid of temperatures (the texture's contents). */
export function tempPixels(grid: Float32Array, single: boolean): Uint8ClampedArray {
  const px = new Uint8ClampedArray(grid.length * 4);
  grid.forEach((c, i) => {
    const { rgb, a } = tempTint(c, single);
    px[i * 4] = rgb[0];
    px[i * 4 + 1] = rgb[1];
    px[i * 4 + 2] = rgb[2];
    px[i * 4 + 3] = Math.round(a * 255);
  });
  return px;
}

/** What the texture depends on: positions and temperatures rounded to 0.1 °C (equal key: nothing to rebuild). */
export const tempKey = (points: readonly TempSource[]) => points.map((p) => `${p.x},${p.y}:${p.c.toFixed(1)}`).join("|");

/** The legend: the lowest and highest reading (in the sensors' unit) and their tints as CSS colours. */
export function tempLegend(points: readonly TempSource[]): { min: TempSource; max: TempSource; from: string; to: string } | null {
  if (!points.length) return null;
  const sorted = [...points].sort((a, b) => a.c - b.c);
  const min = sorted[0]!;
  const max = sorted[sorted.length - 1]!;
  const css = (c: number) => {
    const { rgb } = tempTint(c);
    return `rgb(${rgb[0]}, ${rgb[1]}, ${rgb[2]})`;
  };
  return { min, max, from: css(min.c), to: css(max.c) };
}
