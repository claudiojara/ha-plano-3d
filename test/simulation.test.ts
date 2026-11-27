import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Simulator, applyLightCall, mergeStates, routeCall, seedOverlay } from "../src/simulation";
import type { Hass, HassEntity } from "../src/types";

const COUNT_ENTITY = "input_number.player_count";

const st = (entity_id: string, state: string, attributes: Record<string, unknown> = {}): HassEntity => ({ entity_id, state, attributes, last_changed: "", last_updated: "" });
const rgbLight = (id: string, state = "off", a: Record<string, unknown> = {}) => st(id, state, { supported_color_modes: ["hs", "color_temp"], friendly_name: id, ...a });

describe("applyLightCall", () => {
  const off = rgbLight("light.a");
  it("turn_on defaults to full brightness and a warm white when the light was off", () => {
    const e = applyLightCall(off, "turn_on", {});
    expect(e.state).toBe("on");
    expect(e.attributes.brightness).toBe(255);
    expect(e.attributes.rgb_color).toHaveLength(3);
    expect(e).not.toBe(off);
  });
  it("applies brightness, brightness_pct, rgb, hs, color temperature and effect like HA", () => {
    expect(applyLightCall(off, "turn_on", { brightness: 40 }).attributes.brightness).toBe(40);
    expect(applyLightCall(off, "turn_on", { brightness_pct: 50 }).attributes.brightness).toBe(128);
    const red = applyLightCall(off, "turn_on", { rgb_color: [255, 0, 0] });
    expect(red.attributes.rgb_color).toEqual([255, 0, 0]);
    expect(red.attributes.hs_color).toEqual([0, 100]);
    expect(red.attributes.color_temp_kelvin).toBeNull();
    const blue = applyLightCall(off, "turn_on", { hs_color: [240, 100] });
    expect(blue.attributes.rgb_color).toEqual([0, 0, 255]);
    const warm = applyLightCall(red, "turn_on", { color_temp_kelvin: 2200 });
    expect(warm.attributes.color_mode).toBe("color_temp");
    expect(warm.attributes.color_temp_kelvin).toBe(2200);
    expect(warm.attributes.rgb_color[0]).toBe(255);
    expect(applyLightCall(off, "turn_on", { effect: "Fire 2012" }).attributes.effect).toBe("Fire 2012");
  });
  it("keeps the previous brightness when only the color changes", () => {
    const dim = applyLightCall(off, "turn_on", { brightness: 30 });
    expect(applyLightCall(dim, "turn_on", { rgb_color: [0, 255, 0] }).attributes.brightness).toBe(30);
  });
  it("turn_off and brightness 0 clear the light attributes", () => {
    const on = applyLightCall(off, "turn_on", { rgb_color: [255, 0, 0], brightness: 99 });
    for (const e of [applyLightCall(on, "turn_off", {}), applyLightCall(on, "turn_on", { brightness: 0 })]) {
      expect(e.state).toBe("off");
      expect(e.attributes.brightness).toBeNull();
      expect(e.attributes.rgb_color).toBeNull();
      expect(e.attributes.supported_color_modes).toEqual(["hs", "color_temp"]);
    }
  });
  it("leaves unavailable lights untouched", () => {
    const u = rgbLight("light.u", "unavailable");
    expect(applyLightCall(u, "turn_on", { brightness: 10 })).toBe(u);
  });
});

describe("seedOverlay / mergeStates", () => {
  const real = {
    "light.a": rgbLight("light.a", "on", { brightness: 10 }),
    "script.x": st("script.x", "off"),
    [COUNT_ENTITY]: st(COUNT_ENTITY, "4.0"),
    "number.tv_backlight_speed": st("number.tv_backlight_speed", "128"),
    "binary_sensor.fp2": st("binary_sensor.fp2", "on"),
    "sensor.tv_backlight_ip": st("sensor.tv_backlight_ip", "1.2.3.4"),
  };
  it("copies only the entities the card can change (lights, scripts, helpers, WLED settings)", () => {
    const o = seedOverlay(real);
    expect(Object.keys(o).sort()).toEqual(["input_number.player_count", "light.a", "number.tv_backlight_speed", "script.x"]);
    expect(o["light.a"]).toBe(real["light.a"]);
  });
  it("overlay wins over real states; everything else stays real", () => {
    const o = { "light.a": rgbLight("light.a", "off") };
    const m = mergeStates(real, o);
    expect(m["light.a"].state).toBe("off");
    expect(m["binary_sensor.fp2"]).toBe(real["binary_sensor.fp2"]);
  });
});

describe("routeCall (the simulation gate)", () => {
  const hass = (): Hass & { callService: ReturnType<typeof vi.fn> } => ({ states: {}, callService: vi.fn(() => Promise.resolve()) }) as never;
  it("sends to Home Assistant when not simulating", async () => {
    const h = hass();
    await routeCall(undefined, h, { domain: "light", service: "turn_on", data: { entity_id: "light.a" } });
    expect(h.callService).toHaveBeenCalledWith("light", "turn_on", { entity_id: "light.a" });
  });
  it("never calls Home Assistant while simulating: the simulator gets the call", async () => {
    const h = hass();
    const sim = { call: vi.fn() };
    const c = { domain: "script", service: "turn_on", data: { entity_id: "script.fiesta" } };
    await routeCall(sim, h, c);
    expect(h.callService).not.toHaveBeenCalled();
    expect(sim.call).toHaveBeenCalledWith(c);
  });
});

describe("Simulator", () => {
  const LIGHTS = ["light.floor_lamp", "light.tv_backlight"];
  const real = (): Record<string, HassEntity> => {
    const s: Record<string, HassEntity> = {};
    for (const id of LIGHTS) s[id] = rgbLight(id, "on", { brightness: 200, rgb_color: [255, 200, 150] });
    s["script.fiesta"] = st("script.fiesta", "on", { friendly_name: "Fiesta" });
    s["script.cine"] = st("script.cine", "off", { friendly_name: "Cine" });
    s[COUNT_ENTITY] = st(COUNT_ENTITY, "4.0", { min: 2, max: 9 });
    s["select.tv_backlight_color_palette"] = st("select.tv_backlight_color_palette", "Default");
    return s;
  };
  const turnOn = (entity_id: string) => ({ domain: "script", service: "turn_on", data: { entity_id } });
  let sim: Simulator;
  let changes = 0;
  beforeEach(() => {
    vi.useFakeTimers();
    sim = new Simulator(seedOverlay(real()));
    changes = 0;
    sim.onChange = () => changes++;
  });
  afterEach(() => {
    sim.dispose();
    vi.useRealTimers();
  });

  it("applies light, helper and WLED setting calls to the overlay and notifies", () => {
    sim.call({ domain: "light", service: "turn_off", data: { entity_id: ["light.floor_lamp", "light.tv_backlight"] } });
    sim.call({ domain: "input_number", service: "set_value", data: { entity_id: COUNT_ENTITY, value: 6 } });
    sim.call({ domain: "select", service: "select_option", data: { entity_id: "select.tv_backlight_color_palette", option: "Lava" } });
    expect(sim.states["light.floor_lamp"].state).toBe("off");
    expect(sim.states["light.tv_backlight"].state).toBe("off");
    expect(sim.states[COUNT_ENTITY].state).toBe("6");
    expect(sim.states["select.tv_backlight_color_palette"].state).toBe("Lava");
    expect(changes).toBe(3);
  });

  it("scripts are not run (their steps live only in Home Assistant), and scenes are ignored here", () => {
    sim.call(turnOn("script.cine"));
    sim.call({ domain: "scene", service: "turn_on", data: { entity_id: "scene.cine" } });
    expect(changes).toBe(0);
    expect(sim.states["script.cine"].state).toBe("off");
    expect(vi.getTimerCount()).toBe(0);
  });

  it("applies cover, climate, switch, fan and input_boolean calls (stage 3 devices)", () => {
    const devices = new Simulator(
      seedOverlay({
        "cover.persiana": st("cover.persiana", "closed", { current_position: 0, supported_features: 15 }),
        "climate.aire": st("climate.aire", "off", { hvac_modes: ["off", "cool"], temperature: 22 }),
        "fan.ventilador": st("fan.ventilador", "off"),
        "input_boolean.cine": st("input_boolean.cine", "off"),
        "binary_sensor.puerta": st("binary_sensor.puerta", "off"),
      }),
    );
    expect(Object.keys(devices.states).sort()).toEqual(["climate.aire", "cover.persiana", "fan.ventilador", "input_boolean.cine"]);
    let n = 0;
    devices.onChange = () => n++;
    devices.call({ domain: "cover", service: "set_cover_position", data: { entity_id: "cover.persiana", position: 60 } });
    devices.call({ domain: "climate", service: "set_hvac_mode", data: { entity_id: "climate.aire", hvac_mode: "cool" } });
    devices.call({ domain: "fan", service: "turn_on", data: { entity_id: "fan.ventilador" } });
    devices.call({ domain: "input_boolean", service: "toggle", data: { entity_id: "input_boolean.cine" } });
    devices.call({ domain: "cover", service: "stop_cover", data: { entity_id: "cover.persiana" } }); // nothing moves
    expect(devices.states["cover.persiana"].attributes.current_position).toBe(60);
    expect(devices.states["climate.aire"].state).toBe("cool");
    expect(devices.states["fan.ventilador"].state).toBe("on");
    expect(devices.states["input_boolean.cine"].state).toBe("on");
    expect(n).toBe(4);
  });

  it("script.turn_off marks a script off in the overlay", () => {
    sim.call({ domain: "script", service: "turn_off", data: { entity_id: ["script.fiesta", "script.cine"] } });
    expect(sim.states["script.fiesta"].state).toBe("off");
    expect(changes).toBe(1);
  });
});
