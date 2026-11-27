/**
 * `view_mode:` how the room is looked at. `3d` (default) is the orbiting 3D view; `top` («Desde arriba») is a plan
 * view: the camera straight down over the room, north of the plan up, no orbit (pinch / wheel zoom and drag pan
 * stay, «Centrar» brings the framing back). The YAML value is the default and each browser can switch in
 * Vista › Cámara, like Día / Noche and the style.
 *
 * The top view is the same perspective camera with a narrow field of view (it reads almost like a plan, and the
 * reframing around panels, picking, markers and the blueprint / pixel passes keep working unchanged). Pure logic:
 * config, storage, the framing that fits the room, the compass. The scene side is in scene.ts (setTopView).
 */

export type ViewMode = "3d" | "top";

export const VIEW_MODES: readonly ViewMode[] = ["3d", "top"];
export const VIEW_MODE_KEY = "ha-plano-3d:vista-modo";

/** The smaller of the top view's two fields of view (degrees): narrow, so walls barely lean outwards. */
export const TOP_FOV = 16;
/** Breathing room around the walls in the top view (1 = the wall tops touch the edges). */
export const TOP_MARGIN = 1.1;

const isMode = (v: unknown): v is ViewMode => typeof v === "string" && (VIEW_MODES as readonly string[]).includes(v);

/** `view_mode` from the YAML: omitted is 3d; anything unknown is an error (HA shows it as an error card). */
export function resolveViewMode(v: unknown): ViewMode {
  if (v === undefined || v === null) return "3d";
  if (!isMode(v)) throw new Error("`view_mode` must be 3d (the orbiting view) or top (straight down, like a plan)");
  return v;
}

type Store = Pick<Storage, "getItem"> & Partial<Pick<Storage, "setItem">>;

/** This browser's choice, or the YAML's (`fallback`) when it has none or storage throws. */
export function loadViewMode(fallback: ViewMode, storage: Store | null | undefined): ViewMode {
  try {
    const v = storage?.getItem(VIEW_MODE_KEY);
    return isMode(v) ? v : fallback;
  } catch {
    return fallback;
  }
}

export function saveViewMode(mode: ViewMode, storage: Store | null | undefined) {
  try {
    storage?.setItem?.(VIEW_MODE_KEY, mode);
  } catch {
    /* private mode: ignore */
  }
}

/**
 * The top view's vertical field of view (degrees) for an aspect ratio (width / height): the narrower of the two
 * fields of view is TOP_FOV, so a tall phone card gets a taller one instead of a camera far away.
 */
export function topFov(aspect: number): number {
  const a = aspect > 0 && Number.isFinite(aspect) ? aspect : 1;
  if (a >= 1) return TOP_FOV;
  const half = (TOP_FOV * Math.PI) / 360;
  return (360 / Math.PI) * Math.atan(Math.tan(half) / a);
}

export interface TopRoom {
  /** inner size (m): along x (west to east), along y (north to south), height */
  length: number;
  depth: number;
  height: number;
  /** wall thickness (m), drawn outside the inner size */
  wall: number;
}

/**
 * Height of the camera above the floor (looking straight down at the room's centre) that fits the whole room in a
 * view of `aspect` and vertical field of view `fovDeg`. In perspective the wall tops are the widest thing on screen
 * (nearest to the camera), so they are what has to fit, with TOP_MARGIN around them.
 */
export function topDistance(room: TopRoom, aspect: number, fovDeg: number, margin = TOP_MARGIN): number {
  const a = aspect > 0 && Number.isFinite(aspect) ? aspect : 1;
  const v = (fovDeg * Math.PI) / 360; // half the vertical field of view
  const h = Math.atan(Math.tan(v) * a); // half the horizontal one
  const halfX = room.length / 2 + room.wall;
  const halfZ = room.depth / 2 + room.wall;
  return room.height + margin * Math.max(halfX / Math.tan(h), halfZ / Math.tan(v));
}

/**
 * The compass needle's rotation (degrees, clockwise on screen) in the top view: the plan's north is up, and
 * `orientation` (sun.orientation) is the real bearing the plan's north faces, so real north is that much
 * counter-clockwise.
 */
export function compassRotation(orientation: number): number {
  const r = -(((orientation % 360) + 360) % 360);
  return r <= -180 ? r + 360 : r === 0 ? 0 : r;
}
