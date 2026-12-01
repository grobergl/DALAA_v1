import { describe, expect, it } from "vitest";
import { narrowGrid, shownColumns } from "./columns";

const cols = [
  { id: "a", title: "First Offer" },
  { id: "b", title: "First Offer, again" },
  { id: "c", title: "Debate" },
];

describe("shownColumns", () => {
  it("shows only the picked assignment, even when another title contains its name", () => {
    expect(shownColumns(cols, "a", "").map((c) => c.id)).toEqual(["a"]);
    expect(shownColumns(cols, "a", "debate").map((c) => c.id)).toEqual(["a"]);
  });

  it("searches titles when nothing is picked, or the pick isn't a column", () => {
    expect(shownColumns(cols, null, " first ").map((c) => c.id)).toEqual(["a", "b"]);
    expect(shownColumns(cols, "gone", "").map((c) => c.id)).toEqual(["a", "b", "c"]);
    expect(shownColumns(cols, null, "zzz")).toEqual([]);
  });
});

describe("narrowGrid", () => {
  const cell = (canvas: string, disputed = false) => ({ canvas, disputed });
  const grid: { id: string; cells: Record<string, { canvas: string; disputed: boolean }> }[] = [
    { id: "ann", cells: { a: cell("in_canvas"), c: cell("in_canvas", true) } },
    { id: "ben", cells: { a: cell("not_sent"), b: cell("changed") } },
    { id: "cy", cells: { b: cell("in_canvas") } },
  ];

  it("shows only the disputed grade's student and assignment, so it isn't off to the side", () => {
    const { cols, rows } = narrowGrid(cols3, grid, "disputed");
    expect(cols.map((c) => c.id)).toEqual(["c"]);
    expect(rows.map((r) => r.id)).toEqual(["ann"]);
  });

  it("narrows to grades not in Canvas, counting changed ones", () => {
    const { cols, rows } = narrowGrid(cols3, grid, "unsent");
    expect(cols.map((c) => c.id)).toEqual(["a", "b"]);
    expect(rows.map((r) => r.id)).toEqual(["ben"]);
  });

  it("leaves everything when nothing is picked", () => {
    expect(narrowGrid(cols3, grid, "all")).toEqual({ cols: cols3, rows: grid });
  });
});

const cols3 = [{ id: "a" }, { id: "b" }, { id: "c" }];
