/**
 * Top-level tabs of the Escenas menu: only one list is visible at a time, so the popover stays short.
 * Luces (everything that changes the real lights) | 3D (only the drawing: Modo vivo, its events, the 3D
 * ambience). The TV shows live in the TV's panel, the printer's figures in the printer's, and the view
 * options (orbit, zones, vignette, Modo ahorro) in Vista. Tabs without content are hidden; the last tab is
 * remembered for the browser session (the old Eventos / Ambiente tabs come back as 3D).
 */
import { MODES, PROGRAMS, type Action, type ActionSection, type ServiceAction } from "./actions";

export type MenuTabId = "luces" | "3d";
/** A tab; its label is i18n `tab.<id>`. */
export interface MenuTab {
  id: MenuTabId;
}

const TABS: readonly MenuTab[] = [{ id: "luces" }, { id: "3d" }];
/** Tabs remembered by an older version: Eventos and Ambiente were merged into 3D. */
const OLD_TABS: Record<string, MenuTabId> = { eventos: "3d", ambiente: "3d" };

/** The tabs to show, in fixed order: those with at least one entry. */
export function menuTabs(counts: Partial<Record<MenuTabId, number>>): readonly MenuTab[] {
  return TABS.filter((t) => (counts[t.id] ?? 0) > 0);
}

/** The remembered tab if it is offered, the first offered one otherwise (Luces with no tabs). */
export function activeTab(wanted: MenuTabId | undefined, tabs: readonly MenuTab[]): MenuTabId {
  return tabs.some((t) => t.id === wanted) ? wanted! : (tabs[0]?.id ?? "luces");
}

/** ARIA tablist keys: arrows move (wrapping), Home/End jump; undefined for any other key. */
export function tabFromKey(current: MenuTabId, key: string, tabs: readonly MenuTab[]): MenuTabId | undefined {
  if (!tabs.length) return undefined;
  const i = Math.max(0, tabs.findIndex((t) => t.id === current));
  const n = tabs.length;
  switch (key) {
    case "ArrowRight":
      return tabs[(i + 1) % n].id;
    case "ArrowLeft":
      return tabs[(i - 1 + n) % n].id;
    case "Home":
      return tabs[0].id;
    case "End":
      return tabs[n - 1].id;
    default:
      return undefined;
  }
}

/** A light program: a script that runs for a while (not a scene, nor a `mode: true` script that sets a mode like one). */
const isProgram = (a: ServiceAction) => a.service === "script.turn_on" && !a.mode;

/**
 * The Luces tab headings, derived from the config's sections: "Modos" first, then "Programas" (every section
 * made only of light programs, merged: their programs in config order, the ones that open a panel, like the
 * roulette, last), then the other sections in config order (e.g. one mixing scenes and programs). Only
 * real-HA (service) actions; empty headings are dropped. The titles are config data ("Modos" and "Programas"
 * are shown translated by the card).
 */
export function lightSections(groups: readonly ActionSection[]): ActionSection[] {
  const services = (g: ActionSection) => g.items.filter((a): a is ServiceAction => a.kind === "service");
  const programSection = (g: ActionSection) => g.title !== MODES && services(g).length > 0 && services(g).every(isProgram);
  const programs = groups.filter(programSection).flatMap(services);
  const out: ActionSection[] = [
    ...groups.filter((g) => g.title === MODES).map((g) => ({ title: g.title, items: services(g) })),
    { title: PROGRAMS, items: [...programs.filter((a) => !a.panel), ...programs.filter((a) => a.panel)] },
    ...groups.filter((g) => g.title !== MODES && !programSection(g)).map((g) => ({ title: g.title, items: services(g) })),
  ];
  return out.filter((s) => s.items.length > 0);
}

/**
 * While simulating, the actions that open a panel (the starting-player roulette, a script the simulation cannot
 * run) are not offered: their panel could only say «no se puede simular». Headings left empty are dropped.
 */
export function offeredSections(sections: readonly ActionSection[], simulating: boolean): ActionSection[] {
  if (!simulating) return [...sections];
  return sections.map((g) => ({ ...g, items: g.items.filter((a) => !(a.kind === "service" && a.panel)) })).filter((g) => g.items.length > 0);
}

/** The 3D view actions (presence zones, focus) of every section: they go to the Vista popover. */
export function viewActions(groups: readonly ActionSection[]): Action[] {
  return groups.flatMap((g) => g.items.filter((a) => a.kind === "visual"));
}

const KEY = "ha-plano-3d:menu-tab";
type Store = Pick<Storage, "getItem"> & Partial<Pick<Storage, "setItem">>;

/** The tab saved for this session, if valid; never throws (blocked storage). */
export function loadMenuTab(store: Store | null): MenuTabId | undefined {
  try {
    const v = store?.getItem(KEY) ?? undefined;
    return TABS.find((t) => t.id === v)?.id ?? (v ? OLD_TABS[v] : undefined);
  } catch {
    return undefined;
  }
}

export function saveMenuTab(id: MenuTabId, store: Store | null): void {
  try {
    store?.setItem?.(KEY, id);
  } catch {
    /* private mode / sandboxed iframe: the tab is just not remembered */
  }
}
