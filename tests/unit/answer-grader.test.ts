import { describe, it, expect } from "vitest";
import { gradeQuestionAnswer, countWords } from "@/lib/ielts/answer-grader";

describe("answer-grader", () => {
  it("normalizes whitespace, punctuation, case, and smart quotes", () => {
    const res = gradeQuestionAnswer(
      { type: "SHORT_ANSWER", points: 1, maxWords: 3, acceptedAnswers: ["solar energy"] },
      { responseText: "   Solar   Energy.  " },
    );
    expect(res.isCorrect).toBe(true);
    expect(res.score).toBe(1);
  });

  it("accepts UK/US spelling variants", () => {
    const res = gradeQuestionAnswer(
      { type: "FILL_BLANK", points: 1, acceptedAnswers: ["urbanisation"] },
      { responseText: "Urbanization" },
    );
    expect(res.isCorrect).toBe(true);
  });

  it("enforces maxWords limit", () => {
    const res = gradeQuestionAnswer(
      { type: "SENTENCE_COMPLETION", points: 1, maxWords: 2, acceptedAnswers: ["public transport"] },
      { responseText: "the public transport" },
    );
    expect(res.isCorrect).toBe(false);
    expect(res.reason).toContain("Exceeded word limit");
  });

  it("scores multi-select MULTIPLE_CHOICE proportionally and resists excess-selection gaming", () => {
    const correct = gradeQuestionAnswer(
      { type: "MULTIPLE_CHOICE", points: 2, acceptedAnswers: ["A", "C"] },
      { selectedOptions: ["c", "a"] },
    );
    expect(correct.isCorrect).toBe(true);
    expect(correct.score).toBe(2);

    // 1 of 2 correct on a 2-point "Choose TWO" awards proportional 1/2 credit
    const partial = gradeQuestionAnswer(
      { type: "MULTIPLE_CHOICE", points: 2, acceptedAnswers: ["A", "C"] },
      { selectedOptions: ["A"] },
    );
    expect(partial.isCorrect).toBe(false);
    expect(partial.score).toBe(1);

    // Selecting excess options penalizes gaming (2 right - 1 excess = 1/2; 2 right - 2 excess = 0)
    const excessOne = gradeQuestionAnswer(
      { type: "MULTIPLE_CHOICE", points: 2, acceptedAnswers: ["A", "C"] },
      { selectedOptions: ["A", "B", "C"] },
    );
    expect(excessOne.isCorrect).toBe(false);
    expect(excessOne.score).toBe(1);

    const excessAll = gradeQuestionAnswer(
      { type: "MULTIPLE_CHOICE", points: 2, acceptedAnswers: ["A", "C"] },
      { selectedOptions: ["A", "B", "C", "D"] },
    );
    expect(excessAll.isCorrect).toBe(false);
    expect(excessAll.score).toBe(0);

    // Single-point multi-select (points < expected.length) stays all-or-nothing
    const singlePointPartial = gradeQuestionAnswer(
      { type: "MULTIPLE_CHOICE", points: 1, acceptedAnswers: ["A", "C"] },
      { selectedOptions: ["A"] },
    );
    expect(singlePointPartial.isCorrect).toBe(false);
    expect(singlePointPartial.score).toBe(0);

    // Comma-delimited accepted answer strings split cleanly
    const commaKey = gradeQuestionAnswer(
      { type: "MULTIPLE_CHOICE", points: 2, acceptedAnswers: ["A, C"] },
      { selectedOptions: ["A", "C"] },
    );
    expect(commaKey.isCorrect).toBe(true);
    expect(commaKey.score).toBe(2);
  });

  it("canonicalizes TRUE_FALSE_NOT_GIVEN and YES_NO_NOT_GIVEN shorthands and leaves FREE_WRITING manual", () => {
    expect(
      gradeQuestionAnswer(
        { type: "TRUE_FALSE_NOT_GIVEN", points: 1, acceptedAnswers: ["NOT GIVEN"] },
        { selectedOptions: ["NOT GIVEN"] },
      ).isCorrect,
    ).toBe(true);

    expect(
      gradeQuestionAnswer(
        { type: "TRUE_FALSE_NOT_GIVEN", points: 1, acceptedAnswers: ["T"] },
        { selectedOptions: ["TRUE"] },
      ).isCorrect,
    ).toBe(true);

    expect(
      gradeQuestionAnswer(
        { type: "TRUE_FALSE_NOT_GIVEN", points: 1, acceptedAnswers: ["F"] },
        { responseText: "false" },
      ).isCorrect,
    ).toBe(true);

    expect(
      gradeQuestionAnswer(
        { type: "TRUE_FALSE_NOT_GIVEN", points: 1, acceptedAnswers: ["NG"] },
        { selectedOptions: ["NOT GIVEN"] },
      ).isCorrect,
    ).toBe(true);

    expect(
      gradeQuestionAnswer(
        { type: "YES_NO_NOT_GIVEN", points: 1, acceptedAnswers: ["Y"] },
        { selectedOptions: ["YES"] },
      ).isCorrect,
    ).toBe(true);

    expect(
      gradeQuestionAnswer(
        { type: "YES_NO_NOT_GIVEN", points: 1, acceptedAnswers: ["N"] },
        { selectedOptions: ["NO"] },
      ).isCorrect,
    ).toBe(true);

    expect(
      gradeQuestionAnswer(
        { type: "YES_NO_NOT_GIVEN", points: 1, acceptedAnswers: ["N/G"] },
        { selectedOptions: ["NOT GIVEN"] },
      ).isCorrect,
    ).toBe(true);

    const manual = gradeQuestionAnswer(
      { type: "FREE_WRITING", points: 9, acceptedAnswers: [] },
      { responseText: "An essay response." },
    );
    expect(manual.isObjective).toBe(false);
    expect(manual.score).toBeNull();
  });

  it("counts words reliably", () => {
    expect(countWords("")).toBe(0);
    expect(countWords("   ")).toBe(0);
    expect(countWords("One  two\nthree\tfour.")).toBe(4);
  });

  it("grades word-bank SUMMARY_COMPLETION, DIAGRAM_LABEL, and TABLE_COMPLETION via selectedOptions with bidirectional key<->label matching", () => {
    const bank = [
      { key: "A", label: "solar energy" },
      { key: "B", label: "urbanisation" },
      { key: "C", label: "public transport" },
    ];

    // Standard dropdown/drag selection matching option key
    expect(
      gradeQuestionAnswer(
        {
          type: "SUMMARY_COMPLETION",
          points: 1,
          maxWords: 1,
          options: bank,
          acceptedAnswers: ["A"],
        },
        { selectedOptions: ["A"], responseText: "" },
      ).isCorrect,
    ).toBe(true);

    // Selecting key "A" when teacher stored the label "solar energy" in acceptedAnswers (and bypasses maxWords=1)
    expect(
      gradeQuestionAnswer(
        {
          type: "SUMMARY_COMPLETION",
          points: 1,
          maxWords: 1,
          options: bank,
          acceptedAnswers: ["solar energy"],
        },
        { selectedOptions: ["A"] },
      ).isCorrect,
    ).toBe(true);

    // UK/US spelling tolerance across key<->label match
    expect(
      gradeQuestionAnswer(
        {
          type: "TABLE_COMPLETION",
          points: 1,
          options: bank,
          acceptedAnswers: ["urbanization"],
        },
        { selectedOptions: ["B"] },
      ).isCorrect,
    ).toBe(true);

    // Typing label text when teacher stored key "C"
    expect(
      gradeQuestionAnswer(
        {
          type: "DIAGRAM_LABEL",
          points: 1,
          options: bank,
          acceptedAnswers: ["C"],
        },
        { responseText: "public transport" },
      ).isCorrect,
    ).toBe(true);

    // Defensive selectedOptions fallback even if legacy caller omits options
    expect(
      gradeQuestionAnswer(
        {
          type: "DIAGRAM_LABEL",
          points: 1,
          acceptedAnswers: ["C"],
        },
        { selectedOptions: ["C"], responseText: "" },
      ).isCorrect,
    ).toBe(true);

    // Wrong option key scores 0
    const wrong = gradeQuestionAnswer(
      {
        type: "SUMMARY_COMPLETION",
        points: 1,
        options: bank,
        acceptedAnswers: ["A"],
      },
      { selectedOptions: ["C"] },
    );
    expect(wrong.isCorrect).toBe(false);
    expect(wrong.score).toBe(0);
  });
});
