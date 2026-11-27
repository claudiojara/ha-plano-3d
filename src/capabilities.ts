import type { HassEntity } from "./types";

export const COLOR_MODES = ["hs", "xy", "rgb", "rgbw", "rgbww"] as const;

export interface Controls {
  available: boolean;
  toggle: true;
  brightness: boolean;
  color: boolean;
  colorTemp: { min: number; max: number } | null;
  effects: string[] | null;
}

const DEFAULT_CT = { min: 2000, max: 6500 };

function colorTempRange(a: Record<string, any>): { min: number; max: number } {
  if (typeof a.min_color_temp_kelvin === "number" && typeof a.max_color_temp_kelvin === "number") {
    return { min: a.min_color_temp_kelvin, max: a.max_color_temp_kelvin };
  }
  if (typeof a.min_mireds === "number" && typeof a.max_mireds === "number" && a.min_mireds > 0) {
    return { min: Math.round(1e6 / a.max_mireds), max: Math.round(1e6 / a.min_mireds) };
  }
  return { ...DEFAULT_CT };
}

/** Maps an entity's real capabilities to the controls the panel shows. */
export function controlsFor(entity: HassEntity | undefined): Controls {
  if (!entity) {
    return { available: false, toggle: true, brightness: false, color: false, colorTemp: null, effects: null };
  }
  const a = entity.attributes ?? {};
  const modes: string[] = Array.isArray(a.supported_color_modes) ? a.supported_color_modes : [];
  const color = modes.some((m) => (COLOR_MODES as readonly string[]).includes(m));
  const hasCt = modes.includes("color_temp");
  const brightness = modes.some((m) => m !== "onoff");
  const effects = Array.isArray(a.effect_list) && a.effect_list.length > 0 ? [...a.effect_list] : null;
  return {
    available: entity.state !== "unavailable" && entity.state !== "unknown",
    toggle: true,
    brightness,
    color,
    colorTemp: hasCt ? colorTempRange(a) : null,
    effects,
  };
}
