import "./ha-icon-shim";
import "../src/ha-plano-3d-card";
import { EXAMPLE_HOME } from "../src/examples/example-home";
import { FIXTURE_STATES } from "./fixtures";
import { createMockHass } from "./mock-hass";

const params = new URLSearchParams(location.search);
// ?now=<ISO date>: the clock starts there (Date.now runs on from it), e.g. 2026-12-24T23:58:00-03:00
{
  const fake = params.get("now");
  if (fake && !Number.isNaN(Date.parse(fake))) {
    const real = Date.now.bind(Date);
    const off = Date.parse(fake) - real();
    Date.now = () => real() + off;
  }
}
const card = document.createElement("ha-plano-3d-card") as HTMLElement & { setConfig(c: unknown): void; hass: unknown };
const height = params.get("height") ?? (window.innerWidth < 600 ? "460" : "560");
// ?wled=<host> opts in to the real WLED live view (read-only per-LED stream; never touches HA)
const wled = params.get("wled");
// no ?room= (or ?room=example, a harness-only alias: the card has no such room): the owner's room, fully
// configured from src/examples/example-home.ts, room geometry included.
// ?room=generic shows the built-in plain living room with three sample lights (the fixture's Hue sconces and sofa lamp),
// no actions; with &area=<id> its Escenas menu is that mock area's scenes
const room = params.get("room");
// ?devices=1: one of each stage 3 device; ?devices=curtain: curtains instead of the roller blind; ?devices=alt: the
// other shapes (a garage cover as the door, a ceiling fan, a wall plug, climate on a piece of furniture);
// ?devices=slide: the window and the door slide (style: slide) instead of swinging, without the blind, with ?amount=<0.05..1> as the
// window's open_amount; ?window=open|closed and ?door=open|closed set their sensors (any devices= value)
const alt = params.get("devices") === "alt";
const slide = params.get("devices") === "slide";
const DEVICES = alt
  ? {
      covers: [{ entity: "cover.persiana_sala", window: "east", style: "curtain" }],
      openings: [
        { entity: "cover.porton_sala", door: "south" },
        { entity: "binary_sensor.ventana_sala", window: "east" },
      ],
      climate: [{ entity: "climate.estufa_sala", furniture: "mueble TV" }],
      switches: [
        { entity: "fan.ventilador_sala", position: [2.5, 2.0, 2.45] },
        { entity: "input_boolean.modo_visitas", position: [0, 1.2, 0.3] },
        { entity: "switch.enchufe_tv", furniture: "mesa de centro" },
      ],
    }
  : {
      // (no blind with ?devices=slide: the sliding leaves are seen whole)
      covers: slide ? [] : [{ entity: "cover.persiana_sala", window: "east", ...(params.get("devices") === "curtain" ? { style: "curtain" } : {}) }],
      openings: [
        { entity: "binary_sensor.puerta_sala", door: "south", ...(slide ? { style: "slide" } : {}) },
        { entity: "binary_sensor.ventana_sala", window: "east", ...(slide ? { style: "slide" } : {}), ...(slide && params.get("amount") ? { open_amount: Number(params.get("amount")) } : {}) },
      ],
      climate: [
        { entity: "climate.aire_sala", position: [0.75, 0, 2.15] },
        { entity: "climate.estufa_sala", position: [0, 2.2, 0], name: "Estufa" },
      ],
      switches: [
        { entity: "fan.ventilador_sala", position: [4.45, 0.55, 0] },
        { entity: "switch.enchufe_tv", furniture: "mueble TV", tap_action: "toggle" },
        { entity: "input_boolean.modo_visitas", furniture: "mesa de centro" },
      ],
    };
const initial = {
  type: "custom:ha-plano-3d-card",
  height: Number(height),
  ...(room && room !== "example"
    ? {
        room,
        ...(room === "generic"
          ? {
              // ?lights=0: no lights at all (the card's empty state)
              lights:
                params.get("lights") === "0"
                  ? []
                  : [
                      { entity: "light.tv_left", position: [1.3, 0, 2.0], kind: "sconce" },
                      { entity: "light.tv_right", position: [3.7, 0, 2.0], kind: "sconce" },
                      { entity: "light.armchair_lamp", position: [4.0, 3.5, 1.5], kind: "ufo" },
                    ],
              tv: { entity: "media_player.living_room_tv" },
              // ?weather=<condition>: the generic room shows the fixture's weather on its window too
              ...(params.get("weather") ? { weather: "weather.forecast_home" } : {}),
              // ?area=<id> (salon, cocina, dormitorio, bano; see mock-hass.ts): the Escenas menu shows that area's scenes
              ...(params.get("area") ? { area: params.get("area") } : {}),
              // ?devices=1: one of each stage 3 device (blind, door and window sensors, AC, heater, fan, switch, helper)
              ...(params.get("devices") ? DEVICES : {}),
            }
          : {}),
      }
    : EXAMPLE_HOME),
  ...(wled ? { lights: EXAMPLE_HOME.lights.map((l) => (l.entity === "light.tv_backlight" ? { ...l, wled_host: wled } : l)) } : {}),
  // ?tap=toggle: a tap on a lamp turns it on/off (hold: its panel); ?hide=simulation,live: `menu:` keys set to false
  ...(params.get("tap") ? { tap_action: params.get("tap") } : {}),
  // ?panel=side: panels docked at the side on a wide card (panel_position; default anchored next to the object)
  ...(params.get("panel") ? { panel_position: params.get("panel") } : {}),
  ...(params.get("hide") ? { menu: Object.fromEntries(params.get("hide")!.split(",").map((k) => [k, false])) } : {}),
};
// stage 5: ?fun=0 (fun: false); ?season=<season>|0 (seasonal: forced or off); ?residents=1 (the Modo vivo pets live in
// the room) or ?residents=custom (two named, coloured residents) or ?residents=glb&glb=<url>[,<url>] (own models: a dog
// and a puppy); ?roulette=1 (the card's own roulette, even beside the
// owner's script roulette) or ?roulette=0
{
  const cfg = initial as Record<string, unknown>;
  if (params.get("fun") === "0") cfg.fun = false;
  const season = params.get("season");
  if (season) cfg.seasonal = season === "0" ? false : season;
  const res = params.get("residents");
  if (res === "custom")
    cfg.residents = [
      { name: "Gato", model: "cat", color: "#3a3a40" },
      { name: "Rocco", model: "dog", color: "#c8904a" },
    ];
  else if (res === "glb") {
    const [a, b] = (params.get("glb") ?? "").split(",");
    cfg.residents = [
      { name: "Rocco", model: "dog", ...(a ? { glb: a } : {}) },
      { name: "Nube", model: "puppy", ...(b ? { glb: b } : {}) },
    ];
  } else if (res) cfg.residents = true;
  const rl = params.get("roulette");
  if (rl) cfg.roulette = rl !== "0";
  // ?timer=1: «Apagar en…» in any room (the owner's example has it already); ?timer=0 without it
  const tm = params.get("timer");
  if (tm === "0") delete cfg.timer_script;
  else if (tm) cfg.timer_script = "script.plano_3d_temporizador";
  // ?quick=1: quick_actions, a row of buttons over the room (a scene, a looping script, a music toggle, a track skip)
  if (params.get("quick"))
    cfg.quick_actions = {
      title: "Navidad",
      icon: "mdi:pine-tree",
      items: [
        { name: "Película", icon: "mdi:movie-open", service: "scene.turn_on", target: { entity_id: "scene.pelicula" } },
        { name: "Comer", icon: "mdi:silverware-fork-knife", service: "scene.turn_on", target: { entity_id: "scene.modo_comer" } },
        { name: "Show de luces", icon: "mdi:looks", service: "script.turn_on", target: { entity_id: "script.light_show" } },
        { name: "Música", icon: "mdi:music-clef-treble", service: "script.turn_on", target: { entity_id: "script.tv_ir_power_on" }, active: "media_player.tv_music", stop_name: "Detener música", stop_with: "script.colores_ruleta" },
        { name: "Siguiente canción", icon: "mdi:skip-next", service: "media_player.media_next_track", target: { entity_id: ["media_player.tv_music"] } },
      ],
    };
  // ?style=pixel: the experimental pixel-art look (experimental_style: pixel)
  if (params.get("style")) cfg.experimental_style = params.get("style");
}
// stage 6d: ?power=1 puts power sensors on the generic room's sofa lamp and devices (with ?devices=1); ?temps=1|3
// gives the generic room one or three located thermometers (Temperatura por zona); ?rain_sensor=1 adds a rain sensor
{
  const cfg = initial as Record<string, any>;
  if (params.get("power") && room === "generic") {
    const pw: Record<string, string> = { "light.armchair_lamp": "sensor.armchair_lamp_power", "switch.enchufe_tv": "sensor.enchufe_tv_power", "climate.estufa_sala": "sensor.estufa_sala_power", "climate.aire_sala": "sensor.aire_sala_power" };
    cfg.lights = cfg.lights?.map((l: any) => (pw[l.entity] ? { ...l, power: pw[l.entity] } : l));
    for (const k of ["climate", "switches"]) if (cfg[k]) cfg[k] = cfg[k].map((d: any) => (pw[d.entity] ? { ...d, power: pw[d.entity] } : d));
  }
  const temps = params.get("temps");
  if (temps && room === "generic") {
    cfg.readings = [
      { name: "Sala", position: [2.6, 1.6, 1], entities: ["sensor.living_room_temperature", "sensor.living_room_humidity"] },
      ...(temps === "3"
        ? [
            { name: "Ventana", position: [4.3, 2.4, 1], entities: ["sensor.temperatura_ventana"] },
            { name: "Sofá", position: [1.0, 3.5, 0.8], entities: ["sensor.temperatura_sofa"] },
          ]
        : []),
      { name: "Afuera", entities: ["weather.forecast_home"] },
    ];
  }
  if (params.get("rain_sensor")) cfg.rain_sensor = "binary_sensor.lluvia";
}
// ?tree=on|off: a Christmas tree (switches: style: xmas_tree) between the sofa and the dining chairs, its lights on or off
// ?xmas=on|off: Christmas lights outside the house (style: xmas_lights): the eaves of the south and east walls, a
// curtain of stars on the east wall and a reindeer on the roof by the north-east corner
const tree = params.get("tree") ?? params.get("xmas");
if (tree) {
  const cfg = initial as Record<string, any>;
  const sw = params.get("xmas")
    ? { entity: "switch.luces_navidad", name: "Luces de Navidad", style: "xmas_lights", walls: ["south", "east"], stars: "east", reindeer: [6.6, 0.4], tap_action: "toggle" }
    : { entity: "switch.luces_navidad", name: "Luces de Navidad", position: room === "generic" ? [4.4, 0.6, 0] : [4.3, 3.15, 0], style: "xmas_tree", tap_action: "toggle" };
  // ?tree_size=0.8 or WIDTHxHEIGHT (e.g. 0.6x0.85): the tree's `size`
  const size = params.get("tree_size");
  if (size && !params.get("xmas")) {
    const [w, h] = size.split("x").map(Number);
    (sw as Record<string, unknown>).size = h ? { width: w, height: h } : w;
  }
  cfg.switches = [...(cfg.switches ?? []), sw];
}
// ?xmas_window=on|off: warm white icicle lights along the top of the east window, by the dining table (style: xmas_window)
const xmasWindow = params.get("xmas_window");
if (xmasWindow) {
  const cfg = initial as Record<string, any>;
  cfg.switches = [...(cfg.switches ?? []), { entity: "switch.luces_navidad_ventana", name: "Luces de Navidad ventana", style: "xmas_window", window: "east", tap_action: "toggle" }];
}
// ?navidad=on|off: Christmas mode (`xmas:` switched by an input_boolean): presents under the tree, snow and frost on
// the windows, the countdown chip (with ?tree=on for the tree; ?now= for another day)
const navidad = params.get("navidad");
// ?music=playing: the Christmas music plays (the lights pulse; the generic room has no WLED live view: quicker twinkle)
// ?sleigh=<ms>: the midnight signal (input_button.sleigh) is pressed <ms> after load: the sleigh crosses the roof
if (navidad) {
  const halos = ((initial as Record<string, any>).lights ?? []).slice(0, 2).map((l: { entity: string }) => l.entity);
  (initial as Record<string, any>).xmas = { entity: "input_boolean.christmas_mode", music: "media_player.living_speaker", moment: "input_button.sleigh", ...(halos.length ? { halos } : {}) };
}
// ?realtv=0: no real TV (the room's TV still has its 3D screen)
if (params.get("realtv") === "0") delete (initial as { tv?: unknown }).tv;
card.setConfig(initial);
// ?config=<path served by the dev server> (e.g. /@fs/<repo>/shots/casa.json; shots/ is not committed): that card config as is,
// with ?state= for its entities' states
const configUrl = params.get("config");
if (configUrl && /^\/[^/]/.test(configUrl)) {
  void fetch(configUrl)
    .then((r) => r.json())
    .then((c) => card.setConfig(c));
}

const log = document.getElementById("log")!;
const mock = createMockHass(
  FIXTURE_STATES,
  (h) => (card.hass = h),
  (c) => {
    log.textContent = `${new Date().toLocaleTimeString()} ${c.domain}.${c.service} ${JSON.stringify(c.data)}\n` + log.textContent;
    (window as any).__calls = [...((window as any).__calls ?? []), c];
  },
  // ?lang=en: Home Assistant in English (any other value is passed as is; default Spanish)
  params.get("lang") ?? "es",
  params.get("theme") !== "light",
  {
    ...(params.get("country") ? { country: params.get("country") } : {}),
    ...(params.get("lat") ? { latitude: Number(params.get("lat")) } : {}),
    ...(params.get("lng") ? { longitude: Number(params.get("lng")) } : {}),
  },
);
if (tree) mock.external("switch.luces_navidad", tree === "on" ? "on" : "off", { friendly_name: "Luces de Navidad" });
if (navidad) {
  mock.external("input_boolean.christmas_mode", navidad === "on" ? "on" : "off", { friendly_name: "Navidad" });
  mock.external("media_player.living_speaker", params.get("music") === "playing" ? "playing" : "idle", { friendly_name: "Living speaker" });
  mock.external("input_button.sleigh", "2026-12-01T00:00:00+00:00", { friendly_name: "Sleigh" });
  const sleigh = params.get("sleigh");
  if (sleigh !== null) setTimeout(() => mock.external("input_button.sleigh", new Date(Date.now()).toISOString(), { friendly_name: "Sleigh" }), Number(sleigh) || 0);
}
if (xmasWindow) mock.external("switch.luces_navidad_ventana", xmasWindow === "on" ? "on" : "off", { friendly_name: "Luces de Navidad ventana" });
// ?theme=light: a light Home Assistant theme (its card background and text colors, as HA sets them on :root)
if (params.get("theme") === "light") document.documentElement.classList.add("light");
// ?sun=day | night | <elevation>,<azimuth> (degrees): sun.sun (default: night, below the horizon)
{
  const sun = params.get("sun") ?? "night";
  const [elevation, azimuth] = sun === "day" ? [32, 110] : sun === "night" ? [-20, 300] : sun.split(",").map(Number);
  mock.external("sun.sun", elevation > 0 ? "above_horizon" : "below_horizon", { friendly_name: "Sun", elevation, azimuth });
}
// ?window=open|closed, ?door=open|closed: the generic room's window and door sensors
for (const [k, id] of [["window", "binary_sensor.ventana_sala"], ["door", "binary_sensor.puerta_sala"]] as const) {
  const v = params.get(k);
  if (v) mock.external(id, v === "open" ? "on" : "off", {});
}
// ?weather=<condition> (rainy, snowy, fog, sunny…): the state of weather.forecast_home
if (params.get("weather")) mock.external("weather.forecast_home", params.get("weather")!, {});
// ?state=<entity>:<brightness>[:r,g,b] ... (repeatable) overrides fixture states, e.g. to compare brightness steps
for (const spec of params.getAll("state")) {
  const [id, bri, rgb] = spec.split(":");
  const b = Number(bri);
  mock.external(id, b > 0 ? "on" : "off", { brightness: b > 0 ? b : null, ...(rgb ? { rgb_color: rgb.split(",").map(Number) } : {}) });
}
card.hass = mock.hass;
// ?editor=1 mounts the visual editor next to the card, wired like Home Assistant's edit dialog
// (config-changed -> setConfig; the card opts in to "Ubicar" with the editor-preview attribute)
if (params.get("editor")) {
  // ?editor=1&panels=0: the editor's <details> fallback (HA's ha-expansion-panel not loaded)
  if (params.get("panels") !== "0") void import("./ha-expansion-panel-shim");
  card.setAttribute("editor-preview", "");
  const Card = customElements.get("ha-plano-3d-card") as unknown as { getConfigElement(): Promise<HTMLElement & { setConfig(c: unknown): void; hass: unknown }> };
  void Card.getConfigElement().then((editor) => {
    editor.setConfig(initial);
    editor.hass = mock.hass;
    editor.addEventListener("config-changed", (e) => {
      const config = (e as CustomEvent<{ config: Record<string, unknown> }>).detail.config;
      (window as any).__lastConfig = config;
      card.setConfig(config);
    });
    const box = document.createElement("aside");
    box.id = "editor";
    box.appendChild(editor);
    document.querySelector("main")!.appendChild(box);
    document.body.classList.add("with-editor");
    (window as any).__editor = editor;
  });
}
// ?width=<px> narrows the card like a dashboard column (e.g. 300 in a 1280 desktop)
const slot = document.getElementById("slot")!;
const width = Number(params.get("width"));
if (width > 0) slot.style.width = `${width}px`;
slot.appendChild(card);
(window as any).__mock = mock;

let hue = 0;
document.getElementById("ext")!.addEventListener("click", () => {
  hue = (hue + 67) % 360;
  mock.external("light.cube_lamp", "on", { hs_color: [hue, 100], rgb_color: null, brightness: 200 });
});
document.getElementById("off")!.addEventListener("click", () => mock.external("light.dining_ceiling", "off", { brightness: null, rgb_color: null }));
