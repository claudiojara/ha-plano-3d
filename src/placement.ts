/**
 * The editor's "Ubicar" handshake. The editor and the preview card are separate elements, so they talk
 * through window events carrying the editor's nonce:
 *   editor -> PLACE_EVENT {nonce, index, kind, name} (index -1 or null detail: stop)
 *   card   -> PLACED_EVENT {nonce, index, position} after a tap, or PLACE_CANCEL_EVENT {nonce}
 * Only the card inside Home Assistant's edit-card dialog answers: in edit mode the dashboard card behind
 * the dialog has `preview` and `editMode` set too (checked on HA 2026.11), so those flags cannot tell them apart.
 */
import type { LightKind, RoomPosition } from "./types";

export const PLACE_EVENT = "ha-plano-3d-place";
export const PLACED_EVENT = "ha-plano-3d-placed";
export const PLACE_CANCEL_EVENT = "ha-plano-3d-place-cancel";

export interface PlaceRequest {
  nonce: string;
  index: number;
  kind: LightKind;
  name: string;
}

export interface PlacedDetail {
  nonce: string;
  index: number;
  position: RoomPosition;
}

/** Tag names of the elements that host the preview in Home Assistant's card editor. */
const PREVIEW_HOSTS = ["hui-dialog-edit-card", "hui-card-preview"];

/** True for the card shown in the editor dialog (or one that opts in with an `editor-preview` attribute, as the dev harness does). */
export function inEditorPreview(el: TreeNode & { hasAttribute(name: string): boolean }): boolean {
  if (el.hasAttribute("editor-preview")) return true;
  let node: TreeNode | null = el;
  for (let i = 0; i < 60 && node; i++) {
    if (typeof node.tagName === "string" && PREVIEW_HOSTS.includes(node.tagName.toLowerCase())) return true;
    const parent: TreeNode | null = node.parentNode ?? null;
    // a shadow root's parent is null: continue from its host
    node = parent && parent.host ? parent.host : parent;
  }
  return false;
}

/** The bits of a DOM node the walk reads (light DOM parents, shadow root hosts). */
interface TreeNode {
  tagName?: string;
  parentNode?: TreeNode | null;
  host?: TreeNode;
}
