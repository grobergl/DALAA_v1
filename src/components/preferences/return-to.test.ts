import { describe, expect, it } from "vitest";
import { safeReturn, withQuery } from "./return-to";

const COURSE = "/courses/1ce67d02-04b4-4f48-bf11-493e5feaa28f";

describe("safeReturn", () => {
  it("allows Settings and a course's Setup pages, without their query", () => {
    expect(safeReturn("/settings")).toBe("/settings");
    expect(safeReturn(`${COURSE}/setup/preferences?saved=key`)).toBe(`${COURSE}/setup/preferences`);
    expect(safeReturn(`${COURSE}/setup`)).toBe(`${COURSE}/setup`);
    expect(safeReturn(COURSE)).toBe(COURSE);
  });

  it("sends anything else to Settings", () => {
    for (const bad of ["https://evil.example/x", "//evil.example", "/courses/not-an-id/setup", `${COURSE}/results`, "/admin", null, 42, ""]) {
      expect(safeReturn(bad)).toBe("/settings");
    }
  });

  it("adds a query only when there is one", () => {
    expect(withQuery("/settings", "saved=key")).toBe("/settings?saved=key");
    expect(withQuery("/settings", "")).toBe("/settings");
  });
});
