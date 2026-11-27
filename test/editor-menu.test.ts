import { describe, expect, it } from "vitest";
import { editorMenu, sensorCounts, setLightTapAction, setMenuPart, setPanelPosition, setTapAction } from "../src/editor-model";
import { resolveConfig } from "../src/layout";
import { ALL_MENUS } from "../src/menu-config";

const light = (entity: string, extra: Record<string, unknown> = {}) => ({ entity, position: [1, 1, 1], kind: "bulb", ...extra });

describe("editor: Menús", () => {
  it("shows every part on until one is written false", () => {
    expect(editorMenu({})).toEqual(ALL_MENUS);
    expect(editorMenu({ menu: { live: false } }).live).toBe(false);
    expect(editorMenu({ menu: "junk" })).toEqual(ALL_MENUS);
  });

  it("writes only the hidden parts and removes an empty menu", () => {
    const off = setMenuPart({ type: "x" }, "simulation", false);
    expect(off).toEqual({ type: "x", menu: { simulation: false } });
    const two = setMenuPart(off, "live", false);
    expect(two.menu).toEqual({ simulation: false, live: false });
    expect(setMenuPart(setMenuPart(two, "live", true), "simulation", true)).toEqual({ type: "x" });
    expect(resolveConfig({ type: "x", ...(two as object) }).menu.live).toBe(false);
  });

  it("writes tap_action only when it is not the default panel", () => {
    expect(setTapAction({ type: "x" }, "toggle")).toEqual({ type: "x", tap_action: "toggle" });
    expect(setTapAction({ type: "x", tap_action: "toggle" }, "panel")).toEqual({ type: "x" });
    expect(setTapAction({ type: "x", tap_action: "toggle" }, undefined)).toEqual({ type: "x" });
  });

  it("sets or clears one light's tap_action and keeps its other keys", () => {
    const raw = { lights: [light("light.a", { leds: 30 }), light("light.b")] };
    const set = setLightTapAction(raw, 0, "toggle");
    expect((set.lights as object[])[0]).toEqual(light("light.a", { leds: 30, tap_action: "toggle" }));
    expect((set.lights as object[])[1]).toEqual(light("light.b"));
    expect((setLightTapAction(set, 0, undefined).lights as object[])[0]).toEqual(light("light.a", { leds: 30 }));
  });

  it("counts the sensors written in YAML", () => {
    expect(sensorCounts({})).toEqual({ presence: 0, readings: 0 });
    expect(sensorCounts({ presence: [{}], readings: [{}, {}] })).toEqual({ presence: 1, readings: 2 });
  });
});

describe("setPanelPosition", () => {
  it("writes only side (anchored is the default) and keeps the rest", () => {
    const raw = { type: "custom:ha-plano-3d-card", tap_action: "toggle" };
    expect(setPanelPosition(raw, "side")).toEqual({ ...raw, panel_position: "side" });
    expect(setPanelPosition({ ...raw, panel_position: "side" }, "anchored")).toEqual(raw);
  });
});
