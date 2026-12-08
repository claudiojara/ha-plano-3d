import { describe, expect, it } from "vitest";
import { groupActions, resolveActions, withViewToggles, type Action } from "../src/actions";
import { EXAMPLE_HOME } from "../src/examples/example-home";
import { resolveConfig } from "../src/layout";
import { lightSections, viewActions } from "../src/menu-tabs";
import { FIXTURE_STATES } from "../harness/fixtures";
import baseline from "./fixtures/example-home-resolved.json?raw";
import baselineActions from "./fixtures/example-home-actions.json?raw";
import extras from "./fixtures/example-home-resolved-extras.json?raw";
import yamlText from "../docs/examples/example-home.yaml?raw";

const CONFIG = { type: "custom:ha-plano-3d-card", ...EXAMPLE_HOME };

/**
 * A tiny YAML emitter for plain config data, in the layout docs/examples/example-home.yaml uses: block mappings,
 * block lists (`- `), number tuples as flow lists ([x, y, z]), and a list of tuples (furniture boxes, the pets'
 * path) as one flow list per line. No YAML dependency needed.
 */
function toYaml(obj: Record<string, unknown>, indent = ""): string[] {
  // plain when safe; quoted when YAML would read it otherwise (a ": " or " #" inside, a boolean-like word)
  const scalar = (v: unknown) =>
    typeof v === "string" && /^[\p{L}_][\p{L}\d_.:\- ]*$/u.test(v) && !/: | #|:$/.test(v) && !/^(true|false|null|yes|no|on|off)$/i.test(v) ? v : JSON.stringify(v);
  const tuple = (v: unknown): v is number[] => Array.isArray(v) && v.every((x) => typeof x === "number");
  const out: string[] = [];
  for (const [k, v] of Object.entries(obj)) {
    if (v === undefined) continue;
    if (tuple(v)) out.push(`${indent}${k}: [${v.join(", ")}]`);
    else if (Array.isArray(v)) {
      out.push(`${indent}${k}:`);
      for (const item of v) {
        if (tuple(item)) out.push(`${indent}  - [${item.join(", ")}]`);
        else if (item && typeof item === "object") {
          const lines = toYaml(item as Record<string, unknown>, `${indent}    `);
          out.push(`${indent}  - ${lines[0].trimStart()}`, ...lines.slice(1));
        } else out.push(`${indent}  - ${scalar(item)}`);
      }
    } else if (v && typeof v === "object") out.push(`${indent}${k}:`, ...toYaml(v as Record<string, unknown>, `${indent}  `));
    else out.push(`${indent}${k}: ${scalar(v)}`);
  }
  return out;
}

/** The YAML file without comments and blank lines. */
const yamlLines = (text: string) =>
  text
    .split("\n")
    .map((l) => l.replace(/\s+#.*$/, "").trimEnd())
    .filter((l) => l.trim() && !l.trimStart().startsWith("#"));

/** Resolved keys added after example-home-resolved.json was pinned (they are pinned in example-home-resolved-extras.json). */
const EXTRA_KEYS = ["actions", "tvLights", "camera", "liveScenes", "live", "menu", "tapAction", "weather", "sun", "devices", "fun", "residents", "roulette", "seasonal", "xmas", "style", "timerScript", "panelPosition", "viewMode", "alerts", "rainSensor"];

/** Only the fields an action had when the baseline was captured (drops `mode`, the roulette keys, `stopWith` and `fade`). */
const BASELINE_FIELDS = ["kind", "name", "icon", "section", "service", "target", "data", "panel", "effect"];
const baselineView = (a: Action) => Object.fromEntries(Object.entries(a).filter(([k]) => BASELINE_FIELDS.includes(k)));

describe("the example home as an explicit example config", () => {
  it("resolves to exactly what the card drew for the example home before the implicit defaults were removed", () => {
    const resolved = JSON.parse(JSON.stringify(resolveConfig(CONFIG)));
    for (const k of EXTRA_KEYS) delete resolved[k];
    expect(resolved.quickActions).toBeNull(); // quick_actions: newer than the baseline, none in the example
    delete resolved.quickActions;
    expect(resolved).toEqual(JSON.parse(baseline));
  });

  it("resolves the newer keys (actions, TV lights, camera, Modo vivo scenes, menu, tap action) to their pinned values", () => {
    const resolved = JSON.parse(JSON.stringify(resolveConfig(CONFIG)));
    expect(Object.fromEntries(EXTRA_KEYS.map((k) => [k, resolved[k]]))).toEqual(JSON.parse(extras));
  });

  it("its actions (plus the built-in zones toggle) are the Escenas the card detected for the example home before", () => {
    // compares the baseline's fields only: actions now also carry `mode` (Apagar salón), the roulette keys and
    // Halloween's `stopWith` / `fade`
    const want = JSON.parse(baselineActions);
    const actions = withViewToggles(resolveActions(EXAMPLE_HOME.actions, FIXTURE_STATES), EXAMPLE_HOME.presence.length > 0);
    expect(actions.map(baselineView)).toEqual(want.actions);
    const groups = groupActions(actions);
    expect(lightSections(groups).map((g) => ({ ...g, items: g.items.map(baselineView) }))).toEqual(want.lightSections);
    expect(viewActions(groups).map(baselineView)).toEqual(want.viewActions);
  });

  it("docs/examples/example-home.yaml is the same config", () => {
    expect(yamlLines(yamlText)).toEqual(toYaml(CONFIG));
  });
});
