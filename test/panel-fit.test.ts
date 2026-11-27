import { describe, expect, it } from "vitest";
import { EDIT_BAR_FALLBACK, MAX_EDIT_BAR, MIN_STAGE, panelFit, stageStyle } from "../src/panel-fit";

const base = { preview: false, heightSet: false, viewport: 900, stageTop: 56 };

describe("panelFit", () => {
  it("outside a panel view it changes nothing", () => {
    expect(panelFit({ ...base })).toEqual({});
    expect(panelFit({ ...base, layout: "grid", preview: true })).toEqual({});
  });

  it("panel view without height: fills the window below the stage", () => {
    expect(panelFit({ ...base, layout: "panel" })).toEqual({ height: 844 });
  });

  it("while editing it leaves room for the «Editar» bar (measured, else the fallback)", () => {
    expect(panelFit({ ...base, layout: "panel", preview: true, stageTop: 112, editBar: 52 })).toEqual({ height: 736 });
    expect(panelFit({ ...base, layout: "panel", preview: true, stageTop: 112 })).toEqual({ height: 900 - 112 - EDIT_BAR_FALLBACK });
  });

  it("an explicit height is kept, but capped while editing", () => {
    expect(panelFit({ ...base, layout: "panel", heightSet: true })).toEqual({});
    expect(panelFit({ ...base, layout: "panel", heightSet: true, preview: true, stageTop: 112, editBar: 52 })).toEqual({ max: 736 });
  });

  it("while editing, HA's box above the bar wins over the window (the bar is where HA puts it)", () => {
    expect(panelFit({ ...base, layout: "panel", preview: true, stageTop: 112, editBar: 59, slotBottom: 820 })).toEqual({ height: 708 });
    expect(panelFit({ ...base, layout: "panel", preview: false, slotBottom: 820 })).toEqual({ height: 844 });
  });

  it("an implausible bar measurement is capped", () => {
    expect(panelFit({ ...base, layout: "panel", preview: true, stageTop: 100, editBar: 600 })).toEqual({ height: 900 - 100 - MAX_EDIT_BAR });
  });

  it("never below the stage's minimum height", () => {
    expect(panelFit({ ...base, layout: "panel", viewport: 300, stageTop: 120, preview: true })).toEqual({ height: MIN_STAGE });
  });
});

describe("stageStyle", () => {
  it("uses the fit when there is one", () => {
    expect(stageStyle("420px", {})).toBe("height:420px");
    expect(stageStyle("420px", { height: 700 })).toBe("height:700px");
    expect(stageStyle("calc(100vh - 56px)", { max: 736 })).toBe("height:calc(100vh - 56px);max-height:736px");
  });
});
