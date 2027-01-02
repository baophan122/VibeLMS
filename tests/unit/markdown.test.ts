import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import {
  applyMarkdownAction,
  extractMarkdownPlainText,
  parseInlineMarkdown,
  parseMarkdownBlocks,
  stripMarkdownInline,
} from "@/lib/markdown/parse-markdown";
import { slicePassageMarks, type PassageMark } from "@/lib/ielts/passage-marks";
import { MarkdownContent } from "@/components/ui/MarkdownContent";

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

  it("renders inline [1] and **[2]** blank slots inside bullet lists and GFM tables while preserving highlight offsets on surrounding prose", () => {
    const md = [
      "## Easy Life Cleaning",
      "",
      "- Vacuum the ______ [1] in every room",
      "  - Ironing service: **[2]** only on Fridays",
      "",
      "| Service | Schedule | Cost |",
      "| --- | --- | --- |",
      "| Kitchen | Weekly | £([3]) |",
      "| Garden | **[4]** ______ | £25 in **Melbourne** |",
    ].join("\n");

    const blocks = parseMarkdownBlocks(md);
    const plain = extractMarkdownPlainText(blocks);
    const melbStart = plain.indexOf("Melbourne");
    expect(melbStart).toBeGreaterThan(0);

    const mark: PassageMark = {
      id: "m-after-slots",
      groupId: "g1",
      quote: "Melbourne",
      startOffset: melbStart,
      endOffset: melbStart + "Melbourne".length,
      highlighted: true,
      color: "yellow",
      bookmarked: false,
    };

    const html = renderToStaticMarkup(
      createElement(MarkdownContent, {
        content: md,
        inlineSlotNumbers: new Set([1, 2, 3, 4]),
        inlineSlotRenderer: (num: number) =>
          createElement("input", {
            type: "text",
            "data-slot-num": String(num),
            readOnly: true,
          }),
        markConfig: {
          marks: [mark],
        },
      }),
    );

    // Every bullet and table-cell slot rendered inline with surrounding underscores cleaned
    expect(html).toContain('data-slot-num="1"');
    expect(html).toContain('data-slot-num="2"');
    expect(html).toContain('data-slot-num="3"');
    expect(html).toContain('data-slot-num="4"');
    expect(html).not.toContain("______");
    expect(html).not.toContain("<strong>[2]</strong>");
    expect(html).not.toContain("<strong>[4]</strong>");
    expect(html).toContain("<ul>");
    expect(html).toContain("<table>");

    // Non-slot prose AFTER all four inline slots still highlights on the exact character offset
    expect(html).toMatch(/<mark[^>]*data-mark-id="m-after-slots"[^>]*>Melbourne<\/mark>/);
  });

  it("renders at most one inline slot and one DOM id when plain [N] precedes **[N]** (#16)", () => {
    const md = "Fill ______ [1] and confirm ______ **[1]** in **Melbourne**.";
    const blocks = parseMarkdownBlocks(md);
    const plain = extractMarkdownPlainText(blocks);
    const melbStart = plain.indexOf("Melbourne");
    expect(melbStart).toBeGreaterThan(0);

    const mark: PassageMark = {
      id: "m-after-dup",
      groupId: "g1",
      quote: "Melbourne",
      startOffset: melbStart,
      endOffset: melbStart + "Melbourne".length,
      highlighted: true,
      color: "yellow",
      bookmarked: false,
    };

    const html = renderToStaticMarkup(
      createElement(MarkdownContent, {
        content: md,
        inlineSlotNumbers: new Set([1]),
        inlineSlotRenderer: (num: number) =>
          createElement("input", {
            id: `slot-q-${num}`,
            type: "text",
            "data-slot-num": String(num),
            readOnly: true,
          }),
        markConfig: { marks: [mark] },
      }),
    );

    const slotMatches = html.match(/id="slot-q-1"/g) ?? [];
    expect(slotMatches).toHaveLength(1);
    expect(html).toContain("<strong>[1]</strong>");
    expect(html).toMatch(/<mark[^>]*data-mark-id="m-after-dup"[^>]*>Melbourne<\/mark>/);

    // Reverse order (**[1]** then [1]) also renders exactly one slot
    const reverseHtml = renderToStaticMarkup(
      createElement(MarkdownContent, {
        content: "Confirm **[1]** and repeat [1].",
        inlineSlotNumbers: new Set([1]),
        inlineSlotRenderer: (num: number) =>
          createElement("input", { id: `slot-q-${num}`, type: "text", readOnly: true }),
      }),
    );
    expect(reverseHtml.match(/id="slot-q-1"/g) ?? []).toHaveLength(1);

    // Nested emphasis (*see [1]*) before **[1]** also renders exactly one slot
    const nestedHtml = renderToStaticMarkup(
      createElement(MarkdownContent, {
        content: "*see [1]* then **[1]**",
        inlineSlotNumbers: new Set([1]),
        inlineSlotRenderer: (num: number) =>
          createElement("input", { id: `slot-q-${num}`, type: "text", readOnly: true }),
      }),
    );
    expect(nestedHtml.match(/id="slot-q-1"/g) ?? []).toHaveLength(1);
  });

  it("parses nested *italic **bold** italic*, **bold *italic***, and *italic **bold*** cleanly with plain-text parity (#17)", () => {
    const italicWithBold = parseInlineMarkdown("*italic **bold** italic*");
    expect(italicWithBold).toEqual([
      {
        type: "em",
        children: [
          { type: "text", text: "italic " },
          { type: "strong", children: [{ type: "text", text: "bold" }] },
          { type: "text", text: " italic" },
        ],
      },
    ]);
    expect(stripMarkdownInline("*italic **bold** italic*")).toBe("italic bold italic");

    const boldEndingItalic = parseInlineMarkdown("**bold *italic***");
    expect(boldEndingItalic).toEqual([
      {
        type: "strong",
        children: [
          { type: "text", text: "bold " },
          { type: "em", children: [{ type: "text", text: "italic" }] },
        ],
      },
    ]);
    expect(stripMarkdownInline("**bold *italic***")).toBe("bold italic");

    const italicEndingBold = parseInlineMarkdown("*italic **bold***");
    expect(italicEndingBold).toEqual([
      {
        type: "em",
        children: [
          { type: "text", text: "italic " },
          { type: "strong", children: [{ type: "text", text: "bold" }] },
        ],
      },
    ]);
    expect(stripMarkdownInline("*italic **bold***")).toBe("italic bold");

    // Plain-text extraction matches rendered HTML text 1:1
    const md = "Note: *italic **bold** italic* and **bold *italic*** in **Melbourne**.";
    const blocks = parseMarkdownBlocks(md);
    const plain = extractMarkdownPlainText(blocks);
    expect(plain).toBe("Note: italic bold italic and bold italic in Melbourne.");
    const html = renderToStaticMarkup(createElement(MarkdownContent, { content: md }));
    expect(html).toContain("<em>italic <strong>bold</strong> italic</em>");
    expect(html).toContain("<strong>bold <em>italic</em></strong>");
    expect(html.replace(/<[^>]+>/g, "")).toBe(plain);
  });
});
