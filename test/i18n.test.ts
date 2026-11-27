import { describe, expect, it } from "vitest";
import { DICTIONARIES, langOf, numberLocale, percent, t, timeZoneOf } from "../src/i18n";
import { formatNumber } from "../src/readings";

const placeholders = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();

describe("dictionaries", () => {
  it("Spanish and English have the same keys", () => {
    expect(Object.keys(DICTIONARIES.en).sort()).toEqual(Object.keys(DICTIONARIES.es).sort());
  });

  it("every text has the same placeholders in both languages and none is empty", () => {
    for (const [k, es] of Object.entries(DICTIONARIES.es)) {
      const en = DICTIONARIES.en[k as keyof typeof DICTIONARIES.en];
      expect(placeholders(en), k).toEqual(placeholders(es));
      expect(es.trim(), k).not.toBe("");
      expect(en.trim(), k).not.toBe("");
    }
  });
});

describe("langOf", () => {
  it("is Spanish for es and its regional variants, English for anything else", () => {
    expect(langOf({ language: "es" })).toBe("es");
    expect(langOf({ language: "es-419" })).toBe("es");
    expect(langOf({ language: "en" })).toBe("en");
    expect(langOf({ language: "de" })).toBe("en");
    expect(langOf({ language: "estonian-ish" })).toBe("en");
    expect(langOf(undefined)).toBe("en");
  });

  it("prefers the profile language (hass.locale) over the frontend language", () => {
    expect(langOf({ language: "en", locale: { language: "es" } })).toBe("es");
    expect(langOf({ language: "es", locale: { language: "en-GB" } })).toBe("en");
  });
});

describe("t", () => {
  it("fills the placeholders", () => {
    expect(t("es", "light.state_on", { pct: percent("es", 45) })).toBe("Encendida · 45 %");
    expect(t("en", "light.state_on", { pct: percent("en", 45) })).toBe("On · 45%");
  });

  it("leaves a missing placeholder visible", () => {
    expect(t("en", "light.toggle")).toBe("Turn {name} on or off");
  });
});

describe("numberLocale / timeZoneOf", () => {
  it("maps HA's number formats like HA's frontend", () => {
    expect(formatNumber(1234.5, 1, numberLocale({ locale: { number_format: "comma_decimal" } }))).toBe("1,234.5");
    expect(formatNumber(21.43, 1, numberLocale({ locale: { number_format: "decimal_comma" } }))).toBe("21,4");
    expect(formatNumber(21.43, 1, numberLocale({ language: "en", locale: { language: "en", number_format: "language" } }))).toBe("21.4");
    expect(formatNumber(21.43, 1, numberLocale({ language: "es", locale: { language: "es", number_format: "language" } }))).toBe("21,4");
  });

  it("uses the server time zone only when the profile asks for it", () => {
    expect(timeZoneOf({ locale: { time_zone: "server" }, config: { time_zone: "America/Santiago" } })).toBe("America/Santiago");
    expect(timeZoneOf({ locale: { time_zone: "local" }, config: { time_zone: "America/Santiago" } })).toBeUndefined();
  });
});
