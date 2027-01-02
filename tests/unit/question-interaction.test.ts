import { describe, expect, it } from "vitest";
import {
  FALLBACK_TFNG_OPTIONS,
  FALLBACK_YNNG_OPTIONS,
  OPTIONAL_WORD_BANK_TYPES,
  detectAllowOptionReuse,
  extractExpectedSelectionCount,
  formatOptionDisplayLabel,
  getOptionBankSignature,
  groupQuestionBlocks,
  hasActiveWordBank,
  hasEditableOptionBank,
  isKeyOnlyOptionBank,
  parseInstructionRequirements,
  resolveEffectiveOptions,
  resolveQuestionInteraction,
  splitSingleInlineBlank,
  type QuestionInteractionLike,
} from "@/lib/ielts/question-interaction";
import { formatOptionAnswerDisplay } from "@/lib/ielts/exam-policy";
import { QuestionInputSchema } from "@/lib/schemas";

const COMMENTS_A_TO_H = [
  { key: "A", label: "It is too expensive." },
  { key: "B", label: "It is too heavy." },
  { key: "C", label: "The materials are hard to recycle." },
  { key: "D", label: "It has a weak strap." },
  { key: "E", label: "The color fades quickly." },
  { key: "F", label: "It is difficult to store." },
  { key: "G", label: "Replacement parts are scarce." },
  { key: "H", label: "It is noisy in wind." },
];

const MAP_LETTERS_A_TO_E = [
  { key: "A", label: "A" },
  { key: "B", label: "B" },
  { key: "C", label: "C" },
  { key: "D", label: "D" },
  { key: "E", label: "E" },
];

describe("question-interaction grouping & mode resolution", () => {
  it("groups consecutive MATCHING_INFO Q25-Q30 with identical A-H options into one shared_bank block", () => {
    const questions: QuestionInteractionLike[] = [
      { id: "q25", questionNumber: 25, type: "MATCHING_INFO", prompt: "the cycle helmet", options: COMMENTS_A_TO_H },
      { id: "q26", questionNumber: 26, type: "MATCHING_INFO", prompt: "the folding lock", options: COMMENTS_A_TO_H },
      { id: "q27", questionNumber: 27, type: "MATCHING_INFO", prompt: "the rear light", options: COMMENTS_A_TO_H },
    ];

    const blocks = groupQuestionBlocks(questions, {
      instructions: "Choose SIX answers from the box and write the correct letter, A–H, next to Questions 25–30.",
    });

    expect(blocks).toHaveLength(1);
    expect(blocks[0].kind).toBe("shared_bank");
    if (blocks[0].kind === "shared_bank") {
      expect(blocks[0].questionType).toBe("MATCHING_INFO");
      expect(blocks[0].isLegacySingleChoiceBank).toBe(false);
      expect(blocks[0].options).toHaveLength(8);
      expect(blocks[0].isKeyOnlyBank).toBe(false);
      expect(blocks[0].allowReuseHint).toBe(false);
      expect(blocks[0].questions.map((q) => q.question.id)).toEqual(["q25", "q26", "q27"]);
      expect(blocks[0].questions.map((q) => q.indexInGroup)).toEqual([0, 1, 2]);
    }
  });

  it("auto-detects legacy/misclassified SINGLE_CHOICE matching runs without DB migration", () => {
    const legacyMatching: QuestionInteractionLike[] = [
      { id: "q25", questionNumber: 25, type: "SINGLE_CHOICE", prompt: "the cycle helmet", options: COMMENTS_A_TO_H },
      { id: "q26", questionNumber: 26, type: "SINGLE_CHOICE", prompt: "the folding lock", options: COMMENTS_A_TO_H },
    ];
    const blocks = groupQuestionBlocks(legacyMatching);
    expect(blocks).toHaveLength(1);
    expect(blocks[0].kind).toBe("shared_bank");
    if (blocks[0].kind === "shared_bank") {
      expect(blocks[0].isLegacySingleChoiceBank).toBe(true);
      expect(blocks[0].options).toHaveLength(8);
    }

    // 3-option classification repeated 3+ times also groups cleanly
    const threeOptPool = [
      { key: "A", label: "Tutor" },
      { key: "B", label: "Student" },
      { key: "C", label: "Both" },
    ];
    const threeOptBlocks = groupQuestionBlocks([
      { id: "q1", type: "SINGLE_CHOICE", prompt: "Item 1", options: threeOptPool },
      { id: "q2", type: "SINGLE_CHOICE", prompt: "Item 2", options: threeOptPool },
      { id: "q3", type: "SINGLE_CHOICE", prompt: "Item 3", options: threeOptPool },
    ]);
    expect(threeOptBlocks).toHaveLength(1);
    expect(threeOptBlocks[0].kind).toBe("shared_bank");

    // Distinct regular MCQs never group; standalone 6+ option SINGLE_CHOICE becomes dropdown
    const mixedSingles = groupQuestionBlocks([
      {
        id: "m1",
        type: "SINGLE_CHOICE",
        prompt: "What is the topic?",
        options: [
          { key: "A", label: "History" },
          { key: "B", label: "Biology" },
          { key: "C", label: "Physics" },
        ],
      },
      {
        id: "m2",
        type: "SINGLE_CHOICE",
        prompt: "Pick one comment A–H",
        options: COMMENTS_A_TO_H,
      },
    ]);
    expect(mixedSingles).toHaveLength(2);
    expect(mixedSingles[0].kind === "single" && mixedSingles[0].interactionMode).toBe("radio");
    expect(mixedSingles[1].kind === "single" && mixedSingles[1].interactionMode).toBe("dropdown");
  });

  it("never groups unfilled placeholder SINGLE_CHOICE stubs in builder mode, while grouping blank MATCHING_INFO runs", () => {
    const emptyStubs = [
      { key: "A", label: "" },
      { key: "B", label: "" },
      { key: "C", label: "" },
      { key: "D", label: "" },
    ];
    const singleStubs = groupQuestionBlocks(
      [
        { _uid: "s1", type: "SINGLE_CHOICE", prompt: "Q1", options: emptyStubs },
        { _uid: "s2", type: "SINGLE_CHOICE", prompt: "Q2", options: emptyStubs },
      ],
      { mode: "builder" },
    );
    expect(singleStubs.every((b) => b.kind === "single")).toBe(true);

    const matchingStubs = groupQuestionBlocks(
      [
        { _uid: "m1", type: "MATCHING_INFO", prompt: "Q1", options: emptyStubs },
        { _uid: "m2", type: "MATCHING_INFO", prompt: "Q2", options: emptyStubs },
      ],
      { mode: "builder" },
    );
    expect(matchingStubs).toHaveLength(1);
    expect(matchingStubs[0].kind).toBe("shared_bank");
  });

  it("handles word-bank SUMMARY_COMPLETION, key-only DIAGRAM_LABEL, and inline-blank completion cleanly", () => {
    const wordBank = [
      { key: "A", label: "courtyards" },
      { key: "B", label: "turbines" },
      { key: "C", label: "pipelines" },
    ];
    const summaryBlocks = groupQuestionBlocks([
      { id: "s1", type: "SUMMARY_COMPLETION", prompt: "Architects built shaded ______ for airflow.", options: wordBank },
      { id: "s2", type: "SUMMARY_COMPLETION", prompt: "Modern plants rely on ______.", options: wordBank },
    ]);
    expect(summaryBlocks).toHaveLength(1);
    expect(summaryBlocks[0].kind).toBe("shared_bank");
    if (summaryBlocks[0].kind === "shared_bank") {
      expect(summaryBlocks[0].questions[0].inlineBlank).toEqual({
        before: "Architects built shaded ",
        after: " for airflow.",
        marker: "______",
      });
    }

    const mapBlocks = groupQuestionBlocks([
      { id: "d1", type: "DIAGRAM_LABEL", prompt: "Visitor Desk", options: MAP_LETTERS_A_TO_E },
      { id: "d2", type: "DIAGRAM_LABEL", prompt: "Bike Shed", options: MAP_LETTERS_A_TO_E },
    ]);
    expect(mapBlocks).toHaveLength(1);
    expect(mapBlocks[0].kind === "shared_bank" && mapBlocks[0].isKeyOnlyBank).toBe(true);
    expect(isKeyOnlyOptionBank(MAP_LETTERS_A_TO_E)).toBe(true);
    expect(formatOptionDisplayLabel({ key: "A", label: "A" }, true)).toBe("A");
    expect(formatOptionDisplayLabel({ key: "A", label: "Too expensive" }, false)).toBe(
      "A — Too expensive",
    );

    // Without word bank, single blank -> inline_gap; 0 or 2+ blanks -> text_input
    expect(
      resolveQuestionInteraction({
        type: "SUMMARY_COMPLETION",
        prompt: "Fill the ______ gap.",
        options: [],
      }),
    ).toBe("inline_gap");
    expect(
      resolveQuestionInteraction({
        type: "FILL_BLANK",
        prompt: "Two ___ blanks ___ here.",
        options: [],
      }),
    ).toBe("text_input");
    expect(splitSingleInlineBlank("Item [12] in the hall")).toEqual({
      before: "Item ",
      after: " in the hall",
      marker: "[12]",
    });
    expect(splitSingleInlineBlank("Label [___] here")).toEqual({
      before: "Label ",
      after: " here",
      marker: "[___]",
    });
  });

  it("detects option reuse hints, verdict fallbacks, expected selection counts, and option-bank helpers", () => {
    expect(detectAllowOptionReuse(6, 4)).toBe(true);
    expect(
      detectAllowOptionReuse(4, 6, "NB You may use any letter more than once."),
    ).toBe(true);
    expect(detectAllowOptionReuse(4, 6, "Bạn có thể dùng nhiều hơn một lần.")).toBe(true);
    expect(detectAllowOptionReuse(6, 8, "Choose SIX answers from the box A–H.")).toBe(false);

    expect(resolveEffectiveOptions("TRUE_FALSE_NOT_GIVEN", [])).toEqual(FALLBACK_TFNG_OPTIONS);
    expect(resolveEffectiveOptions("YES_NO_NOT_GIVEN", [])).toEqual(FALLBACK_YNNG_OPTIONS);

    expect(extractExpectedSelectionCount("Choose TWO letters, A–E.")).toBe(2);
    expect(extractExpectedSelectionCount("Chọn 3 đáp án đúng nhất.")).toBe(3);
    expect(extractExpectedSelectionCount("Which day is cheapest?")).toBeNull();

    expect(OPTIONAL_WORD_BANK_TYPES.has("SUMMARY_COMPLETION")).toBe(true);
    expect(OPTIONAL_WORD_BANK_TYPES.has("DIAGRAM_LABEL")).toBe(true);
    expect(OPTIONAL_WORD_BANK_TYPES.has("TABLE_COMPLETION")).toBe(true);
    expect(hasEditableOptionBank("SUMMARY_COMPLETION", [])).toBe(false);
    expect(hasEditableOptionBank("SUMMARY_COMPLETION", [{ key: "A", label: "" }])).toBe(true);
    expect(hasActiveWordBank("SUMMARY_COMPLETION", [{ key: "A", label: "one" }])).toBe(false);
    expect(hasActiveWordBank("SUMMARY_COMPLETION", MAP_LETTERS_A_TO_E)).toBe(true);
    expect(getOptionBankSignature(COMMENTS_A_TO_H)).not.toBeNull();

    expect(formatOptionAnswerDisplay("B", COMMENTS_A_TO_H)).toBe("B — It is too heavy.");
    expect(formatOptionAnswerDisplay("A, B", COMMENTS_A_TO_H)).toBe(
      "A — It is too expensive., B — It is too heavy.",
    );
    expect(formatOptionAnswerDisplay("C", MAP_LETTERS_A_TO_E)).toBe("C");
  });

  it("enforces schema validation on optional word banks when options are present", () => {
    expect(
      QuestionInputSchema.safeParse({
        type: "SUMMARY_COMPLETION",
        prompt: "Fill ______",
        options: [],
        acceptedAnswers: ["solar"],
      }).success,
    ).toBe(true);

    expect(
      QuestionInputSchema.safeParse({
        type: "SUMMARY_COMPLETION",
        prompt: "Fill ______",
        options: [{ key: "A", label: "Only one" }],
        acceptedAnswers: ["A"],
      }).success,
    ).toBe(false);

    expect(
      QuestionInputSchema.safeParse({
        type: "DIAGRAM_LABEL",
        prompt: "Map point",
        options: [
          { key: "A", label: "North" },
          { key: "a", label: "South" },
        ],
        acceptedAnswers: ["A"],
      }).success,
    ).toBe(false);

    expect(
      QuestionInputSchema.safeParse({
        type: "DIAGRAM_LABEL",
        prompt: "Map point",
        options: MAP_LETTERS_A_TO_E,
        acceptedAnswers: ["C"],
      }).success,
    ).toBe(true);
  });

  it("splits multi-range IELTS instructions into separate badge-prefixed requirement lines", () => {
    const multiRange = [
      "Questions 21 and 22: Choose TWO letters, A–E.",
      "Questions 23 and 24: Choose TWO letters, A–E.",
      "Questions 25–30: What comment do the students make about the development of each of the following items of sporting equipment? Choose SIX answers from the box and write the correct letter, A–H, next to Questions 25–30.",
    ].join("\n");

    const parsed = parseInstructionRequirements(multiRange);
    expect(parsed).toHaveLength(3);
    expect(parsed[0]).toMatchObject({
      badgeLabel: "Questions 21–22",
      rangeStart: 21,
      rangeEnd: 22,
      body: "Choose TWO letters, A–E.",
    });
    expect(parsed[1]).toMatchObject({
      badgeLabel: "Questions 23–24",
      rangeStart: 23,
      rangeEnd: 24,
      body: "Choose TWO letters, A–E.",
    });
    expect(parsed[2]).toMatchObject({
      badgeLabel: "Questions 25–30",
      rangeStart: 25,
      rangeEnd: 30,
    });
    expect(parsed[2].body).toContain("Choose SIX answers from the box");

    // Multi-line continuation stays attached to its range badge; Vietnamese prefixes work too
    const multiLineVi = [
      "Câu 1–5:",
      "Hoàn thành ghi chú dưới đây.",
      "Chỉ viết MỘT TỪ cho mỗi đáp án.",
      "Câu 6 và 7: Chọn HAI chữ cái, A–E.",
    ].join("\n");
    const viParsed = parseInstructionRequirements(multiLineVi);
    expect(viParsed).toHaveLength(2);
    expect(viParsed[0]).toMatchObject({
      badgeLabel: "Câu 1–5",
      rangeStart: 1,
      rangeEnd: 5,
      body: "Hoàn thành ghi chú dưới đây.\nChỉ viết MỘT TỪ cho mỗi đáp án.",
    });
    expect(viParsed[1]).toMatchObject({
      badgeLabel: "Câu 6–7",
      rangeStart: 6,
      rangeEnd: 7,
      body: "Chọn HAI chữ cái, A–E.",
    });

    // Plain instructions and prose sentences starting with "Questions 1-10 are..." do not get false badges
    const plain = parseInstructionRequirements(
      "Questions 1–10 are based on the passage.\nWrite ONE WORD ONLY for each answer.",
    );
    expect(plain).toHaveLength(1);
    expect(plain[0].badgeLabel).toBeNull();
  });
});
