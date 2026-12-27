import { describe, it, expect } from "vitest";
import { sliceAnnotatedText, normalizeLineEndings } from "@/lib/grading/annotations";

describe("inline annotation slicer", () => {
  it("normalizes CRLF endings and slices non-overlapping segments", () => {
    const raw = "First line.\r\nSecond line.";
    const norm = normalizeLineEndings(raw);
    const { segments, detached } = sliceAnnotatedText(raw, [
      {
        id: "a1",
        targetKey: "writing:task2",
        startOffset: 0,
        endOffset: 5,
        quoteText: "First",
        audioTimeSec: null,
        category: "LEXICAL",
        severity: "MINOR",
        comment: "Try 'Initial'",
        suggestion: "Initial",
      },
    ]);

    expect(norm).toBe("First line.\nSecond line.");
    expect(detached).toHaveLength(0);
    expect(segments).toHaveLength(2);
    expect(segments[0].text).toBe("First");
    expect(segments[0].annotations).toHaveLength(1);
    expect(segments[1].text).toBe(" line.\nSecond line.");
  });

  it("groups overlapping annotations without broken nesting", () => {
    const text = "Remote work improves flexibility significantly.";
    const { segments } = sliceAnnotatedText(text, [
      {
        id: "a1",
        targetKey: "w2",
        startOffset: 0,
        endOffset: 20,
        quoteText: "Remote work improves",
        audioTimeSec: null,
        category: "GRAMMAR",
        severity: "MINOR",
        comment: "Check noun phrase",
        suggestion: null,
      },
      {
        id: "a2",
        targetKey: "w2",
        startOffset: 12,
        endOffset: 32,
        quoteText: "improves flexibility",
        audioTimeSec: null,
        category: "LEXICAL",
        severity: "INFO",
        comment: "Strong collocation",
        suggestion: null,
      },
    ]);

    const overlap = segments.find((s) => s.text === "improves");
    expect(overlap?.annotations.map((a) => a.id)).toEqual(["a1", "a2"]);
  });

  it("moves quote-mismatched annotations to detached list", () => {
    const { detached } = sliceAnnotatedText("Hello world", [
      {
        id: "bad",
        targetKey: "w1",
        startOffset: 0,
        endOffset: 5,
        quoteText: "Goodbye",
        audioTimeSec: null,
        category: "SPELLING",
        severity: "MINOR",
        comment: "Outdated offset",
        suggestion: null,
      },
    ]);
    expect(detached).toHaveLength(1);
    expect(detached[0].id).toBe("bad");
  });
});
