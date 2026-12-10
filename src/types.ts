export interface HassEntity {
  entity_id: string;
  state: string;
  attributes: Record<string, any>;
  last_changed: string;
  last_updated: string;
}

/** An entity registry display entry (only the fields the card reads). */
export interface HassEntityEntry {
  platform?: string;
  area_id?: string | null;
  device_id?: string | null;
  hidden?: boolean;
  hidden_by?: string | null;
  disabled_by?: string | null;
  /** "config" or "diagnostic": a device's settings or diagnostics, not the device itself */
  entity_category?: string | null;
}

/** The subset of the Lovelace `hass` object this card uses. */
export interface Hass {
  states: Record<string, HassEntity>;
  callService(domain: string, service: string, data?: Record<string, unknown>): Promise<unknown>;
  /** REST call through HA's frontend connection (used read-only, to simulate scenes) */
  callApi?<T = unknown>(method: "GET", path: string): Promise<T>;
  /** fetch with the frontend's Authorization header (camera stream for the TV; no token in the URL) */
  fetchWithAuth?(path: string, init?: RequestInit): Promise<Response>;
  /** WebSocket command (only `auth/sign_path`, when fetchWithAuth is missing) */
  callWS?<T = unknown>(msg: Record<string, unknown>): Promise<T>;
  hassUrl?(path?: string): string;
  /** entity registry display entries (the frontend's hass.entities): an entity's integration, area and device */
  entities?: Record<string, HassEntityEntry>;
  /** device registry entries (the frontend's hass.devices): a device's area */
  devices?: Record<string, { area_id?: string | null }>;
  /** areas (the frontend's hass.areas) */
  areas?: Record<string, { area_id: string; name: string }>;
  themes?: { darkMode?: boolean };
  language?: string;
  /** the user's profile settings (language, number format, time zone) */
  locale?: { language?: string; number_format?: string; time_zone?: string };
  /** core config: the server time zone, the country (seasons) and the home's latitude and longitude (sun times) */
  config?: { time_zone?: string; country?: string | null; latitude?: number; longitude?: number };
}

export type Rgb = [number, number, number];

/** Fixture shape drawn in the 3D scene. */
export type LightKind = "sconce" | "ceiling" | "strip" | "bar" | "cube" | "ufo" | "pedestal" | "bulb" | "beam" | "pendant";

/** Room coordinates in metres: x east (0..7), y south (0..3.6), z up (0..2.4), as in gen_iso.py. */
export type RoomPosition = [number, number, number];

export interface LightConfig {
  entity: string;
  position: RoomPosition;
  kind: LightKind;
  name?: string;
  /** addressable LED count (WLED / ESPHome); for WLED it is read from sensor.<name>_led_count when omitted */
  leds?: number;
  /** WLED host for the real per-LED live view; for WLED it is read from sensor.<name>_ip when omitted */
  wled_host?: string;
  /** TLS host name that proxies the WLED (e.g. Traefik) for the live view from https pages (wss://<host>/ws) */
  wled_secure_host?: string;
  /** brightness -> light output exponent (default 2.2; WLED with gamma-corrected brightness 2.8) */
  brightness_gamma?: number;
  /** light intensity at 100 % (default per kind) */
  max_intensity?: number;
  /** what a tap on this lamp does (default: the card's `tap_action`, else panel) */
  tap_action?: import("./menu-config").TapAction;
  /** its power sensor (sensor.*, W or kW): watts in its panel and, with Vista › Mostrar › Consumo, in the room */
  power?: string;
  /** an element drawn as the lamp instead of the kind's look (parts with glow: true are its shade) */
  fixture?: string;
  /** the fixture's parts in the room (resolved from `fixture`) */
  fixtureParts?: import("./elements").ResolvedPart[];
}

export interface CardConfig {
  type: string;
  lights?: LightConfig[];
  height?: number | string;
  presence?: import("./presence").PresenceConfig[];
  /** Escenas actions: HA scenes/scripts and view actions; omitted = the scenes of `area` (none without it) */
  actions?: import("./actions").ActionConfig[];
  /** HA area whose scenes make the Escenas menu while `actions` is omitted */
  area?: string;
  /** default brightness gamma for all lights */
  brightness_gamma?: number;
  title?: string;
  /** "Ambiente" defaults: { vignette, pumpkin, walls, views } booleans (removed keys are ignored) */
  ambience?: Partial<Record<import("./ambience").AmbienceKey, boolean>> & Record<string, unknown>;
  /** "Modo ahorro" default: 30 fps, pixel ratio 1, no decorative animation */
  power_saving?: boolean;
  /** Day / night ambience default: auto (follows sun.sun), day or night */
  day_night?: string;
  /** real TV on the 3D TV: { entity: media_player.x, media?: [companion players] }; omitted or false = none */
  tv?: { entity: string; media?: string[]; power_on?: string; remote?: boolean } | false;
  /** the room: "generic" (default) or { size, walls, furniture, camera, table, sofa, tv, printer, … } */
  room?: string | Record<string, unknown>;
  /** real lights that follow the 3D TV picture ("Luces reales siguen la TV"); omitted = none (no tile) */
  tv_lights?: string[];
  /** camera shown on the 3D TV (Eventos → TV): camera.x or { entity: camera.x, name }; omitted = none */
  camera?: string | { entity: string; name?: string };
  /** real scene per Modo vivo event ("Modo vivo → luces reales"): { <event id>: scene.x }; omitted = none */
  live_scenes?: Record<string, string>;
  /** Modo vivo board games and pets: { games: [{ id, name, model, icon }], pets: [...] }; omitted = a generic game, a cat and a dog */
  live?: { games?: { id: string; name?: string; model: string; icon?: string }[]; pets?: { id: string; name?: string; model: string; icon?: string }[] };
  /** sensor readings, a strip under the room: [{ name, entities, position? }]; omitted or false = none */
  readings?: { name?: string; position?: RoomPosition; entities?: string[]; entity?: string }[] | false;
  /** parts of the menus to hide: { scenes, lights, view, live, ambience, views, simulation: false }; omitted = all shown */
  menu?: Partial<Record<import("./menu-config").MenuKey, boolean>>;
  /** buttons always visible over the room: { title?, icon?, items: [actions + active?, stop_name?] } or a list; omitted = none */
  quick_actions?: unknown;
  /** what tapping a lamp does: panel (default) or toggle (long press opens the panel) */
  tap_action?: import("./menu-config").TapAction;
  /** weather entity shown on the windows (rain, snow, fog): weather.x; omitted or false = none */
  weather?: string | false;
  /** sunlight through the windows from sun.sun: omitted = on (orientation 0), false = off, { orientation: degrees } */
  sun?: false | { orientation?: number };
  /** blinds and curtains on a window: [{ entity: cover.x, window: east, style?: blind | curtain, name? }] */
  covers?: Record<string, unknown>[];
  /** doors and windows that open: [{ entity: binary_sensor.x | cover.x, door: south | window: east, name? }] */
  openings?: Record<string, unknown>[];
  /** heating and cooling: [{ entity: climate.x, position: [x, y, z] | furniture: name, type?: ac | heater, name? }] */
  climate?: Record<string, unknown>[];
  /** on/off things: [{ entity: switch.x | fan.x | input_boolean.x, position | furniture, tap_action?, name? }] */
  switches?: Record<string, unknown>[];
  /** the playful parts (residents, own roulette, seasonal decoration, Simon, Modo vivo); false turns them all off */
  fun?: boolean;
  /** pets living in the room: true (the Modo vivo pets) or [{ name, model: cat | dog | puppy, color, glb: own model, size, turn }] */
  residents?: boolean | { id?: string; name?: string; model: string; color?: string | number[]; glb?: string; size?: number; turn?: number }[];
  /** the card's own starting-player roulette: false, true or { lights, colors, view } */
  roulette?: boolean | { lights?: string[]; colors?: string[] | string; view?: string | false };
  /** seasonal decoration: true (by date, default), false, or a season to force it */
  seasonal?: boolean | string;
  /** Christmas mode: true (1-30 Dec), false, or { entity: on/off control, music: media_player.x } */
  xmas?: boolean | { entity?: string; music?: string };
  /** «Apagar en 15/30/60 min»: the HA script that waits and turns the entity off (README «Temporizador»); omitted = no timer */
  timer_script?: string | false;
  /** where a panel opens on a wide card: anchored (next to the tapped object, default) or side */
  panel_position?: string;
  /** the look: normal (default), blueprint (a technical drawing) or blueprint_night (the drawing only at night) */
  style?: string;
  /** «window open in the rain» warning: true (default) or false */
  alerts?: boolean;
  /** a binary sensor that is on while it rains (wins over `weather` for the warning) */
  rain_sensor?: string | false;
  /** how the room is looked at by default: 3d (default, orbiting) or top (straight down, like a plan) */
  view_mode?: string;
  /** EXPERIMENTAL, a proof of concept that may change or go away: "pixel" draws the room as pixel art */
  experimental_style?: string;
}

export interface ServiceCall {
  domain: "light";
  service: "turn_on" | "turn_off";
  data: { entity_id: string; [key: string]: any };
}
