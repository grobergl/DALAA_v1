import { describe, expect, it } from "vitest";
import { blockAtLine, readingBlocks } from "./reading-blocks";

describe("readingBlocks", () => {
  it("turns Markdown into headings, lists, quotes and rules (feedback ffcdcaf9)", () => {
    const text = "# Harbor Bikes\n\nThe owner must decide.\nSoon.\n\n## Options\n- Open now\n- Wait\n  until spring\n\n1. Cash\n2) Staff\n\n> Winter is slow.\n> Very slow.\n\n---\n#### Small";
    expect(readingBlocks(text)).toEqual([
      { kind: "heading", level: 1, text: "Harbor Bikes" },
      { kind: "paragraph", text: "The owner must decide.\nSoon." },
      { kind: "heading", level: 2, text: "Options" },
      { kind: "list", ordered: false, items: ["Open now", "Wait until spring"] },
      { kind: "list", ordered: true, items: ["Cash", "Staff"] },
      { kind: "quote", text: "Winter is slow.\nVery slow." },
      { kind: "rule" },
      { kind: "heading", level: 3, text: "Small" },
    ]);
  });

  it("leaves plain text as paragraphs with its line breaks", () => {
    expect(readingBlocks("Line one\r\nline two\n\n\nNext")).toEqual([
      { kind: "paragraph", text: "Line one\nline two" },
      { kind: "paragraph", text: "Next" },
    ]);
    expect(readingBlocks("#hashtag and 3 * 4")).toEqual([{ kind: "paragraph", text: "#hashtag and 3 * 4" }]);
    expect(readingBlocks("")).toEqual([]);
  });

  it("finds the block holding a line, for Show in preview (feedback a7fa855b)", () => {
    const lines = [
      "# Harbor Bikes", //       0 → heading 0
      "", //                     1 → blank, the block above
      "The owner must decide.", // 2 → paragraph 1
      "Soon.", //                3 → still paragraph 1
      "- Open now", //           4 → list 2
      "- Wait", //               5 → list 2
      "  until spring", //       6 → list 2 (continues the item)
      "> Winter is slow.", //    7 → quote 3
      "> Very slow.", //         8 → quote 3
      "---", //                  9 → rule 4
      "Last", //                10 → paragraph 5
    ];
    const text = lines.join("\n");
    expect(readingBlocks(text)).toHaveLength(6);
    expect(lines.map((_, n) => blockAtLine(text, n))).toEqual([0, 0, 1, 1, 2, 2, 2, 3, 3, 4, 5]);
    expect(blockAtLine(text, 99)).toBe(5);
  });

  it("puts leading blank lines on the first block and has no block for empty text", () => {
    expect(blockAtLine("\n\nHello", 0)).toBe(0);
    expect(blockAtLine("\r\n\r\nHello\r\nthere", 3)).toBe(0);
    expect(blockAtLine("", 0)).toBe(-1);
    expect(blockAtLine("  \n", 1)).toBe(-1);
  });
});
