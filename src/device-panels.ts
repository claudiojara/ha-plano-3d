/**
 * The panels of the stage 3 devices (a blind or curtain, a door or window, a climate unit, a switch or fan),
 * rendered in the card's shadow root with its panel styles. They only build calls; the card sends them (to
 * Home Assistant, or to its simulator).
 */
import { html, nothing, type TemplateResult } from "lit";
import { live } from "lit/directives/live.js";
import {
  CLIMATE_COLORS,
  climateControls,
  climateLook,
  climatePowerCall,
  coverCall,
  coverControls,
  coverPosition,
  coverPositionCall,
  domainOf,
  fanControls,
  fanModeCall,
  fanSpeedCall,
  hvacModeCall,
  oscillateCall,
  stepTarget,
  switchCall,
  temperatureCall,
  unavailable,
  type DeviceCall,
  type DeviceConfig,
} from "./devices";
import type { Key, Lang, T } from "./i18n";
import { renderPanelHeader } from "./panel-header";
import type { HassEntity } from "./types";

export interface DevicePanelContext {
  t: T;
  lang: Lang;
  /** "45 %" in HA's language */
  pct: (n: number) => string;
  /** a temperature in HA's number format and unit ("21,5 °C") */
  temp: (n: number) => string;
  /** a time of day in HA's format and zone ("14:05"), "" when unknown */
  time: (iso: string | undefined) => string;
  name: string;
  st: HassEntity | undefined;
  send: (c: DeviceCall) => void;
  /** one debounced sender per entity and control (sliders) */
  sendDebounced: (key: string, c: DeviceCall, flush: boolean) => void;
  /** a value just chosen (a slider, ±): shown until HA reports it (or for 2.5 s) */
  pending: (key: string) => number | undefined;
  setPending: (key: string, v: number) => void;
  close: () => void;
  onKey: (e: KeyboardEvent) => void;
  /** opens HA's more-info dialog (omitted for a virtual cover: it is not in Home Assistant) */
  moreInfo?: () => void;
  /** «Apagar en…» for a switch or fan (the card's, nothing without `timer_script`) */
  timer?: unknown;
  /** a door's or window's last 24 h (the card's history block) */
  history?: unknown;
  /** a blind's or curtain's sun through its window today («Si la abres, entra sol hasta las 11:20») */
  sunLine?: string;
  /** a blind's or curtain's window has its own panel («Sol hoy»): opens it */
  windowLink?: () => void;
  /** its draw now («45 W», `power:`), after the state in the header */
  power?: string;
  /** a warning under the header («Abierta y está lloviendo») */
  alert?: string;
}

// mdi:white-balance-sunny
const SUN_ICON = "M3.55 19.09l1.41 1.41 1.8-1.79-1.42-1.42M12 6c-3.31 0-6 2.69-6 6s2.69 6 6 6 6-2.69 6-6c0-3.32-2.69-6-6-6m8 7h3v-2h-3m-2.76 7.71 1.8 1.79 1.41-1.41-1.79-1.8M20.45 5l-1.41-1.4-1.8 1.79 1.42 1.42M13 1h-2v3h2M6.76 5.39 4.96 3.6 3.55 5l1.79 1.81zM1 13h3v-2H1m12 9h-2v3h2";
const rgbCss = (c: readonly number[]) => `rgb(${c[0]}, ${c[1]}, ${c[2]})`;
function shell(d: DeviceConfig, x: DevicePanelContext, color: string, state: string, body: unknown, headerExtra: unknown = nothing, cls = ""): TemplateResult {
  return html`<section class="panel device ${cls}" role="dialog" aria-modal="false" aria-labelledby="panel-title" tabindex="-1" @keydown=${x.onKey}>
    ${renderPanelHeader({ t: x.t, lang: x.lang, icon: deviceIcon(d, x.st), color, name: x.name, state: x.power ? `${state} · ${x.power}` : state, since: unavailable(x.st) ? undefined : x.st?.last_changed, moreInfo: x.moreInfo, extra: headerExtra, close: x.close })}
    ${x.alert ? html`<p class="ralert" role="status">${x.alert}</p>` : nothing}
    ${body}
  </section>`;
}

/**
 * The short state of a device for its marker, its menu tile and its panel header. With `temp` (tile and marker),
 * a climate unit also says its current temperature («Frío · enfriando · 25,5 °C»).
 */
export function deviceState(d: DeviceConfig, st: HassEntity | undefined, t: T, pct: (n: number) => string, temp?: (n: number) => string): string {
  if (unavailable(st)) return t("device.offline");
  const s = st!.state;
  if (d.kind === "cover" || (d.kind === "opening" && domainOf(d.entity) === "cover")) {
    if (s === "opening") return t("cover.opening");
    if (s === "closing") return t("cover.closing");
    const p = coverPosition(st);
    if (p === null || p <= 0) return t(s === "open" && p === null ? "cover.open" : "cover.closed");
    return p >= 100 ? t("cover.open") : t("cover.open_pct", { pct: pct(Math.round(p)) });
  }
  if (d.kind === "opening") return s === "on" ? t("opening.open") : t("opening.closed");
  if (d.kind === "climate") {
    const mode = `climate.mode.${s}` as Key;
    const label = t(mode) === mode ? s : t(mode);
    const action = st!.attributes.hvac_action;
    const actKey = `climate.action.${action}` as Key;
    const text = s !== "off" && typeof action === "string" && t(actKey) !== actKey ? t("climate.state", { mode: label, action: t(actKey) }) : label;
    const now = st!.attributes.current_temperature;
    return temp && typeof now === "number" && Number.isFinite(now) ? `${text} · ${temp(now)}` : text;
  }
  return s === "on" ? t("switch.on") : t("switch.off");
}

/** Icon (mdi) per device and state, for the menu tiles. */
export function deviceIcon(d: DeviceConfig, st: HassEntity | undefined): string {
  const on = !unavailable(st);
  switch (d.kind) {
    case "cover":
      return d.style === "curtain" ? ((coverPosition(st) ?? 0) > 0 ? "mdi:curtains" : "mdi:curtains-closed") : (coverPosition(st) ?? 0) > 0 ? "mdi:roller-shade" : "mdi:roller-shade-closed";
    case "opening": {
      const open = domainOf(d.entity) === "binary_sensor" ? st?.state === "on" : (coverPosition(st) ?? 0) > 0;
      return d.opening?.type === "window" ? (open ? "mdi:window-open-variant" : "mdi:window-closed-variant") : open ? "mdi:door-open" : "mdi:door-closed";
    }
    case "climate":
      return st?.state === "heat" ? "mdi:fire" : st?.state === "cool" ? "mdi:snowflake" : on && st?.state !== "off" ? "mdi:thermostat" : "mdi:hvac-off";
    default:
      if (d.look === "xmas_lights" || d.look === "xmas_window") return st?.state === "on" ? "mdi:string-lights" : "mdi:string-lights-off";
      if (d.look === "xmas_tree") return st?.state === "on" ? "mdi:pine-tree" : "mdi:pine-tree-variant-outline";
      return domainOf(d.entity) === "fan" ? (st?.state === "on" ? "mdi:fan" : "mdi:fan-off") : domainOf(d.entity) === "input_boolean" ? "mdi:toggle-switch-variant" : st?.state === "on" ? "mdi:power-plug" : "mdi:power-plug-off";
  }
}

/** Whether the device reads as "on" (lit tile, lit marker): a blind or door open, a climate unit or switch on. */
export function deviceOn(d: DeviceConfig, st: HassEntity | undefined): boolean {
  if (unavailable(st)) return false;
  if (d.kind === "cover") return (coverPosition(st) ?? 0) > 0;
  if (d.kind === "opening") return domainOf(d.entity) === "binary_sensor" ? st!.state === "on" : (coverPosition(st) ?? 0) > 0;
  if (d.kind === "climate") return st!.state !== "off";
  return st!.state === "on";
}

export function renderDevicePanel(d: DeviceConfig, x: DevicePanelContext): TemplateResult {
  if (d.kind === "cover" || (d.kind === "opening" && domainOf(d.entity) === "cover")) return coverPanel(d, x);
  if (d.kind === "opening") return openingPanel(d, x);
  if (d.kind === "climate") return climatePanel(d, x);
  return switchPanel(d, x);
}

function coverPanel(d: DeviceConfig, x: DevicePanelContext): TemplateResult {
  const { st, t } = x;
  const c = coverControls(st);
  const off = unavailable(st);
  const pos = x.pending(`${d.entity}:pos`) ?? coverPosition(st) ?? 0;
  const btn = (label: string, cmd: "open" | "close" | "stop", icon: string) =>
    html`<button class="chip dchip" ?disabled=${off} @click=${() => x.send(coverCall(d.entity, cmd))}><svg viewBox="0 0 24 24" aria-hidden="true"><path d=${icon} /></svg>${label}</button>`;
  const body = html`<div class="mrow" role="group" aria-label=${t("cover.move", { name: x.name })}>
      ${c.open ? btn(t("cover.do_open"), "open", "M7.4 15.4 12 10.8l4.6 4.6L18 14l-6-6-6 6z") : nothing}
      ${c.stop ? btn(t("cover.do_stop"), "stop", "M7 7h10v10H7z") : nothing}
      ${c.close ? btn(t("cover.do_close"), "close", "M7.4 8.6 12 13.2l4.6-4.6L18 10l-6 6-6-6z") : nothing}
    </div>
    ${c.position
      ? html`<label class="row">
          <span>${t("cover.position")} <output>${x.pct(Math.round(pos))}</output></span>
          <input
            type="range"
            min="0"
            max="100"
            step="1"
            .value=${live(String(Math.round(pos)))}
            ?disabled=${off}
            aria-label=${t("cover.position_of", { name: x.name })}
            @input=${(e: Event) => {
              const v = Number((e.target as HTMLInputElement).value);
              x.setPending(`${d.entity}:pos`, v);
              x.sendDebounced(`${d.entity}:pos`, coverPositionCall(d.entity, v), false);
            }}
            @change=${(e: Event) => x.sendDebounced(`${d.entity}:pos`, coverPositionCall(d.entity, Number((e.target as HTMLInputElement).value)), true)}
          />
        </label>`
      : nothing}
    ${x.sunLine ? html`<p class="sunline"><svg viewBox="0 0 24 24" aria-hidden="true"><path d=${SUN_ICON} /></svg>${x.sunLine}</p>` : nothing}
    ${x.windowLink ? html`<div class="mrow"><button class="chip dchip" @click=${x.windowLink}><svg viewBox="0 0 24 24" aria-hidden="true"><path d=${SUN_ICON} /></svg>${t("window.sun_link")}</button></div>` : nothing}
    ${d.virtual ? html`<p class="fxhint">${t("cover.virtual_hint")}</p>` : nothing}`;
  return shell(d, x, "#d9c7a5", deviceState(d, st, t, x.pct), body);
}

function openingPanel(d: DeviceConfig, x: DevicePanelContext): TemplateResult {
  const { st, t } = x;
  const open = st?.state === "on";
  const time = unavailable(st) ? "" : x.time(st?.last_changed);
  const state = unavailable(st) ? t("device.offline") : time ? t(open ? "opening.open_since" : "opening.closed_since", { time }) : t(open ? "opening.open" : "opening.closed");
  return shell(d, x, open ? "#ffcf6b" : "#6d7686", state, html`${x.history ?? nothing}<p class="fxhint">${t("opening.sensor_hint")}</p>`);
}

function climatePanel(d: DeviceConfig, x: DevicePanelContext): TemplateResult {
  const { st, t } = x;
  const c = climateControls(st);
  const off = unavailable(st);
  const look = climateLook(st);
  const name = x.name;
  const target = x.pending(`${d.entity}:temp`) ?? c.target;
  const canOff = c.modes.includes("off");
  const isOn = !off && st!.state !== "off";
  const toggle = canOff
    ? html`<button
        class="switch ${isOn ? "is-on" : ""}"
        role="switch"
        aria-checked=${isOn ? "true" : "false"}
        aria-label=${t("switch.toggle", { name })}
        ?disabled=${off}
        @click=${() => x.send(climatePowerCall(d.entity, st, !isOn))}
      >
        <span></span>
      </button>`
    : nothing;
  const setTarget = (v: number) => {
    x.setPending(`${d.entity}:temp`, v);
    x.sendDebounced(`${d.entity}:temp`, temperatureCall(d.entity, v), false);
  };
  const modeLabel = (m: string) => {
    const k = `climate.mode.${m}` as Key;
    return t(k) === k ? m : t(k);
  };
  const body = html`${c.current !== null ? html`<p class="dnow">${t("climate.now", { temp: x.temp(c.current) })}</p>` : nothing}
    ${target !== null && isOn
      ? html`<div class="row dtarget">
          <span>${t("climate.target")}</span>
          <div class="stepper" role="group" aria-label=${t("climate.target_of", { name })}>
            <button class="chip step" aria-label=${t("climate.lower")} ?disabled=${off || target <= c.min} @click=${() => setTarget(stepTarget(target, -1, c))}>−</button>
            <output aria-live="polite">${x.temp(target)}</output>
            <button class="chip step" aria-label=${t("climate.raise")} ?disabled=${off || target >= c.max} @click=${() => setTarget(stepTarget(target, 1, c))}>+</button>
          </div>
        </div>`
      : c.range && isOn
        ? html`<p class="dnow small">${t("climate.range", { low: x.temp(c.range[0]), high: x.temp(c.range[1]) })}</p>
            <p class="fxhint">${t("climate.range_hint")}</p>`
        : nothing}
    ${c.modes.length
      ? html`<div class="row">
          <span id="modes-label">${t("climate.modes")}</span>
          <div class="dmodes" role="group" aria-labelledby="modes-label">
            ${c.modes.map(
              (m) => html`<button class="chip ${st?.state === m ? "on" : ""}" aria-pressed=${st?.state === m ? "true" : "false"} ?disabled=${off} @click=${() => x.send(hvacModeCall(d.entity, m))}>${modeLabel(m)}</button>`,
            )}
          </div>
        </div>`
      : nothing}
    ${c.fanModes.length
      ? html`<label class="row">
          <span>${t("climate.fan")}</span>
          <select ?disabled=${off} aria-label=${t("climate.fan_of", { name })} @change=${(e: Event) => x.send(fanModeCall(d.entity, (e.target as HTMLSelectElement).value))}>
            ${c.fanModes.map((m) => html`<option .value=${m} ?selected=${m === st?.attributes.fan_mode}>${m}</option>`)}
          </select>
        </label>`
      : nothing}`;
  return shell(d, x, rgbCss(CLIMATE_COLORS[look.look]), deviceState(d, st, t, x.pct), body, toggle);
}

function switchPanel(d: DeviceConfig, x: DevicePanelContext): TemplateResult {
  const { st, t } = x;
  const off = unavailable(st);
  const isOn = !off && st!.state === "on";
  const fan = domainOf(d.entity) === "fan";
  const f = fanControls(st);
  const speed = x.pending(`${d.entity}:speed`) ?? (typeof st?.attributes.percentage === "number" ? st.attributes.percentage : 0);
  const toggle = html`<button
    class="switch ${isOn ? "is-on" : ""}"
    role="switch"
    aria-checked=${isOn ? "true" : "false"}
    aria-label=${t("switch.toggle", { name: x.name })}
    ?disabled=${off}
    @click=${() => x.send(switchCall(d.entity, !isOn))}
  >
    <span></span>
  </button>`;
  const body = fan
    ? html`${f.speed
          ? html`<label class="row">
              <span>${t("fan.speed")} <output>${x.pct(Math.round(speed))}</output></span>
              <input
                type="range"
                min="0"
                max="100"
                step=${typeof st?.attributes.percentage_step === "number" ? st.attributes.percentage_step : 1}
                .value=${live(String(Math.round(speed)))}
                ?disabled=${off}
                aria-label=${t("fan.speed_of", { name: x.name })}
                @input=${(e: Event) => {
                  const v = Number((e.target as HTMLInputElement).value);
                  x.setPending(`${d.entity}:speed`, v);
                  x.sendDebounced(`${d.entity}:speed`, fanSpeedCall(d.entity, v), false);
                }}
                @change=${(e: Event) => x.sendDebounced(`${d.entity}:speed`, fanSpeedCall(d.entity, Number((e.target as HTMLInputElement).value)), true)}
              />
            </label>`
          : nothing}
        ${f.oscillate
          ? html`<div class="mrow">
              <button class="chip ${st?.attributes.oscillating ? "on" : ""}" aria-pressed=${st?.attributes.oscillating ? "true" : "false"} ?disabled=${off} @click=${() => x.send(oscillateCall(d.entity, !st?.attributes.oscillating))}>
                ${t("fan.oscillate")}
              </button>
            </div>`
          : nothing}
        ${x.timer ?? nothing}
        <p class="fxhint">${t("fan.spin_hint")}</p>`
    : (x.timer ?? nothing);
  return shell(d, x, isOn ? "#7dffb0" : "#8a8f99", deviceState(d, st, t, x.pct), body, toggle);
}
