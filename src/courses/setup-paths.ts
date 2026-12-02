/**
 * The Setup tab's sub-tabs (2026-12-02, MakeTheCase-style): one place for
 * their addresses and names, used by the sub-tab row, links and the launch.
 */

export const SETUP_TABS = [
  { slug: "", label: "Getting started" },
  { slug: "class-list", label: "Class list" },
  { slug: "ai", label: "AI and usage" },
  { slug: "defaults", label: "Activity defaults" },
  { slug: "preferences", label: "DALAA preferences" },
] as const;

export type SetupTab = (typeof SETUP_TABS)[number]["slug"];

/** A Setup sub-tab; `welcome` is the first-launch "how should DALAA pay for AI?" step on DALAA preferences. */
export function setupPath(courseId: string, tab: SetupTab = "", options: { welcome?: boolean } = {}): string {
  const base = `/courses/${courseId}/setup${tab ? `/${tab}` : ""}`;
  return options.welcome && tab === "preferences" ? `${base}?welcome=1` : base;
}
