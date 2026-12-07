import { isCurrentTab, type Tab } from "./tab-match";

/**
 * The icons a portal sidebar may use, by name. Names, not components: the
 * links are built in a server layout and drawn by a client component, and a
 * component can't cross that line. `portal-shell.tsx` maps each to Phosphor.
 */
export const PORTAL_ICONS = [
  "overview",
  "departments",
  "models",
  "people",
  "settings",
  "feedback",
  "logs",
  "budget",
  "changes",
  "teachers",
  "admins",
] as const;
export type PortalIcon = (typeof PORTAL_ICONS)[number];

export type PortalLink = Tab & { icon: PortalIcon };

/** A labelled group of sidebar links, like OpenRouter's dashboard. */
export type PortalGroup = { label: string; links: PortalLink[] };

/**
 * The one link that is current for `path`, or null. When more than one
 * matches (a link under another), the most specific (longest) href wins, so
 * the sidebar never marks two links at once.
 */
export function currentPortalLink(groups: readonly PortalGroup[], path: string): string | null {
  let best: string | null = null;
  for (const link of groups.flatMap((g) => g.links)) {
    if (isCurrentTab(link, path) && (best === null || link.href.length > best.length)) best = link.href;
  }
  return best;
}
