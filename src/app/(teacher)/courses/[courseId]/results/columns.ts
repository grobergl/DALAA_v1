/**
 * Which Gradebook columns show (feedback e76cb618): one picked assignment
 * (`?assignment=`, from clicking its title) shows only its column, whatever
 * the search says; otherwise the assignment search narrows by title.
 */
export function shownColumns<C extends { id: string; title: string }>(columns: C[], picked: string | null, search: string): C[] {
  const one = picked ? columns.find((c) => c.id === picked) : undefined;
  if (one) return [one];
  const q = search.trim().toLowerCase();
  return columns.filter((c) => !q || c.title.toLowerCase().includes(q));
}

/** What the toolbar's "not in Canvas" and "disputed" buttons narrow the grid to. */
export type Show = "all" | "unsent" | "disputed";

type MarkedCell = { canvas: string; disputed: boolean };

/** Whether a grade is one the Show button asks for. */
export function cellMatches(cell: MarkedCell | undefined, show: Show): boolean {
  if (!cell) return false;
  if (show === "all") return true;
  return show === "disputed" ? cell.disputed : cell.canvas === "not_sent" || cell.canvas === "changed";
}

/**
 * The rows and columns a Show button leaves: only students and assignments
 * with a matching grade, so the disputed grade is on screen instead of in a
 * column off to the right (Nathan, 2026-11-28).
 */
export function narrowGrid<C extends { id: string }, R extends { cells: Record<string, MarkedCell> }>(
  cols: C[],
  rows: R[],
  show: Show,
): { cols: C[]; rows: R[] } {
  if (show === "all") return { cols, rows };
  return {
    cols: cols.filter((c) => rows.some((r) => cellMatches(r.cells[c.id], show))),
    rows: rows.filter((r) => cols.some((c) => cellMatches(r.cells[c.id], show))),
  };
}
