/**
 * Optional "Ambiente" effects and options (all off by default): config validation, per-browser persistence
 * and the candle flicker. The Three.js objects live in ambience-scene.ts and only exist while their option
 * is on.
 */
export const AMBIENCE_KEYS = ["vignette", "pumpkin", "window_rain"] as const;
/** Options that existed once (walls and views are always on now); old YAML or stored values are ignored silently. */
const REMOVED_KEYS = ["city", "rain", "sky", "walls", "views"];
export type AmbienceKey = (typeof AMBIENCE_KEYS)[number];
export type Ambience = Record<AmbienceKey, boolean>;

/** Menu icons; the names are in i18n.ts (`ambience.<key>`). */
export const AMBIENCE_ICONS: Record<AmbienceKey, string> = {
  vignette: "mdi:image-filter-vintage",
  pumpkin: "mdi:halloween",
  window_rain: "mdi:weather-pouring",
};

export const NO_AMBIENCE: Ambience = { vignette: false, pumpkin: false, window_rain: false };
export const AMBIENCE_STORAGE_KEY = "ha-plano-3d:ambiente";
const ANIMATED: AmbienceKey[] = ["pumpkin", "window_rain"];

const isKey = (k: string): k is AmbienceKey => (AMBIENCE_KEYS as readonly string[]).includes(k);

/** `ambience: { pumpkin: true, ... }` from the card YAML. Throws on invalid input. */
export function resolveAmbience(cfg: unknown): Ambience {
  if (cfg === undefined) return { ...NO_AMBIENCE };
  if (!cfg || typeof cfg !== "object" || Array.isArray(cfg)) throw new Error("`ambience` must be a map like { vignette: true, pumpkin: false }");
  const out = { ...NO_AMBIENCE };
  for (const [k, v] of Object.entries(cfg)) {
    if (REMOVED_KEYS.includes(k)) continue;
    if (!isKey(k)) throw new Error(`ambience.${k} is unknown (use ${AMBIENCE_KEYS.join(", ")})`);
    if (typeof v !== "boolean") throw new Error(`ambience.${k} must be true or false`);
    out[k] = v;
  }
  return out;
}

type Store = Pick<Storage, "getItem"> & Partial<Pick<Storage, "setItem">>;

/** YAML defaults overridden by this browser's choices (if storage works and holds valid data). */
export function loadAmbience(defaults: Ambience, storage: Store | null | undefined): Ambience {
  const out = { ...defaults };
  try {
    const raw = storage?.getItem(AMBIENCE_STORAGE_KEY);
    const saved = raw ? JSON.parse(raw) : null;
    if (saved && typeof saved === "object") for (const k of AMBIENCE_KEYS) if (typeof saved[k] === "boolean") out[k] = saved[k];
  } catch {
    /* private mode or junk: keep the defaults */
  }
  return out;
}

export function saveAmbience(a: Ambience, storage: Store | null | undefined) {
  try {
    storage?.setItem?.(AMBIENCE_STORAGE_KEY, JSON.stringify(a));
  } catch {
    /* private mode: ignore */
  }
}

/** True when an enabled effect needs the render loop to keep running. */
export const needsAnimation = (a: Ambience, reducedMotion: boolean) => !reducedMotion && ANIMATED.some((k) => a[k]);

/** Candle-like flicker 0.55..1 from time in seconds (sum of incommensurate sines, no state). */
export function flicker(t: number, seed = 0): number {
  const n = Math.sin(t * 7.3 + seed) * 0.5 + Math.sin(t * 13.1 + seed * 2.1) * 0.3 + Math.sin(t * 23.7 + seed * 0.7) * 0.2;
  return 0.775 + 0.225 * n;
}
