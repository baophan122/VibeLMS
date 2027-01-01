import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { parseQuestionsImport } from "@/lib/importers/question-importer";
import { parseAssignmentBoundaryDate } from "@/lib/storage/cleanup";

describe("question importer validation and option parsing", () => {
  it("does not misparse English words starting with Roman letters (mix, dim, lid) as option keys", () => {
    const csv = [
      "groupTitle,type,prompt,options,acceptedAnswers,maxWords,points,explanation",
      '"Part 1",SINGLE_CHOICE,"Choose the best label","mix: stir gently|dim: low light|lid: cover",A,,1,""',
    ].join("\n");
    const res = parseQuestionsImport(csv, "csv");
    expect(res.errors).toEqual([]);
    const opts = res.rows[0].options;
    expect(opts).toEqual([
      { key: "A", label: "mix: stir gently" },
      { key: "B", label: "dim: low light" },
      { key: "C", label: "lid: cover" },
    ]);
  });

  it("still recognizes valid Roman numeral keys (i..xii) and single-letter keys", () => {
    const csv = [
      "groupTitle,type,prompt,options,acceptedAnswers,maxWords,points,explanation",
      '"Part 1",MATCHING_HEADINGS,"Match heading","i: History|ii: Future|iv: Impact",ii,,1,""',
    ].join("\n");
    const res = parseQuestionsImport(csv, "csv");
    expect(res.errors).toEqual([]);
    expect(res.rows[0].options).toEqual([
      { key: "i", label: "History" },
      { key: "ii", label: "Future" },
      { key: "iv", label: "Impact" },
    ]);
  });

  it("rejects out-of-range maxWords (>10), points (>100), or duplicate option keys in JSON import", () => {
    const res = parseQuestionsImport(
      JSON.stringify({
        questions: [
          {
            groupTitle: "Group 1",
            type: "SHORT_ANSWER",
            prompt: "Word limit too high",
            maxWords: 25,
            points: 1,
          },
          {
            groupTitle: "Group 1",
            type: "SINGLE_CHOICE",
            prompt: "Duplicate option keys",
            options: [
              { key: "A", label: "First" },
              { key: "a", label: "Second" },
            ],
            points: 150,
          },
        ],
      }),
      "json",
    );
    expect(res.errors.length).toBeGreaterThanOrEqual(2);
  });
});

describe("parseAssignmentBoundaryDate", () => {
  it("normalizes bare YYYY-MM-DD dates to start-of-day or end-of-day UTC", () => {
    const start = parseAssignmentBoundaryDate("2026-05-10", "start");
    const end = parseAssignmentBoundaryDate("2026-05-10", "end");
    expect(start?.toISOString()).toBe("2026-05-10T00:00:00.000Z");
    expect(end?.toISOString()).toBe("2026-05-10T23:59:59.999Z");
  });

  it("preserves explicit ISO timestamps unchanged", () => {
    const iso = "2026-05-10T14:30:00.000Z";
    expect(parseAssignmentBoundaryDate(iso, "end")?.toISOString()).toBe(iso);
  });
});
