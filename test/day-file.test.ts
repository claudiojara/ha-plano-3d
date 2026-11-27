import { describe, expect, it } from "vitest";
import { buildDayFile, dateIn, dayConfig, dayDuration, dayFileName, dayTimeAt, isSecretKey, isSecretValue, replayFromFile, stripSecrets, type DayFile } from "../src/day-file";
import { EXAMPLE_HOME } from "../src/examples/example-home";
import { resolveConfig, type ResolvedConfig } from "../src/layout";
import type { Track } from "../src/replay";
import type { HassEntity } from "../src/types";

const T0 = Date.parse("2026-11-13T15:00:00Z");
const END = T0 + 24 * 3600_000;
const CONFIG = resolveConfig({ type: "custom:ha-plano-3d-card", ...EXAMPLE_HOME } as never);
const st = (entity_id: string, state: string, attributes: Record<string, unknown> = {}): HassEntity => ({ entity_id, state, attributes, last_changed: "", last_updated: "" });

const TRACKS: Record<string, Track> = {
  [CONFIG.lights[0]!.entity]: { t: [T0, T0 + 3600_000], s: ["off", "on"], a: [{}, { brightness: 200, rgb_color: [255, 120, 0], color_mode: "rgb" }] },
  "weather.forecast_home": { t: [T0, T0 + 7200_000], s: ["sunny", "rainy"], a: [null, null] },
};

function sample(over: Partial<Parameters<typeof buildDayFile>[0]> = {}): DayFile {
  const light = CONFIG.lights[0]!.entity;
  return buildDayFile({
    config: CONFIG,
    tracks: TRACKS,
    start: T0,
    end: END,
    states: {
      [light]: st(light, "on", { friendly_name: "Lámpara", supported_color_modes: ["rgb"], entity_picture: "/api/image/x?token=abc", brightness: 10 }),
      "sensor.tv_backlight_ip": st("sensor.tv_backlight_ip", "10.0.0.50"),
      "number.tv_backlight_intensity": st("number.tv_backlight_intensity", "128", { min: 0, max: 255 }),
      "weather.forecast_home": st("weather.forecast_home", "rainy", { friendly_name: "Home", forecast_url: "https://example.com/x" }),
    },
    timeZone: "America/Santiago",
    numberFormat: "decimal_comma",
    language: "es",
    latitude: -33.4489,
    longitude: -70.6693,
    now: END,
    ...over,
  });
}

describe("secrets", () => {
  it("knows host, URL and credential keys, in snake and camel case", () => {
    for (const k of ["wled_host", "wled_secure_host", "wledSecureHost", "url", "base_url", "access_token", "password", "api_key", "ip", "host", "webhook_id"]) expect(isSecretKey(k), k).toBe(true);
    for (const k of ["entity", "position", "kind", "name", "leds", "tip", "keys", "brightness_gamma", "orientation", "weather"]) expect(isSecretKey(k), k).toBe(false);
  });

  it("knows URL-, IP- and token-like values, not entity ids or names", () => {
    for (const v of ["http://wled.local/ws", "wss://x/ws", "rtsp://cam", "10.0.0.50", "/api/camera_proxy/camera.x", "img.png?token=abc", "Bearer abc", "eyJhbGciOiJIUzI1NiJ9.payload_part.sig"]) expect(isSecretValue(v), v).toBe(true);
    for (const v of ["light.tv_strip", "Sala de estar", "mdi:lamp", "#ffb53d", "2026-11-14T00:00:00Z", "on", "blind"]) expect(isSecretValue(v), v).toBe(false);
  });

  it("strips deeply, dropping array items rather than blanking them", () => {
    expect(stripSecrets({ a: 1, host: "x", n: { url: "u", keep: "light.a", list: ["ok", "http://x", { token: "t", v: 2 }] }, inf: Infinity })).toEqual({ a: 1, n: { keep: "light.a", list: ["ok", { v: 2 }] } });
  });

  it("the config keeps everything the 3D draws and drops the camera, actions, scripts and WLED hosts", () => {
    const withHosts: ResolvedConfig = {
      ...CONFIG,
      lights: CONFIG.lights.map((l, i) => (i === 0 ? { ...l, wled_host: "10.0.0.50", wled_secure_host: "wled.example.com" } : l)),
      camera: { entity: "camera.patio", name: "Patio" } as never,
      timerScript: "script.temporizador",
    };
    const c = dayConfig(withHosts);
    expect(c.camera).toBeNull();
    expect(c.actions).toEqual([]);
    expect(c.timerScript).toBeNull();
    expect(c.tvLights).toEqual([]);
    expect(c.liveScenes).toEqual({});
    expect(c.lights[0]).not.toHaveProperty("wled_host");
    expect(c.lights[0]).not.toHaveProperty("wled_secure_host");
    // the rest is the same config, through JSON (nothing else is taken away by the scrub)
    // (the room's photos are HA paths, /local/…: they go too, the frames stay dark offline)
    expect(c.room.photos ?? []).toEqual([]);
    const { camera: _a, actions: _b, area: _c, tvLights: _d, liveScenes: _e, timerScript: _f, ...want } = JSON.parse(JSON.stringify({ ...CONFIG, room: { ...CONFIG.room, ...(CONFIG.room.photos ? { photos: [] } : {}) } })) as ResolvedConfig;
    const { camera: _g, actions: _h, area: _i, tvLights: _j, liveScenes: _k, timerScript: _l, ...got } = c;
    expect(got).toEqual(want);
    expect(JSON.stringify(c)).not.toMatch(/192\.168|example\.com/);
  });
});

describe("day file", () => {
  it("is versioned and carries the range, the zone, the location, the orientation and the tracks", () => {
    const f = sample();
    expect(f).toMatchObject({ format: "plano-3d-day", version: 1, start: T0, end: END, time_zone: "America/Santiago", number_format: "decimal_comma", language: "es", location: { latitude: -33.45, longitude: -70.67 }, weather: CONFIG.weather });
    expect(f.orientation).toBe(CONFIG.sun?.orientation ?? null);
    expect(f.tracks).toEqual(TRACKS);
    expect(f.created).toBe(new Date(END).toISOString());
  });

  it("the snapshot keeps names and colour modes, the WLED companions but not their IP, no URLs", () => {
    const f = sample();
    const light = CONFIG.lights[0]!.entity;
    expect(f.base[light]).toEqual({ state: "on", attributes: { friendly_name: "Lámpara", supported_color_modes: ["rgb"] } });
    expect(f.base["sensor.tv_backlight_ip"]).toBeUndefined();
    expect(f.base["weather.forecast_home"]!.attributes).toEqual({ friendly_name: "Home" });
    expect(JSON.stringify(f)).not.toMatch(/token|192\.168|https?:/);
  });

  it("without a location there is no sun", () => {
    expect(sample({ latitude: undefined }).location).toBeNull();
  });

  it("round-trips through JSON and replayFromFile", () => {
    const f = sample();
    const { day, replay, baseStates } = replayFromFile(JSON.stringify(f));
    expect(day).toEqual(f);
    const light = CONFIG.lights[0]!.entity;
    expect(replay.at(T0 + 3600_000 + 1, baseStates)[light]).toMatchObject({ state: "on", attributes: { brightness: 200, friendly_name: "Lámpara" } });
    expect(replay.at(T0, baseStates)["weather.forecast_home"]!.state).toBe("sunny");
    // the parsed object works as well as its text
    expect(replayFromFile(JSON.parse(JSON.stringify(f))).day).toEqual(f);
  });

  it("says clearly what is wrong", () => {
    const f = JSON.parse(JSON.stringify(sample()));
    const bad = (patch: (o: any) => void) => {
      const o = JSON.parse(JSON.stringify(f));
      patch(o);
      return () => replayFromFile(o);
    };
    expect(() => replayFromFile("{nope")).toThrow(/not JSON/);
    expect(() => replayFromFile([])).toThrow(/expected an object/);
    expect(bad((o) => (o.format = "x"))).toThrow(/`format` must be "plano-3d-day"/);
    expect(bad((o) => (o.version = 2))).toThrow(/version 2 is newer/);
    expect(bad((o) => (o.end = o.start))).toThrow(/start before end/);
    expect(bad((o) => (o.time_zone = "Mars/Base"))).toThrow(/unknown time zone/);
    expect(bad((o) => (o.location = { latitude: 200, longitude: 0 }))).toThrow(/location/);
    expect(bad((o) => delete o.config.room)).toThrow(/config.room.size/);
    expect(bad((o) => (o.config.lights[0].position = [1, 2]))).toThrow(/config.lights\[0\]/);
    expect(bad((o) => (o.tracks["weather.forecast_home"].t = [2, 1]))).toThrow(/in order/);
    expect(bad((o) => o.tracks["weather.forecast_home"].s.pop())).toThrow(/same length/);
    expect(bad((o) => (o.tracks["Bad Id"] = { t: [1], s: ["on"], a: [null] }))).toThrow(/not an entity id/);
    expect(bad((o) => (o.base = { "light.x": { state: 1 } }))).toThrow(/base\["light.x"\]/);
  });
});

describe("names and times", () => {
  it("names the file by the end's date in HA's time zone", () => {
    // 02:30 UTC on the 14th is still the 13th in Santiago (UTC-3)
    const end = Date.parse("2026-11-14T02:30:00Z");
    expect(dayFileName(end, "America/Santiago", "json")).toBe("plano-3d-dia-2026-11-13.json");
    expect(dayFileName(end, "Europe/Madrid", "webm")).toBe("plano-3d-dia-2026-11-14.webm");
    expect(dateIn(end, "Not/AZone")).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it("24 h last 48 s of video; video time maps onto the range", () => {
    expect(dayDuration(T0, END)).toBe(48_000);
    expect(dayTimeAt(T0, END, 0)).toBe(T0);
    expect(dayTimeAt(T0, END, 24_000)).toBe(T0 + 12 * 3600_000);
    expect(dayTimeAt(T0, END, 99_000)).toBe(END);
    expect(dayTimeAt(T0, END, -5)).toBe(T0);
  });
});
