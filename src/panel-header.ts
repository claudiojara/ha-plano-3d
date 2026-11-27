/**
 * One header for every panel (a light, the TV, a blind, a door, a climate unit, a switch, a reading, the printer):
 * an icon in the thing's colour, its name, its state with «hace 5 min» (from the entity's `last_changed`), an
 * optional switch, a button that opens Home Assistant's own dialog (`hass-more-info`) and the close button.
 * The relative time is recomputed whenever the panel renders (the card re-renders an open panel once a minute).
 */
import { html, nothing, type TemplateResult } from "lit";
import type { Lang, T } from "./i18n";

export interface PanelHeader {
  t: T;
  lang: Lang;
  /** mdi icon name ("mdi:lightbulb") */
  icon: string;
  /** CSS colour of the icon chip (the lamp's colour, amber for an open door…) */
  color: string;
  name: string;
  state: string;
  /** ISO time the state last changed (no «hace…» when empty or unknown) */
  since?: string;
  /** opens HA's more-info dialog; omitted: no button (a virtual cover, the 3D-only screen, the printer) */
  moreInfo?: () => void;
  /** a switch or anything else between the title and the buttons */
  extra?: unknown;
  close: () => void;
  /** epoch ms (tests); default Date.now() */
  now?: number;
}

const CLOSE = html`<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>`;
// mdi:open-in-new, drawn inline (no ha-icon needed for the card's own buttons)
const OPEN = html`<svg viewBox="0 0 24 24" aria-hidden="true" class="fill"><path d="M14 3v2h3.59l-9.83 9.83 1.41 1.41L19 6.41V10h2V3m-2 16H5V5h7V3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7h-2z" /></svg>`;

/**
 * How long ago (short, in the language's own words): «ahora» / «now» under a minute, then minutes, hours and
 * days («hace 5 min», «5 min ago»). "" for a missing or unreadable time; a time in the future reads as now.
 */
export function agoText(iso: string | undefined, lang: Lang, now = Date.now()): string {
  if (!iso) return "";
  const at = Date.parse(iso);
  if (!Number.isFinite(at)) return "";
  const s = Math.max(0, (now - at) / 1000);
  const [v, unit]: [number, Intl.RelativeTimeFormatUnit] = s < 60 ? [0, "second"] : s < 3600 ? [Math.floor(s / 60), "minute"] : s < 86400 ? [Math.floor(s / 3600), "hour"] : [Math.floor(s / 86400), "day"];
  try {
    return new Intl.RelativeTimeFormat(lang, { numeric: "auto", style: "short" }).format(-v, unit);
  } catch {
    return lang === "es" ? (v ? `hace ${v} ${unit[0]}` : "ahora") : v ? `${v} ${unit[0]} ago` : "now";
  }
}

export function renderPanelHeader(h: PanelHeader): TemplateResult {
  const ago = agoText(h.since, h.lang, h.now);
  return html`<header class="phead">
    <span class="picon" style="--c:${h.color}" aria-hidden="true"><ha-icon .icon=${h.icon}></ha-icon></span>
    <div class="ptitle">
      <h2 id="panel-title">${h.name}</h2>
      <p class="pstate"><span class="pst">${h.state}</span>${ago ? html` <span class="pago">· ${ago}</span>` : nothing}</p>
    </div>
    ${h.extra ?? nothing}
    ${h.moreInfo
      ? html`<button class="close pinfo" aria-label=${h.t("panel.more_info", { name: h.name })} title=${h.t("panel.more_info", { name: h.name })} @click=${h.moreInfo}>${OPEN}</button>`
      : nothing}
    <button class="close" aria-label=${h.t("card.close_controls")} @click=${h.close}>${CLOSE}</button>
  </header>`;
}
