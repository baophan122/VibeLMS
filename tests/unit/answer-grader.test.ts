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

  it("scores multi-select MULTIPLE_CHOICE accurately", () => {
    const correct = gradeQuestionAnswer(
      { type: "MULTIPLE_CHOICE", points: 2, acceptedAnswers: ["A", "C"] },
      { selectedOptions: ["c", "a"] },
    );
    expect(correct.isCorrect).toBe(true);
    expect(correct.score).toBe(2);

    const partial = gradeQuestionAnswer(
      { type: "MULTIPLE_CHOICE", points: 2, acceptedAnswers: ["A", "C"] },
      { selectedOptions: ["A"] },
    );
    expect(partial.isCorrect).toBe(false);
    expect(partial.score).toBe(0);
  });

  it("scores TRUE_FALSE_NOT_GIVEN and leaves FREE_WRITING manual", () => {
    expect(
      gradeQuestionAnswer(
        { type: "TRUE_FALSE_NOT_GIVEN", points: 1, acceptedAnswers: ["NOT GIVEN"] },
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
});
