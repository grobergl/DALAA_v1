/**
 * Which model each part of DALAA uses, for a department's Models page
 * (D-057). Read from the callers, not from the picker's labels: drafting
 * mostly runs on the grading pick, and a practice run uses both.
 */

import { purposeLabel } from "@/ai/billing";
import type { SpendLine } from "@/ai/usage";

export type ModelUse = "chat" | "grader" | "dictation";

/**
 * Each ledger purpose (`ai_calls.purpose`) and the picks its callers pass.
 * A test checks every purpose in the code is here.
 */
export const PURPOSE_MODELS: Record<string, readonly ModelUse[]> = {
  "chat.reply": ["chat"],
  "chat.track": ["chat"],
  "chat.check": ["chat"],
  "chat.dictate": ["dictation"],
  // The sample student, its replies and the check use the chat pick; the score, the grading pick.
  trial: ["chat", "grader"],
  grade: ["grader"],
  draft: ["grader"],
  // One box (assist) and the quick goal suggestion use the chat pick; the rest, the grading pick.
  assist: ["chat", "grader"],
  "suggest.goal": ["chat", "grader"],
  insights: ["chat"],
  "grade.note": ["chat"],
};

/** Purposes that aren't a department's: the DALAA team testing a model. */
export const NOT_A_TOOL = ["model_test"];

/** The rows, in the order a teacher meets them. */
const ORDER = ["Student chats", "Try it as a student", "Grading", "Drafting", "Insights and notes", "Dictation"];

const NOTES: Record<string, string> = {
  "Try it as a student": "The sample student and its replies use the chat model; the score uses the grading model.",
  Drafting: "Mostly the grading model; drafting one box or a quick suggestion uses the chat model.",
  Dictation: "Set by DALAA; departments don't pick it.",
};

export type ToolModel = { id: string; name: string; inPerM: number | null; outPerM: number | null };

export type ToolRow = {
  label: string;
  note: string | null;
  models: { use: ModelUse; model: ToolModel }[];
  usd: number;
  calls: number;
};

/** One row per tool: the models its purposes use and what it cost (`byPurpose` from `spendSummary`). */
export function toolModelRows(models: Record<ModelUse, ToolModel>, byPurpose: SpendLine[]): ToolRow[] {
  return ORDER.map((label) => {
    const uses = new Set(
      Object.entries(PURPOSE_MODELS)
        .filter(([purpose]) => purposeLabel(purpose) === label)
        .flatMap(([, u]) => u),
    );
    const spent = byPurpose.find((line) => line.label === label);
    return {
      label,
      note: NOTES[label] ?? null,
      models: (["chat", "grader", "dictation"] as const).filter((u) => uses.has(u)).map((use) => ({ use, model: models[use] })),
      usd: spent?.usd ?? 0,
      calls: spent?.calls ?? 0,
    };
  });
}
