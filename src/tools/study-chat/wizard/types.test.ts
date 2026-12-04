import { describe, expect, it } from "vitest";
import { MODE_SLUGS, MODES, OFFERED_MODES } from "../modes";
import { groupOf, pickerGroups, TYPE_GROUPS, typeName } from "./types";

describe("activity type groups", () => {
  it("put every mode in exactly one group, with unique keys", () => {
    const listed = TYPE_GROUPS.flatMap((g) => g.modes);
    expect([...listed].sort()).toEqual([...MODE_SLUGS].sort());
    expect(new Set(TYPE_GROUPS.map((g) => g.key)).size).toBe(TYPE_GROUPS.length);
    for (const mode of MODE_SLUGS) expect(groupOf(mode).modes).toContain(mode);
  });

  it("offers no Defend kind for a new chat (D-048), and keeps it for an activity that is one", () => {
    expect(OFFERED_MODES).not.toContain("defend");
    expect(pickerGroups().map((g) => g.key)).not.toContain("defend");
    expect(pickerGroups().flatMap((g) => g.modes).sort()).toEqual([...OFFERED_MODES].sort());
    expect(pickerGroups("debate").map((g) => g.key)).not.toContain("defend");
    expect(pickerGroups("defend").map((g) => g.key)).toContain("defend");
    expect(typeName("defend")).toBe("Defend their work");
  });

  it("names each mode by what the student does, for teachers and for students", () => {
    expect(MODES.explain.label).toBe("Teach it back");
    expect(MODES.apply.label).toBe("Solve a new problem");
    expect(MODES["case-chat"].label).toBe("Case chat");
    for (const slug of MODE_SLUGS) {
      expect(MODES[slug].description, slug).toMatch(/^Students /);
      expect(MODES[slug].you, slug).toMatch(/^[a-z]/);
      expect(MODES[slug].you, slug).not.toMatch(/\b(their|themselves|students)\b/i);
    }
  });

  it("gives a kind with one style that style's name, so it has one name everywhere (D-055)", () => {
    for (const group of pickerGroups().filter((g) => g.modes.length === 1)) {
      expect(group.label, group.key).toBe(MODES[group.modes[0]].label);
    }
    expect(typeName("explain")).toBe("Teach it back");
    expect(typeName("socratic")).toBe("Socratic questions");
  });

  it("has an example of every kind of chat, for Help", () => {
    for (const slug of MODE_SLUGS) expect(MODES[slug].example, slug).toMatch(/\ba student\b.{20,}\.$/i);
  });
});
