import { describe, expect, it } from "vitest";
import { studyChatKind, studyChatKinds } from "./kind";
import { MODE_SLUGS, MODES, OFFERED_MODES } from "./modes";
import { groupOf } from "./wizard/types";

describe("studyChatKind", () => {
  it("names just the wizard's group, never the style (feedback b5183e5f)", () => {
    expect(studyChatKind({ mode: "pitch" })?.label).toBe("Argue");
    expect(studyChatKind({ mode: "apply" })?.label).toBe("Apply");
    expect(studyChatKind({ mode: "case-chat" })?.label).toBe("Apply");
    expect(studyChatKind({ mode: "explain" })?.label).toBe("Teach it back");
    expect(studyChatKind({ mode: "socratic" })?.label).toBe("Socratic questions");
  });

  it("uses the same icon as the wizard's type card", () => {
    for (const mode of MODE_SLUGS) expect(studyChatKind({ mode })?.icon).toBe(groupOf(mode).icon);
    expect(studyChatKind({ mode: "debate" })?.icon).not.toBe(studyChatKind({ mode: "explain" })?.icon);
  });

  it("has no kind for a draft without a mode, or one it doesn't know", () => {
    expect(studyChatKind({})).toBeNull();
    expect(studyChatKind({ mode: "quiz" })).toBeNull();
    expect(studyChatKind({ mode: 3 })).toBeNull();
  });
});

describe("studyChatKinds", () => {
  it("lists each kind a new chat can be, with every offered mode once, and never Defend (D-048)", () => {
    const kinds = studyChatKinds("c1");
    const styles = kinds.flatMap((k) => k.styles.map((s) => s.label));
    expect(styles.sort()).toEqual(OFFERED_MODES.map((m) => MODES[m].label).sort());
    expect(kinds.map((k) => k.label)).not.toContain("Defend their work");
    expect(kinds.find((k) => k.label === "Argue")?.styles).toEqual([
      { label: MODES.debate.label, description: MODES.debate.description, example: MODES.debate.example, create: "/courses/c1/activities/new/study-chat?step=materials&kind=debate" },
      { label: MODES.pitch.label, description: MODES.pitch.description, example: MODES.pitch.example, create: "/courses/c1/activities/new/study-chat?step=materials&kind=pitch" },
    ]);
  });
});
