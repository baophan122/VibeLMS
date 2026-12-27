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
});
