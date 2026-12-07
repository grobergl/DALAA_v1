import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { DICTATE_PURPOSE } from "@/tools/study-chat/chat";
import { NOT_A_TOOL, PURPOSE_MODELS, toolModelRows, type ModelUse, type ToolModel } from "./tool-models";

const SRC = join(__dirname, "..");

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const path = join(dir, e.name);
    if (e.isDirectory()) return e.name === "test" ? [] : sourceFiles(path);
    return /\.tsx?$/.test(e.name) && !/\.test\.tsx?$/.test(e.name) ? [path] : [];
  });
}

/** Every `purpose: "…"` an AI call is made with. `chat` and `grader` are the picker's two lists, not ledger purposes. */
function ledgerPurposes(): Set<string> {
  const found = new Set<string>([DICTATE_PURPOSE]);
  for (const file of sourceFiles(SRC)) {
    for (const m of readFileSync(file, "utf8").matchAll(/purpose: "([a-z_.]+)"/g)) {
      if (m[1] !== "chat" && m[1] !== "grader") found.add(m[1]);
    }
  }
  return found;
}

const model = (id: string, inPerM: number | null = 1, outPerM: number | null = 2): ToolModel => ({ id, name: id.toUpperCase(), inPerM, outPerM });
const MODELS: Record<ModelUse, ToolModel> = { chat: model("chat-m"), grader: model("grader-m"), dictation: model("dict-m", null, null) };
const usesOf = (label: string, rows = toolModelRows(MODELS, [])) => rows.find((r) => r.label === label)!.models.map((m) => m.use);

describe("the per-tool models table", () => {
  it("knows every purpose the code makes AI calls with", () => {
    const missing = [...ledgerPurposes()].filter((p) => !(p in PURPOSE_MODELS) && !NOT_A_TOOL.includes(p));
    expect(missing).toEqual([]);
    // And lists none that no longer exist.
    const stale = Object.keys(PURPOSE_MODELS).filter((p) => !ledgerPurposes().has(p));
    expect(stale).toEqual([]);
  });

  it("maps each tool to the picks its callers use", () => {
    expect(usesOf("Student chats")).toEqual(["chat"]);
    expect(usesOf("Grading")).toEqual(["grader"]);
    // Drafting runs mostly on the grading pick (draft.ts, suggest.ts), not the chat pick.
    expect(PURPOSE_MODELS.draft).toEqual(["grader"]);
    expect(usesOf("Drafting")).toEqual(["chat", "grader"]);
    expect(usesOf("Try it as a student")).toEqual(["chat", "grader"]);
    expect(usesOf("Insights and notes")).toEqual(["chat"]);
    expect(usesOf("Dictation")).toEqual(["dictation"]);
  });

  it("gives each row its model and its cost, and nothing spent is $0 over no calls", () => {
    const rows = toolModelRows(MODELS, [
      { label: "Student chats", usd: 1.25, calls: 40 },
      { label: "Grading", usd: 0.5, calls: 3 },
    ]);
    expect(rows.map((r) => r.label)).toEqual(["Student chats", "Try it as a student", "Grading", "Drafting", "Insights and notes", "Dictation"]);
    const chats = rows[0];
    expect(chats.models).toEqual([{ use: "chat", model: MODELS.chat }]);
    expect([chats.usd, chats.calls]).toEqual([1.25, 40]);
    expect(rows[2].models[0].model.id).toBe("grader-m");
    expect([rows[3].usd, rows[3].calls]).toEqual([0, 0]);
  });
});
