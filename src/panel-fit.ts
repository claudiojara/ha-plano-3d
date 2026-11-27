/**
 * Panel views (`type: panel`): Home Assistant tells the card `layout = "panel"` and, while the dashboard
 * is being edited, `preview = true` (the card then sits in hui-card-options, with the «Editar» bar below it).
 *
 * - No `height` in the config → the stage fills the view down to the bottom of the window.
 * - While editing, the stage never grows past the room left above the «Editar» bar, so the bar stays
 *   on screen even with an explicit `height` such as `calc(100vh - 56px)`.
 */

/** Fallback for the «Editar» bar until it can be measured (its usual height plus margin). */
export const EDIT_BAR_FALLBACK = 64;
/** Same floor as `.stage { min-height }`. */
export const MIN_STAGE = 260;
/** A measurement above this is not the bar (it would shrink the stage for nothing). */
export const MAX_EDIT_BAR = 120;

export interface PanelFitInput {
  layout?: string;
  preview: boolean;
  /** `height` was written in the config */
  heightSet: boolean;
  /** window.innerHeight */
  viewport: number;
  /** top of the stage, in page coordinates (rect.top + scrollY) */
  stageTop: number;
  /** room taken below the card by the «Editar» bar; undefined if it can't be measured */
  editBar?: number;
  /**
   * While editing: bottom of the box HA keeps for the card above the bar (page coordinates). HA places the
   * bar itself, so filling this box leaves no gap even where the view is taller than the screen (iPhone).
   */
  slotBottom?: number;
}

/** What to put on the stage: a fixed height (fill), a cap on the configured height (max), or nothing. */
export interface PanelFit {
  height?: number;
  max?: number;
}

export function panelFit(i: PanelFitInput): PanelFit {
  if (i.layout !== "panel") return {};
  const bar = i.preview ? Math.min(MAX_EDIT_BAR, Math.max(0, i.editBar ?? EDIT_BAR_FALLBACK)) : 0;
  const bottom = i.preview && i.slotBottom !== undefined ? i.slotBottom : i.viewport - bar;
  const room = Math.max(MIN_STAGE, Math.floor(bottom - i.stageTop));
  if (!i.heightSet) return { height: room };
  return i.preview ? { max: room } : {};
}

/** Inline style for the stage: the configured height, unless the panel fit says otherwise. */
export function stageStyle(configured: string, fit: PanelFit): string {
  if (fit.height !== undefined) return `height:${fit.height}px`;
  if (fit.max !== undefined) return `height:${configured};max-height:${fit.max}px`;
  return `height:${configured}`;
}
