import { describe, expect, it } from "vitest";
import { diffWords } from "../../src/lib/grading/text-diff";
import { buildClozePrompt } from "../../src/lib/vocab/cloze";
import { generateTempPassword, parseBulkEnrollText } from "../../src/lib/classrooms/bulk-enroll";
import { formatDateShort } from "../../src/lib/utils";

describe("diffWords", () => {
  it("highlights removed and added words accurately", () => {
    const tokens = diffWords("The cat sat fast", "The big cat sat");
    expect(tokens.some((t) => t.type === "add" && t.text.includes("big"))).toBe(true);
    expect(tokens.some((t) => t.type === "remove" && t.text.includes("fast"))).toBe(true);
    expect(tokens.some((t) => t.type === "equal" && t.text.includes("cat"))).toBe(true);
  });
});

describe("buildClozePrompt", () => {
  it("blanks exact and inflected terms in example sentences", () => {
    const exact = buildClozePrompt("ubiquitous", "Smartphones are ubiquitous in classrooms.");
    expect(exact).toEqual({
      before: "Smartphones are ",
      answer: "ubiquitous",
      after: " in classrooms.",
      foundInSentence: true,
    });

    const inflected = buildClozePrompt("mitigate", "Policies mitigated flood risks.");
    expect(inflected.foundInSentence).toBe(true);
    expect(inflected.answer).toBe("mitigated");

    const missing = buildClozePrompt("equity", null);
    expect(missing.foundInSentence).toBe(false);
  });
});

describe("bulk enroll helpers", () => {
  it("parses CSV, TSV, and bare emails while deduplicating and flagging bad lines", () => {
    const res = parseBulkEnrollText(
      "Minh Nguyen, minh@school.edu\nElena\telena@school.edu\nminh@school.edu\nbad-line",
    );
    expect(res.rows).toEqual([
      { name: "Minh Nguyen", email: "minh@school.edu" },
      { name: "Elena", email: "elena@school.edu" },
    ]);
    expect(res.errors).toHaveLength(1);
    expect(generateTempPassword(12)).toHaveLength(12);
  });
});

describe("locale-aware formatDateShort", () => {
  it("formats dates in en-US and vi-VN", () => {
    expect(formatDateShort("2026-12-27T00:00:00Z", "en")).toContain("2026");
    expect(formatDateShort("2026-12-27T00:00:00Z", "vi")).toMatch(/27\/12\/2026/);
    expect(formatDateShort(null, "vi")).toBe("Không có hạn");
  });
});
