import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { TOOLS } from "@/tools/catalog";
import { MODES, OFFERED_MODES } from "@/tools/study-chat/modes";
import { pickerGroups } from "@/tools/study-chat/wizard/types";
import { KindsOfActivities } from "./kinds-of-activities";

// The markup escapes quotes and apostrophes; compare text the way it renders.
const escaped = (s: string) => s.replaceAll("&", "&amp;").replaceAll('"', "&quot;").replaceAll("'", "&#x27;");

describe("KindsOfActivities (feedback e4a2f33b)", () => {
  const course = "c1805aab-d8d5-4f0f-b611-581a1d15936b";
  const html = renderToStaticMarkup(createElement(KindsOfActivities, { courseId: course }));

  it("lists every tool, live and coming soon", () => {
    for (const tool of TOOLS) {
      expect(html).toContain(escaped(tool.name));
      expect(html).toContain(escaped(tool.students));
    }
    expect(html).toContain("Coming soon");
  });

  it("lists every Study Chat kind and every mode a new chat can be, in the modes' own words", () => {
    for (const group of pickerGroups()) expect(html).toContain(escaped(group.label));
    for (const mode of OFFERED_MODES) {
      expect(html).toContain(escaped(MODES[mode].label));
      expect(html).toContain(escaped(MODES[mode].description));
      expect(html).toContain(escaped(MODES[mode].example));
    }
  });

  it("links each style to a new chat of that kind in this course (D-055)", () => {
    for (const mode of OFFERED_MODES) {
      expect(html).toContain(`href="/courses/${course}/activities/new/study-chat?step=materials&amp;kind=${mode}"`);
    }
  });

  it("doesn't offer Defend as a kind of Study Chat (D-048)", () => {
    expect(html).not.toContain("Defend their work");
    expect(html).not.toContain(escaped(MODES.defend.description));
  });
});
