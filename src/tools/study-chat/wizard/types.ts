/**
 * The kinds of Study Chat a teacher picks from on step 2, grouped by what the
 * student does (Nathan, 2026-11-13: a clear, MECE set). Each group holds one
 * or more modes (modes.ts): a mode keeps its own tested prompts, and the
 * settings store the mode, so grouping changes only what the teacher sees.
 * A kind with one style goes by its style's name (D-055), so a chat has one
 * name everywhere (types.test.ts).
 */

import type { Icon } from "@phosphor-icons/react";
import {
  ChalkboardTeacher,
  ChatsCircle,
  LinkSimple,
  Lightbulb,
  Question,
  Scales,
  ShieldCheck,
} from "@phosphor-icons/react/dist/ssr";
import { MODES, OFFERED_MODES, type ModeSlug } from "../modes";

export type TypeGroup = {
  key: string;
  label: string;
  /** Who the AI is and what it does, in one line, so the kind is easy to picture. */
  ai: string;
  /** The modes in this group, the usual one first. Two or more show a "Style" choice. */
  modes: readonly ModeSlug[];
  /** A picture for the kind, so the kinds are easy to tell apart at a glance: on step 2 and on the Activities list. */
  icon: Icon;
};

export const TYPE_GROUPS: readonly TypeGroup[] = [
  {
    key: "explain",
    label: "Teach it back",
    ai: "The AI plays a curious beginner who keeps asking \"why?\" and \"what does that mean?\"",
    modes: ["explain"],
    icon: ChalkboardTeacher,
  },
  {
    key: "apply",
    label: "Apply",
    ai: "The AI presents the situation (or plays someone in the case) and asks what they'd do.",
    modes: ["apply", "case-chat"],
    icon: Lightbulb,
  },
  {
    key: "argue",
    label: "Argue",
    ai: "The AI pushes back with counter-arguments and tough questions.",
    modes: ["debate", "pitch"],
    icon: Scales,
  },
  {
    key: "question",
    label: "Socratic questions",
    ai: "The AI asks probing questions (\"how do you know?\") but never gives the answer.",
    modes: ["socratic"],
    icon: Question,
  },
  {
    key: "practice",
    label: "Practice a conversation",
    ai: "The AI plays the other person, realistically.",
    modes: ["roleplay", "interview"],
    icon: ChatsCircle,
  },
  {
    key: "connect",
    label: "Connect",
    ai: "The AI asks for examples from their experience and how the idea applies.",
    modes: ["liken-to-me", "liken-to-us"],
    icon: LinkSimple,
  },
  // Retired for new chats (D-048): Defend becomes its own tool. Kept so activities that have it still show their kind.
  {
    key: "defend",
    label: "Defend their work",
    ai: "The AI is an examiner who has read their work and asks about it.",
    modes: ["defend"],
    icon: ShieldCheck,
  },
];

/**
 * The kinds step 2 offers: every group with a mode a new chat can be, plus
 * the activity's own kind when it has a retired one (Defend, D-048), so
 * editing it shows it as it is.
 */
export function pickerGroups(current?: ModeSlug): TypeGroup[] {
  return TYPE_GROUPS.filter((g) => g.modes.some((m) => OFFERED_MODES.includes(m) || m === current));
}

/** The group a mode belongs to. Every mode is in exactly one (types.test.ts). */
export function groupOf(mode: ModeSlug): TypeGroup {
  return TYPE_GROUPS.find((g) => g.modes.includes(mode))!;
}

/** The name a mode goes by inside its group's "Style" choice. */
export const styleLabel = (mode: ModeSlug) => MODES[mode].label;

/** A mode as the teacher reads it: the group, plus the style when the group has more than one ("Argue · Pitch"). */
export function typeName(mode: ModeSlug): string {
  const group = groupOf(mode);
  return group.modes.length > 1 ? `${group.label} · ${styleLabel(mode)}` : group.label;
}
