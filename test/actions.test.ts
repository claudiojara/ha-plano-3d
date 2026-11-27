import { describe, expect, it } from "vitest";
import { SECTION_ORDER, ZONES_TOGGLE, actionRunning, areaActions, groupActions, resolveActions, withViewToggles, type ActionConfig } from "../src/actions";
import { resolveConfig } from "../src/layout";
import type { HassEntity } from "../src/types";

const st = (entity_id: string, state: string, friendly_name: string): HassEntity => ({ entity_id, state, attributes: { friendly_name }, last_changed: "", last_updated: "" });
// excerpt of a real home's scripts/scenes (2026-10-29)
const STATES = Object.fromEntries(
  [
    st("script.starting_player_roulette", "off", "Jugar Ruleta"),
    st("script.colores_ruleta", "off", "Colores ruleta"),
    st("script.light_show", "off", "🌈 Show de Luces"),
    st("script.ronda_luces_sala", "off", "Ronda luces sala"),
    st("scene.modo_juego", "2026-05-06T02:01:48+00:00", "modo juego"),
    st("script.halloween_terror", "off", "Halloween · Terror"),
    st("script.halloween_suave", "on", "Halloween · Suave"),
    st("script.halloween_habitable", "off", "Halloween · Habitable"),
    st("script.halloween_detener", "off", "Halloween · Detener"),
    st("light.tv_backlight", "on", "TV Backlight"),
  ].map((e) => [e.entity_id, e]),
);

const configured = (): ActionConfig[] => [
  { name: "Halloween Terror", section: "Halloween", service: "script.turn_on", target: { entity_id: "script.halloween_terror" } },
  { name: "Halloween Suave", section: "Halloween", service: "script.turn_on", target: { entity_id: "script.halloween_suave" } },
  { name: "Detener Halloween", section: "Halloween", service: "script.turn_on", target: { entity_id: "script.halloween_detener" } },
  { name: "Elegir jugador inicial", section: "Juegos", service: "script.turn_on", target: { entity_id: "script.starting_player_roulette" }, panel: "starting_player" },
  { name: "Show de luces", section: "Luces", service: "script.turn_on", target: { entity_id: "script.light_show" } },
];

describe("resolveActions", () => {
  it("omitted means no actions at all: nothing is detected from the states, by entity id or by name", () => {
    expect(resolveActions(undefined, STATES)).toEqual([]);
    expect(resolveActions([], STATES)).toEqual([]);
  });
  it("parses configured service and visual actions", () => {
    const a = resolveActions(
      [
        { name: "Modo juego", icon: "mdi:gamepad", service: "scene.turn_on", target: { entity_id: "scene.modo_juego" } },
        { name: "Encuadrar", effect: "focus", section: "Vista" },
      ],
      STATES,
    );
    expect(a).toEqual([
      { kind: "service", name: "Modo juego", icon: "mdi:gamepad", service: "scene.turn_on", target: { entity_id: "scene.modo_juego" }, section: "Acciones" },
      { kind: "visual", name: "Encuadrar", effect: "focus", section: "Vista" },
    ]);
  });
  it("carries the extra service data and marks mode scripts", () => {
    const [scene, script] = resolveActions([
      { name: "Cine", service: "scene.turn_on", target: { entity_id: "scene.cine" }, data: { transition: 3 } },
      { name: "Apagar", service: "script.turn_on", target: { entity_id: "script.apagar" }, mode: true },
    ]);
    expect(scene).toMatchObject({ data: { transition: 3 } });
    expect(scene).not.toHaveProperty("mode");
    expect(script).toMatchObject({ mode: true });
    expect(script).not.toHaveProperty("data");
    expect(resolveActions([{ name: "x", service: "script.turn_on", target: { entity_id: "script.x" }, mode: false }])[0]).not.toHaveProperty("mode");
  });
  it("marks the roulette to open the player-count panel first, with its helpers and lights", () => {
    const [r] = resolveActions([
      {
        name: "J",
        service: "script.turn_on",
        target: { entity_id: "script.x" },
        panel: "starting_player",
        count: "input_number.n",
        colors: "input_select.c",
        lights: ["light.a", "light.b"],
      },
    ]);
    expect(r).toMatchObject({ panel: "starting_player", count: "input_number.n", colors: "input_select.c", lights: ["light.a", "light.b"] });
    expect(resolveActions([{ name: "J", service: "script.turn_on", target: { entity_id: "script.x" }, panel: "starting_player" }])[0]).not.toHaveProperty("lights");
  });
  it("rejects unsupported services, missing names and unknown visual effects", () => {
    expect(() => resolveActions([{ name: "x", service: "homeassistant.restart" }], STATES)).toThrow(/service/);
    expect(() => resolveActions([{ name: "x", service: "button.press", target: { entity_id: "script.x" } }])).toThrow(/button\.\* entity/);
    expect(() => resolveActions([{ name: "x", service: "button.press", target: { entity_id: "button.x" }, mode: true }])).toThrow(/mode is only for script.turn_on/);
    expect(() => resolveActions([{ service: "script.turn_on", target: { entity_id: "script.a" } } as any], STATES)).toThrow(/name/);
    expect(() => resolveActions([{ name: "x", effect: "disco" as any }], STATES)).toThrow(/effect/);
    expect(() => resolveActions([{ name: "x", effect: "tour" as any }], STATES)).toThrow(/effect/);
    expect(() => resolveActions([{ name: "x", service: "script.turn_on" }], STATES)).toThrow(/target/);
    expect(() => resolveActions([{ name: "J", service: "script.turn_on", target: { entity_id: "script.x" }, panel: "x" as any }])).toThrow(/panel/);
  });
  it("rejects bad data, mode on a scene and roulette keys that are wrong or off the roulette", () => {
    const s = { name: "x", service: "script.turn_on", target: { entity_id: "script.x" } };
    const wheel = { ...s, panel: "starting_player" as const };
    expect(() => resolveActions([{ ...s, data: [3] as any }])).toThrow(/actions\[0\]\.data must be a mapping/);
    expect(() => resolveActions([{ ...s, data: "transition: 3" as any }])).toThrow(/data/);
    expect(() => resolveActions([{ ...s, mode: "yes" as any }])).toThrow(/mode must be true or false/);
    expect(() => resolveActions([{ name: "x", service: "scene.turn_on", target: { entity_id: "scene.x" }, mode: true }])).toThrow(/mode is only for script.turn_on/);
    expect(() => resolveActions([{ ...s, count: "input_number.n" }])).toThrow(/count is only for panel: starting_player/);
    expect(() => resolveActions([{ ...s, lights: ["light.a"] }])).toThrow(/lights is only for panel/);
    expect(() => resolveActions([{ ...wheel, count: "sensor.n" }])).toThrow(/count must be a input_number/);
    expect(() => resolveActions([{ ...wheel, colors: "input_number.c" }])).toThrow(/colors must be a input_select/);
    expect(() => resolveActions([{ ...wheel, lights: ["switch.a"] }])).toThrow(/lights must be a list of light entities/);
    expect(() => resolveActions([{ ...wheel, lights: [] }])).toThrow(/lights/);
  });
});

describe("stop_with and fade (script actions)", () => {
  const s: ActionConfig = { name: "Fiesta", service: "script.turn_on", target: { entity_id: "script.fiesta" } };
  it("are passed through as stopWith / fade (fade 0 included)", () => {
    expect(resolveActions([{ ...s, stop_with: "script.fiesta_fin", fade: 0 }])[0]).toMatchObject({ stopWith: "script.fiesta_fin", fade: 0 });
    expect(resolveActions([s])[0]).not.toHaveProperty("stopWith");
    expect(resolveActions([s])[0]).not.toHaveProperty("fade");
  });
  it("are only for scripts, and must be another script / 0 to 60 seconds", () => {
    const scene = { name: "Cine", service: "scene.turn_on", target: { entity_id: "scene.cine" } };
    expect(() => resolveActions([{ ...scene, stop_with: "script.x" }])).toThrow(/stop_with is only for script.turn_on/);
    expect(() => resolveActions([{ ...scene, fade: 2 }])).toThrow(/fade is only for script.turn_on/);
    expect(() => resolveActions([{ ...s, stop_with: "scene.x" }])).toThrow(/stop_with must be a script/);
    expect(() => resolveActions([{ ...s, stop_with: "script.fiesta" }])).toThrow(/another script/);
    expect(() => resolveActions([{ ...s, fade: 61 }])).toThrow(/fade must be/);
    expect(() => resolveActions([{ ...s, fade: -1 }])).toThrow(/fade must be/);
    expect(() => resolveActions([{ ...s, fade: "8" as any }])).toThrow(/fade must be/);
  });
});

describe("areaActions (scenes of an HA area, when actions is omitted)", () => {
  const sc = (id: string, a: Record<string, unknown> = {}): HassEntity => ({ entity_id: id, state: "2026-11-01T00:00:00Z", attributes: a, last_changed: "", last_updated: "" });
  const states = Object.fromEntries(
    [
      sc("scene.zeta", { friendly_name: "Zeta", icon: "mdi:star" }),
      sc("scene.intimo", { friendly_name: "Íntimo" }),
      sc("scene.amigos", { friendly_name: "Amigos" }),
      sc("scene.por_dispositivo", { friendly_name: "Leer" }),
      sc("scene.propia", { friendly_name: "Mesa" }),
      sc("scene.oculta", { friendly_name: "Oculta" }),
      sc("scene.oculta_por", { friendly_name: "Oculta 2" }),
      sc("scene.desactivada", { friendly_name: "Desactivada" }),
      sc("scene.sin_registro", { friendly_name: "Sin registro" }),
      sc("scene.otra", { friendly_name: "Otra" }),
      sc("scene.sin_nombre"),
      sc("script.en_salon", { friendly_name: "Script" }),
    ].map((e) => [e.entity_id, e]),
  );
  const hass = {
    states,
    entities: {
      "scene.zeta": { area_id: "salon" },
      "scene.intimo": { area_id: "salon" },
      "scene.amigos": { area_id: "salon" },
      "scene.por_dispositivo": { area_id: null, device_id: "d1" },
      "scene.propia": { area_id: "salon", device_id: "d2" },
      "scene.oculta": { area_id: "salon", hidden: true },
      "scene.oculta_por": { area_id: "salon", hidden_by: "user" },
      "scene.desactivada": { area_id: "salon", disabled_by: "user" },
      "scene.otra": { area_id: "cocina", device_id: "d1" },
      "scene.sin_nombre": { area_id: "salon" },
      "script.en_salon": { area_id: "salon" },
    },
    devices: { d1: { area_id: "salon" }, d2: { area_id: "cocina" } },
  };
  it("lists the area's scenes (own area, else the device's) as Modos, sorted by name in Spanish", () => {
    const got = areaActions("salon", hass);
    expect(got.map((a) => a.name)).toEqual(["Amigos", "Íntimo", "Leer", "Mesa", "scene.sin_nombre", "Zeta"]);
    expect(got[got.length - 1]).toEqual({ kind: "service", name: "Zeta", icon: "mdi:star", section: "Modos", service: "scene.turn_on", target: { entity_id: "scene.zeta" } });
    expect(got[0].icon).toBe("mdi:palette");
    expect(areaActions("cocina", hass).map((a) => a.name)).toEqual(["Otra"]); // its own area wins over the device's
    expect(areaActions("nada", hass)).toEqual([]);
    expect(areaActions("salon", { states })).toEqual([]); // no registry: no areas
  });
  it("`actions` wins over `area`, even when empty; area alone is kept for the card to read", () => {
    const base = { type: "custom:ha-plano-3d-card" };
    expect(resolveConfig({ ...base, area: "salon" }).area).toBe("salon");
    expect(resolveConfig({ ...base, area: "salon", actions: [] })).not.toHaveProperty("area");
    expect(resolveConfig({ ...base })).not.toHaveProperty("area");
    expect(() => resolveConfig({ ...base, area: 3 as any })).toThrow(/area/);
    expect(() => resolveConfig({ ...base, area: " " })).toThrow(/area/);
  });
});

describe("withViewToggles", () => {
  const svc = resolveActions(configured());
  it("adds the built-in Zonas de presencia toggle only when the card has presence sensors", () => {
    expect(withViewToggles(svc, true)).toEqual([...svc, ZONES_TOGGLE]);
    expect(ZONES_TOGGLE).toEqual({ kind: "visual", name: "Zonas de presencia", icon: "mdi:map-marker-radius", section: "Vista", effect: "zones" });
    expect(withViewToggles(svc, false)).toEqual(svc);
    expect(withViewToggles([], true)).toEqual([ZONES_TOGGLE]);
  });
  it("does not add a second one when the config lists a zones action", () => {
    const own = resolveActions([{ name: "Mis zonas", effect: "zones" }]);
    expect(withViewToggles(own, true)).toEqual(own);
  });
});

describe("actionRunning", () => {
  it("a script is running while its state is on; scenes never report running", () => {
    const a = resolveActions(configured()).find((x) => x.kind === "service")!;
    if (a.kind !== "service") throw new Error("unreachable");
    expect(actionRunning(a, STATES)).toBe(false);
    expect(actionRunning(a, { ...STATES, [a.target!.entity_id]: st(a.target!.entity_id, "on", "x") })).toBe(true);
    expect(actionRunning({ kind: "service", name: "s", section: "Luces", service: "scene.turn_on", target: { entity_id: "scene.modo_juego" } }, STATES)).toBe(false);
  });
});

describe("groupActions", () => {
  it("orders sections Modos and Vista first, then the others in config order", () => {
    const g = groupActions([...withViewToggles(resolveActions(configured()), true), { kind: "visual", name: "Z", effect: "focus", section: "Mías" }]);
    expect(SECTION_ORDER).toEqual(["Modos", "Vista"]);
    expect(g.map((x) => x.title)).toEqual(["Vista", ...new Set(configured().map((a) => a.section!)), "Mías"]);
    expect(g[1].items.map((x) => x.name)).toEqual(["Halloween Terror", "Halloween Suave", "Detener Halloween"]);
  });
  it("marks the running Halloween mode", () => {
    const a = resolveActions(configured());
    expect(a.filter((x) => actionRunning(x, STATES)).map((x) => x.name)).toEqual(["Halloween Suave"]);
  });
});

describe("button.press actions", () => {
  it("accepts a button (e.g. a script mirrored from another Home Assistant) as a plain action", () => {
    const [a] = resolveActions([{ name: "Apagar", section: "Modos", service: "button.press", target: { entity_id: "button.other_home_off" } }]);
    expect(a).toEqual({ kind: "service", name: "Apagar", section: "Modos", service: "button.press", target: { entity_id: "button.other_home_off" } });
  });
});
