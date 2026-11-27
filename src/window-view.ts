/**
 * «Sol hoy» in a window's panel (window-sun.ts computes it): the day from sunrise to sunset with the hours the sun
 * reaches in through this window, what the sky did meanwhile (from the `weather` history, up to now), a «now» tick,
 * the summary sentence and tomorrow's hours. Lit templates in the card's shadow root and panel styles.
 */
import { html, nothing, type TemplateResult } from "lit";
import type { Key, T } from "./i18n";
import { frac, type Sky, type SkySpan, type Span, type SunLine } from "./window-sun";

export interface WindowSunView {
  t: T;
  /** a time of day in HA's format and zone ("06:50") */
  time: (ms: number) => string;
  now: number;
  /** sunrise and sunset today (the timeline's ends); null when the sun does not rise or set (polar day or night) */
  rise: number | null;
  set: number | null;
  /** today's whole day (the fallback ends) */
  day: Span;
  spans: readonly Span[];
  /** the sky up to now, or null without a weather entity; "loading" while its history is read */
  skies: readonly SkySpan[] | null | "loading";
  lines: readonly SunLine[];
  tomorrow: readonly Span[] | null;
}

const SKY_KEY: Record<Sky, Key> = {
  sun: "winsun.sky_sun",
  partly: "winsun.sky_partly",
  cloudy: "winsun.sky_cloudy",
  rainy: "winsun.sky_rainy",
  unknown: "winsun.sky_unknown",
};

const pct = (n: number) => `${(n * 100).toFixed(2)}%`;

/** The summary's sentences, each with its times filled in. */
export function sunSentences(t: T, time: (ms: number) => string, lines: readonly SunLine[]): string[] {
  return lines.map((l) => t(`winsun.${l.key}` as Key, { from: l.from !== undefined ? time(l.from) : "", until: l.until !== undefined ? time(l.until) : "" }));
}

export function windowSunBlock(v: WindowSunView): TemplateResult {
  const { t } = v;
  const a = v.rise ?? v.day.from;
  const b = v.set ?? v.day.to;
  const sentences = sunSentences(t, v.time, v.lines);
  const nowAt = v.now > a && v.now < b ? (v.now - a) / (b - a) : null;
  const skies = Array.isArray(v.skies) ? (v.skies as SkySpan[]) : null;
  const seen = new Set(skies?.map((s) => s.sky).filter((s) => s !== "unknown"));
  const band = (s: Span, cls: string) => {
    const f = frac(s, a, b);
    return f ? html`<span class=${cls} style="left:${pct(f.left)};width:${pct(Math.max(0.006, f.width))}"></span>` : nothing;
  };
  return html`<section class="wsun" aria-labelledby="wsun-title">
    <h3 id="wsun-title" class="wsun-title">${t("winsun.title")}</h3>
    <div class="wtl" role="img" aria-label=${sentences.join(" ")}>
      <div class="wrow">
        <span class="wlab" aria-hidden="true">${t("winsun.row_sun")}</span>
        <div class="wbar">
          ${v.spans.map((s) => [
            band({ from: s.from, to: Math.min(s.to, v.now) }, "wsunband"),
            band({ from: Math.max(s.from, v.now), to: s.to }, "wsunband future"),
          ])}
          ${nowAt !== null ? html`<span class="wnow" style="left:${pct(nowAt)}"></span>` : nothing}
        </div>
      </div>
      ${v.skies === null
        ? nothing
        : html`<div class="wrow">
            <span class="wlab" aria-hidden="true">${t("winsun.row_sky")}</span>
            <div class="wbar sky">
              ${skies ? skies.map((s) => band(s, `wsky ${s.sky}`)) : nothing}
              ${nowAt !== null ? html`<span class="wnow" style="left:${pct(nowAt)}"></span>` : nothing}
            </div>
          </div>`}
      <div class="waxis" aria-hidden="true">
        <span>${v.rise !== null ? `↑ ${v.time(v.rise)}` : v.time(a)}</span>
        ${nowAt !== null ? html`<span class="wnowlab" style="left:${pct(nowAt)}">${t("history.now")}</span>` : nothing}
        <span>${v.set !== null ? `${v.time(v.set)} ↓` : v.time(b)}</span>
      </div>
    </div>
    ${seen.size
      ? html`<p class="wlegend" aria-hidden="true">
          ${v.spans.length ? html`<span><i class="wsunband"></i>${t("winsun.legend_sun")}</span>` : nothing}
          ${[...seen].map((s) => html`<span><i class="wsky ${s}"></i>${t(SKY_KEY[s])}</span>`)}
        </p>`
      : nothing}
    ${sentences.map((s) => html`<p class="wsum">${s}</p>`)}
    ${v.skies === "loading" ? html`<p class="hnote">${t("winsun.sky_loading")}</p>` : nothing}
    ${v.tomorrow && v.tomorrow.length
      ? html`<p class="wtomorrow">${t("winsun.tomorrow", { from: v.time(v.tomorrow[0]!.from), until: v.time(v.tomorrow[v.tomorrow.length - 1]!.to) })}</p>`
      : nothing}
  </section>`;
}
