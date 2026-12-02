import { describe, expect, it } from "vitest";
import { blankSettings } from "./create";
import { applyDefaults, defaultsFromForm, describeDefaults, readDefaults } from "./defaults";

const base = () => blankSettings({ mode: "debate", goal: "Defend a side.", studentWork: false, typeReason: null });
const form = (fields: Record<string, string>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(fields)) f.set(k, v);
  return f;
};

describe("Study Chat's activity defaults", () => {
  it("applies each default that's set and leaves the rest", () => {
    const s = applyDefaults(base(), {
      minutes: "20-30",
      timeLimitMinutes: 30,
      studentCanFinish: false,
      answerWith: "typing",
      showProgress: false,
      helpfulness: "challenging",
      strictness: "strict",
    });
    expect(s.completion).toMatchObject({ maxTurns: 20, timeLimitMinutes: 30, studentCanFinish: false });
    expect(s).toMatchObject({ answerWith: "typing", showProgress: false });
    expect(s.persona.helpfulness).toBe("challenging");
    expect(s.rubric.strictness).toBe("strict");
    expect(s.goal).toBe("Defend a side.");
  });

  it("changes nothing with no defaults, and keeps a length the teacher chose", () => {
    expect(applyDefaults(base(), {})).toEqual(base());
    expect(applyDefaults(base(), { minutes: "45+" }, { keepMinutes: true }).completion.maxTurns).toBe(base().completion.maxTurns);
    // An explicit "no time limit" is a choice too.
    expect(applyDefaults({ ...base(), completion: { ...base().completion, timeLimitMinutes: 20 } }, { timeLimitMinutes: null }).completion.timeLimitMinutes).toBeNull();
  });

  it("ignores stored defaults that no longer fit, rather than failing to create", () => {
    expect(readDefaults({ minutes: "forever" })).toEqual({});
    expect(readDefaults(undefined)).toEqual({});
    expect(readDefaults({ strictness: "lenient" })).toEqual({ strictness: "lenient" });
  });

  it("reads the form: DALAA's usual leaves a setting unset, and a bad value is refused", () => {
    expect(defaultsFromForm(form({ minutes: "", timeLimitMinutes: "", studentCanFinish: "", answerWith: "", showProgress: "", helpfulness: "", strictness: "" }))).toEqual({});
    expect(defaultsFromForm(form({ minutes: "5-10", timeLimitMinutes: "none", studentCanFinish: "no", showProgress: "yes", strictness: "lenient" }))).toEqual({
      minutes: "5-10",
      timeLimitMinutes: null,
      studentCanFinish: false,
      showProgress: true,
      strictness: "lenient",
    });
    expect(() => defaultsFromForm(form({ answerWith: "telepathy" }))).toThrow();
    expect(() => defaultsFromForm(form({ timeLimitMinutes: "999" }))).toThrow();
  });

  it("says what's set in plain words, for the wizard", () => {
    expect(describeDefaults({ minutes: "20-30", timeLimitMinutes: null, strictness: "strict" })).toEqual(["about 20–30 minutes", "no time limit", "strict grading"]);
    expect(describeDefaults({})).toEqual([]);
  });
});
