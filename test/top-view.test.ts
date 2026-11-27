import { describe, expect, it } from "vitest";
import { compassRotation, loadViewMode, resolveViewMode, saveViewMode, TOP_FOV, topDistance, topFov, VIEW_MODE_KEY } from "../src/top-view";

const mem = (init: Record<string, string> = {}) => {
  const m = new Map(Object.entries(init));
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), m };
};

describe("view_mode config", () => {
  it("defaults to 3d and accepts top", () => {
    expect(resolveViewMode(undefined)).toBe("3d");
    expect(resolveViewMode(null)).toBe("3d");
    expect(resolveViewMode("3d")).toBe("3d");
    expect(resolveViewMode("top")).toBe("top");
  });
  it("rejects anything else", () => {
    expect(() => resolveViewMode("plan")).toThrow(/view_mode/);
    expect(() => resolveViewMode(true)).toThrow(/view_mode/);
  });
});

describe("view_mode in this browser", () => {
  it("loads the saved choice, else the YAML's", () => {
    expect(loadViewMode("3d", mem({ [VIEW_MODE_KEY]: "top" }))).toBe("top");
    expect(loadViewMode("top", mem())).toBe("top");
    expect(loadViewMode("3d", mem({ [VIEW_MODE_KEY]: "nonsense" }))).toBe("3d");
    expect(loadViewMode("3d", null)).toBe("3d");
  });
  it("survives a storage that throws", () => {
    const bad = {
      getItem: () => {
        throw new Error("denied");
      },
      setItem: () => {
        throw new Error("denied");
      },
    };
    expect(loadViewMode("top", bad)).toBe("top");
    expect(() => saveViewMode("top", bad)).not.toThrow();
  });
  it("saves", () => {
    const s = mem();
    saveViewMode("top", s);
    expect(s.m.get(VIEW_MODE_KEY)).toBe("top");
  });
});

describe("top view framing", () => {
  const room = { length: 6, depth: 4, height: 2.6, wall: 0.1 };
  const fits = (aspect: number) => {
    const fov = topFov(aspect);
    const d = topDistance(room, aspect, fov, 1);
    const v = (fov * Math.PI) / 360;
    const h = Math.atan(Math.tan(v) * aspect);
    // the wall tops (d - height away) at the edges of the view, with margin 1 one of them exactly
    const x = (d - room.height) * Math.tan(h);
    const z = (d - room.height) * Math.tan(v);
    return { x, z, d };
  };

  it("keeps the narrower field of view at TOP_FOV", () => {
    expect(topFov(1.6)).toBe(TOP_FOV);
    expect(topFov(1)).toBe(TOP_FOV);
    const tall = topFov(0.5);
    expect(tall).toBeGreaterThan(TOP_FOV);
    // its horizontal field of view is TOP_FOV
    const h = 2 * Math.atan(Math.tan((tall * Math.PI) / 360) * 0.5);
    expect((h * 180) / Math.PI).toBeCloseTo(TOP_FOV, 6);
  });

  it("fits the wall tops in a wide card (depth decides or length decides, never cut)", () => {
    for (const aspect of [0.5, 0.8, 1, 1.5, 2.4]) {
      const f = fits(aspect);
      expect(f.x).toBeGreaterThanOrEqual(3.1 - 1e-9);
      expect(f.z).toBeGreaterThanOrEqual(2.1 - 1e-9);
      // and one of them is tight
      expect(Math.min(f.x - 3.1, f.z - 2.1)).toBeCloseTo(0, 9);
    }
  });

  it("adds the margin and stays within the camera's far plane for big rooms", () => {
    const tight = topDistance(room, 1.5, TOP_FOV, 1);
    const loose = topDistance(room, 1.5, TOP_FOV, 1.1);
    expect(loose - room.height).toBeCloseTo((tight - room.height) * 1.1, 9);
    expect(topDistance({ length: 12, depth: 9, height: 3, wall: 0.1 }, 0.5, topFov(0.5))).toBeLessThan(60);
  });

  it("is safe with a broken aspect", () => {
    expect(Number.isFinite(topDistance(room, 0, TOP_FOV))).toBe(true);
    expect(topFov(Number.NaN)).toBe(TOP_FOV);
  });
});

describe("compass", () => {
  it("turns the needle against the plan's orientation", () => {
    expect(compassRotation(0)).toBe(0);
    expect(compassRotation(90)).toBe(-90);
    expect(compassRotation(-90)).toBe(90);
    expect(compassRotation(270)).toBe(90);
    expect(compassRotation(360)).toBe(0);
    expect(compassRotation(180)).toBe(180);
  });
});

describe("editor: Vista inicial", () => {
  it("reads and writes view_mode, omitting the default", async () => {
    const { viewModeField, setViewModeField } = await import("../src/editor-model");
    expect(viewModeField({})).toBe("3d");
    expect(viewModeField({ view_mode: "top" })).toBe("top");
    expect(viewModeField({ view_mode: "iso" })).toBe("3d");
    expect(setViewModeField({ title: "x" }, "top")).toEqual({ title: "x", view_mode: "top" });
    expect(setViewModeField({ view_mode: "top" }, "3d")).toEqual({});
  });
});
