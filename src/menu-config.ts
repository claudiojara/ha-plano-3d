/**
 * `menu:` (which parts of the card's menus are offered) and `tap_action:` (what tapping a lamp does).
 *
 * `menu:` keys, all true by default; `false` hides that part for everyone using the dashboard:
 * - `scenes`, `lights`, `view`: the three buttons of the bar (and their menus);
 * - `live`: Modo vivo (its switch, «Lanzar ahora» and «Modo vivo → luces reales»); hidden means off;
 * - `ambience`: the 3D ambience toggles (pumpkin, window rain);
 * - `views`: the saved camera views (Vista › Cámara);
 * - `simulation`: Simulación (Vista › Avanzado);
 * - `devices`: the blinds, doors, climate and switches in the Luces menu (they stay in 3D, tappable).
 *
 * `tap_action: panel | toggle` (globally and per light; default panel): with `toggle` a tap on the lamp
 * (in 3D or its marker) turns it on/off, and a long press, a right click or the context-menu key opens its
 * panel; the Luces menu always opens the panel.
 */
export const MENU_KEYS = ["scenes", "lights", "view", "live", "ambience", "views", "simulation", "devices"] as const;
export type MenuKey = (typeof MENU_KEYS)[number];
export type MenuConfig = Record<MenuKey, boolean>;

export const ALL_MENUS: MenuConfig = Object.fromEntries(MENU_KEYS.map((k) => [k, true])) as MenuConfig;

const isMenuKey = (k: string): k is MenuKey => (MENU_KEYS as readonly string[]).includes(k);

/** `menu: { simulation: false, … }` from the card YAML. Throws on invalid input. */
export function resolveMenu(cfg: unknown): MenuConfig {
  if (cfg === undefined || cfg === null) return { ...ALL_MENUS };
  if (typeof cfg !== "object" || Array.isArray(cfg)) throw new Error("`menu` must be a map like { simulation: false, live: false }");
  const out = { ...ALL_MENUS };
  for (const [k, v] of Object.entries(cfg)) {
    if (!isMenuKey(k)) throw new Error(`menu.${k} is unknown (use ${MENU_KEYS.join(", ")})`);
    if (typeof v !== "boolean") throw new Error(`menu.${k} must be true or false`);
    out[k] = v;
  }
  return out;
}

export const TAP_ACTIONS = ["panel", "toggle"] as const;
export type TapAction = (typeof TAP_ACTIONS)[number];

/** A `tap_action` value (`where` names the key in the error). Undefined stays undefined. */
export function resolveTapAction(v: unknown, where = "`tap_action`"): TapAction | undefined {
  if (v === undefined) return undefined;
  if (typeof v !== "string" || !(TAP_ACTIONS as readonly string[]).includes(v)) throw new Error(`${where} must be panel or toggle`);
  return v as TapAction;
}

/** What a tap on this light does: its own `tap_action`, else the card's, else the panel. */
export const tapActionOf = (light: { tap_action?: TapAction }, card: TapAction | undefined): TapAction => light.tap_action ?? card ?? "panel";

/** Long press on a lamp (ms): opens its panel when a tap toggles it. */
export const LONG_PRESS_MS = 500;

export const PANEL_POSITIONS = ["anchored", "side"] as const;
/** Where a device's panel opens on a wide card: next to the tapped object (default) or at the side. */
export type PanelPosition = (typeof PANEL_POSITIONS)[number];

/** `panel_position`: anchored (default) or side. */
export function resolvePanelPosition(v: unknown): PanelPosition {
  if (v === undefined) return "anchored";
  if (typeof v !== "string" || !(PANEL_POSITIONS as readonly string[]).includes(v)) throw new Error("`panel_position` must be anchored or side");
  return v as PanelPosition;
}
