import { describe, expect, it } from "vitest";
import { resolveActions } from "../src/actions";
import { resolveConfig } from "../src/layout";
import { resolveQuickActions } from "../src/quick-actions";

const NB = { name: "Noche Buena", service: "script.turn_on", target: { entity_id: "script.christmas_eve" } };
const base = { type: "custom:ha-plano-3d-card", lights: [] } as const;

describe("actions: view (the camera flies to a room view after running it)", () => {
  it("takes a view id on scenes and scripts, in Escenas and in the quick row", () => {
    expect(resolveActions([{ ...NB, view: "tree" }])[0]).toMatchObject({ kind: "service", view: "tree" });
    expect(resolveQuickActions([{ ...NB, view: "tree" }])?.items[0]).toMatchObject({ view: "tree" });
  });
  it("rejects a view that is not a text", () => {
    expect(() => resolveActions([{ ...NB, view: 3 } as never])).toThrow(/actions\[0\]\.view/);
    expect(() => resolveActions([{ ...NB, view: "" }])).toThrow(/actions\[0\]\.view/);
  });
  it("must name one of the room's views", () => {
    const id = resolveConfig(base as never).room.views[0].id;
    expect(resolveConfig({ ...base, actions: [{ ...NB, view: id }] } as never).actions[0]).toMatchObject({ view: id });
    expect(() => resolveConfig({ ...base, actions: [{ ...NB, view: "nope" }] } as never)).toThrow(/actions\[0\]\.view "nope"/);
    expect(() => resolveConfig({ ...base, quick_actions: [{ ...NB, view: "nope" }] } as never)).toThrow(/quick_actions\.items\[0\]\.view "nope"/);
  });
});
