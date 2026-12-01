import { describe, expect, it } from "vitest";
import { PANEL_DEFAULT, PANEL_MAX, PANEL_MIN, panelWidth } from "./panel-width";

describe("panelWidth", () => {
  it("opens at the default when nothing is saved or the cookie is junk", () => {
    expect(panelWidth(undefined)).toBe(PANEL_DEFAULT);
    expect(panelWidth("")).toBe(PANEL_DEFAULT);
    expect(panelWidth("wide")).toBe(PANEL_DEFAULT);
  });

  it("keeps a dragged width between the narrowest and widest", () => {
    expect(panelWidth("1000")).toBe(1000);
    expect(panelWidth(100)).toBe(PANEL_MIN);
    expect(panelWidth(99999)).toBe(PANEL_MAX);
    expect(panelWidth(700.6)).toBe(701);
  });
});
