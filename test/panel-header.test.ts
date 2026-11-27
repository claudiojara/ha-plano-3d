import { describe, expect, it } from "vitest";
import { agoText } from "../src/panel-header";

const NOW = Date.parse("2026-11-14T15:00:00Z");
const ago = (ms: number) => new Date(NOW - ms).toISOString();

describe("agoText", () => {
  it("says now under a minute, then minutes, hours and days, in each language", () => {
    expect(agoText(ago(20_000), "es", NOW)).toBe("ahora");
    expect(agoText(ago(20_000), "en", NOW)).toBe("now");
    expect(agoText(ago(5 * 60_000 + 10_000), "es", NOW)).toBe("hace 5 min");
    expect(agoText(ago(5 * 60_000), "en", NOW)).toMatch(/^5 min\.? ago$/);
    expect(agoText(ago(2 * 3600_000 + 59 * 60_000), "es", NOW)).toBe("hace 2 h");
    expect(agoText(ago(3 * 86400_000), "es", NOW)).toBe("hace 3 d");
  });

  it("is empty for a missing or unreadable time, and a future time reads as now", () => {
    expect(agoText(undefined, "es", NOW)).toBe("");
    expect(agoText("", "es", NOW)).toBe("");
    expect(agoText("not a date", "en", NOW)).toBe("");
    expect(agoText(new Date(NOW + 60_000).toISOString(), "es", NOW)).toBe("ahora");
  });
});
