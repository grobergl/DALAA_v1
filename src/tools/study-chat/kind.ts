/**
 * The kind of Study Chat an activity is, for lists outside the tool (the
 * Activities tab, feedback 93c4ef12 / 04dcbd11): the wizard's group icon and
 * name, from the mode its settings store. Just the group ("Apply", never
 * "Apply · Apply"; Nathan 2026-12-01, feedback b5183e5f): the style shows on
 * the activity itself. NULL for a draft that has no kind yet (or settings
 * that don't name a known one).
 */

import type { ActivityKind, KindGuide } from "../kind";
import { MODE_SLUGS, MODES, type ModeSlug } from "./modes";
import { newChatOfKindPath } from "./wizard/query";
import { groupOf, pickerGroups } from "./wizard/types";

export function studyChatKind(settings: Record<string, unknown>): ActivityKind | null {
  const mode = settings.mode;
  if (typeof mode !== "string" || !(MODE_SLUGS as readonly string[]).includes(mode)) return null;
  const group = groupOf(mode as ModeSlug);
  return { label: group.label, icon: group.icon };
}

/**
 * Every kind a new Study Chat can be, with its styles, for the Help tab's
 * "Kinds of activities": the wizard's own groups and the modes' own wording
 * (never a second copy), each style with an example and a link that starts
 * a chat of it in `courseId` (D-055). Retired modes (Defend, D-048) aren't listed.
 */
export function studyChatKinds(courseId: string): KindGuide[] {
  return pickerGroups().map((g) => ({
    label: g.label,
    icon: g.icon,
    ai: g.ai,
    styles: g.modes
      .filter((m) => !MODES[m].retired)
      .map((m) => ({ label: MODES[m].label, description: MODES[m].description, example: MODES[m].example, create: newChatOfKindPath(courseId, m) })),
  }));
}
