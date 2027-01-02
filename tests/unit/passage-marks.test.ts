import { describe, it, expect } from "vitest";
import { normalizePassageMarks, slicePassageMarks } from "@/lib/ielts/passage-marks";

describe("IELTS passage marks (highlights, notes & bookmarks)", () => {
  it("normalizes legacy quote-only highlights with backward compatibility", () => {
    const normalized = normalizePassageMarks([
      { groupId: "g1", quote: "urban canopies" },
      { id: "m2", groupId: "g1", quote: "stormwater events", color: "pink", bookmarked: true, highlighted: false, note: "Key term" },
      { bad: true },
    ]);
    expect(normalized).toHaveLength(2);
    expect(normalized[0].highlighted).toBe(true);
    expect(normalized[0].color).toBe("yellow");
    expect(normalized[0].bookmarked).toBe(false);
    expect(normalized[1].highlighted).toBe(false);
    expect(normalized[1].bookmarked).toBe(true);
    expect(normalized[1].note).toBe("Key term");
  });

  it("handles overlapping highlight + bookmark spans cleanly", () => {
    const text = "Street trees reduce summer peak electricity demand.";
    const marks = normalizePassageMarks([
      {
        id: "h1",
        groupId: "g1",
        quote: "Street trees reduce summer",
        startOffset: 0,
        endOffset: 26,
        color: "yellow",
        highlighted: true,
        bookmarked: false,
      },
      {
        id: "b1",
        groupId: "g1",
        quote: "reduce summer peak",
        startOffset: 13,
        endOffset: 31,
        color: "green",
        highlighted: false,
        bookmarked: true,
      },
    ]);

    const segs = slicePassageMarks(text, marks);
    const overlap = segs.find((s) => s.text === "reduce summer");
    expect(overlap?.marks.map((m) => m.id)).toEqual(["h1", "b1"]);
    const tail = segs.find((s) => s.text === " peak");
    expect(tail?.marks.map((m) => m.id)).toEqual(["b1"]);
  });

  it("supports all 6 highlight colors cleanly", () => {
    const colors = ["yellow", "green", "pink", "blue", "orange", "purple"] as const;
    const normalized = normalizePassageMarks(
      colors.map((c, idx) => ({ id: `c${idx}`, groupId: "g1", quote: `term ${c}`, color: c })),
    );
    expect(normalized.map((n) => n.color)).toEqual([...colors]);
  });

  it("falls back to quote lookup when offsets are missing or shifted", () => {
    const text = "A mature oak intercepts 1,500 litres of rainwater.";
    const segs = slicePassageMarks(text, [
      {
        id: "x1",
        groupId: "g1",
        quote: "1,500 litres",
        startOffset: 5,
        endOffset: 17,
        highlighted: true,
        color: "yellow",
        bookmarked: true,
      },
    ]);
    const match = segs.find((s) => s.text === "1,500 litres");
    expect(match?.marks[0]?.id).toBe("x1");
  });

  it("anchors truncated quotes at startOffset even when endOffset exceeds quote length", () => {
    const text = "Repeat phrase here. Repeat phrase here again.";
    const secondStart = text.indexOf("Repeat phrase", 10);
    const segs = slicePassageMarks(text, [
      {
        id: "t1",
        groupId: "g1",
        quote: "Repeat phrase",
        startOffset: secondStart,
        endOffset: secondStart + 25,
        highlighted: true,
        color: "blue",
        bookmarked: false,
      },
    ]);
    // Must anchor at the second occurrence via startOffset, not indexOf's first match
    expect(segs[0].marks).toEqual([]);
    expect(segs[0].text).toBe(text.slice(0, secondStart));
    expect(segs[1].text).toBe("Repeat phrase");
    expect(segs[1].marks[0]?.id).toBe("t1");
  });

  it("sanitizes non-integer, negative, NaN, and Infinity offsets so quote fallback stays safe", () => {
    const normalized = normalizePassageMarks([
      { id: "bad1", groupId: "g1", quote: "urban heat", startOffset: Number.NaN, endOffset: Number.POSITIVE_INFINITY },
      { id: "bad2", groupId: "g1", quote: "urban heat", startOffset: -3, endOffset: 4.5 },
    ]);
    expect(normalized[0].startOffset).toBeUndefined();
    expect(normalized[0].endOffset).toBeUndefined();
    expect(normalized[1].startOffset).toBeUndefined();
    expect(normalized[1].endOffset).toBeUndefined();

    const segs = slicePassageMarks("Trees reduce urban heat quickly.", [normalized[0]]);
    const match = segs.find((s) => s.text === "urban heat");
    expect(match?.marks[0]?.id).toBe("bad1");
  });

  it("resolves cross-block, cross-<br>, and cross-table-cell marks with linebreaks/tabs (#7)", () => {
    // Plain text as produced by extractMarkdownPlainText across heading + paragraph + table cells
    const plain = "Urban TreesResearch in MelbourneLine oneLine twoCol ACol B";
    const crossBlockStart = plain.indexOf("TreesResearch");
    const crossBrStart = plain.indexOf("Line oneLine two");
    const crossCellStart = plain.indexOf("Col ACol B");

    const segs = slicePassageMarks(plain, [
      {
        id: "cross-block",
        groupId: "g1",
        quote: "Trees\n\nResearch",
        startOffset: crossBlockStart,
        endOffset: crossBlockStart + "TreesResearch".length,
        highlighted: true,
        color: "yellow",
        bookmarked: false,
      },
      {
        id: "cross-br-fallback",
        groupId: "g1",
        quote: "Line one\r\nLine two",
        highlighted: true,
        color: "green",
        bookmarked: false,
      },
      {
        id: "cross-cell-anchored",
        groupId: "g1",
        quote: "Col A\tCol B",
        startOffset: crossCellStart,
        endOffset: crossCellStart + 25,
        highlighted: true,
        color: "blue",
        bookmarked: true,
      },
    ]);

    expect(segs.find((s) => s.text === "TreesResearch")?.marks.map((m) => m.id)).toEqual([
      "cross-block",
    ]);
    expect(segs.find((s) => s.text === "Line oneLine two")?.marks.map((m) => m.id)).toEqual([
      "cross-br-fallback",
    ]);
    expect(crossBrStart).toBeGreaterThan(0);
    expect(segs.find((s) => s.text === "Col ACol B")?.marks.map((m) => m.id)).toEqual([
      "cross-cell-anchored",
    ]);

    // Also matches a normalized quote back onto text containing literal newlines (e.g. code blocks)
    const codeText = "const a = 1;\nconst b = 2;";
    const codeSegs = slicePassageMarks(codeText, [
      {
        id: "code-mark",
        groupId: "g1",
        quote: "const a = 1;const b = 2;",
        highlighted: true,
        color: "pink",
        bookmarked: false,
      },
    ]);
    expect(codeSegs.find((s) => s.text === codeText)?.marks.map((m) => m.id)).toEqual([
      "code-mark",
    ]);
  });
});
