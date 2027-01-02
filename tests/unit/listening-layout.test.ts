import { describe, expect, it } from "vitest";
import {
  INLINE_EMBEDDABLE_LISTENING_TYPES,
  extractInlineMarkerNumbersFromMarkdown,
  findInlineSlotMatchesInText,
  isPassageRedundantOptionBank,
  matchPureInlineSlotMarker,
  parseInlineListeningNotes,
  resolveListeningGroupLayout,
  type ListeningLayoutQuestionLike,
} from "@/lib/ielts/listening-layout";

const COMMENTS_A_TO_H = [
  { key: "A", label: "It could cause injury." },
  { key: "B", label: "It is too expensive." },
  { key: "C", label: "It is too heavy." },
  { key: "D", label: "The materials are hard to recycle." },
  { key: "E", label: "It has a weak strap." },
  { key: "F", label: "The color fades quickly." },
  { key: "G", label: "It is difficult to store." },
  { key: "H", label: "Replacement parts are scarce." },
];

const MAP_LETTERS_A_TO_E = [
  { key: "A", label: "A" },
  { key: "B", label: "B" },
  { key: "C", label: "C" },
  { key: "D", label: "D" },
  { key: "E", label: "E" },
];

describe("listening-layout inline slot parsing & marker helpers", () => {
  it("recognizes all supported inline blank marker formats while ignoring markdown links", () => {
    const md = [
      "## Easy Life Cleaning Services",
      "",
      "- Basic package: cleaning the [1] throughout the apartment",
      "- Ironing clothes — **[2]** only",
      "- Window wash: ([3]) every month",
      "- Kitchen deep clean: [Q4]",
      "- Floor polish: ______ [5] included",
      "- Fee: £[6] ______ per hour",
      "- See [7](https://example.com) for terms",
    ].join("\n");

    const nums = extractInlineMarkerNumbersFromMarkdown(md);
    expect(Array.from(nums).sort((a, b) => a - b)).toEqual([1, 2, 3, 4, 5, 6]);
    expect(nums.has(7)).toBe(false);

    expect(matchPureInlineSlotMarker("[12]")).toEqual({ number: 12, rawText: "[12]" });
    expect(matchPureInlineSlotMarker("([Q5])")).toEqual({ number: 5, rawText: "([Q5])" });
    expect(matchPureInlineSlotMarker("______ [3]")).toEqual({
      number: 3,
      rawText: "______ [3]",
    });
    expect(matchPureInlineSlotMarker("Cost: [3]")).toBeNull();

    const matches = findInlineSlotMatchesInText(
      "Book ______ [1] or [2] ______ and ignore [9]",
      new Set([1, 2]),
    );
    expect(matches).toEqual([
      { number: 1, start: 5, end: 15, rawText: "______ [1]" },
      { number: 2, start: 19, end: 29, rawText: "[2] ______" },
    ]);
  });

  it("embeds inline Listening completion questions in notes & tables and keeps non-embeddable questions below (hybrid part)", () => {
    const passageText = [
      "## Community Sports Centre",
      "",
      "- Location: [1] Road",
      "- Opening day: **[2]**",
      "",
      "| Activity | Day | Fee |",
      "| --- | --- | --- |",
      "| Swimming | Monday | £([3]) |",
      "| Cycling | [Q4] | ______ [5] |",
    ].join("\n");

    const questions: ListeningLayoutQuestionLike[] = [
      { id: "q1", questionNumber: 1, type: "FILL_BLANK", prompt: "Location", options: [] },
      { id: "q2", questionNumber: 2, type: "SHORT_ANSWER", prompt: "Opening day", options: [] },
      { id: "q3", questionNumber: 3, type: "TABLE_COMPLETION", prompt: "Swimming fee", options: [] },
      { id: "q4", questionNumber: 4, type: "SUMMARY_COMPLETION", prompt: "Cycling day", options: [] },
      {
        id: "q5",
        questionNumber: 5,
        type: "DIAGRAM_LABEL",
        prompt: "Cycling fee",
        options: [
          { key: "A", label: "£10" },
          { key: "B", label: "£15" },
        ],
      },
      {
        id: "q6",
        questionNumber: 6,
        type: "SINGLE_CHOICE",
        prompt: "Which facility is newly renovated?",
        options: [
          { key: "A", label: "The café" },
          { key: "B", label: "The gym" },
          { key: "C", label: "The pool" },
        ],
      },
      {
        id: "q7",
        questionNumber: 7,
        type: "MULTIPLE_CHOICE",
        prompt: "Which TWO items must members bring?",
        points: 2,
        options: [
          { key: "A", label: "Towel" },
          { key: "B", label: "Padlock" },
          { key: "C", label: "Bottle" },
          { key: "D", label: "ID card" },
        ],
      },
    ];

    const res = parseInlineListeningNotes(
      passageText,
      questions,
      (q, i) => q.questionNumber ?? i + 1,
    );

    expect(res.hasInlineNotes).toBe(true);
    expect(Array.from(res.embeddedQuestionIds)).toEqual(["q1", "q2", "q3", "q4", "q5"]);
    expect(Array.from(res.embeddedByNumber.keys())).toEqual([1, 2, 3, 4, 5]);
    expect(res.remainingQuestions.map((q) => q.id)).toEqual(["q6", "q7"]);
  });

  it("activates inline mode for a 1-question embeddable group, but requires >=2 matches when multiple embeddable questions exist", () => {
    const singleEmbedGroup: ListeningLayoutQuestionLike[] = [
      { id: "q1", questionNumber: 1, type: "SENTENCE_COMPLETION", prompt: "City", options: [] },
      {
        id: "q2",
        questionNumber: 2,
        type: "SINGLE_CHOICE",
        prompt: "Pick one",
        options: [
          { key: "A", label: "Yes" },
          { key: "B", label: "No" },
        ],
      },
    ];
    const singleRes = parseInlineListeningNotes(
      "- Departure city: [1]",
      singleEmbedGroup,
      (q, i) => q.questionNumber ?? i + 1,
    );
    expect(singleRes.hasInlineNotes).toBe(true);
    expect(singleRes.embeddedQuestionIds.has("q1")).toBe(true);
    expect(singleRes.remainingQuestions.map((q) => q.id)).toEqual(["q2"]);

    const multiEmbedOnlyOneMatch: ListeningLayoutQuestionLike[] = [
      { id: "q1", questionNumber: 1, type: "FILL_BLANK", prompt: "Name", options: [] },
      { id: "q2", questionNumber: 2, type: "FILL_BLANK", prompt: "Phone", options: [] },
      { id: "q3", questionNumber: 3, type: "FILL_BLANK", prompt: "Email", options: [] },
    ];
    const partialRes = parseInlineListeningNotes(
      "Note [1]: see reception desk for forms.",
      multiEmbedOnlyOneMatch,
      (q, i) => q.questionNumber ?? i + 1,
    );
    expect(partialRes.hasInlineNotes).toBe(false);
    expect(partialRes.embeddedQuestionIds.size).toBe(0);
    expect(partialRes.remainingQuestions).toHaveLength(3);
  });

  it("never embeds SINGLE_CHOICE, MULTIPLE_CHOICE, MATCHING_*, FREE_WRITING, or SPEAKING_AUDIO", () => {
    for (const nonEmbedType of [
      "SINGLE_CHOICE",
      "MULTIPLE_CHOICE",
      "MATCHING_INFO",
      "MATCHING_HEADINGS",
      "TRUE_FALSE_NOT_GIVEN",
      "YES_NO_NOT_GIVEN",
      "FREE_WRITING",
      "SPEAKING_AUDIO",
    ]) {
      expect(INLINE_EMBEDDABLE_LISTENING_TYPES.has(nonEmbedType)).toBe(false);
    }

    const matchingQuestions: ListeningLayoutQuestionLike[] = [
      { id: "q25", questionNumber: 25, type: "MATCHING_INFO", prompt: "Helmet", options: COMMENTS_A_TO_H },
      { id: "q26", questionNumber: 26, type: "MATCHING_INFO", prompt: "Lock", options: COMMENTS_A_TO_H },
    ];
    const res = parseInlineListeningNotes(
      "Items [25] and [26] are discussed.",
      matchingQuestions,
      (q, i) => q.questionNumber ?? i + 1,
    );
    expect(res.hasInlineNotes).toBe(false);
    expect(res.remainingQuestions).toHaveLength(2);
  });
});

describe("listening-layout redundant option-bank detection & layout resolution", () => {
  const matchingPart3Questions: ListeningLayoutQuestionLike[] = [
    { id: "q25", questionNumber: 25, type: "MATCHING_INFO", prompt: "the cycle helmet", options: COMMENTS_A_TO_H },
    { id: "q26", questionNumber: 26, type: "MATCHING_INFO", prompt: "the folding lock", options: COMMENTS_A_TO_H },
    { id: "q27", questionNumber: 27, type: "MATCHING_INFO", prompt: "the rear light", options: COMMENTS_A_TO_H },
    { id: "q28", questionNumber: 28, type: "MATCHING_INFO", prompt: "the frame pump", options: COMMENTS_A_TO_H },
  ];

  it("hides passageText when it ONLY repeats the SharedOptionBankBlock A–H options + short heading", () => {
    const redundantNotes = [
      "### Questions 25–30 — Comments:",
      "A It could cause injury.",
      "B It is too expensive.",
      "C It is too heavy.",
      "D The materials are hard to recycle.",
      "E It has a weak strap.",
      "F The color fades quickly.",
      "G It is difficult to store.",
      "H Replacement parts are scarce.",
    ].join("\n");

    expect(
      isPassageRedundantOptionBank(
        redundantNotes,
        matchingPart3Questions,
        "Choose SIX answers from the box and write the correct letter, A–H, next to Questions 25–30.",
      ),
    ).toBe(true);

    // Markdown table listing the exact same options is also detected
    const redundantTable = [
      "| Option | Comment |",
      "| --- | --- |",
      "| **A** | It could cause injury. |",
      "| **B** | It is too expensive. |",
      "| **C** | It is too heavy. |",
      "| **D** | The materials are hard to recycle. |",
      "| **E** | It has a weak strap. |",
      "| **F** | The color fades quickly. |",
    ].join("\n");
    expect(isPassageRedundantOptionBank(redundantTable, matchingPart3Questions)).toBe(true);
  });

  it("is conservative: never hides genuine prose, key-only banks, or passages with [N] markers", () => {
    // Genuine context paragraph alongside options -> NOT hidden
    const genuineContext = [
      "### Background on the Cycling Project",
      "Two engineering students are preparing a seminar presentation about bicycle accessories tested over a six-month commuter trial.",
      "Pay close attention to how they disagree about durability and manufacturing costs in urban weather conditions.",
      "Several prototypes were withdrawn before the second round of lab testing.",
      "A It could cause injury.",
      "B It is too expensive.",
    ].join("\n");
    expect(isPassageRedundantOptionBank(genuineContext, matchingPart3Questions)).toBe(false);

    // Contains a [25] marker -> NOT hidden
    const withBlankMarker = [
      "Comments for [25]:",
      "A It could cause injury.",
      "B It is too expensive.",
      "C It is too heavy.",
      "D The materials are hard to recycle.",
      "E It has a weak strap.",
      "F The color fades quickly.",
    ].join("\n");
    expect(isPassageRedundantOptionBank(withBlankMarker, matchingPart3Questions)).toBe(false);

    // Key-only option bank (A..E without labels) -> passage defines the labels so MUST NOT hide
    const keyOnlyQuestions: ListeningLayoutQuestionLike[] = [
      { id: "d1", questionNumber: 15, type: "DIAGRAM_LABEL", prompt: "Visitor Desk", options: MAP_LETTERS_A_TO_E },
      { id: "d2", questionNumber: 16, type: "DIAGRAM_LABEL", prompt: "Bike Shed", options: MAP_LETTERS_A_TO_E },
    ];
    const labelDefinitions = [
      "A North Gate",
      "B South Gate",
      "C East Wing",
      "D West Wing",
      "E Courtyard",
    ].join("\n");
    expect(isPassageRedundantOptionBank(labelDefinitions, keyOnlyQuestions)).toBe(false);

    // Even ONE unmatched prose context sentence alongside all 8 A–H options MUST NOT hide the passage (#15)
    const allOptionsPlusOneProse = [
      "Two engineering students discuss their trial of eight commuter bicycle accessories.",
      ...COMMENTS_A_TO_H.map((o) => `${o.key} ${o.label}`),
    ].join("\n");
    expect(isPassageRedundantOptionBank(allOptionsPlusOneProse, matchingPart3Questions)).toBe(false);

    // A short single prose sentence ending with punctuation must NOT be mistaken for a bank header (#15)
    const allOptionsPlusShortSentence = [
      "The tour starts at 9am.",
      ...COMMENTS_A_TO_H.map((o) => `${o.key} ${o.label}`),
    ].join("\n");
    expect(isPassageRedundantOptionBank(allOptionsPlusShortSentence, matchingPart3Questions)).toBe(false);

    // A multi-column data table alongside options must NOT hide the passage (#15)
    const optionsPlusDataTable = [
      "| Item | Tested By | Outcome |",
      "| --- | --- | --- |",
      "| Helmet | Sarah | Passed |",
      ...COMMENTS_A_TO_H.map((o) => `${o.key} ${o.label}`),
    ].join("\n");
    expect(isPassageRedundantOptionBank(optionsPlusDataTable, matchingPart3Questions)).toBe(false);
  });

  it("resolves single-column vs 2-column split layout accurately across all IELTS skills", () => {
    const completionQs: ListeningLayoutQuestionLike[] = [
      { id: "q1", questionNumber: 1, type: "FILL_BLANK", prompt: "Name", options: [] },
      { id: "q2", questionNumber: 2, type: "FILL_BLANK", prompt: "Date", options: [] },
    ];
    const notesWithBlanks = "- Name: [1]\n- Date: **[2]**";

    // Listening WITHOUT image -> single-column + inline notes
    const listeningInline = resolveListeningGroupLayout({
      skill: "LISTENING",
      hasMediaImage: false,
      passageText: notesWithBlanks,
      questions: completionQs,
      getDisplayNumber: (q, i) => q.questionNumber ?? i + 1,
    });
    expect(listeningInline.useSplitLayout).toBe(false);
    expect(listeningInline.inlineNotes.hasInlineNotes).toBe(true);
    expect(listeningInline.hideRedundantPassage).toBe(false);

    // Listening WITH image (map/diagram) -> keeps 2-column split AND still detects inline notes if present
    const listeningMapWithInline = resolveListeningGroupLayout({
      skill: "LISTENING",
      hasMediaImage: true,
      passageText: notesWithBlanks,
      questions: completionQs,
      getDisplayNumber: (q, i) => q.questionNumber ?? i + 1,
    });
    expect(listeningMapWithInline.useSplitLayout).toBe(true);
    expect(listeningMapWithInline.inlineNotes.hasInlineNotes).toBe(true);
    expect(listeningMapWithInline.hideRedundantPassage).toBe(false);

    // Listening WITHOUT image + redundant A–H option bank -> single-column + hideRedundantPassage
    const listeningRedundantBank = resolveListeningGroupLayout({
      skill: "LISTENING",
      hasMediaImage: false,
      passageText: [
        "Questions 25–30 — Comments:",
        ...COMMENTS_A_TO_H.map((o) => `${o.key} ${o.label}`),
      ].join("\n"),
      questions: matchingPart3Questions,
      getDisplayNumber: (q, i) => q.questionNumber ?? i + 1,
    });
    expect(listeningRedundantBank.useSplitLayout).toBe(false);
    expect(listeningRedundantBank.inlineNotes.hasInlineNotes).toBe(false);
    expect(listeningRedundantBank.hideRedundantPassage).toBe(true);

    // Reading -> always 2-column split, never inline Listening notes
    const readingLayout = resolveListeningGroupLayout({
      skill: "READING",
      hasMediaImage: false,
      passageText: notesWithBlanks,
      questions: completionQs,
      getDisplayNumber: (q, i) => q.questionNumber ?? i + 1,
    });
    expect(readingLayout.useSplitLayout).toBe(true);
    expect(readingLayout.inlineNotes.hasInlineNotes).toBe(false);
    expect(readingLayout.hideRedundantPassage).toBe(false);

    // Writing -> always 2-column split
    const writingLayout = resolveListeningGroupLayout({
      skill: "WRITING",
      hasMediaImage: false,
      passageText: "Write an essay.",
      questions: [{ id: "w1", questionNumber: 1, type: "FREE_WRITING", prompt: "Task 2", options: [] }],
      getDisplayNumber: () => 1,
    });
    expect(writingLayout.useSplitLayout).toBe(true);

    // Speaking -> single-column
    const speakingLayout = resolveListeningGroupLayout({
      skill: "SPEAKING",
      hasMediaImage: false,
      passageText: "Describe a place you visited.",
      questions: [{ id: "s1", questionNumber: 1, type: "SPEAKING_AUDIO", prompt: "Part 2", options: [] }],
      getDisplayNumber: () => 1,
    });
    expect(speakingLayout.useSplitLayout).toBe(false);
    expect(speakingLayout.inlineNotes.hasInlineNotes).toBe(false);
  });
});
