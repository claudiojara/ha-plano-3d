import { describe, expect, it } from "vitest";
import { SECTION_ORDER, groupActions, resolveActions } from "../src/actions";
import { EXAMPLE_HOME } from "../src/examples/example-home";
import { sceneCalls, scriptLightsOff } from "../src/sim-scenes";
import { Simulator } from "../src/simulation";
import type { HassEntity } from "../src/types";

const st = (entity_id: string, state = "off", a: Record<string, unknown> = {}): HassEntity => ({ entity_id, state, attributes: a, last_changed: "", last_updated: "" });
const MODES = [
  "scene.modo_ver_tv",
  "scene.pelicula",
  "scene.modo_leer_sillon",
  "scene.modo_mesa_pc",
  "scene.modo_comer",
  "scene.modo_amigos",
  "scene.modo_intimo",
  "scene.modo_juego_mesa",
  "scene.modo_llegar",
  "scene.modo_noche",
  "scene.modo_despertar",
  "scene.modo_comfortable_alto",
  "scene.modo_luz_dia_sala",
  "script.living_room_off",
];

// the Modos as the example home's example config lists them (they used to be detected by entity id)
const modes = () => resolveActions(EXAMPLE_HOME.actions).filter((a) => a.section === "Modos");

describe("Modos section", () => {
  it("comes first, with the dashboard's new lighting modes in the dashboard's order, then Apagar salón", () => {
    expect(SECTION_ORDER[0]).toBe("Modos");
    const g = groupActions(resolveActions(EXAMPLE_HOME.actions));
    expect(g[0].title).toBe("Modos");
    expect(g[0].items.map((a) => a.name)).toEqual(["Ver TV", "Película", "Leer", "Mesa/PC", "Comer", "Amigos", "Íntimo", "Juego de mesa", "Llegar", "Noche", "Despertar", "General cálido", "Limpieza", "Apagar salón"]);
    expect(g[0].items.map((a) => (a.kind === "service" ? a.target.entity_id : ""))).toEqual(MODES);
    expect(g[0].items.every((a) => a.icon?.startsWith("mdi:"))).toBe(true);
  });
  it("passes each scene's transition (seconds), like the dashboard buttons; Apagar salón is a mode script", () => {
    const by = Object.fromEntries(modes().map((a) => [a.kind === "service" ? a.target.entity_id : "", a]));
    expect(by["scene.modo_ver_tv"]).toMatchObject({ data: { transition: 3 } });
    expect(by["scene.modo_despertar"]).toMatchObject({ data: { transition: 30 } });
    expect(by["scene.modo_luz_dia_sala"]).toMatchObject({ data: { transition: 1 } });
    expect(by["script.living_room_off"]).not.toHaveProperty("data");
    expect(by["script.living_room_off"]).toMatchObject({ mode: true });
  });
});

describe("scene config -> simulated calls", () => {
  it("maps each light's stored state to light calls (on with attributes, off), ignoring other domains", () => {
    const cfg = {
      id: "123",
      name: "Película",
      entities: {
        "light.a": { state: "on", brightness: 80, rgb_color: [255, 0, 0], friendly_name: "A", supported_color_modes: ["hs"] },
        "light.b": { state: "off" },
        "light.c": { state: "on", color_mode: "color_temp", color_temp_kelvin: 2700, brightness: 200 },
        "light.d": { state: "on", color_temp: 370 },
        "light.e": { state: "on", xy_color: [0.6, 0.35] },
        "media_player.tv": { state: "on" },
      },
    };
    expect(sceneCalls(cfg)).toEqual([
      { domain: "light", service: "turn_on", data: { entity_id: "light.a", brightness: 80, rgb_color: [255, 0, 0] } },
      { domain: "light", service: "turn_off", data: { entity_id: "light.b" } },
      { domain: "light", service: "turn_on", data: { entity_id: "light.c", brightness: 200, color_temp_kelvin: 2700 } },
      { domain: "light", service: "turn_on", data: { entity_id: "light.d", color_temp_kelvin: 2703 } },
      { domain: "light", service: "turn_on", data: { entity_id: "light.e", xy_color: [0.6, 0.35] } },
    ]);
    expect(sceneCalls(null)).toEqual([]);
    // effects are kept (Íntimo), "off" is not an effect to apply
    expect(sceneCalls({ entities: { "light.f": { state: "on", brightness: 30, effect: "candle", color_mode: "color_temp", color_temp_kelvin: 2200 }, "light.g": { state: "on", effect: "off", color_temp_kelvin: 3000 } } })).toEqual([
      { domain: "light", service: "turn_on", data: { entity_id: "light.f", brightness: 30, color_temp_kelvin: 2200, effect: "candle" } },
      { domain: "light", service: "turn_on", data: { entity_id: "light.g", color_temp_kelvin: 3000 } },
    ]);
  });
  it("the overlay follows the scene (xy colors included)", () => {
    const sim = new Simulator({ "light.e": st("light.e", "off", { supported_color_modes: ["xy"] }) });
    for (const c of sceneCalls({ entities: { "light.e": { state: "on", xy_color: [0.6, 0.35] } } })) sim.call(c);
    expect(sim.states["light.e"].state).toBe("on");
    expect(sim.states["light.e"].attributes.rgb_color[0]).toBe(255);
    sim.dispose();
  });
  it("finds the lights a script turns off (any nesting, string or list targets)", () => {
    const cfg = {
      sequence: [
        { action: "light.turn_off", target: { entity_id: ["light.a", "light.b"] } },
        { service: "light.turn_off", target: { entity_id: "light.c" } },
        { choose: [{ sequence: [{ action: "light.turn_off", data: { entity_id: "light.d" } }] }] },
        { action: "switch.turn_off", target: { entity_id: "switch.x" } },
        { action: "light.turn_on", target: { entity_id: "light.z" } },
      ],
    };
    expect(scriptLightsOff(cfg).sort()).toEqual(["light.a", "light.b", "light.c", "light.d"]);
    expect(scriptLightsOff({})).toEqual([]);
  });
});
