import { describe, expect, it } from "vitest";
import {
  applyMarkdownAction,
  extractMarkdownPlainText,
  parseInlineMarkdown,
  parseMarkdownBlocks,
  stripMarkdownInline,
} from "@/lib/markdown/parse-markdown";
import { slicePassageMarks, type PassageMark } from "@/lib/ielts/passage-marks";

describe("IELTS-aware GFM Markdown parser", () => {
  it("parses headings, bold, italic, strikethrough, code, lists, blockquotes, and GFM tables", () => {
    const md = [
      "## Easy Life Cleaning Services",
      "",
      "Write **ONE WORD ONLY** for *each* answer.",
      "",
      "- Basic package",
      "  - Cleaning the ______ throughout the apartment",
      "  - Ironing clothes — [3] only",
      "",
      "| Day | Activity | Cost |",
      "| --- | :---: | ---: |",
      "| **Monday** | Tour | £15 |",
      "| Friday | *Workshop* | ______ |",
      "",
      "> Note: Bring ~~cash~~ a card.",
    ].join("\n");

    const blocks = parseMarkdownBlocks(md);
    expect(blocks.map((b) => b.type)).toEqual([
      "heading",
      "paragraph",
      "list",
      "table",
      "blockquote",
    ]);

    expect(blocks[0].type === "heading" && blocks[0].level).toBe(2);
    expect(blocks[2].type === "list" && blocks[2].items[0].subLists).toHaveLength(1);
    if (blocks[3].type === "table") {
      expect(blocks[3].alignments).toEqual(["left", "center", "right"]);
      expect(blocks[3].headers).toHaveLength(3);
      expect(blocks[3].rows).toHaveLength(2);
    }
  });

  it("preserves IELTS blank underscores (___ / ______) and snake_case without mangling", () => {
    const inline = parseInlineMarkdown(
      "Cleaning the ______ and ___ in snake_case_mode with _italic_ and __bold__.",
    );
    expect(stripMarkdownInline("Cleaning the ______ and ___ in snake_case_mode.")).toBe(
      "Cleaning the ______ and ___ in snake_case_mode.",
    );
    expect(inline.some((n) => n.type === "em")).toBe(true);
    expect(inline.some((n) => n.type === "strong")).toBe(true);

    // Underscores on their own line must NOT become <hr>
    const blocks = parseMarkdownBlocks("______\n\n---");
    expect(blocks.map((b) => b.type)).toEqual(["paragraph", "hr"]);
  });

  it("blocks unsafe link protocols (XSS protection) while allowing https/mailto", () => {
    const evil = parseInlineMarkdown("[click](javascript:alert(1)) and [ok](https://example.com)");
    expect(evil.filter((n) => n.type === "link")).toEqual([
      {
        type: "link",
        href: "https://example.com",
        children: [{ type: "text", text: "ok" }],
      },
    ]);
    expect(stripMarkdownInline("**A** — *too heavy*")).toBe("A — too heavy");
  });

  it("extracts exact plain text matching DOM Range offsets for IELTS passage highlighting", () => {
    const md = "## Urban Trees\n\nResearch in **Melbourne** found *shaded* streets were cooler.";
    const blocks = parseMarkdownBlocks(md);
    const plain = extractMarkdownPlainText(blocks);
    expect(plain).toBe("Urban TreesResearch in Melbourne found shaded streets were cooler.");

    const start = plain.indexOf("Melbourne");
    const mark: PassageMark = {
      id: "m1",
      groupId: "g1",
      quote: "Melbourne",
      startOffset: start,
      endOffset: start + "Melbourne".length,
      highlighted: true,
      color: "yellow",
      bookmarked: false,
    };
    const segments = slicePassageMarks(plain, [mark]);
    expect(segments.some((s) => s.text === "Melbourne" && s.marks.length === 1)).toBe(true);
  });

  it("applies toolbar formatting actions cleanly", () => {
    const boldRes = applyMarkdownAction("Write one word", 6, 9, "bold");
    expect(boldRes.value).toBe("Write **one** word");

    const tableRes = applyMarkdownAction("Notes:", 6, 6, "table");
    expect(tableRes.value).toContain("| Column 1 | Column 2 |");

    const blankRes = applyMarkdownAction("Fee: ", 5, 5, "blank");
    expect(blankRes.value).toBe("Fee: ______");
  });
});
