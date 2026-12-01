/**
 * How wide the Gradebook's side panel opens (Nathan, 2026-11-28: wider, and
 * draggable). The teacher's width is kept in a cookie so the server renders
 * the panel at that width, with no jump after it loads.
 */

export const PANEL_WIDTH_COOKIE = "dalaa_grade_panel_width";
export const PANEL_DEFAULT = 900;
export const PANEL_MIN = 480;
/** Never so wide the grid behind it disappears; the screen caps it further (CSS min with 100vw). */
export const PANEL_MAX = 1400;

/** A width from the cookie or a drag, kept in bounds; anything unreadable is the default. */
export function panelWidth(value: string | number | undefined | null): number {
  const n = typeof value === "number" ? value : Number(value);
  if (value === undefined || value === null || value === "" || !Number.isFinite(n)) return PANEL_DEFAULT;
  return Math.round(Math.min(PANEL_MAX, Math.max(PANEL_MIN, n)));
}
