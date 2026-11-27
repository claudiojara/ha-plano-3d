/**
 * Snapshot of the real light attributes (2026-10-29, read from the HA API), used by the dev harness.
 * No tokens, no network: the harness never talks to Home Assistant.
 */
import type { HassEntity } from "../src/types";

const HUE_FX = ["off", "candle", "fire", "prism", "sparkle", "opal", "glisten", "underwater", "cosmos", "sunbeam", "enchant", "sunrise", "sunset"];
const YEE_FX = ["Strobe color", "Police", "Christmas", "RGB", "Random Loop", "Fast Random Loop", "LSD", "Slowdown", "Disco", "Candle Flicker", "Happy Birthday", "Home", "Night Mode", "Date Night", "Movie", "Sunrise", "Sunset", "Romance", "Party", "Relaxing", "Reading", "Pulse Red", "Pulse Green", "Pulse Blue", "Pulse Yellow", "Strobe", "Alarm"];
const WIZ_FX = ["Alarm", "Bedtime", "Candlelight", "Christmas", "Cozy", "Cool white", "Daylight", "Diwali", "Deep dive", "Fall", "Fireplace", "Forest", "Focus", "Golden white", "Halloween", "Jungle", "Mojito", "Night light", "Ocean", "Party", "Pastel colors", "Plantgrowth", "Romance", "Relax", "Rhythm", "Snowy sky", "Spring", "Summer", "Steampunk", "Sunset", "TV time", "True colors", "Valentine", "Warm white", "Wake up"];
const WLED_FX = ["Solid", "Blink", "Breathe", "Wipe", "Wipe Random", "Random Colors", "Sweep", "Dynamic", "Colorloop", "Rainbow", "Scan", "Fade", "Theater", "Running", "Saw", "Twinkle", "Dissolve", "Sparkle", "Fire 2012", "Aurora"];

const ent = (entity_id: string, state: string, attributes: Record<string, unknown>): HassEntity => ({
  entity_id,
  state,
  attributes,
  last_changed: "2026-10-29T22:00:00Z",
  last_updated: "2026-10-29T22:00:00Z",
});

const hue = (name: string, rgb: number[], hs: number[]) => ({
  friendly_name: name,
  supported_color_modes: ["color_temp", "xy"],
  color_mode: "xy",
  min_color_temp_kelvin: 2000,
  max_color_temp_kelvin: 6535,
  brightness: 255,
  rgb_color: rgb,
  hs_color: hs,
  effect: "off",
  effect_list: HUE_FX,
});

export const FIXTURE_STATES: Record<string, HassEntity> = Object.fromEntries(
  [
    ent("light.dining_wall", "on", hue("Dining wall", [0, 255, 66], [135.5, 100])),
    ent("light.dining_ceiling", "on", hue("Dining ceiling", [0, 255, 66], [135.5, 100])),
    ent("light.tv_left", "on", hue("tv izquierda", [255, 43, 0], [10.1, 100])),
    ent("light.tv_right", "on", hue("tv derecha", [63, 88, 255], [232.2, 75.3])),
    ent("light.armchair_lamp", "on", {
      friendly_name: "luz sillon",
      supported_color_modes: ["color_temp", "rgbw"],
      color_mode: "rgbw",
      min_color_temp_kelvin: 2200,
      max_color_temp_kelvin: 6500,
      brightness: 255,
      rgb_color: [255, 140, 0],
      hs_color: [32.9, 100],
      effect_list: WIZ_FX,
    }),
    ent("light.floor_lamp", "on", {
      friendly_name: "Floor lamp",
      supported_color_modes: ["color_temp", "hs", "rgb"],
      color_mode: "rgb",
      min_color_temp_kelvin: 1700,
      max_color_temp_kelvin: 6500,
      brightness: 255,
      rgb_color: [255, 0, 0],
      hs_color: [0, 100],
      effect_list: YEE_FX,
    }),
    ent("light.cube_lamp", "on", {
      friendly_name: "Lampara Sala",
      supported_color_modes: ["color_temp", "hs", "rgb"],
      color_mode: "rgb",
      min_color_temp_kelvin: 1700,
      max_color_temp_kelvin: 6500,
      brightness: 255,
      rgb_color: [0, 220, 80],
      hs_color: [141.8, 100],
      effect_list: YEE_FX,
    }),
    ent("light.tv_backlight", "on", {
      friendly_name: "TV Backlight",
      supported_color_modes: ["rgb"],
      color_mode: "rgb",
      brightness: 200,
      rgb_color: [255, 200, 100],
      hs_color: [38.7, 60.8],
      effect: "Meteor",
      effect_list: WLED_FX,
    }),
    ent("light.printer_chamber_light", "unavailable", { friendly_name: "Printer Chamber light", supported_color_modes: ["onoff"] }),
    // WLED companions of light.tv_backlight (no sensor.tv_backlight_ip: the harness never connects to the real WLED)
    ent("number.tv_backlight_speed", "45", { friendly_name: "TV Backlight Speed" }),
    ent("number.tv_backlight_intensity", "199", { friendly_name: "TV Backlight Intensity" }),
    ent("select.tv_backlight_color_palette", "Magenta", { friendly_name: "TV Backlight Color palette" }),
    ent("sensor.tv_backlight_led_count", "144", { friendly_name: "TV Backlight LED count" }),
    // LG webOS TV of the sala (supported_features as in the real HA: no TURN_ON) and its Music Assistant player
    ent("media_player.living_room_tv", "on", {
      friendly_name: "tv sala",
      device_class: "tv",
      supported_features: 24381,
      volume_level: 0.12,
      is_volume_muted: false,
      source: "Netflix",
      app_name: "Netflix",
      source_list: ["HDMI 1", "HDMI 2", "Live TV", "Netflix", "YouTube", "Spotify"],
    }),
    ent("script.tv_ir_power_on", "off", { friendly_name: "TV sala · Encender (IR)", icon: "mdi:television" }),
    ent("media_player.tv_music", "idle", { friendly_name: "TV sala", device_class: "speaker", supported_features: 8320575, volume_level: 0.47 }),
    // readings: the Xiaomi on the TV cabinet, the FP2 light level and the outdoor weather
    ent("sensor.living_room_temperature", "21.4", { friendly_name: "Temperatura sala", device_class: "temperature", unit_of_measurement: "°C" }),
    ent("sensor.living_room_humidity", "56", { friendly_name: "Humedad sala", device_class: "humidity", unit_of_measurement: "%" }),
    ent("sensor.living_room_light_level", "83", { friendly_name: "Luz FP2", device_class: "illuminance", unit_of_measurement: "lx" }),
    // power sensors (power: on a light or device) and two more located thermometers (?temps=3)
    ent("sensor.armchair_lamp_power", "18.4", { friendly_name: "luz sillon potencia", device_class: "power", unit_of_measurement: "W" }),
    ent("sensor.enchufe_tv_power", "86.2", { friendly_name: "Enchufe TV potencia", device_class: "power", unit_of_measurement: "W" }),
    ent("sensor.estufa_sala_power", "1.45", { friendly_name: "Estufa potencia", device_class: "power", unit_of_measurement: "kW" }),
    ent("sensor.aire_sala_power", "unavailable", { friendly_name: "Aire potencia", device_class: "power", unit_of_measurement: "W" }),
    ent("sensor.temperatura_ventana", "18.3", { friendly_name: "Temperatura ventana", device_class: "temperature", unit_of_measurement: "°C" }),
    ent("sensor.temperatura_sofa", "24.2", { friendly_name: "Temperatura sofá", device_class: "temperature", unit_of_measurement: "°C" }),
    ent("weather.forecast_home", "rainy", { friendly_name: "Home", temperature: 15.7, temperature_unit: "°C", humidity: 94 }),
    // Aqara FP2 zones
    ...(
      [
        [1, "Presencia Salón", "on"],
        [2, "Presencia Puerta Principal", "off"],
        [3, "Presencia Sillón", "on"],
        [4, "Presencia Mesa", "on"],
        [6, "Presencia Ludoteca", "off"],
        [8, "Presencia tv", "off"],
      ] as const
    ).map(([n, name, state]) => ({
      ...ent(`binary_sensor.living_room_presence_zone_${n}`, state, { friendly_name: name, device_class: "occupancy" }),
      last_changed: "2026-10-29T23:07:07Z",
    })),
    // scripts found in the real HA (the card detects them by name)
    ent("script.starting_player_roulette", "off", { friendly_name: "Jugar Ruleta" }),
    ent("script.light_show", "off", { friendly_name: "🌈 Show de Luces" }),
    ent("script.colores_ruleta", "off", { friendly_name: "Colores ruleta" }),
    ent("script.halloween_terror", "off", { friendly_name: "Halloween · Terror", icon: "mdi:skull" }),
    ent("script.halloween_suave", "off", { friendly_name: "Halloween · Suave", icon: "mdi:ghost" }),
    ent("script.halloween_detener", "off", { friendly_name: "Halloween · Detener", icon: "mdi:stop" }),
    // the lighting modes (scenes carry their config id, as in HA; Película = 1004)
    ent("scene.modo_ver_tv", "2026-10-29T22:00:00+00:00", { friendly_name: "Ver TV", id: "1100" }),
    ent("scene.pelicula", "2026-10-29T22:00:00+00:00", { friendly_name: "Película", id: "1004" }),
    ent("scene.modo_leer_sillon", "2026-10-29T22:00:00+00:00", { friendly_name: "Leer", id: "1102" }),
    ent("scene.modo_mesa_pc", "2026-10-29T22:00:00+00:00", { friendly_name: "Mesa/PC", id: "1103" }),
    ent("scene.modo_comer", "2026-10-29T22:00:00+00:00", { friendly_name: "Comer", id: "1104" }),
    ent("scene.modo_amigos", "2026-10-29T22:00:00+00:00", { friendly_name: "Amigos", id: "1105" }),
    ent("scene.modo_intimo", "2026-10-29T22:00:00+00:00", { friendly_name: "Íntimo", id: "1106" }),
    ent("scene.modo_juego_mesa", "2026-10-29T22:00:00+00:00", { friendly_name: "Juego de mesa", id: "1107" }),
    ent("scene.modo_llegar", "2026-10-29T22:00:00+00:00", { friendly_name: "Llegar", id: "1108" }),
    ent("scene.modo_noche", "2026-10-29T22:00:00+00:00", { friendly_name: "Noche", id: "1109" }),
    ent("scene.modo_despertar", "2026-10-29T22:00:00+00:00", { friendly_name: "Despertar", id: "1110" }),
    ent("scene.modo_comfortable_alto", "2026-10-29T22:00:00+00:00", { friendly_name: "General cálido", id: "1111" }),
    ent("scene.modo_luz_dia_sala", "2026-10-29T22:00:00+00:00", { friendly_name: "Limpieza", id: "1112" }),
    ent("script.living_room_off", "off", { friendly_name: "Apagar salón" }),
    // «Apagar en…» (timer_script), docs/examples/timer-script.yaml
    ent("script.plano_3d_temporizador", "off", { friendly_name: "Plano 3D · apagar en N minutos", icon: "mdi:timer-outline" }),
    // security camera (the harness streams synthetic MJPEG frames, see mock-hass.ts)
    ent("camera.living_room", "idle", { friendly_name: "Cámara seguridad SD Stream", supported_features: 3 }),
    ent("input_number.player_count", "5.0", { min: 2, max: 9, step: 1, friendly_name: "Player count" }),
    ent("input_select.player_colors", "cyan", { options: ["red", "green", "blue", "yellow", "purple", "orange", "pink", "cyan", "white"], friendly_name: "Player colors" }),
    // stage 3 devices (?room=generic&devices=1): made-up entities, shaped like their HA integrations report them
    ent("cover.persiana_sala", "open", { friendly_name: "Persiana sala", device_class: "blind", current_position: 60, supported_features: 15 }),
    ent("binary_sensor.puerta_sala", "on", { friendly_name: "Puerta sala", device_class: "door" }),
    ent("binary_sensor.ventana_sala", "off", { friendly_name: "Ventana sala", device_class: "window" }),
    ent("climate.aire_sala", "cool", {
      friendly_name: "Aire sala",
      hvac_modes: ["off", "cool", "heat", "dry", "fan_only", "heat_cool"],
      hvac_action: "cooling",
      current_temperature: 25.5,
      temperature: 23,
      target_temp_step: 0.5,
      min_temp: 16,
      max_temp: 30,
      fan_modes: ["auto", "low", "medium", "high"],
      fan_mode: "auto",
      supported_features: 393,
    }),
    ent("climate.estufa_sala", "heat", { friendly_name: "Estufa", hvac_modes: ["off", "heat"], hvac_action: "idle", current_temperature: 21.4, temperature: 20, min_temp: 5, max_temp: 30, supported_features: 385 }),
    ent("fan.ventilador_sala", "on", { friendly_name: "Ventilador", percentage: 66, percentage_step: 33.3, oscillating: false, supported_features: 51 }),
    ent("switch.enchufe_tv", "on", { friendly_name: "Enchufe TV" }),
    ent("input_boolean.modo_visitas", "off", { friendly_name: "Modo visitas" }),
    ent("cover.porton_sala", "closed", { friendly_name: "Portón", device_class: "garage", current_position: 0, supported_features: 15 }),
  ].map((e) => [e.entity_id, e]),
);
