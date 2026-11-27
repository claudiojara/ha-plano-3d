/**
 * Light markers are hidden by default: a marker fades in only when the camera is zoomed in and looking
 * close to its light (each Vistas preset reveals the lights of its part of the room). "Mostrar luces"
 * shows them all (and keeps them focusable for keyboard users).
 */
const smoothstep = (e0: number, e1: number, x: number) => {
  const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
};

/** Fully visible within 1.8 m of the looked-at point, hidden beyond 3 m. */
export const MARKER_NEAR = 1.8;
export const MARKER_FAR = 3.0;
/** Camera-to-target distances where markers start/stop showing (overview views hide them all). */
export const ZOOM_NEAR = 5.5;
export const ZOOM_FAR = 7.0;

/**
 * @param lightToTarget metres from the light to the orbit target (the point the camera looks at)
 * @param cameraToTarget metres from the camera to that target
 */
export function markerOpacity(lightToTarget: number, cameraToTarget: number, showAll = false): number {
  if (showAll) return 1;
  return (1 - smoothstep(MARKER_NEAR, MARKER_FAR, lightToTarget)) * (1 - smoothstep(ZOOM_NEAR, ZOOM_FAR, cameraToTarget));
}
