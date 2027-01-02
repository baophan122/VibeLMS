import { describe, expect, it } from "vitest";
import {
  computeSequentialQuestionNumbers,
  detectSplitMultipleChoiceRuns,
  formatQuestionNumberTag,
  getQuestionMarkSpan,
  getQuestionNumberSpan,
  mergeSplitMultipleChoiceList,
  stripSplitAnswerSuffix,
} from "@/lib/ielts/question-numbering";
import { gradeQuestionAnswer } from "@/lib/ielts/answer-grader";
import {
  IELTS_AI_CONVERSION_PROMPT,
  buildIeltsApiPayload,
  parseIeltsTestJson,
  parseIeltsTestText,
} from "@/lib/ielts/test-importer";
import { IeltsTestInputSchema } from "@/lib/schemas";

const FIVE_OPTIONS = [
  { key: "A", label: "low cost" },
  { key: "B", label: "bright colours" },
  { key: "C", label: "lightweight frame" },
  { key: "D", label: "long battery life" },
  { key: "E", label: "waterproof casing" },
];

describe("question-numbering helpers", () => {
  it("computes mark spans only for MULTIPLE_CHOICE with points >= 2 and clamps to 6", () => {
    expect(getQuestionMarkSpan({ type: "MULTIPLE_CHOICE", points: 2 })).toBe(2);
    expect(getQuestionMarkSpan({ type: "MULTIPLE_CHOICE", points: "3" })).toBe(3);
    expect(getQuestionMarkSpan({ type: "MULTIPLE_CHOICE", points: 9 })).toBe(6);
    expect(getQuestionMarkSpan({ type: "MULTIPLE_CHOICE", points: 1 })).toBe(1);
    expect(getQuestionMarkSpan({ type: "MULTIPLE_CHOICE", points: "1" })).toBe(1);
    expect(getQuestionMarkSpan({ type: "MULTIPLE_CHOICE", points: null })).toBe(1);
    expect(getQuestionMarkSpan({ type: "MULTIPLE_CHOICE", points: "NaN" })).toBe(1);
    expect(getQuestionMarkSpan({ type: "SINGLE_CHOICE", points: 2 })).toBe(1);
    expect(getQuestionMarkSpan({ type: "FILL_BLANK", points: 2 })).toBe(1);
    expect(getQuestionMarkSpan({ type: "FREE_WRITING", points: 9 })).toBe(1);
  });

  it("formats question number spans with en-dash and falls back cleanly", () => {
    expect(
      getQuestionNumberSpan({ type: "SINGLE_CHOICE", questionNumber: 20, points: 1 }, 1),
    ).toEqual({
      start: 20,
      end: 20,
      spanCount: 1,
      label: "20",
      prefixedLabel: "Q20",
      numbers: [20],
    });

    expect(
      getQuestionNumberSpan({ type: "MULTIPLE_CHOICE", questionNumber: 21, points: 2 }, 1),
    ).toEqual({
      start: 21,
      end: 22,
      spanCount: 2,
      label: "21\u201322",
      prefixedLabel: "Q21\u201322",
      numbers: [21, 22],
    });

    expect(
      getQuestionNumberSpan({ type: "MULTIPLE_CHOICE", questionNumber: null, points: "3" }, 25),
    ).toEqual({
      start: 25,
      end: 27,
      spanCount: 3,
      label: "25\u201327",
      prefixedLabel: "Q25\u201327",
      numbers: [25, 26, 27],
    });
  });

  it("advances sequential question numbers by +spanCount", () => {
    const spans = computeSequentialQuestionNumbers(
      [
        { type: "SINGLE_CHOICE", points: 1 },
        { type: "MULTIPLE_CHOICE", points: 2 },
        { type: "MULTIPLE_CHOICE", points: "2" },
        { type: "MATCHING_INFO", points: 1 },
      ],
      20,
    );
    expect(spans.map((s) => s.prefixedLabel)).toEqual([
      "Q20",
      "Q21\u201322",
      "Q23\u201324",
      "Q25",
    ]);
    expect(spans.map((s) => s.start)).toEqual([20, 21, 23, 25]);
  });

  it("strips English and Vietnamese AI split-answer suffixes while keeping real prompt text", () => {
    expect(stripSplitAnswerSuffix("Which TWO features are mentioned? (First answer)")).toBe(
      "Which TWO features are mentioned?",
    );
    expect(stripSplitAnswerSuffix("Which TWO features are mentioned? (Second answer)")).toBe(
      "Which TWO features are mentioned?",
    );
    expect(stripSplitAnswerSuffix("Which TWO features are mentioned (Third answer)?")).toBe(
      "Which TWO features are mentioned?",
    );
    expect(stripSplitAnswerSuffix("Choose TWO letters (Answer 1)")).toBe("Choose TWO letters");
    expect(stripSplitAnswerSuffix("Choose TWO letters (2nd answer)")).toBe("Choose TWO letters");
    expect(stripSplitAnswerSuffix("Choose TWO letters (Part 1/2)")).toBe("Choose TWO letters");
    expect(stripSplitAnswerSuffix("Which TWO points? (Đáp án thứ nhất)")).toBe(
      "Which TWO points?",
    );
    expect(stripSplitAnswerSuffix("Which TWO points? (Đáp án thứ hai)")).toBe(
      "Which TWO points?",
    );
    expect(stripSplitAnswerSuffix("Which TWO points? (Đáp án 2)")).toBe("Which TWO points?");
    // Preserves legitimate parenthetical instructions
    expect(stripSplitAnswerSuffix("Which TWO features are mentioned? (Choose TWO letters)")).toBe(
      "Which TWO features are mentioned? (Choose TWO letters)",
    );
  });

  it("detects and merges duplicate-key MULTIPLE_CHOICE split runs", () => {
    const items = [
      {
        questionNumber: 20,
        type: "SINGLE_CHOICE",
        prompt: "What is the main topic?",
        options: FIVE_OPTIONS.slice(0, 3),
        acceptedAnswers: ["A"],
        points: 1,
      },
      {
        questionNumber: 21,
        type: "MULTIPLE_CHOICE",
        prompt: "Which TWO features do both students like? (First answer)",
        options: FIVE_OPTIONS,
        acceptedAnswers: ["C", "E"],
        points: 1,
      },
      {
        questionNumber: 22,
        type: "MULTIPLE_CHOICE",
        prompt: "Which TWO features do both students like? (Second answer)",
        options: FIVE_OPTIONS,
        acceptedAnswers: ["E", "C"],
        points: 1,
      },
      {
        questionNumber: 23,
        type: "SINGLE_CHOICE",
        prompt: "What will they do next?",
        options: FIVE_OPTIONS.slice(0, 3),
        acceptedAnswers: ["B"],
        points: 1,
      },
    ];

    const runs = detectSplitMultipleChoiceRuns(items);
    expect(runs).toEqual([
      {
        startIdx: 1,
        endIdx: 2,
        mergedPrompt: "Which TWO features do both students like?",
        mergedPoints: 2,
        mergedAcceptedAnswers: ["C", "E"],
      },
    ]);

    const merged = mergeSplitMultipleChoiceList(items);
    expect(merged.mergedCount).toBe(1);
    expect(merged.items).toHaveLength(3);
    expect(merged.items[1]).toMatchObject({
      questionNumber: 21,
      type: "MULTIPLE_CHOICE",
      prompt: "Which TWO features do both students like?",
      acceptedAnswers: ["C", "E"],
      points: 2,
    });
  });

  it("detects and merges distinct-key SINGLE_CHOICE pairs with explicit split suffixes", () => {
    const items = [
      {
        questionNumber: 21,
        type: "SINGLE_CHOICE",
        prompt: "Which TWO problems are mentioned? (First answer)",
        options: FIVE_OPTIONS,
        acceptedAnswers: ["C"],
        points: 1,
      },
      {
        questionNumber: 22,
        type: "SINGLE_CHOICE",
        prompt: "Which TWO problems are mentioned? (Second answer)",
        options: FIVE_OPTIONS,
        acceptedAnswers: ["E"],
        points: 1,
      },
    ];

    const runs = detectSplitMultipleChoiceRuns(items);
    expect(runs).toHaveLength(1);
    expect(runs[0]).toMatchObject({
      startIdx: 0,
      endIdx: 1,
      mergedPrompt: "Which TWO problems are mentioned?",
      mergedPoints: 2,
      mergedAcceptedAnswers: ["C", "E"],
    });

    const merged = mergeSplitMultipleChoiceList(items);
    expect(merged.items).toHaveLength(1);
    expect(merged.items[0]).toMatchObject({
      questionNumber: 21,
      type: "MULTIPLE_CHOICE",
      prompt: "Which TWO problems are mentioned?",
      acceptedAnswers: ["C", "E"],
      points: 2,
    });
  });

  it("does not merge unrelated MATCHING_INFO or distinct SINGLE_CHOICE questions", () => {
    const matchingItems = [
      {
        type: "MATCHING_INFO",
        prompt: "the cycle helmet",
        options: FIVE_OPTIONS,
        acceptedAnswers: ["B"],
      },
      {
        type: "MATCHING_INFO",
        prompt: "the folding lock",
        options: FIVE_OPTIONS,
        acceptedAnswers: ["A"],
      },
    ];
    expect(detectSplitMultipleChoiceRuns(matchingItems)).toEqual([]);

    const unrelatedSingles = [
      {
        type: "SINGLE_CHOICE",
        prompt: "Choose the correct letter.",
        options: FIVE_OPTIONS,
        acceptedAnswers: ["A"],
      },
      {
        type: "SINGLE_CHOICE",
        prompt: "Choose the correct letter.",
        options: FIVE_OPTIONS,
        acceptedAnswers: ["B"],
      },
    ];
    // No explicit split-answer suffix -> must not falsely merge
    expect(detectSplitMultipleChoiceRuns(unrelatedSingles)).toEqual([]);
  });

  it("never merges distinct MULTIPLE_CHOICE items with different option texts or already-unified points (#6)", () => {
    const distinctBanks = [
      {
        questionNumber: 21,
        type: "MULTIPLE_CHOICE",
        prompt: "Choose TWO letters, A–E.",
        options: [
          { key: "A", label: "solar panels" },
          { key: "B", label: "wind turbines" },
          { key: "C", label: "tidal barriers" },
          { key: "D", label: "geothermal wells" },
          { key: "E", label: "biomass boilers" },
        ],
        acceptedAnswers: ["A", "C"],
        points: 1,
      },
      {
        questionNumber: 23,
        type: "MULTIPLE_CHOICE",
        prompt: "Choose TWO letters, A–E.",
        options: [
          { key: "A", label: "lower fares" },
          { key: "B", label: "longer routes" },
          { key: "C", label: "quieter buses" },
          { key: "D", label: "wider lanes" },
          { key: "E", label: "night services" },
        ],
        acceptedAnswers: ["A", "C"],
        points: 1,
      },
    ];
    expect(detectSplitMultipleChoiceRuns(distinctBanks)).toEqual([]);

    // Already-unified items (points >= acceptedAnswers.length) without split suffixes must not merge
    const alreadyUnified = [
      {
        questionNumber: 21,
        type: "MULTIPLE_CHOICE",
        prompt: "Choose TWO letters, A–E.",
        options: FIVE_OPTIONS,
        acceptedAnswers: ["C", "E"],
        points: 2,
      },
      {
        questionNumber: 23,
        type: "MULTIPLE_CHOICE",
        prompt: "Choose TWO letters, A–E.",
        options: FIVE_OPTIONS,
        acceptedAnswers: ["C", "E"],
        points: 2,
      },
    ];
    expect(detectSplitMultipleChoiceRuns(alreadyUnified)).toEqual([]);

    // Explicit split suffixes still merge even if points was already 2
    const explicitSuffixWithPoints = [
      {
        questionNumber: 21,
        type: "MULTIPLE_CHOICE",
        prompt: "Which TWO features? (First answer)",
        options: FIVE_OPTIONS,
        acceptedAnswers: ["C", "E"],
        points: 2,
      },
      {
        questionNumber: 22,
        type: "MULTIPLE_CHOICE",
        prompt: "Which TWO features? (Second answer)",
        options: FIVE_OPTIONS,
        acceptedAnswers: ["C", "E"],
        points: 2,
      },
    ];
    expect(detectSplitMultipleChoiceRuns(explicitSuffixWithPoints)).toHaveLength(1);
  });

  it("preserves two distinct generic-stem MCQs with different option texts during parseIeltsTestJson (#6)", () => {
    const json = JSON.stringify({
      title: "Distinct Multi-Answer MCQs",
      module: "ACADEMIC",
      sections: [
        {
          skill: "LISTENING",
          durationMin: 30,
          groups: [
            {
              title: "Part 3",
              questions: [
                {
                  questionNumber: 21,
                  type: "MULTIPLE_CHOICE",
                  prompt: "Choose TWO letters.",
                  options: [
                    { key: "A", label: "low cost" },
                    { key: "B", label: "fast shipping" },
                    { key: "C", label: "long warranty" },
                    { key: "D", label: "local support" },
                    { key: "E", label: "free repairs" },
                  ],
                  acceptedAnswers: ["A", "C"],
                  points: 2,
                },
                {
                  questionNumber: 23,
                  type: "MULTIPLE_CHOICE",
                  prompt: "Choose TWO letters.",
                  options: [
                    { key: "A", label: "morning shift" },
                    { key: "B", label: "evening shift" },
                    { key: "C", label: "weekend cover" },
                    { key: "D", label: "remote desk" },
                    { key: "E", label: "field audit" },
                  ],
                  acceptedAnswers: ["A", "C"],
                  points: 2,
                },
              ],
            },
          ],
        },
      ],
    });

    const parsed = parseIeltsTestJson(json);
    expect(parsed.errors).toEqual([]);
    const qs = parsed.test!.sections[0].groups[0].questions;
    expect(qs).toHaveLength(2);
    expect(qs.map((q) => q.questionNumber)).toEqual([21, 23]);
  });

  it("formats localized question number tags cleanly in EN and VI (#13)", () => {
    expect(formatQuestionNumberTag(5, "Q{num}")).toBe("Q5");
    expect(formatQuestionNumberTag("21\u201322", "Q{num}")).toBe("Q21\u201322");
    expect(formatQuestionNumberTag(5, "Câu {num}")).toBe("Câu 5");
    expect(formatQuestionNumberTag("21\u201322", "Câu {num}")).toBe("Câu 21\u201322");
  });
});

describe("importer auto-merge & AI conversion prompt", () => {
  it("auto-merges duplicate-key and distinct-key split multi-answer questions in parseIeltsTestJson", () => {
    const json = JSON.stringify({
      title: "Listening Part 3 Split Unification",
      module: "ACADEMIC",
      sections: [
        {
          skill: "LISTENING",
          durationMin: 30,
          groups: [
            {
              title: "Part 3 — Prototype Review",
              instructions: "Questions 21–24: Choose TWO letters, A–E.",
              questions: [
                {
                  questionNumber: 21,
                  type: "MULTIPLE_CHOICE",
                  prompt: "Which TWO features do both students like? (First answer)",
                  options: FIVE_OPTIONS,
                  acceptedAnswers: ["C", "E"],
                  points: 1,
                },
                {
                  questionNumber: 22,
                  type: "MULTIPLE_CHOICE",
                  prompt: "Which TWO features do both students like? (Second answer)",
                  options: FIVE_OPTIONS,
                  acceptedAnswers: ["C", "E"],
                  points: 1,
                },
                {
                  questionNumber: 23,
                  type: "SINGLE_CHOICE",
                  prompt: "Which TWO improvements are agreed? (First answer)",
                  options: FIVE_OPTIONS,
                  acceptedAnswers: ["A"],
                  points: 1,
                },
                {
                  questionNumber: 24,
                  type: "SINGLE_CHOICE",
                  prompt: "Which TWO improvements are agreed? (Second answer)",
                  options: FIVE_OPTIONS,
                  acceptedAnswers: ["D"],
                  points: 1,
                },
                {
                  questionNumber: 25,
                  type: "SINGLE_CHOICE",
                  prompt: "When is the final presentation?",
                  options: [
                    { key: "A", label: "Monday" },
                    { key: "B", label: "Tuesday" },
                    { key: "C", label: "Friday" },
                  ],
                  acceptedAnswers: ["B"],
                  points: 1,
                },
              ],
            },
          ],
        },
      ],
    });

    const parsed = parseIeltsTestJson(json);
    expect(parsed.errors).toEqual([]);
    const qs = parsed.test!.sections[0].groups[0].questions;
    expect(qs).toHaveLength(3);

    expect(qs[0]).toMatchObject({
      questionNumber: 21,
      type: "MULTIPLE_CHOICE",
      prompt: "Which TWO features do both students like?",
      acceptedAnswersText: "C | E",
      points: "2",
    });
    expect(qs[1]).toMatchObject({
      questionNumber: 23,
      type: "MULTIPLE_CHOICE",
      prompt: "Which TWO improvements are agreed?",
      acceptedAnswersText: "A | D",
      points: "2",
    });
    expect(qs[2]).toMatchObject({
      questionNumber: 25,
      type: "SINGLE_CHOICE",
      points: "1",
    });

    const payload = buildIeltsApiPayload(parsed.test!);
    expect(IeltsTestInputSchema.safeParse(payload).success).toBe(true);
    expect(payload.sections[0].groups[0].questions[0]).toMatchObject({
      questionNumber: 21,
      type: "MULTIPLE_CHOICE",
      acceptedAnswers: ["C", "E"],
      points: 2,
    });
  });

  it("advances running question number by +2 after an unnumbered 2-point MULTIPLE_CHOICE in JSON", () => {
    const json = JSON.stringify({
      title: "Unnumbered Multi-Answer Span",
      module: "ACADEMIC",
      sections: [
        {
          skill: "LISTENING",
          durationMin: 30,
          groups: [
            {
              title: "Part 3",
              questions: [
                {
                  questionNumber: 21,
                  type: "MULTIPLE_CHOICE",
                  prompt: "Which TWO options?",
                  options: FIVE_OPTIONS,
                  acceptedAnswers: ["C", "E"],
                  points: 2,
                },
                {
                  type: "SINGLE_CHOICE",
                  prompt: "Next single question?",
                  options: FIVE_OPTIONS.slice(0, 3),
                  acceptedAnswers: ["A"],
                },
              ],
            },
          ],
        },
      ],
    });

    const parsed = parseIeltsTestJson(json);
    expect(parsed.errors).toEqual([]);
    const qs = parsed.test!.sections[0].groups[0].questions;
    expect(qs.map((q) => q.questionNumber)).toEqual([21, 23]);
  });

  it("auto-merges split multi-answer questions in parseIeltsTestText", () => {
    const raw = `Title: Plain Text Split MCQ Test
Module: Academic

# Listening (30m)
## Part 3 — Research Discussion
### Questions 21-22 (SINGLE_CHOICE)
21. Which TWO features do they praise? (First answer)
A. low cost
B. bright colours
C. lightweight frame
D. long battery life
E. waterproof casing
22. Which TWO features do they praise? (Second answer)
A. low cost
B. bright colours
C. lightweight frame
D. long battery life
E. waterproof casing

Answers:
21. C
22. E
`;

    const parsed = parseIeltsTestText(raw);
    expect(parsed.errors).toEqual([]);
    const qs = parsed.test!.sections[0].groups[0].questions;
    expect(qs).toHaveLength(1);
    expect(qs[0]).toMatchObject({
      questionNumber: 21,
      type: "MULTIPLE_CHOICE",
      prompt: "Which TWO features do they praise?",
      acceptedAnswersText: "C | E",
      points: "2",
    });
  });

  it("updates IELTS_AI_CONVERSION_PROMPT with a concrete 2-mark MULTIPLE_CHOICE example and forbids splitting", () => {
    expect(IELTS_AI_CONVERSION_PROMPT).toContain('"type": "MULTIPLE_CHOICE"');
    expect(IELTS_AI_CONVERSION_PROMPT).toContain('"questionNumber": 21');
    expect(IELTS_AI_CONVERSION_PROMPT).toContain('"acceptedAnswers": ["C", "E"]');
    expect(IELTS_AI_CONVERSION_PROMPT).toContain('"points": 2');
    expect(IELTS_AI_CONVERSION_PROMPT).toContain('"questionNumber": 23');
    expect(IELTS_AI_CONVERSION_PROMPT).toContain('NEVER split into separate "(First answer)"');
    expect(IELTS_AI_CONVERSION_PROMPT).toContain("ALWAYS create ONE MULTIPLE_CHOICE question");
  });
});

describe("gradeQuestionAnswer partial credit for unified MULTIPLE_CHOICE", () => {
  const twoMarkMcq = {
    type: "MULTIPLE_CHOICE",
    points: 2,
    acceptedAnswers: ["C", "E"],
    options: FIVE_OPTIONS,
  };

  it("awards 0/2 for unanswered or completely wrong selections", () => {
    expect(gradeQuestionAnswer(twoMarkMcq, { selectedOptions: [] })).toMatchObject({
      isCorrect: false,
      score: 0,
      maxScore: 2,
    });
    expect(gradeQuestionAnswer(twoMarkMcq, { selectedOptions: ["A", "B"] })).toMatchObject({
      isCorrect: false,
      score: 0,
      maxScore: 2,
    });
  });

  it("awards 1/2 partial credit when exactly one required answer is matched", () => {
    expect(gradeQuestionAnswer(twoMarkMcq, { selectedOptions: ["C"] })).toMatchObject({
      isCorrect: false,
      score: 1,
      maxScore: 2,
    });
    expect(gradeQuestionAnswer(twoMarkMcq, { selectedOptions: ["C", "A"] })).toMatchObject({
      isCorrect: false,
      score: 1,
      maxScore: 2,
    });
  });

  it("awards full 2/2 regardless of selection order", () => {
    expect(gradeQuestionAnswer(twoMarkMcq, { selectedOptions: ["E", "C"] })).toMatchObject({
      isCorrect: true,
      score: 2,
      maxScore: 2,
    });
  });

  it("applies over-selection penalty when selecting more options than required", () => {
    // 2 correct - 1 excess = 1/2
    expect(gradeQuestionAnswer(twoMarkMcq, { selectedOptions: ["C", "E", "A"] })).toMatchObject({
      isCorrect: false,
      score: 1,
      maxScore: 2,
    });
    // 2 correct - 2 excess = 0/2
    expect(
      gradeQuestionAnswer(twoMarkMcq, { selectedOptions: ["C", "E", "A", "B"] }),
    ).toMatchObject({
      isCorrect: false,
      score: 0,
      maxScore: 2,
    });
  });

  it("supports 3-mark MULTIPLE_CHOICE partial credit cleanly", () => {
    const threeMarkMcq = {
      type: "MULTIPLE_CHOICE",
      points: 3,
      acceptedAnswers: ["A", "C", "E"],
      options: FIVE_OPTIONS,
    };
    expect(gradeQuestionAnswer(threeMarkMcq, { selectedOptions: ["A", "E"] })).toMatchObject({
      isCorrect: false,
      score: 2,
      maxScore: 3,
    });
    expect(gradeQuestionAnswer(threeMarkMcq, { selectedOptions: ["A", "C", "E"] })).toMatchObject({
      isCorrect: true,
      score: 3,
      maxScore: 3,
    });
  });
});
