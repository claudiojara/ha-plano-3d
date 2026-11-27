/** Home Assistant's registries as the frontend's `hass` carries them: which area an entity is in, and which ones to leave out. */
import type { Hass, HassEntityEntry } from "./types";

/** The area an entity is in: its own registry area, else its device's (undefined when neither is set). */
export function entityArea(id: string, hass: Pick<Hass, "entities" | "devices">): string | undefined {
  const e = hass.entities?.[id];
  if (!e) return undefined;
  return e.area_id ? e.area_id : e.device_id ? (hass.devices?.[e.device_id]?.area_id ?? undefined) : undefined;
}

/** Hidden or disabled (scenes, devices and the area checklist skip these). */
export const hiddenEntry = (e: HassEntityEntry | undefined): boolean => !e || !!e.hidden || !!e.hidden_by || !!e.disabled_by;
