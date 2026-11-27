/**
 * Virtual covers (`covers: [{ virtual: true, window: south, style: curtain }]`): a blind or curtain that exists
 * only in the 3D. The card keeps each one's position (0..100, 100 open; default open) per browser, like the other
 * view settings, and shows it as a made-up cover entity, so the marker, the menu tile, the panel and the light
 * through the window work as for a real one. Its panel's calls are applied here and never reach Home Assistant.
 */
import { applyDeviceCall, coverPosition, isVirtualEntity, type DeviceConfig } from "./devices";
import type { HassEntity } from "./types";

export const VIRTUAL_COVERS_KEY = "ha-plano-3d:cortinas-3d";

/** open, close and set position (no stop: it does not move over time) */
const FEATURES = 1 | 2 | 4;

type Store = Pick<Storage, "getItem"> & Partial<Pick<Storage, "setItem">>;

/** Positions by virtual entity id, as saved; anything unreadable is left out (it opens). */
export function loadVirtualCovers(storage: Store | null | undefined): Record<string, number> {
  try {
    const raw = storage?.getItem(VIRTUAL_COVERS_KEY);
    const v: unknown = raw ? JSON.parse(raw) : null;
    if (!v || typeof v !== "object" || Array.isArray(v)) return {};
    const out: Record<string, number> = {};
    for (const [k, p] of Object.entries(v)) if (isVirtualEntity(k) && typeof p === "number" && Number.isFinite(p)) out[k] = Math.max(0, Math.min(100, Math.round(p)));
    return out;
  } catch {
    return {};
  }
}

export function saveVirtualCovers(positions: Record<string, number>, storage: Store | null | undefined) {
  try {
    storage?.setItem?.(VIRTUAL_COVERS_KEY, JSON.stringify(positions));
  } catch {
    /* private mode: ignore */
  }
}

/** The made-up entity a virtual cover shows (`name`: the YAML's, else the card's default for its style). */
export function virtualCoverState(entity: string, position: number, name: string): HassEntity {
  const p = Math.max(0, Math.min(100, Math.round(position)));
  return {
    entity_id: entity,
    state: p > 0 ? "open" : "closed",
    attributes: { friendly_name: name, current_position: p, supported_features: FEATURES },
    last_changed: "",
    last_updated: "",
  } as HassEntity;
}

/** The virtual covers' entities, by id, at their saved positions (unknown: open). */
export function virtualCoverStates(devices: DeviceConfig[], positions: Record<string, number>, nameOf: (d: DeviceConfig) => string): Record<string, HassEntity> | undefined {
  const virtual = devices.filter((d) => d.virtual);
  if (!virtual.length) return undefined;
  return Object.fromEntries(virtual.map((d) => [d.entity, virtualCoverState(d.entity, positions[d.entity] ?? 100, nameOf(d))]));
}

/** The virtual entity a call is for, or undefined when it is not for one (it goes to Home Assistant as usual). */
export function virtualTarget(call: { data?: Record<string, unknown> }): string | undefined {
  const id = call.data?.entity_id;
  return isVirtualEntity(id) ? (id as string) : undefined;
}

/**
 * A cover call (open, close, set position, toggle) applied to a virtual cover: its new position, or undefined
 * when the call does not move it (stop, another domain).
 */
export function virtualCoverCall(current: HassEntity, call: { domain: string; service: string; data: Record<string, unknown> }): number | undefined {
  if (call.domain !== "cover") return undefined;
  const next = applyDeviceCall(current, call.domain, call.service, call.data);
  if (next === current) return undefined;
  return coverPosition(next) ?? undefined;
}
