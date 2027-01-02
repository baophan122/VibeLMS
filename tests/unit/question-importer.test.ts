import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import {
  SAMPLE_IMPORT_CSV,
  SAMPLE_IMPORT_JSON,
  groupImportedRows,
  parseQuestionsImport,
} from "@/lib/importers/question-importer";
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

  it("rejects whitespace-only JSON prompts and assigns monotonic non-colliding question numbers", () => {
    const res = parseQuestionsImport(
      JSON.stringify({
        questions: [
          { groupTitle: "G1", type: "SHORT_ANSWER", prompt: "   ", points: 1 },
          { groupTitle: "G1", questionNumber: 2, type: "SHORT_ANSWER", prompt: "Explicit 2", points: 1 },
          { groupTitle: "G1", type: "SHORT_ANSWER", prompt: "Auto next", points: 1 },
          { groupTitle: "G1", type: "SHORT_ANSWER", prompt: "Auto after", points: 1 },
        ],
      }),
      "json",
    );
    expect(res.errors).toHaveLength(1);
    expect(res.rows).toHaveLength(3);

    const grouped = groupImportedRows(res.rows);
    expect(grouped).toHaveLength(1);
    expect(grouped[0].questions.map((q) => q.questionNumber)).toEqual([2, 3, 4]);
  });

  it("validates optional word banks, strips JSON option prefixes, canonicalizes TFNG/YNNG, and parses built-in samples cleanly", () => {
    const jsonSample = parseQuestionsImport(SAMPLE_IMPORT_JSON, "json");
    expect(jsonSample.errors).toEqual([]);
    expect(jsonSample.rows.length).toBeGreaterThanOrEqual(4);

    const csvSample = parseQuestionsImport(SAMPLE_IMPORT_CSV, "csv");
    expect(csvSample.errors).toEqual([]);
    expect(csvSample.rows.length).toBeGreaterThanOrEqual(4);

    const res = parseQuestionsImport(
      JSON.stringify({
        questions: [
          {
            groupTitle: "Verdicts",
            type: "TRUE_FALSE_NOT_GIVEN",
            prompt: "Solar output rises in summer.",
            acceptedAnswers: ["t"],
          },
          {
            groupTitle: "Word Bank",
            type: "SUMMARY_COMPLETION",
            prompt: "Builders used ____.",
            options: ["A. timber", "B. steel"],
            acceptedAnswers: ["a"],
            maxWords: 2,
          },
          {
            groupTitle: "Invalid Bank",
            type: "DIAGRAM_LABEL",
            prompt: "Point 1",
            options: [{ key: "A", label: "Only one" }],
            acceptedAnswers: ["A"],
          },
        ],
      }),
      "json",
    );

    expect(res.errors).toHaveLength(1);
    expect(res.rows).toHaveLength(2);
    expect(res.rows[0].options).toHaveLength(3);
    expect(res.rows[0].acceptedAnswers).toEqual(["TRUE"]);
    expect(res.rows[1].options).toEqual([
      { key: "A", label: "timber" },
      { key: "B", label: "steel" },
    ]);
    expect(res.rows[1].acceptedAnswers).toEqual(["A"]);
    expect(res.rows[1].maxWords).toBeNull();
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
