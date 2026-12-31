import { describe, expect, it } from "vitest";
import {
  buildIeltsApiPayload,
  parseBulkGroupQuestions,
  parseIeltsTestJson,
  parseIeltsTestText,
  SAMPLE_IELTS_TEXT,
} from "@/lib/ielts/test-importer";
import { IeltsTestInputSchema } from "@/lib/schemas";

describe("IELTS mock test importer", () => {
  it("parses the 4-skill plain-text sample and produces a valid API payload", () => {
    const res = parseIeltsTestText(SAMPLE_IELTS_TEXT);
    expect(res.errors).toEqual([]);
    expect(res.test).not.toBeNull();
    expect(res.test!.title).toBe("Academic Practice Test — Urban Sustainability");
    expect(res.test!.module).toBe("ACADEMIC");
    expect(res.test!.sections.map((s) => s.skill)).toEqual([
      "LISTENING",
      "READING",
      "WRITING",
      "SPEAKING",
    ]);

    const listening = res.test!.sections[0];
    expect(listening.groups[0].questions).toHaveLength(3);
    expect(listening.groups[0].questions[2].acceptedAnswersText).toBe("15 | fifteen");
    expect(listening.groups[0].questions[0].maxWords).toBe("2");

    const reading = res.test!.sections[1];
    expect(reading.groups[0].passageText).toContain("urban forestry");
    expect(reading.groups[0].questions).toHaveLength(4);
    expect(reading.groups[0].questions[0].type).toBe("TRUE_FALSE_NOT_GIVEN");
    expect(reading.groups[0].questions[0].acceptedAnswersText).toBe("TRUE");
    expect(reading.groups[0].questions[3].type).toBe("SINGLE_CHOICE");
    expect(reading.groups[0].questions[3].options).toHaveLength(4);
    expect(reading.groups[0].questions[3].acceptedAnswersText).toBe("B");

    const apiPayload = buildIeltsApiPayload(res.test!);
    const schemaCheck = IeltsTestInputSchema.safeParse(apiPayload);
    expect(schemaCheck.success).toBe(true);
  });

  it("parses AI-fenced JSON and normalizes friendly question-type aliases", () => {
    const fenced = [
      "```json",
      JSON.stringify({
        title: "Cambridge 19 Test 2",
        module: "general",
        sections: [
          {
            skill: "Reading",
            durationMin: 60,
            groups: [
              {
                title: "Passage 1",
                passageText: "Sample text.",
                questions: [
                  { number: 1, type: "TFNG", prompt: "Statement A", answer: "TRUE" },
                  {
                    number: 2,
                    type: "MCQ",
                    prompt: "Pick one",
                    options: ["A. Alpha", "B. Beta", "C. Gamma"],
                    acceptedAnswers: ["B"],
                  },
                ],
              },
            ],
          },
        ],
      }),
      "```",
    ].join("\n");

    const res = parseIeltsTestJson(fenced);
    expect(res.errors).toEqual([]);
    expect(res.test).not.toBeNull();
    expect(res.test!.module).toBe("GENERAL_TRAINING");
    expect(res.test!.sections[0].groups[0].questions[0].type).toBe("TRUE_FALSE_NOT_GIVEN");
    expect(res.test!.sections[0].groups[0].questions[0].options).toHaveLength(3);
    expect(res.test!.sections[0].groups[0].questions[1].type).toBe("SINGLE_CHOICE");
    expect(res.test!.sections[0].groups[0].questions[1].options[1]).toEqual({
      key: "B",
      label: "Beta",
    });

    const schemaCheck = IeltsTestInputSchema.safeParse(buildIeltsApiPayload(res.test!));
    expect(schemaCheck.success).toBe(true);
  });

  it("bulk-parses group questions with numbered or sequential answer keys and inline options", () => {
    const res = parseBulkGroupQuestions(
      "1. Water boils at 100°C.\n2. Ice is denser than liquid water.\n3. Which metal is liquid at room temperature?\nA. Iron\nB. Mercury\nC. Copper",
      "1. TRUE\n2. FALSE\n3. B",
      { defaultType: "TRUE_FALSE_NOT_GIVEN", startNumber: 1 },
    );

    expect(res.questions).toHaveLength(3);
    expect(res.matchedAnswers).toBe(3);
    expect(res.questions[0]).toMatchObject({
      questionNumber: 1,
      type: "TRUE_FALSE_NOT_GIVEN",
      acceptedAnswersText: "TRUE",
    });
    expect(res.questions[2]).toMatchObject({
      questionNumber: 3,
      type: "SINGLE_CHOICE",
      acceptedAnswersText: "B",
    });
    expect(res.questions[2].options).toHaveLength(3);
  });

  it("supports one-skill Listening tests with per-section audio mode in schema and importer", () => {
    const json = JSON.stringify({
      title: "Listening Mini Mock — Per Section Audio",
      module: "ACADEMIC",
      sections: [
        {
          skill: "LISTENING",
          durationMin: 30,
          audioMode: "PER_SECTION",
          groups: [
            {
              title: "Part 1",
              questions: [{ number: 1, type: "SHORT_ANSWER", prompt: "Name?", answer: "Smith" }],
            },
            {
              title: "Part 2",
              questions: [{ number: 2, type: "SHORT_ANSWER", prompt: "Room?", answer: "204" }],
            },
          ],
        },
      ],
    });

    const parsed = parseIeltsTestJson(json);
    expect(parsed.errors).toEqual([]);
    expect(parsed.test).not.toBeNull();
    expect(parsed.test!.sections).toHaveLength(1);
    expect(parsed.test!.sections[0].skill).toBe("LISTENING");
    expect(parsed.test!.sections[0].audioMode).toBe("PER_SECTION");

    parsed.test!.sections[0].groups[0].audioFileId = "file_part1";
    parsed.test!.sections[0].groups[1].audioFileId = "file_part2";

    const apiPayload = buildIeltsApiPayload(parsed.test!);
    expect(apiPayload.sections[0].audioMode).toBe("PER_SECTION");
    expect(apiPayload.sections[0].audioFileId).toBeNull();
    expect(apiPayload.sections[0].groups[0].audioFileId).toBe("file_part1");
    expect(apiPayload.sections[0].groups[1].audioFileId).toBe("file_part2");

    const schemaCheck = IeltsTestInputSchema.safeParse(apiPayload);
    expect(schemaCheck.success).toBe(true);
  });

  it("clears group audioFileIds when Listening audioMode is SINGLE", () => {
    const payload = buildIeltsApiPayload({
      title: "Listening Single Audio Mock",
      description: "",
      module: "ACADEMIC",
      sections: [
        {
          skill: "LISTENING",
          durationMin: 30,
          audioMode: "SINGLE",
          audioFileId: "file_whole_test",
          audioName: "full.mp3",
          instructions: "",
          groups: [
            {
              title: "Part 1",
              instructions: "",
              passageText: "",
              mediaFileId: null,
              mediaFileName: null,
              audioFileId: "stale_part1",
              audioFileName: "part1.mp3",
              promptMeta: null,
              questions: [
                {
                  questionNumber: 1,
                  type: "SHORT_ANSWER",
                  prompt: "Day?",
                  options: [],
                  acceptedAnswersText: "Monday",
                  maxWords: "1",
                  points: "1",
                  explanation: "",
                },
              ],
            },
          ],
        },
      ],
    });

    expect(payload.sections[0].audioMode).toBe("SINGLE");
    expect(payload.sections[0].audioFileId).toBe("file_whole_test");
    expect(payload.sections[0].groups[0].audioFileId).toBeNull();
    expect(IeltsTestInputSchema.safeParse(payload).success).toBe(true);
  });

  it("consolidates fragmented Listening sub-groups into one big group per Part (JSON)", () => {
    const json = JSON.stringify({
      title: "Listening 3-Part Test",
      module: "ACADEMIC",
      sections: [
        {
          skill: "LISTENING",
          durationMin: 30,
          groups: [
            {
              title: "Part 1 — Easy Life Cleaning Services (Questions 1-5)",
              instructions: "Write ONE WORD ONLY.",
              passageText: "Basic package:\n- Cleaning the [1]",
              questions: [
                { questionNumber: 1, type: "FILL_BLANK", prompt: "Item 1", acceptedAnswers: ["floors"] },
                { questionNumber: 5, type: "FILL_BLANK", prompt: "Item 5", acceptedAnswers: ["oven"] },
              ],
            },
            {
              title: "Part 1 — Questions 6-10",
              instructions: "Choose the correct letter, A, B or C.",
              passageText: "Extra options:\n- Window cleaning",
              questions: [
                {
                  questionNumber: 6,
                  type: "SINGLE_CHOICE",
                  prompt: "Which day?",
                  options: ["A. Mon", "B. Tue", "C. Wed"],
                  acceptedAnswers: ["A"],
                },
                {
                  questionNumber: 10,
                  type: "SINGLE_CHOICE",
                  prompt: "Payment method?",
                  options: ["A. Cash", "B. Card", "C. Transfer"],
                  acceptedAnswers: ["B"],
                },
              ],
            },
            {
              title: "Part 2 — City Museum",
              instructions: "Questions 11-14: Choose the correct letter.",
              questions: [
                {
                  questionNumber: 11,
                  type: "SINGLE_CHOICE",
                  prompt: "Main entrance?",
                  options: ["A. North", "B. South"],
                  acceptedAnswers: ["A"],
                },
              ],
            },
            {
              title: "Questions 15-20 (Map Labeling)",
              instructions: "Label the map below.",
              questions: [
                { questionNumber: 15, type: "DIAGRAM_LABEL", prompt: "Cafe", acceptedAnswers: ["C"] },
                { questionNumber: 20, type: "DIAGRAM_LABEL", prompt: "Shop", acceptedAnswers: ["F"] },
              ],
            },
            {
              title: "Part 3 — Research Tutorial",
              instructions: "Questions 21-25",
              questions: [
                { questionNumber: 21, type: "SHORT_ANSWER", prompt: "Topic?", acceptedAnswers: ["solar"] },
              ],
            },
            {
              title: "Part 3 — Matching (Questions 26-30)",
              instructions: "Match each researcher to their opinion.",
              questions: [
                {
                  questionNumber: 26,
                  type: "MATCHING_INFO",
                  prompt: "Dr. Lee",
                  options: ["A. Agrees", "B. Disagrees"],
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
    const listening = parsed.test!.sections[0];
    expect(listening.groups).toHaveLength(3);
    expect(listening.groups[0].title).toBe("Part 1 — Easy Life Cleaning Services");
    expect(listening.groups[0].questions.map((q) => q.questionNumber)).toEqual([1, 5, 6, 10]);
    expect(listening.groups[0].passageText).toContain("Basic package");
    expect(listening.groups[0].passageText).toContain("Extra options");
    expect(listening.groups[0].instructions).toContain("Write ONE WORD ONLY.");
    expect(listening.groups[0].instructions).toContain("Choose the correct letter");

    expect(listening.groups[1].title).toBe("Part 2 — City Museum");
    expect(listening.groups[1].questions.map((q) => q.questionNumber)).toEqual([11, 15, 20]);

    expect(listening.groups[2].title).toBe("Part 3 — Research Tutorial");
    expect(listening.groups[2].questions.map((q) => q.questionNumber)).toEqual([21, 26]);
  });

  it("groups question-range-only Listening sections into Parts by 10-question bands", () => {
    const json = JSON.stringify({
      title: "Range-Only Listening",
      module: "ACADEMIC",
      sections: [
        {
          skill: "LISTENING",
          durationMin: 30,
          groups: [
            { title: "Questions 1-5", questions: [{ questionNumber: 1, type: "FILL_BLANK", prompt: "Q1", acceptedAnswers: ["a"] }] },
            { title: "Questions 6-10", questions: [{ questionNumber: 6, type: "FILL_BLANK", prompt: "Q6", acceptedAnswers: ["b"] }] },
            { title: "Questions 11-15", questions: [{ questionNumber: 11, type: "FILL_BLANK", prompt: "Q11", acceptedAnswers: ["c"] }] },
            { title: "Questions 16-20", questions: [{ questionNumber: 16, type: "FILL_BLANK", prompt: "Q16", acceptedAnswers: ["d"] }] },
            { title: "Questions 21-25", questions: [{ questionNumber: 21, type: "FILL_BLANK", prompt: "Q21", acceptedAnswers: ["e"] }] },
            { title: "Questions 26-30", questions: [{ questionNumber: 26, type: "FILL_BLANK", prompt: "Q26", acceptedAnswers: ["f"] }] },
          ],
        },
      ],
    });

    const parsed = parseIeltsTestJson(json);
    const listening = parsed.test!.sections[0];
    expect(listening.groups).toHaveLength(3);
    expect(listening.groups.map((g) => g.title)).toEqual(["Part 1", "Part 2", "Part 3"]);
    expect(listening.groups[0].questions.map((q) => q.questionNumber)).toEqual([1, 6]);
    expect(listening.groups[1].questions.map((q) => q.questionNumber)).toEqual([11, 16]);
    expect(listening.groups[2].questions.map((q) => q.questionNumber)).toEqual([21, 26]);
  });

  it("keeps plain-text Listening sub-blocks (## Questions / plain PART headers) inside one Part each", () => {
    const raw = `Title: Plain Text 3-Part Listening
Module: Academic

LISTENING

PART 1 — Easy Life Cleaning Services
Basic cleaning package offered
• Cleaning the [1] throughout the apartment

Questions 1-5 (FILL_BLANK, max 1 word)
1. Cleaning the ______ => floors
2. Dusting the ______ => shelves

## Questions 6-10 (SINGLE_CHOICE)
6. Which day is cheapest?
A. Monday
B. Friday
Answer: A

PART 2 — Park Tour
Questions 11-15
11. Opening hour: ______ => 9am

PART 3 — Study Group
Questions 21-25
21. Main subject: ______ => biology
`;

    const parsed = parseIeltsTestText(raw);
    expect(parsed.errors).toEqual([]);
    expect(parsed.test!.sections).toHaveLength(1);
    const listening = parsed.test!.sections[0];
    expect(listening.skill).toBe("LISTENING");
    expect(listening.groups).toHaveLength(3);
    expect(listening.groups[0].title).toBe("PART 1 — Easy Life Cleaning Services");
    expect(listening.groups[0].passageText).toContain("Basic cleaning package offered");
    expect(listening.groups[0].questions.map((q) => q.questionNumber)).toEqual([1, 2, 6]);
    expect(listening.groups[0].questions[2].type).toBe("SINGLE_CHOICE");
    expect(listening.groups[1].questions.map((q) => q.questionNumber)).toEqual([11]);
    expect(listening.groups[2].questions.map((q) => q.questionNumber)).toEqual([21]);
  });

  it("merges Reading sub-groups sharing the same passage without duplicating passageText", () => {
    const passage = "Coral reefs support roughly a quarter of all marine species worldwide.";
    const json = JSON.stringify({
      title: "Reading Consolidation",
      module: "ACADEMIC",
      sections: [
        {
          skill: "READING",
          durationMin: 60,
          groups: [
            {
              title: "Passage 1 — Coral Reefs (Questions 1-3)",
              passageText: passage,
              questions: [{ questionNumber: 1, type: "TFNG", prompt: "Q1", acceptedAnswers: ["TRUE"] }],
            },
            {
              title: "Questions 4-6 (Fill Blank)",
              passageText: passage,
              questions: [{ questionNumber: 4, type: "FILL_BLANK", prompt: "Q4", acceptedAnswers: ["marine"] }],
            },
          ],
        },
      ],
    });

    const parsed = parseIeltsTestJson(json);
    const reading = parsed.test!.sections[0];
    expect(reading.groups).toHaveLength(1);
    expect(reading.groups[0].title).toBe("Passage 1 — Coral Reefs");
    expect(reading.groups[0].passageText).toBe(passage);
    expect(reading.groups[0].questions.map((q) => q.questionNumber)).toEqual([1, 4]);
  });
});
