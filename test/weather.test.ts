import { describe, expect, it } from "vitest";
import { LightningClock, resolveWeather, weatherIcon, weatherKind, windowEffects } from "../src/weather";
import { sunOnPane } from "../src/ambience-scene";
import { sunDirection } from "../src/sun-patch";
import { resolveConfig } from "../src/layout";

describe("weatherKind", () => {
  it("rain, storm, snow, fog and a clear sky from HA's conditions; nothing for the rest", () => {
    for (const c of ["rainy", "pouring", "hail"]) expect(weatherKind(c)).toBe("rain");
    for (const c of ["lightning-rainy", "lightning"]) expect(weatherKind(c)).toBe("storm");
    for (const c of ["snowy", "snowy-rainy"]) expect(weatherKind(c)).toBe("snow");
    expect(weatherKind("fog")).toBe("fog");
    for (const c of ["sunny", "clear-night"]) expect(weatherKind(c)).toBe("clear");
    for (const c of ["cloudy", "partlycloudy", "windy", "exceptional", "unknown", "unavailable", undefined]) expect(weatherKind(c)).toBeNull();
  });
  it("HA's icon for each condition", () => {
    expect(weatherIcon("sunny")).toBe("mdi:weather-sunny");
    expect(weatherIcon("lightning-rainy")).toBe("mdi:weather-lightning-rainy");
    expect(weatherIcon("unknown")).toBe("mdi:weather-partly-cloudy");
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
    expect(windowEffects({ manualRain: false, auto: "snow", powerSaving: false })).toEqual({ rain: false, snow: true, fog: false, frost: false, storm: false, clear: false });
    expect(windowEffects({ manualRain: false, auto: "rain", powerSaving: false })).toEqual({ rain: true, snow: false, fog: false, frost: false, storm: false, clear: false });
    expect(windowEffects({ manualRain: false, auto: null, powerSaving: false })).toEqual({ rain: false, snow: false, fog: false, frost: false, storm: false, clear: false });
  });
  it("the manual rain switch wins over the forecast", () => {
    expect(windowEffects({ manualRain: true, auto: "fog", powerSaving: false })).toEqual({ rain: true, snow: false, fog: false, frost: false, storm: false, clear: false });
  });
  it("Modo ahorro turns the automatic weather off, not the manual rain", () => {
    expect(windowEffects({ manualRain: false, auto: "snow", powerSaving: true })).toEqual({ rain: false, snow: false, fog: false, frost: false, storm: false, clear: false });
    expect(windowEffects({ manualRain: true, auto: "snow", powerSaving: true })).toEqual({ rain: true, snow: false, fog: false, frost: false, storm: false, clear: false });
  });
  it("Christmas mode: decorative snow beats the real weather (never tied to it), still in Modo ahorro; the manual rain wins", () => {
    expect(windowEffects({ manualRain: false, auto: "rain", powerSaving: false, xmas: true })).toEqual({ rain: false, snow: true, fog: false, frost: true, storm: false, clear: false });
    expect(windowEffects({ manualRain: false, auto: null, powerSaving: true, xmas: true })).toEqual({ rain: false, snow: true, fog: false, frost: true, storm: false, clear: false });
    expect(windowEffects({ manualRain: true, auto: null, powerSaving: false, xmas: true })).toEqual({ rain: true, snow: false, fog: false, frost: true, storm: false, clear: false });
    expect(windowEffects({ manualRain: false, auto: "snow", powerSaving: false, xmas: false })).toEqual({ rain: false, snow: true, fog: false, frost: false, storm: false, clear: false });
  });
  it("a thunderstorm: rain on the glass and its lightning (over the manual rain too); a clear sky only without it", () => {
    expect(windowEffects({ manualRain: false, auto: "storm", powerSaving: false })).toEqual({ rain: true, storm: true, snow: false, fog: false, clear: false, frost: false });
    expect(windowEffects({ manualRain: true, auto: "storm", powerSaving: false }).storm).toBe(true);
    expect(windowEffects({ manualRain: false, auto: "storm", powerSaving: true }).storm).toBe(false);
    expect(windowEffects({ manualRain: false, auto: "clear", powerSaving: false }).clear).toBe(true);
    expect(windowEffects({ manualRain: true, auto: "clear", powerSaving: false }).clear).toBe(false);
    expect(windowEffects({ manualRain: false, auto: "clear", powerSaving: false, xmas: true }).clear).toBe(false);
  });
});

describe("lightning", () => {
  const seq = (seed = 1) => {
    let x = seed;
    return () => ((x = (x * 16807) % 2147483647) - 1) / 2147483646;
  };
  it("strikes every 3.5 to 10 s, a bright first pulse with its bolt, dark in between", () => {
    const c = new LightningClock(seq(5));
    const strikes: number[] = [];
    for (let t = 0; t < 120; t += 0.01) {
      const f = c.at(t);
      expect(f).toBeGreaterThanOrEqual(0);
      expect(f).toBeLessThanOrEqual(1);
      if (c.bolt.at > (strikes.at(-1) ?? -Infinity)) {
        strikes.push(c.bolt.at);
        expect(f).toBeGreaterThan(0.85);
        expect(c.boltAt(t)).toBeGreaterThan(0.9);
      }
    }
    expect(strikes.length).toBeGreaterThanOrEqual(10);
    expect(strikes.length).toBeLessThanOrEqual(35);
    for (let i = 1; i < strikes.length; i++) expect(strikes[i] - strikes[i - 1]).toBeGreaterThanOrEqual(3.4);
    // between strikes: no light
    expect(c.at(strikes.at(-1)! + 2)).toBe(0);
    // never more than two flashes in a second
    const c2 = new LightningClock(seq(9));
    let rises = 0;
    let prev = 0;
    for (let t = 0; t < 300; t += 0.005) {
      const f = c2.at(t);
      if (f > prev + 0.3) rises++;
      prev = f;
    }
    expect(rises).toBeLessThanOrEqual(2 * Math.ceil(300 / 3.5));
    expect(c.boltAt(strikes.at(-1)! + 2)).toBe(0);
  });
});

describe("the sun in a window's clear sky", () => {
  const north: [number, number, number] = [0, 1, 0]; // a north window looks north (its inward is south)
  it("in front of the window: centred, higher when the sun is higher; behind the wall or set: none", () => {
    const n = sunOnPane(sunDirection(30, 0), north);
    expect(n[0]).toBeCloseTo(0.5);
    expect(n[2]).toBe(1);
    expect(sunOnPane(sunDirection(60, 0), north)[1]).toBeGreaterThan(n[1]);
    expect(sunOnPane(sunDirection(30, 180), north)[2]).toBe(0);
    expect(sunOnPane(sunDirection(-5, 0), north)[2]).toBe(0);
    expect(sunOnPane(null, north)[2]).toBe(0);
  });
  it("seen from inside: a sun to the north-east shows on the right of a north window, to the left of an east one", () => {
    const ne = sunDirection(30, 45);
    expect(sunOnPane(ne, north)[0]).toBeGreaterThan(0.6);
    expect(sunOnPane(ne, [-1, 0, 0])[0]).toBeLessThan(0.4);
  });
});
