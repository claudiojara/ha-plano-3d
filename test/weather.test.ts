import { describe, expect, it } from "vitest";
import { resolveWeather, weatherKind, windowEffects } from "../src/weather";
import { resolveConfig } from "../src/layout";

describe("weatherKind", () => {
  it("rain, snow and fog from HA's conditions; nothing for the rest", () => {
    for (const c of ["rainy", "pouring", "lightning-rainy", "hail"]) expect(weatherKind(c)).toBe("rain");
    for (const c of ["snowy", "snowy-rainy"]) expect(weatherKind(c)).toBe("snow");
    expect(weatherKind("fog")).toBe("fog");
    for (const c of ["sunny", "clear-night", "cloudy", "partlycloudy", "windy", "lightning", "unknown", "unavailable", undefined]) expect(weatherKind(c)).toBeNull();
  });
});

describe("resolveWeather", () => {
  it("a weather entity, or none", () => {
    expect(resolveWeather("weather.home")).toBe("weather.home");
    expect(resolveWeather(undefined)).toBeNull();
    expect(resolveWeather(false)).toBeNull();
    expect(() => resolveWeather("sensor.lluvia")).toThrow(/weather/);
    expect(() => resolveWeather(true)).toThrow(/weather/);
  });
  it("in the card config", () => {
    expect(resolveConfig({ type: "x", weather: "weather.home" }).weather).toBe("weather.home");
    expect(resolveConfig({ type: "x" }).weather).toBeNull();
  });
});

describe("windowEffects (precedence)", () => {
  it("the real weather shows by itself", () => {
    expect(windowEffects({ manualRain: false, auto: "snow", powerSaving: false })).toEqual({ rain: false, snow: true, fog: false });
    expect(windowEffects({ manualRain: false, auto: "rain", powerSaving: false })).toEqual({ rain: true, snow: false, fog: false });
    expect(windowEffects({ manualRain: false, auto: null, powerSaving: false })).toEqual({ rain: false, snow: false, fog: false });
  });
  it("the manual rain switch wins over the forecast", () => {
    expect(windowEffects({ manualRain: true, auto: "fog", powerSaving: false })).toEqual({ rain: true, snow: false, fog: false });
  });
  it("Modo ahorro turns the automatic weather off, not the manual rain", () => {
    expect(windowEffects({ manualRain: false, auto: "snow", powerSaving: true })).toEqual({ rain: false, snow: false, fog: false });
    expect(windowEffects({ manualRain: true, auto: "snow", powerSaving: true })).toEqual({ rain: true, snow: false, fog: false });
  });
});
