import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { resolveActions, type ActionConfig } from "../src/actions";
import { EXAMPLE_HOME } from "../src/examples/example-home";
import { prepareFor, runningScripts, stopCall, stopTargets, waitForStates } from "../src/exclusive";
import type { HassEntity } from "../src/types";

const st = (entity_id: string, state: string): HassEntity => ({ entity_id, state, attributes: {}, last_changed: "", last_updated: "" });

// the example home's actions: Terror and Suave stop with Detener; the roulette, the show and Apagar salón have no stop_with
const ACTIONS = resolveActions(EXAMPLE_HOME.actions);
const SCRIPTS = ["script.halloween_terror", "script.halloween_suave", "script.halloween_detener", "script.starting_player_roulette", "script.light_show", "script.living_room_off"];
const states = (on: string[] = []) => Object.fromEntries(SCRIPTS.map((id) => [id, st(id, on.includes(id) ? "on" : "off")])) as Record<string, HassEntity>;
const turnOn = (entity_id: string) => ({ domain: "script", service: "turn_on", data: { entity_id } });
const turnOff = (entity_id: string[]) => ({ domain: "script", service: "turn_off", data: { entity_id } });

describe("prepareFor (one rule for every action)", () => {
  it("nothing to do when no other script action runs", () => {
    expect(prepareFor("script.starting_player_roulette", ACTIONS, states())).toBeNull();
    expect(prepareFor("scene.modo_comer", ACTIONS, states())).toBeNull();
    expect(prepareFor("script.halloween_terror", ACTIONS, states(["script.halloween_terror"]))).toBeNull(); // never stops itself
  });
  it("a running script with stop_with is stopped by running that script, then waited for until both are off", () => {
    for (const target of ["script.starting_player_roulette", "script.light_show", "scene.pelicula", "script.living_room_off", "script.halloween_terror"]) {
      const p = prepareFor(target, ACTIONS, states(["script.halloween_suave"]))!;
      expect(p.calls).toEqual([turnOn("script.halloween_detener")]);
      expect(p.settled(states(["script.halloween_suave"]))).toBe(false);
      expect(p.settled(states(["script.halloween_detener"]))).toBe(false); // still restoring
      expect(p.settled(states())).toBe(true);
    }
    expect(prepareFor("scene.pelicula", ACTIONS, states(["script.halloween_terror"]))!.label).toBe("«Halloween Terror»");
  });
  it("a running script without stop_with is turned off (one call for all), after the stop_with scripts", () => {
    const p = prepareFor("script.halloween_terror", ACTIONS, states(["script.starting_player_roulette", "script.light_show"]))!;
    expect(p.calls).toEqual([turnOff(["script.starting_player_roulette", "script.light_show"])]);
    expect(p.settled(states(["script.light_show"]))).toBe(false);
    expect(p.settled(states())).toBe(true);
    const q = prepareFor("scene.pelicula", ACTIONS, states(["script.halloween_suave", "script.halloween_terror", "script.starting_player_roulette"]))!;
    // Terror and Suave share Detener: it runs once
    expect(q.calls).toEqual([turnOn("script.halloween_detener"), turnOff(["script.starting_player_roulette"])]);
    expect(q.label).toBe("«Halloween Terror», «Halloween Suave» y «Elegir jugador inicial»");
    expect(prepareFor("scene.pelicula", ACTIONS, states(["script.halloween_suave", "script.halloween_terror"]), "en")!.label).toBe("“Halloween Terror” and “Halloween Suave”");
  });
  it("starting a stop_with script stops nothing first", () => {
    expect(prepareFor("script.halloween_detener", ACTIONS, states(["script.starting_player_roulette", "script.halloween_suave"]))).toBeNull();
  });
  it("a stop_with script that is running (restoring) is waited for, never turned off", () => {
    const p = prepareFor("scene.pelicula", ACTIONS, states(["script.halloween_detener"]))!;
    expect(p.calls).toEqual([]);
    expect(p.settled(states(["script.halloween_detener"]))).toBe(false);
    expect(p.settled(states())).toBe(true);
  });
  it("stop_with does not need to be one of the card's actions", () => {
    const cfg: ActionConfig[] = [
      { name: "Fiesta", service: "script.turn_on", target: { entity_id: "script.fiesta" }, stop_with: "script.fiesta_fin" },
      { name: "Cine", service: "scene.turn_on", target: { entity_id: "scene.cine" } },
    ];
    const p = prepareFor("scene.cine", resolveActions(cfg), { "script.fiesta": st("script.fiesta", "on") })!;
    expect(p.calls).toEqual([turnOn("script.fiesta_fin")]);
    expect(p.label).toBe("«Fiesta»");
  });
});

describe("runningScripts / stopTargets", () => {
  it("lists the running script actions in config order, not counting stop_with scripts", () => {
    expect([...stopTargets(ACTIONS)]).toEqual(["script.halloween_detener"]);
    expect(runningScripts(ACTIONS, states(["script.light_show", "script.halloween_detener", "script.halloween_suave"])).map((a) => a.name)).toEqual(["Halloween Suave", "Show de luces"]);
    expect(runningScripts(ACTIONS, states(["script.halloween_detener"]))).toEqual([]);
  });
});

describe("stopCall («Detener» under En curso)", () => {
  it("runs the program's stop_with script, else turns the script off", () => {
    const [suave, show] = runningScripts(ACTIONS, states(["script.halloween_suave", "script.light_show"]));
    expect(stopCall(suave)).toEqual(turnOn("script.halloween_detener"));
    expect(stopCall(show)).toEqual({ domain: "script", service: "turn_off", data: { entity_id: "script.light_show" } });
  });
});

describe("waitForStates", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());
  const bus = () => {
    const fns = new Set<() => void>();
    return { listen: (f: () => void) => (fns.add(f), () => fns.delete(f)), emit: () => fns.forEach((f) => f()), size: () => fns.size };
  };
  it("resolves at once when already settled", async () => {
    const b = bus();
    await expect(waitForStates(() => true, b.listen, 8000)).resolves.toBeUndefined();
    expect(b.size()).toBe(0);
  });
  it("resolves on the first state update that settles it and stops listening", async () => {
    const b = bus();
    let ok = false;
    const p = waitForStates(() => ok, b.listen, 8000);
    b.emit();
    ok = true;
    b.emit();
    await expect(p).resolves.toBeUndefined();
    expect(b.size()).toBe(0);
  });
  it("rejects after the timeout and stops listening", async () => {
    const b = bus();
    const p = waitForStates(() => false, b.listen, 8000);
    vi.advanceTimersByTime(8000);
    await expect(p).rejects.toThrow(/timeout/);
    expect(b.size()).toBe(0);
  });
});
