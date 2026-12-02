import { describe, expect, it } from "vitest";
import { isCurrentTab } from "@/components/tab-match";
import { SETUP_TABS, setupPath } from "./setup-paths";

const ID = "1ce67d02-04b4-4f48-bf11-493e5feaa28f";

describe("Setup's sub-tabs", () => {
  it("has an address for each, and the first-launch step only on DALAA preferences", () => {
    expect(SETUP_TABS.map((t) => setupPath(ID, t.slug))).toEqual([
      `/courses/${ID}/setup`,
      `/courses/${ID}/setup/class-list`,
      `/courses/${ID}/setup/ai`,
      `/courses/${ID}/setup/defaults`,
      `/courses/${ID}/setup/preferences`,
    ]);
    expect(setupPath(ID, "preferences", { welcome: true })).toBe(`/courses/${ID}/setup/preferences?welcome=1`);
    expect(setupPath(ID, "ai", { welcome: true })).toBe(`/courses/${ID}/setup/ai`);
  });

  it("marks only the sub-tab you're on (Getting started isn't lit under the others)", () => {
    const tabs = SETUP_TABS.map((t) => ({ href: setupPath(ID, t.slug), label: t.label, exact: t.slug === "" }));
    const lit = (path: string) => tabs.filter((t) => isCurrentTab(t, path)).map((t) => t.label);
    expect(lit(`/courses/${ID}/setup`)).toEqual(["Getting started"]);
    expect(lit(`/courses/${ID}/setup/preferences`)).toEqual(["DALAA preferences"]);
    expect(lit(`/courses/${ID}/setup/class-list`)).toEqual(["Class list"]);
  });
});
