/**
 * Consumo eléctrico: `power: sensor.x` (a power sensor, in W or kW) on a light or a device. Its panel's state line
 * says how much it draws now, and with Vista › Mostrar › «Consumo» (off by default, remembered in this browser) a
 * small «45 W» chip follows it in the room, with a faint ring on the floor whose strength grows with the watts,
 * and the readings strip ends with the room's total. Unknown / unavailable: nothing is shown for it. Pure.
 */
import type { HassEntity } from "./types";

export const POWER_SHOWN_KEY = "ha-plano-3d:consumo";

/** `power` on a light or device: a sensor.* entity; undefined when omitted. Throws otherwise. */
export function resolvePower(v: unknown, at: string): string | undefined {
  if (v === undefined || v === null || v === false) return undefined;
  if (typeof v !== "string" || !/^sensor\.[a-z0-9_]+$/.test(v)) throw new Error(`${at}.power must be a power sensor (sensor.*, in W or kW)`);
  return v;
}

/** Watts from a power sensor's state (kW and mW converted); null when unknown, unavailable or not a number. */
export function watts(st: HassEntity | undefined): number | null {
  if (!st || st.state === "unknown" || st.state === "unavailable" || st.state.trim() === "") return null;
  const n = Number(st.state);
  if (!Number.isFinite(n)) return null;
  const unit = String(st.attributes.unit_of_measurement ?? "W").trim();
  const w = unit === "kW" ? n * 1000 : unit === "mW" ? n / 1000 : unit === "MW" ? n * 1e6 : n;
  return Math.max(0, w);
}

/** «45 W», «0,4 W», «1,25 kW» in the given number locale. */
export function formatWatts(w: number, locale: string | string[] | undefined = "es"): string {
  if (w >= 1000) return `${new Intl.NumberFormat(locale, { maximumFractionDigits: 2 }).format(w / 1000)} kW`;
  return `${new Intl.NumberFormat(locale, { maximumFractionDigits: w < 10 ? 1 : 0 }).format(w)} W`;
}

/**
 * How strong the floor ring is for a draw (0..1): logarithmic, so a 5 W bulb still shows and a 2 kW heater is the
 * top (nothing under 0.5 W: a standby plug is not «drawing»).
 */
export function powerLevel(w: number | null): number {
  if (w === null || !(w >= 0.5)) return 0;
  return Math.max(0.12, Math.min(1, Math.log10(w / 0.5) / Math.log10(2000 / 0.5)));
}

/** The chip's colour for a level: a quiet grey-green when low, amber, then a warm red near the top. */
export function powerColor(level: number): string {
  const k = Math.max(0, Math.min(1, level));
  const stops: [number, [number, number, number]][] = [
    [0, [168, 196, 160]],
    [0.55, [255, 190, 90]],
    [1, [255, 110, 80]],
  ];
  let i = 0;
  while (i < stops.length - 2 && k > stops[i + 1]![0]) i++;
  const [a, ca] = stops[i]!;
  const [b, cb] = stops[i + 1]!;
  const f = (k - a) / (b - a);
  const c = ca.map((x, j) => Math.round(x + (cb[j]! - x) * f));
  return `rgb(${c[0]}, ${c[1]}, ${c[2]})`;
}

/** The room's total: the sum of the known draws, null when none is known. */
export function totalWatts(list: readonly (number | null)[]): number | null {
  const known = list.filter((w): w is number => w !== null);
  return known.length ? known.reduce((a, b) => a + b, 0) : null;
}
