/**
 * The history blocks of the panels (history.ts reads it): a sensor's 24 h chart, and a door's or window's «última
 * vez abierta» with its open/closed strip. Lit templates in the card's shadow root and panel styles.
 */
import { html, nothing, svg, type TemplateResult } from "lit";
import { HISTORY_HOURS, lastOpened, numericSeries, openSegments, sparkline, type HistoryState } from "./history";
import type { T } from "./i18n";

export interface HistoryViewContext {
  t: T;
  /** a value with its unit in HA's number format ("21,4 °C") */
  value: (n: number) => string;
  /** a time of day in HA's format and zone ("14:05") */
  time: (ms: number) => string;
  /** «hace 2 h» */
  ago: (ms: number) => string;
}

const W = 300;
const H = 56;

/** The «últimas 24 h» caption under a chart or strip. */
const axis = (t: T) => html`<div class="haxis" aria-hidden="true"><span>${t("history.hours_ago", { n: HISTORY_HOURS })}</span><span>${t("history.now")}</span></div>`;

/** Loading, failed or empty: one quiet line instead of the chart. */
function placeholder(t: T, state: HistoryState | undefined, empty: boolean): TemplateResult | null {
  if (!state || state.status === "loading") return html`<p class="hnote">${t("history.loading")}</p>`;
  if (state.status === "error") return html`<p class="hnote">${t("history.unavailable")}</p>`;
  return empty ? html`<p class="hnote">${t("history.empty")}</p>` : null;
}

/** One sensor's last 24 h: its name, lowest and highest, and the line. */
export function historyChart(x: HistoryViewContext, entity: string, label: string, state: HistoryState | undefined): TemplateResult {
  const ok = state?.status === "ok" ? state : undefined;
  const series = ok ? numericSeries(ok.points[entity] ?? []) : [];
  const sp = ok ? sparkline(series, ok.start, ok.end, W, H) : null;
  const note = placeholder(x.t, state, !sp);
  const range = sp ? x.t("history.range", { min: x.value(sp.min), max: x.value(sp.max) }) : "";
  return html`<figure class="hist" aria-label=${sp ? x.t("history.chart_aria", { name: label, range }) : label}>
    <figcaption><span class="hname">${label}</span>${sp ? html`<span class="hrange">${range}</span>` : nothing}</figcaption>
    ${note ??
    html`<svg class="spark" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true">
        ${svg`<path class="sarea" d=${sp!.area} /><path class="sline" d=${sp!.line} />`}
      </svg>
      ${axis(x.t)}`}
  </figure>`;
}

/** A door or window: when it was last opened in the last 24 h, and the open/closed strip. */
export function openingHistory(x: HistoryViewContext, entity: string, openNow: boolean, state: HistoryState | undefined): TemplateResult {
  const ok = state?.status === "ok" ? state : undefined;
  const pts = ok?.points[entity] ?? [];
  const note = placeholder(x.t, state, !pts.length);
  if (note) return html`<div class="hist">${note}</div>`;
  const last = lastOpened(pts);
  const segs = openSegments(pts, ok!.start, ok!.end);
  const opens = segs.filter((s) => s.open).length;
  // an open stretch that began before the 24 h (HA gives the state at their start): its start is unknown
  const before = last !== null && last <= ok!.start + 1000;
  const closedAt = (() => {
    const s = segs.find((g) => g.open && g.from === 0);
    return s ? ok!.start + s.to * (ok!.end - ok!.start) : null;
  })();
  const line = openNow
    ? last !== null && !before
      ? x.t("history.open_now_since", { time: x.time(last), ago: x.ago(last) })
      : x.t("history.open_long", { n: HISTORY_HOURS })
    : last !== null && !before
      ? x.t("history.last_opened", { ago: x.ago(last), time: x.time(last) })
      : before && closedAt !== null
        ? x.t("history.open_until", { time: x.time(closedAt), ago: x.ago(closedAt) })
        : x.t("history.not_opened", { n: HISTORY_HOURS });
  return html`<div class="hist">
    <p class="hlast">${line}</p>
    <div class="hstrip" role="img" aria-label=${x.t("history.strip_aria", { n: opens, hours: HISTORY_HOURS })}>
      ${segs.filter((s) => s.open).map((s) => html`<span class="hopen" style="left:${(s.from * 100).toFixed(2)}%;width:${Math.max(0.6, (s.to - s.from) * 100).toFixed(2)}%"></span>`)}
    </div>
    ${axis(x.t)}
  </div>`;
}
