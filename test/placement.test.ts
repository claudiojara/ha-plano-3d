import { describe, expect, it } from "vitest";
import { inEditorPreview } from "../src/placement";

type N = { tagName?: string; parentNode?: N | null; host?: N; hasAttribute(name: string): boolean };
const el = (tag: string, parent: N | null = null, attrs: string[] = []): N => ({ tagName: tag.toUpperCase(), parentNode: parent, hasAttribute: (a) => attrs.includes(a) });
/** element -> its shadow root (a node whose parent is null and whose host is the element) */
const shadowOf = (host: N): N => ({ parentNode: null, host, hasAttribute: () => false });

describe("inEditorPreview (HA 2026.11 DOM, both cards have preview = editMode = true)", () => {
  it("the card in the edit-card dialog answers", () => {
    const root = el("home-assistant");
    const dialog = el("hui-dialog-edit-card", root);
    const haDialog = el("ha-dialog", shadowOf(dialog));
    const huiCard = el("hui-card", haDialog);
    const card = el("ha-plano-3d-card", huiCard);
    expect(inEditorPreview(card)).toBe(true);
  });

  it("the dashboard card behind the dialog does not", () => {
    const root = el("home-assistant");
    const view = el("hui-panel-view", shadowOf(el("hui-view", root)));
    const card = el("ha-plano-3d-card", el("hui-card", shadowOf(el("hui-card-options", view))));
    expect(inEditorPreview(card)).toBe(false);
  });

  it("the dev harness opts in with an attribute", () => {
    expect(inEditorPreview(el("ha-plano-3d-card", null, ["editor-preview"]))).toBe(true);
  });
});
