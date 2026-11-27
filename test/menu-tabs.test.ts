import { describe, expect, it } from "vitest";
import type { Action, ActionSection } from "../src/actions";
import { activeTab, lightSections, offeredSections, loadMenuTab, menuTabs, saveMenuTab, tabFromKey, viewActions } from "../src/menu-tabs";

describe("menuTabs", () => {
  it("offers Luces and 3D in that order when both have content", () => {
    expect(menuTabs({ "3d": 5, luces: 19 }).map((t) => t.id)).toEqual(["luces", "3d"]);
  });

  it("hides the tabs that would be empty", () => {
    expect(menuTabs({ luces: 0, "3d": 3 }).map((t) => t.id)).toEqual(["3d"]);
    expect(menuTabs({ luces: 2 }).map((t) => t.id)).toEqual(["luces"]);
  });
});

describe("activeTab", () => {
  const all = menuTabs({ luces: 1, "3d": 1 });

  it("keeps the remembered tab while it exists", () => {
    expect(activeTab("3d", all)).toBe("3d");
  });

  it("falls back to the first offered tab when the remembered one is hidden or unknown", () => {
    expect(activeTab("luces", menuTabs({ "3d": 1 }))).toBe("3d");
    expect(activeTab(undefined, all)).toBe("luces");
  });

  it("falls back to Luces when there are no tabs at all", () => {
    expect(activeTab("3d", [])).toBe("luces");
  });
});

describe("tabFromKey", () => {
  const tabs = menuTabs({ luces: 1, "3d": 1 });

  it("moves with the arrow keys and wraps around", () => {
    expect(tabFromKey("luces", "ArrowRight", tabs)).toBe("3d");
    expect(tabFromKey("3d", "ArrowRight", tabs)).toBe("luces");
    expect(tabFromKey("luces", "ArrowLeft", tabs)).toBe("3d");
  });

  it("stays put with a single tab", () => {
    expect(tabFromKey("luces", "ArrowRight", menuTabs({ luces: 1 }))).toBe("luces");
  });

  it("jumps to the first and last tab with Home and End", () => {
    expect(tabFromKey("3d", "Home", tabs)).toBe("luces");
    expect(tabFromKey("luces", "End", tabs)).toBe("3d");
  });

  it("ignores other keys and an empty tab list", () => {
    expect(tabFromKey("3d", "Enter", tabs)).toBeUndefined();
    expect(tabFromKey("3d", "ArrowRight", [])).toBeUndefined();
  });
});

const svc = (name: string, section: string): Action => ({ kind: "service", name, section, service: "script.turn_on", target: { entity_id: `script.${name.toLowerCase()}` } });
const scene = (name: string, section: string): Action => ({ kind: "service", name, section, service: "scene.turn_on", target: { entity_id: `scene.${name.toLowerCase()}` } });
const roulette = (name: string, section: string): Action => ({ ...(svc(name, section) as Extract<Action, { kind: "service" }>), panel: "starting_player" });
const vis = (name: string, section: string, effect: "zones" | "focus" = "zones"): Action => ({ kind: "visual", name, section, effect });
const names = (s: ActionSection[]) => s.map((g) => [g.title, g.items.map((a) => a.name)]);

describe("lightSections", () => {
  // every service section lands in the Luces tab; the sections made only of programs (scripts) are merged
  const groups: ActionSection[] = [
    { title: "Modos", items: [scene("Leer", "Modos"), svc("Apagar", "Modos")] },
    { title: "Halloween", items: [svc("Halloween Terror", "Halloween"), svc("Detener Halloween", "Halloween")] },
    { title: "Juegos", items: [roulette("Elegir jugador inicial", "Juegos")] },
    { title: "Luces", items: [svc("Show de luces", "Luces")] },
    { title: "Vista", items: [vis("Zonas de presencia", "Vista")] },
    { title: "Mías", items: [svc("Lo mío", "Mías"), vis("Encuadrar", "Mías", "focus")] },
    { title: "Cine", items: [scene("Película", "Cine"), svc("Créditos", "Cine")] },
  ];

  it("shows Modos, then every program-only section under Programas (panels last), then the other sections", () => {
    expect(names(lightSections(groups))).toEqual([
      ["Modos", ["Leer", "Apagar"]],
      ["Programas", ["Halloween Terror", "Detener Halloween", "Show de luces", "Lo mío", "Elegir jugador inicial"]],
      ["Cine", ["Película", "Créditos"]],
    ]);
  });

  it("drops headings left without real-light actions", () => {
    expect(names(lightSections([{ title: "Vista", items: [vis("Zonas de presencia", "Vista")] }]))).toEqual([]);
    expect(names(lightSections([{ title: "Luces", items: [svc("Show de luces", "Luces")] }]))).toEqual([["Programas", ["Show de luces"]]]);
  });
});

describe("viewActions", () => {
  it("collects the 3D view actions of every section, for the Vista popover", () => {
    const groups: ActionSection[] = [
      { title: "Modos", items: [svc("Leer", "Modos")] },
      { title: "Vista", items: [vis("Zonas de presencia", "Vista")] },
      { title: "Mías", items: [vis("Encuadrar", "Mías", "focus")] },
    ];
    expect(viewActions(groups).map((a) => a.name)).toEqual(["Zonas de presencia", "Encuadrar"]);
  });
});

describe("loadMenuTab / saveMenuTab", () => {
  const memory = () => {
    const m = new Map<string, string>();
    return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) };
  };

  it("round-trips the last tab", () => {
    const store = memory();
    saveMenuTab("3d", store);
    expect(loadMenuTab(store)).toBe("3d");
  });

  it("brings the old Eventos and Ambiente tabs back as 3D", () => {
    expect(loadMenuTab({ getItem: () => "eventos" })).toBe("3d");
    expect(loadMenuTab({ getItem: () => "ambiente" })).toBe("3d");
    expect(loadMenuTab({ getItem: () => "luces" })).toBe("luces");
  });

  it("ignores missing storage, unknown or retired values (Modos, Más) and storage that throws", () => {
    expect(loadMenuTab(null)).toBeUndefined();
    expect(loadMenuTab({ getItem: () => "otra" })).toBeUndefined();
    expect(loadMenuTab({ getItem: () => "mas" })).toBeUndefined();
    expect(loadMenuTab({ getItem: () => "modos" })).toBeUndefined();
    const broken = {
      getItem: () => {
        throw new Error("denied");
      },
      setItem: () => {
        throw new Error("denied");
      },
    };
    expect(loadMenuTab(broken)).toBeUndefined();
    expect(() => saveMenuTab("3d", broken)).not.toThrow();
    expect(() => saveMenuTab("3d", null)).not.toThrow();
  });
});

describe("offeredSections", () => {
  const sections: ActionSection[] = [
    { title: "Modos", items: [scene("Leer", "Modos")] },
    { title: "Programas", items: [svc("Show de luces", "Luces"), roulette("Elegir jugador inicial", "Juegos")] },
    { title: "Juegos", items: [roulette("Ruleta", "Juegos")] },
  ];
  it("offers everything outside a simulation", () => {
    expect(offeredSections(sections, false)).toEqual(sections);
  });
  it("leaves out the roulette while simulating (no dead end), and headings left empty", () => {
    expect(names(offeredSections(sections, true))).toEqual([
      ["Modos", ["Leer"]],
      ["Programas", ["Show de luces"]],
    ]);
  });
});
