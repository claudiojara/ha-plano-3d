/**
 * "Vistas": a camera preset in room coordinates (x east, y south, z up), from the room's `views:`. Keep each
 * within the orbit limits (distance >= 3 m, above the target) so OrbitControls never snaps it after the tween.
 */
import type { RoomPosition } from "./types";

export interface ViewPreset {
  id: string;
  name: string;
  position: RoomPosition;
  target: RoomPosition;
}
