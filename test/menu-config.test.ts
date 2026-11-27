import { describe, expect, it } from "vitest";
import { resolveConfig } from "../src/layout";
import { ALL_MENUS, MENU_KEYS, resolveMenu, resolvePanelPosition, resolveTapAction, tapActionOf } from "../src/menu-config";

describe("resolveMenu", () => {
  it("shows every part when omitted", () => {
    expect(resolveMenu(undefined)).toEqual(ALL_MENUS);
    expect(Object.values(resolveMenu(undefined)).every(Boolean)).toBe(true);
  });

  it("hides only the parts set to false", () => {
    const m = resolveMenu({ simulation: false, live: false, views: true });
    expect(m.simulation).toBe(false);
    expect(m.live).toBe(false);
    expect(m.views).toBe(true);
    expect(m.scenes).toBe(true);
  });

  it("knows the documented keys", () => {
    expect([...MENU_KEYS]).toEqual(["scenes", "lights", "view", "live", "ambience", "views", "simulation", "devices"]);
  });

  it("rejects unknown keys, non-booleans and non-maps", () => {
    expect(() => resolveMenu({ simulacion: false })).toThrow(/menu.simulacion is unknown/);
    expect(() => resolveMenu({ live: "no" })).toThrow(/menu.live must be true or false/);
    expect(() => resolveMenu([])).toThrow(/`menu` must be a map/);
    expect(() => resolveMenu("simulation")).toThrow(/`menu` must be a map/);
  });
});

describe("tap_action", () => {
  it("accepts panel and toggle", () => {
    expect(resolveTapAction("toggle")).toBe("toggle");
    expect(resolveTapAction("panel")).toBe("panel");
    expect(resolveTapAction(undefined)).toBeUndefined();
    expect(() => resolveTapAction("more-info")).toThrow(/`tap_action` must be panel or toggle/);
  });

  it("a light's own value wins over the card's; panel by default", () => {
    expect(tapActionOf({}, undefined)).toBe("panel");
    expect(tapActionOf({}, "toggle")).toBe("toggle");
    expect(tapActionOf({ tap_action: "panel" }, "toggle")).toBe("panel");
  });
});

describe("resolveConfig: menu and tap_action", () => {
  const light = { entity: "light.a", position: [1, 1, 1] as [number, number, number], kind: "bulb" as const };

  it("defaults to every menu and the panel", () => {
    const r = resolveConfig({ type: "x", lights: [light] });
    expect(r.menu).toEqual(ALL_MENUS);
    expect(r.tapAction).toBe("panel");
    expect(r.lights[0]).not.toHaveProperty("tap_action");
  });

  it("keeps the card's and each light's tap_action", () => {
    const r = resolveConfig({ type: "x", tap_action: "toggle", menu: { simulation: false }, lights: [light, { ...light, entity: "light.b", tap_action: "panel" }] });
    expect(r.tapAction).toBe("toggle");
    expect(r.menu.simulation).toBe(false);
    expect(r.lights[1].tap_action).toBe("panel");
  });

  it("names the light with a bad tap_action", () => {
    expect(() => resolveConfig({ type: "x", lights: [{ ...light, tap_action: "hold" as never }] })).toThrow(/lights\[0\].tap_action must be panel or toggle/);
    expect(() => resolveConfig({ type: "x", tap_action: "hold" as never })).toThrow(/`tap_action` must be panel or toggle/);
  });
});

describe("resolvePanelPosition", () => {
  it("anchored by default, side when written, anything else is an error", () => {
    expect(resolvePanelPosition(undefined)).toBe("anchored");
    expect(resolvePanelPosition("side")).toBe("side");
    expect(resolvePanelPosition("anchored")).toBe("anchored");
    expect(() => resolvePanelPosition("bubble")).toThrow(/panel_position/);
  });
});
