/**
 * A reading's Markdown as blocks a component renders as elements (feedback
 * ffcdcaf9: "# Title" in pasted text should show as a title). Headings,
 * paragraphs, bulleted and numbered lists, quotes and rules; emphasis inside
 * them is inline-format.ts's. Never HTML: the text is whatever was pasted,
 * uploaded or fetched, so it's only ever rendered as text. Text without
 * Markdown comes out as paragraphs, its line breaks kept.
 */

export type Block =
  | { kind: "heading"; level: 1 | 2 | 3; text: string }
  | { kind: "paragraph"; text: string }
  | { kind: "list"; ordered: boolean; items: string[] }
  | { kind: "quote"; text: string }
  | { kind: "rule" };

const HEADING = /^(#{1,6})\s+(.+?)\s*#*\s*$/;
const BULLET = /^\s{0,3}[-*+]\s+(.*)$/;
const NUMBERED = /^\s{0,3}\d{1,3}[.)]\s+(.*)$/;
const QUOTE = /^\s{0,3}>\s?(.*)$/;
const RULE = /^\s{0,3}([-*_])(\s*\1){2,}\s*$/;

export function readingBlocks(text: string): Block[] {
  return parse(text).blocks;
}

/**
 * Which block (an index into readingBlocks(text)) holds 0-based line `line`
 * of the text, for the material editor's "Show in preview" (feedback
 * a7fa855b). A blank line belongs to the block above it, or to the first
 * block when nothing is above. -1 when the text has no blocks.
 */
export function blockAtLine(text: string, line: number): number {
  const { starts } = parse(text);
  let at = starts.length > 0 ? 0 : -1;
  starts.forEach((start, i) => {
    if (start <= line) at = i;
  });
  return at;
}

/** The blocks, and the line each one starts on. */
function parse(text: string): { blocks: Block[]; starts: number[] } {
  const blocks: Block[] = [];
  const starts: number[] = [];
  let paragraph: string[] = [];
  let paragraphStart = 0;
  const push = (block: Block, start: number) => {
    blocks.push(block);
    starts.push(start);
  };
  const flush = () => {
    if (paragraph.length > 0) push({ kind: "paragraph", text: paragraph.join("\n") }, paragraphStart);
    paragraph = [];
  };

  for (const [n, line] of text.replace(/\r\n?/g, "\n").split("\n").entries()) {
    if (line.trim() === "") {
      flush();
      continue;
    }
    const last = blocks.at(-1);
    const heading = HEADING.exec(line);
    if (heading) {
      flush();
      push({ kind: "heading", level: Math.min(heading[1].length, 3) as 1 | 2 | 3, text: heading[2] }, n);
      continue;
    }
    if (RULE.test(line)) {
      flush();
      push({ kind: "rule" }, n);
      continue;
    }
    const bullet = BULLET.exec(line);
    const numbered = bullet ? null : NUMBERED.exec(line);
    if (bullet || numbered) {
      flush();
      const ordered = numbered !== null;
      const item = (bullet ?? numbered)![1];
      if (last?.kind === "list" && last.ordered === ordered && blocks.at(-1) === last) last.items.push(item);
      else push({ kind: "list", ordered, items: [item] }, n);
      continue;
    }
    const quote = QUOTE.exec(line);
    if (quote) {
      flush();
      if (last?.kind === "quote") last.text += `\n${quote[1]}`;
      else push({ kind: "quote", text: quote[1] }, n);
      continue;
    }
    // A line right under a list item continues it; anything else starts or continues a paragraph.
    if (paragraph.length === 0 && last?.kind === "list" && /^\s+\S/.test(line)) {
      last.items[last.items.length - 1] += ` ${line.trim()}`;
      continue;
    }
    if (paragraph.length === 0) paragraphStart = n;
    paragraph.push(line);
  }
  flush();
  return { blocks, starts };
}
