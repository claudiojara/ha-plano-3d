/**
 * Mock `hass`: keeps light states in memory and simulates light.turn_on / turn_off like Home Assistant
 * (new state objects on every change, rgb_color derived from hs/color_temp). Never touches the network.
 */
import { applyMediaCall } from "../src/tv-media";
import { applyDeviceCall, DEVICE_DOMAINS } from "../src/devices";
import { hsToRgb, kelvinToRgb, rgbToHs } from "../src/color";
import type { Hass, HassEntity, Rgb } from "../src/types";

export interface CallLog {
  domain: string;
  service: string;
  data: Record<string, unknown>;
}

/** Areas for `area:` (?room=generic&area=<id>): Salón has five scenes, Cocina two (+ one hidden), Dormitorio one. */
const AREAS = {
  salon: { area_id: "salon", name: "Salón" },
  cocina: { area_id: "cocina", name: "Cocina" },
  dormitorio: { area_id: "dormitorio", name: "Dormitorio" },
  bano: { area_id: "bano", name: "Baño" },
};
const DEVICES = { hue_salon: { area_id: "salon" }, hue_cocina: { area_id: "cocina" }, termo_salon: { area_id: "salon" } };
const ENTITIES = {
  "media_player.living_room_tv": { platform: "webostv", area_id: "salon" },
  "media_player.tv_music": { platform: "music_assistant", area_id: "salon" },
  // what «Traer lo del área» finds in Salón (lights by area or by their Hue device, devices, sensors) and Cocina
  "light.tv_left": { platform: "hue", device_id: "hue_salon" },
  "light.tv_right": { platform: "hue", device_id: "hue_salon" },
  "light.armchair_lamp": { platform: "tuya", area_id: "salon" },
  "light.cube_lamp": { platform: "wiz", area_id: "salon" },
  "light.floor_lamp": { platform: "tuya", area_id: "salon" },
  "light.tv_backlight": { platform: "wled", area_id: "salon" },
  "light.dining_wall": { platform: "hue", device_id: "hue_cocina" },
  "light.dining_ceiling": { platform: "hue", device_id: "hue_cocina" },
  "cover.persiana_sala": { platform: "tuya", area_id: "salon" },
  "binary_sensor.puerta_sala": { platform: "mqtt", area_id: "salon" },
  "binary_sensor.ventana_sala": { platform: "mqtt", area_id: "salon" },
  "climate.aire_sala": { platform: "tuya", area_id: "salon" },
  "climate.estufa_sala": { platform: "tuya", area_id: "salon" },
  "fan.ventilador_sala": { platform: "tuya", area_id: "salon" },
  "switch.enchufe_tv": { platform: "tuya", area_id: "salon" },
  "sensor.living_room_temperature": { platform: "mqtt", device_id: "termo_salon" },
  "sensor.living_room_humidity": { platform: "mqtt", device_id: "termo_salon" },
  // a device setting: never offered
  "number.tv_backlight_intensity": { platform: "wled", area_id: "salon", entity_category: "config" },
  "scene.modo_ver_tv": { platform: "homeassistant", area_id: "salon" },
  "scene.pelicula": { platform: "homeassistant", area_id: "salon" },
  "scene.modo_leer_sillon": { platform: "homeassistant", area_id: "salon" },
  // no area of its own: its device's (Salón)
  "scene.modo_intimo": { platform: "hue", area_id: null, device_id: "hue_salon" },
  // its own area wins over its device's
  "scene.modo_mesa_pc": { platform: "hue", area_id: "salon", device_id: "hue_cocina" },
  "scene.modo_comer": { platform: "hue", device_id: "hue_cocina" },
  "scene.modo_amigos": { platform: "homeassistant", area_id: "cocina" },
  "scene.modo_juego_mesa": { platform: "homeassistant", area_id: "cocina", hidden: true },
  "scene.modo_noche": { platform: "homeassistant", area_id: "dormitorio" },
};

/** ?history=0: the history read fails (the panels say so) */
const historyOff = new URLSearchParams(globalThis.location?.search ?? "").get("history") === "0";

/**
 * A plausible day for one entity (start..end, epoch seconds): a number wanders around its current value with a
 * daily swing (light only by day); a door or window opens a few times; anything else stays as it is.
 */
/**
 * A made-up day for «Repetir el día» (local hours): lights on in the morning and the evening with changing brightness
 * and colour (attributes on every row when asked with no_attributes: false, as HA's full rows), blinds up by day,
 * the TV on in the evening; the last row is the current state.
 */
function fakeDay(e: HassEntity, start: number, end: number, attrs: boolean): { s: string; lu: number; a?: object }[] | null {
  const id = e.entity_id;
  const seed = [...id].reduce((a, c) => (a * 31 + c.charCodeAt(0)) % 997, 7);
  const hour = (t: number) => new Date(t * 1000).getHours() + new Date(t * 1000).getMinutes() / 60;
  const rows: { s: string; lu: number; a?: object }[] = [];
  const push = (t: number, s: string, a: object) => {
    const last = rows[rows.length - 1];
    if (last && last.s === s && JSON.stringify(last.a ?? {}) === JSON.stringify(attrs ? a : {})) return;
    rows.push({ s, lu: t, ...(attrs ? { a: { ...e.attributes, ...a } } : {}) });
  };
  const live = { ...e.attributes };
  if (id.startsWith("light.")) {
    const hues = [[255, 147, 41], [255, 180, 107], [120, 160, 255], [255, 90, 160], [90, 230, 140]];
    const on0 = 6.5 + (seed % 5) * 0.25;
    const on1 = 18 + (seed % 7) * 0.4;
    const off1 = 22.5 + (seed % 4) * 0.4;
    for (let t = start; t < end - 60; t += 600) {
      const h = hour(t);
      const lit = (h >= on0 && h < on0 + 1.5) || (h >= on1 && h < off1);
      if (!lit) push(t, "off", { brightness: null, rgb_color: null, hs_color: null, color_temp_kelvin: null, color_mode: null });
      else {
        const evening = h >= on1;
        const step = Math.floor((h - (evening ? on1 : on0)) / 1.2);
        const rgb = evening ? hues[(seed + step) % hues.length]! : hues[0]!;
        push(t, "on", { brightness: evening ? 90 + ((seed + step * 53) % 160) : 200, rgb_color: rgb, color_mode: "rgb", hs_color: null, color_temp_kelvin: null });
      }
    }
    push(end - 60, e.state, live);
    return rows;
  }
  if (id.startsWith("cover.")) {
    for (let t = start; t < end - 60; t += 900) {
      const h = hour(t);
      const p = h >= 8 && h < 20 ? (h < 13 ? 100 : 60) : 0;
      push(t, p > 0 ? "open" : "closed", { current_position: p });
    }
    push(end - 60, e.state, live);
    return rows;
  }
  if (id.startsWith("media_player.")) {
    for (let t = start; t < end - 60; t += 900) {
      const h = hour(t);
      push(t, h >= 20 && h < 23.5 ? "on" : "off", {});
    }
    push(end - 60, e.state, {});
    return rows;
  }
  return null;
}

function fakeHistory(e: HassEntity, start: number, end: number, attrs = false): { s: string; lu: number; a?: object }[] {
  const day = fakeDay(e, start, end, attrs);
  if (day) {
    if (day[0] && !attrs) day[0].a = {};
    return day;
  }
  const rows: { s: string; lu: number; a?: object }[] = [];
  const n = Number(e.state);
  const dc = e.attributes.device_class;
  if (e.entity_id.startsWith("sensor.") && Number.isFinite(n)) {
    const hourOf = (t: number) => new Date(t * 1000).getHours() + new Date(t * 1000).getMinutes() / 60;
    for (let t = start, i = 0; t < end; t += 1200, i++) {
      const h = hourOf(t);
      const day = Math.max(0, Math.sin(((h - 7) / 13) * Math.PI));
      const wobble = Math.sin(i * 1.7) * 0.15 + Math.sin(i * 0.37) * 0.25;
      const v = dc === "illuminance" ? Math.round(day * n * 2.4 + 3 + Math.abs(wobble) * 6) : dc === "humidity" ? Math.round(n + 6 * Math.cos(((h - 5) / 24) * 2 * Math.PI) + wobble * 3) : Math.round((n - 1.8 + 2.4 * day + wobble) * 10) / 10;
      rows.push({ s: String(v), lu: t });
    }
    rows.push({ s: e.state, lu: end - 60 });
  } else if (e.entity_id.startsWith("binary_sensor.") && ["door", "window", "opening"].includes(dc)) {
    // made-up openings before its real last change, then that change (consistent with what the card shows)
    const changed = Date.parse(e.last_changed) / 1000;
    const seq: [number, string][] = [
      [start, "off"],
      [end - 16.2 * 3600, "on"],
      [end - 16.1 * 3600, "off"],
      [end - 9.5 * 3600, "on"],
      [end - 8.8 * 3600, "off"],
      [end - 2.3 * 3600, "on"],
      [end - 2.25 * 3600, "off"],
    ];
    if (!(changed > start)) rows.push({ s: e.state, lu: start });
    else for (const [t, s] of [...seq.filter(([t]) => t < changed), [changed, e.state] as [number, string]]) rows.push({ s, lu: t });
  } else if (e.entity_id.startsWith("weather.")) {
    // a made-up day by the local hour (clear morning, clouds and a shower around noon, a clear evening), ending in
    // the current state: the window panels' «Sol hoy» shows the sky over the sun's hours
    const sky = (h: number) => (h < 6 ? "clear-night" : h < 8.5 ? "sunny" : h < 10 ? "partlycloudy" : h < 12.5 ? "cloudy" : h < 14 ? "rainy" : h < 17 ? "partlycloudy" : h < 20.5 ? "sunny" : "clear-night");
    for (let t = start; t < end - 60; t += 900) {
      const d = new Date(t * 1000);
      const s = sky(d.getHours() + d.getMinutes() / 60);
      if (rows[rows.length - 1]?.s !== s) rows.push({ s, lu: t });
    }
    if (rows[rows.length - 1]?.s !== e.state) rows.push({ s: e.state, lu: end - 60 });
  } else rows.push({ s: e.state, lu: start });
  if (rows[0]) rows[0].a = {};
  return rows;
}

export function createMockHass(initial: Record<string, HassEntity>, onChange: (hass: Hass) => void, onCall?: (c: CallLog) => void, language = "es", darkMode = true, configOverride: NonNullable<Hass["config"]> = {}) {
  let states = structuredClone(initial);
  /** the timer script's waiting runs, by entity */
  const timers = new Map<string, ReturnType<typeof setTimeout>>();

  /** light.turn_on / turn_off on one light, like Home Assistant reports it afterwards */
  const lightCall = (id: string, service: string, data: Record<string, any>) => {
    const cur = states[id];
    if (!cur) throw new Error(`Unknown entity ${id}`);
    if (cur.state === "unavailable") throw new Error(`${id} is unavailable`);
    const a = { ...cur.attributes };
    let state = cur.state;
    if (service === "turn_off") state = "off";
    else if (service === "turn_on") {
      state = "on";
      if (typeof a.brightness !== "number") a.brightness = 255;
      if (typeof data.brightness === "number") a.brightness = Math.round(data.brightness);
      if (typeof data.brightness_pct === "number") a.brightness = Math.round((data.brightness_pct / 100) * 255);
      if (Array.isArray(data.hs_color)) setColor(a, hsToRgb(data.hs_color[0], data.hs_color[1]), data.hs_color as [number, number]);
      if (Array.isArray(data.rgb_color)) setColor(a, data.rgb_color as Rgb);
      if (typeof data.color_temp_kelvin === "number") {
        a.color_mode = "color_temp";
        a.color_temp_kelvin = data.color_temp_kelvin;
        a.rgb_color = kelvinToRgb(data.color_temp_kelvin);
        a.hs_color = rgbToHs(a.rgb_color as Rgb);
      }
      if (typeof data.effect === "string") a.effect = data.effect;
      if (!a.rgb_color) setColor(a, kelvinToRgb(2700));
    } else throw new Error(`Unsupported service ${service}`);
    if (state === "off") {
      for (const k of ["brightness", "rgb_color", "hs_color", "xy_color", "color_temp_kelvin", "color_mode"]) a[k] = null;
    }
    set(id, state, a);
  };
  const make = (): Hass => ({
    states,
    entities: ENTITIES,
    devices: DEVICES,
    areas: AREAS,
    language,
    locale: { language, number_format: "language", time_zone: "local" },
    themes: { darkMode },
    // core config: Chile (Fiestas Patrias, southern spring); ?country= / ?lat= change them in main.ts
    config: { time_zone: "America/Santiago", country: "CL", latitude: -33.45, longitude: -70.67, ...configOverride },
    // read-only config API: one known scene config (Película), others 404 like a missing/unreadable config
    callApi: async <T,>(_method: "GET", path: string): Promise<T> => {
      if (path === "config/scene/config/1004")
        return { id: "1004", name: "Modo pelicula", entities: { "light.tv_left": { state: "on", brightness: 40, color_mode: "color_temp", color_temp_kelvin: 2200 }, "light.tv_right": { state: "on", brightness: 40, color_mode: "color_temp", color_temp_kelvin: 2200 }, "light.dining_ceiling": { state: "off" }, "light.floor_lamp": { state: "off" } } } as T;
      throw new Error("404");
    },
    // recorder history (the panels' last 24 h), as HA answers history/history_during_period with minimal_response:
    // compressed rows { s, lu } (epoch seconds), the first with { a }. Made up from the current states; ?history=0 fails
    callWS: async <T,>(msg: Record<string, unknown>): Promise<T> => {
      await new Promise((r) => setTimeout(r, 250));
      if (msg.type !== "history/history_during_period" || historyOff) throw new Error("unknown_command");
      const start = Date.parse(String(msg.start_time)) / 1000;
      const end = Date.parse(String(msg.end_time)) / 1000;
      const out: Record<string, { s: string; lu: number; a?: object }[]> = {};
      // «Repetir el día» asks lights and covers with their attributes (no_attributes: false)
      for (const id of msg.entity_ids as string[]) if (states[id]) out[id] = fakeHistory(states[id], start, end, msg.no_attributes === false);
      return out as T;
    },
    // camera MJPEG proxy: synthetic frames drawn here (~10 fps), never the real camera. Opt-in override for
    // scripts (scripts/demo.mjs with DEMO_CAM_FRAMES): window.__demoCameraStream(signal) supplies the body.
    fetchWithAuth: async (path, init) => {
      if (!path.startsWith("/api/camera_proxy_stream/camera.")) return new Response("", { status: 404 });
      const custom = (globalThis as { __demoCameraStream?: (signal?: AbortSignal) => ReadableStream<Uint8Array> }).__demoCameraStream;
      return new Response((custom ?? fakeMjpeg)(init?.signal ?? undefined), { headers: { "Content-Type": "multipart/x-mixed-replace; boundary=ffmpeg" } });
    },
    callService: async (domain, service, data = {}) => {
      onCall?.({ domain, service, data });
      await new Promise((r) => setTimeout(r, 120)); // network-ish latency
      if (domain === "script" && service === "turn_off") {
        for (const sid of ([] as string[]).concat(data.entity_id as string | string[])) if (states[sid]) set(sid, "off", states[sid].attributes);
        return;
      }
      const id = data.entity_id as string;
      const cur = states[id];
      if (domain === "input_number" && service === "set_value" && cur) {
        set(id, String(Number(data.value).toFixed(1)), cur.attributes);
        return;
      }
      if (domain === "script" && id === "script.plano_3d_temporizador" && service === "turn_on") {
        // the timer script of docs/examples/timer-script.yaml: a new run replaces the entity's timer, minutes 0 cancels
        const v = (data.variables ?? {}) as { entity_id?: string; minutes?: number };
        const target = String(v.entity_id ?? "");
        clearTimeout(timers.get(target));
        timers.delete(target);
        if (Number(v.minutes) > 0)
          timers.set(
            target,
            setTimeout(() => {
              timers.delete(target);
              const e = states[target];
              if (!e || e.state === "off") return;
              if (target.startsWith("light.")) lightCall(target, "turn_off", {});
              else if (target.startsWith("media_player.")) set(target, "off", e.attributes);
              else set(target, "off", e.attributes);
            }, Number(v.minutes) * 60_000),
          );
        if (cur) set(id, timers.size ? "on" : "off", cur.attributes);
        return;
      }
      if (domain === "script" && id === "script.starting_player_roulette" && cur) {
        roulette(id);
        return;
      }
      if (domain === "script" && id.startsWith("script.halloween_") && cur) {
        // Halloween modes loop until Detener (which stops them all)
        for (const k of ["terror", "suave"]) {
          const sid = `script.halloween_${k}`;
          if (states[sid]) set(sid, sid === id ? "on" : "off", states[sid].attributes);
        }
        return;
      }
      if (domain === "script" && id === "script.tv_ir_power_on" && states["media_player.living_room_tv"]?.state !== "on") {
        // the IR power signal: the LG answers a few seconds later
        const tv = states["media_player.living_room_tv"];
        setTimeout(() => set("media_player.living_room_tv", "on", tv.attributes), 3000);
        return;
      }
      if ((domain === "script" || domain === "scene") && service === "turn_on" && cur) {
        // scripts run for a while (state "on"), like the real ones
        if (domain === "script") {
          set(id, "on", cur.attributes);
          setTimeout(() => set(id, "off", cur.attributes), 4000);
        }
        return;
      }
      if (domain === "webostv" && service === "button") return; // remote key: logged by onCall, nothing to change
      if (domain === "media_player" && cur) {
        const next = applyMediaCall(cur, service, data as Record<string, unknown>);
        set(id, next.state, next.attributes);
        return;
      }
      if (DEVICE_DOMAINS.includes(domain) && cur) {
        const next = applyDeviceCall(cur, domain, service, data as Record<string, unknown>);
        if (next !== cur) set(id, next.state, next.attributes);
        return;
      }
      if (domain !== "light") throw new Error(`Unknown entity ${id}`);
      // like Home Assistant, a light call can target a list of lights
      for (const lid of ([] as string[]).concat(data.entity_id as string | string[])) lightCall(lid, service, data);
    },
  });

  /** Simulates script.starting_player_roulette: lights spin one at a time, then all show the chosen color. */
  function roulette(id: string) {
    const LIGHTS = ["light.tv_left", "light.tv_right", "light.dining_ceiling", "light.floor_lamp", "light.dining_wall", "light.armchair_lamp", "light.cube_lamp", "light.tv_backlight"];
    const RGB: Record<string, Rgb> = { red: [255, 0, 0], green: [0, 128, 0], blue: [0, 0, 255], yellow: [255, 255, 0], purple: [128, 0, 128], orange: [255, 165, 0], pink: [255, 192, 203], cyan: [0, 255, 255], white: [255, 255, 255] };
    const n = Math.round(Number(states["input_number.player_count"]?.state ?? 4));
    const colors = (states["input_select.player_colors"]?.attributes.options as string[]).slice(0, n);
    const final = colors[Math.floor(Math.random() * colors.length)];
    set(id, "on", states[id].attributes);
    const light = (lid: string, rgb: Rgb | null) =>
      rgb ? set(lid, "on", { ...states[lid].attributes, brightness: 255, rgb_color: rgb, hs_color: rgbToHs(rgb) }) : set(lid, "off", { ...states[lid].attributes, brightness: null, rgb_color: null });
    LIGHTS.forEach((l) => light(l, null));
    let k = 0;
    const spin = setInterval(() => {
      light(LIGHTS[(k + LIGHTS.length - 1) % LIGHTS.length], null);
      light(LIGHTS[k % LIGHTS.length], RGB[colors[k % colors.length]]);
      if (++k > 14) {
        clearInterval(spin);
        setTimeout(() => LIGHTS.forEach((l) => light(l, RGB[final])), 2200);
        setTimeout(() => set(id, "off", states[id].attributes), 6000);
      }
    }, 150);
  }

  /**
   * A multipart MJPEG body (~10 fps) until aborted: a synthetic night-vision view of the entrance
   * (door frame, porch-lamp halo, a figure walking up to the door), green-grey with IR grain, a vignette
   * and a timestamp. Deterministic under a fake clock: motion from performance.now(), grain from a hash.
   */
  function fakeMjpeg(signal?: AbortSignal): ReadableStream<Uint8Array> {
    const W = 640;
    const H = 360;
    const canvas = new OffscreenCanvas(W, H);
    const g = canvas.getContext("2d", { willReadFrequently: true })!;
    const enc = new TextEncoder();
    let timer = 0;
    let n = 0;
    return new ReadableStream({
      start(c) {
        const frame = async () => {
          drawNightView(g, W, H, performance.now() / 1000, n++);
          const jpg = new Uint8Array(await (await canvas.convertToBlob({ type: "image/jpeg", quality: 0.75 })).arrayBuffer());
          if (signal?.aborted) return;
          c.enqueue(enc.encode("--ffmpeg\r\nContent-Type: image/jpeg\r\n\r\n"));
          c.enqueue(jpg);
          c.enqueue(enc.encode("\r\n"));
          timer = window.setTimeout(frame, 100);
        };
        signal?.addEventListener("abort", () => {
          clearTimeout(timer);
          c.error(new DOMException("aborted", "AbortError"));
        });
        void frame();
      },
      cancel: () => clearTimeout(timer),
    });
  }

  function setColor(a: Record<string, unknown>, rgb: Rgb, hs?: [number, number]) {
    const modes = a.supported_color_modes as string[];
    a.color_mode = modes.find((m) => ["hs", "xy", "rgb", "rgbw", "rgbww"].includes(m));
    a.color_temp_kelvin = null;
    a.rgb_color = rgb;
    a.hs_color = hs ?? rgbToHs(rgb);
  }

  function set(id: string, state: string, attributes: Record<string, unknown>) {
    const now = new Date().toISOString();
    const prev = states[id] ?? { entity_id: id, last_changed: now };
    states = { ...states, [id]: { ...prev, state, attributes, last_changed: prev.state === state ? prev.last_changed : now, last_updated: now } };
    hass = make();
    onChange(hass);
  }

  let hass = make();
  return {
    get hass() {
      return hass;
    },
    /** Simulates a change made outside the card (another app, an automation...). */
    external(id: string, state: string, patch: Record<string, unknown>) {
      set(id, state, { ...states[id]?.attributes, ...patch });
    },
  };
}

/** Integer hash -> [0, 1): deterministic IR grain (no Math.random). */
function hash3(x: number, y: number, z: number): number {
  let h = (x * 374761393 + y * 668265263 + z * 2147483647) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

/** Night-vision entrance camera frame: grey scene, then green-grey tint + grain, vignette and overlay. */
function drawNightView(g: OffscreenCanvasRenderingContext2D, W: number, H: number, t: number, n: number) {
  // porch wall and floor
  const wall = g.createLinearGradient(0, 0, 0, H);
  wall.addColorStop(0, "#3a3a3a");
  wall.addColorStop(0.72, "#2c2c2c");
  wall.addColorStop(0.72, "#4a4a4a");
  wall.addColorStop(1, "#5c5c5c");
  g.fillStyle = wall;
  g.fillRect(0, 0, W, H);
  // floor tiles in perspective
  g.strokeStyle = "rgba(20,20,20,.5)";
  g.lineWidth = 1;
  for (let i = -6; i <= 6; i++) {
    g.beginPath();
    g.moveTo(W / 2 + i * 40, H * 0.72);
    g.lineTo(W / 2 + i * 160, H);
    g.stroke();
  }
  // porch-lamp halo (upper right)
  const lx = 470;
  const ly = 96;
  const halo = g.createRadialGradient(lx, ly, 4, lx, ly, 190);
  halo.addColorStop(0, "rgba(255,255,255,.95)");
  halo.addColorStop(0.08, "rgba(235,235,235,.6)");
  halo.addColorStop(0.4, "rgba(170,170,170,.18)");
  halo.addColorStop(1, "rgba(120,120,120,0)");
  g.fillStyle = halo;
  g.fillRect(0, 0, W, H);
  g.fillStyle = "#e8e8e8";
  g.fillRect(lx - 7, ly - 12, 14, 22);
  // door frame and door
  g.fillStyle = "#7a7a7a";
  g.fillRect(232, 58, 176, 202);
  g.fillStyle = "#1e1e1e";
  g.fillRect(246, 70, 148, 190);
  g.strokeStyle = "#333";
  g.lineWidth = 3;
  g.strokeRect(258, 84, 124, 72);
  g.strokeRect(258, 170, 124, 76);
  g.fillStyle = "#9a9a9a";
  g.beginPath();
  g.arc(378, 170, 4, 0, Math.PI * 2);
  g.fill();
  // a figure walking up to the door and back: grows as it comes closer (IR makes it bright)
  const k = 0.5 + 0.5 * Math.sin(t * 0.8 - 1.2);
  const s = 0.55 + 0.5 * k;
  const fx = W / 2 - 150 + 110 * k + Math.sin(t * 3.1) * 3;
  const fy = H * 0.72 + 70 * k;
  g.fillStyle = "rgba(0,0,0,.35)";
  g.beginPath();
  g.ellipse(fx, fy + 2, 34 * s, 8 * s, 0, 0, Math.PI * 2);
  g.fill();
  const body = g.createLinearGradient(fx - 30 * s, 0, fx + 30 * s, 0);
  body.addColorStop(0, "#8c8c8c");
  body.addColorStop(0.55, "#c4c4c4");
  body.addColorStop(1, "#7a7a7a");
  g.fillStyle = body;
  g.beginPath();
  g.roundRect(fx - 28 * s, fy - 150 * s, 56 * s, 110 * s, 18 * s);
  g.fill();
  const step = Math.sin(t * 6) * 8 * s;
  g.fillRect(fx - 20 * s + step, fy - 48 * s, 15 * s, 48 * s);
  g.fillRect(fx + 5 * s - step, fy - 48 * s, 15 * s, 48 * s);
  g.beginPath();
  g.arc(fx, fy - 172 * s, 20 * s, 0, Math.PI * 2);
  g.fill();

  // green-grey monochrome, IR grain (hashed per pixel and frame) and a vignette
  const img = g.getImageData(0, 0, W, H);
  const d = img.data;
  const cx = W / 2;
  const cy = H / 2;
  const rmax = Math.hypot(cx, cy);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 4;
      const lum = 0.3 * d[i] + 0.59 * d[i + 1] + 0.11 * d[i + 2];
      const grain = (hash3(x, y, n) - 0.5) * 34;
      const r = Math.hypot(x - cx, y - cy) / rmax;
      const v = Math.max(0, (lum * 1.2 + grain) * (1 - 0.7 * r * r));
      d[i] = v * 0.72;
      d[i + 1] = Math.min(255, v * 1.02);
      d[i + 2] = v * 0.78;
    }
  }
  g.putImageData(img, 0, 0);
  // horizontal scanlines
  g.fillStyle = "rgba(0,0,0,.12)";
  for (let y = 0; y < H; y += 3) g.fillRect(0, y, W, 1);

  // overlay: camera name, clock (page time, so the fake clock in the demo) and a blinking REC dot
  const pad = (v: number) => String(v).padStart(2, "0");
  const now = new Date();
  g.font = "bold 22px monospace";
  g.fillStyle = "rgba(0,0,0,.55)";
  g.fillRect(10, 10, 232, 32);
  g.fillRect(W - 262, 10, 252, 32);
  g.fillStyle = "#e9f5e6";
  g.textBaseline = "middle";
  g.textAlign = "left";
  g.fillText("CAM 01 · ENTRADA", 20, 27);
  g.textAlign = "right";
  g.fillText(`${pad(now.getHours())}:${pad(now.getMinutes())}:${pad(now.getSeconds())}`, W - 18, 27);
  if (Math.floor(t * 1.6) % 2 === 0) {
    g.fillStyle = "#ff2a2a";
    g.beginPath();
    g.arc(W - 232, 27, 8, 0, Math.PI * 2);
    g.fill();
  }
  g.fillStyle = "#e9f5e6";
  g.textAlign = "left";
  g.fillText("REC", W - 218, 27);
}
