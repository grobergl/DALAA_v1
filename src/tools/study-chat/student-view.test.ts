import { describe, expect, it } from "vitest";
import { MODES } from "./modes";
import { studentView } from "./student-view";
import { draft } from "./test-fixtures";

describe("studentView", () => {
  it("passes only the title, goal, kind, criterion names and points, opening, persona name and role, whether to bring work, how to answer, and the limits", () => {
    const settings = draft({
      answerWith: "either",
      completion: { maxTurns: null, minTurns: null, timeLimitMinutes: 20, question: "Should Maya open the store?", studentCanFinish: false },
    });
    expect(studentView(settings)).toEqual({
      title: "Second store",
      goal: settings.goal,
      kind: { name: MODES[settings.mode].label, you: MODES[settings.mode].you },
      criteria: settings.rubric.criteria.map((c) => ({ label: c.label, points: c.points })),
      opening: "Thanks for coming in. I have to decide about the second store by Friday. Where do we start?",
      persona: { name: "Maya Ortiz", role: "Owner of Harbor Bikes" },
      bringsWork: false,
      answerWith: "either",
      limits: { maxTurns: null, minTurns: null, timeLimitMinutes: 20, question: "Should Maya open the store?", studentCanFinish: false },
    });
  });

  it("tells the student what they do in the chat's kind, a Defend chat made before D-048 included", () => {
    expect(studentView(draft({ mode: "debate" })).kind).toEqual({ name: "Debate", you: MODES.debate.you });
    expect(studentView(draft({ mode: "defend", studentWork: true })).kind.name).toBe("Defend");
  });

  it("leaves out everything meant for the AI and the grader", () => {
    const settings = draft();
    const sent = JSON.stringify(studentView(settings));
    const hidden = [
      settings.scenarios[0].situation,
      settings.persona.background,
      settings.persona.tone,
      ...settings.positions.flatMap((p) => [p.label, p.description]),
      ...settings.touchpoints.flatMap((t) => [t.label, t.description]),
      // Criterion names are shown (abf69c71); what earns full points never is.
      ...settings.rubric.criteria.map((c) => c.description),
    ];
    for (const text of hidden) expect(sent).not.toContain(text);
    // The kind's wording for students, never the prompt that steers the AI.
    expect(sent).not.toContain(MODES[settings.mode].promptSeed);
    expect(sent).not.toMatch(/rubric|strictness|helpfulness|touchpoint|position/i);
  });
});

