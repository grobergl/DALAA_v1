import { describe, expect, it } from "vitest";
import { isLive, TOOLS } from "./catalog";
import { describeActivity, screensFor } from "./screens";
import { groupOf } from "./study-chat/wizard/types";

describe("tool screens", () => {
  it("gives every live tool a create, review and student screen, and nothing to a tool that isn't live", () => {
    for (const tool of TOOLS) {
      expect(screensFor(tool.slug) !== undefined, tool.slug).toBe(isLive(tool));
      if (isLive(tool)) {
        const screen = expect.any(Function);
        expect(screensFor(tool.slug)).toMatchObject({ create: screen, review: screen, take: screen });
      }
    }
    expect(screensFor("constructor")).toBeUndefined();
  });
});

describe("describeActivity", () => {
  it("names just the kind, with its icon, without the tool or the style (feedback b5183e5f)", () => {
    expect(describeActivity({ tool: "study-chat", settings: { mode: "apply" } })).toEqual({
      label: "Apply",
      icon: groupOf("apply").icon,
    });
    expect(describeActivity({ tool: "study-chat", settings: { mode: "debate" } }).label).toBe("Argue");
  });

  it("falls back to the tool's name and icon when there's no kind yet", () => {
    const tool = TOOLS.find((t) => t.slug === "study-chat")!;
    expect(describeActivity({ tool: "study-chat", settings: {} })).toEqual({ label: tool.name, icon: tool.icon });
    expect(describeActivity({ tool: "gone", settings: {} }).label).toBe("gone");
  });
});
