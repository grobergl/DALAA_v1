/**
 * The kind of activity within its tool ("Argue"), when the tool has
 * kinds. A tool registers how to read it from its settings (screens.ts); the
 * chassis shows it without knowing what it means.
 */

import type { ToolInfo } from "./catalog";

export type ActivityKind = {
  /** As the teacher reads it, e.g. "Argue". */
  label: string;
  icon: ToolInfo["icon"];
};

/**
 * A kind as the Help tab's "Kinds of activities" lists it (feedback
 * e4a2f33b): the kind, who the AI is in it, and each style it comes in with
 * what students do, an example, and where to create one in the course
 * (D-055). The tool supplies it from its own wording (screens.ts).
 */
export type KindGuide = ActivityKind & {
  ai: string;
  styles: readonly { label: string; description: string; example: string; create: string }[];
};
