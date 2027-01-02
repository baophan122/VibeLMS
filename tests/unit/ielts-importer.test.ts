import { describe, expect, it } from "vitest";
import {
  IELTS_AI_CONVERSION_PROMPT,
  buildIeltsApiPayload,
  mergeIeltsGroups,
  parseBulkGroupQuestions,
  parseIeltsTestJson,
  parseIeltsTestText,
  parseOptionBankText,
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

  it("consolidates a 7-group 40-question Listening test (even if mislabeled Part 1..7) into 4 Parts", () => {
    const mkQs = (from: number, to: number) =>
      Array.from({ length: to - from + 1 }, (_, i) => ({
        questionNumber: from + i,
        type: "SHORT_ANSWER",
        prompt: `Question ${from + i}`,
        acceptedAnswers: [`ans${from + i}`],
      }));

    const json = JSON.stringify({
      title: "Cambridge IELTS 17 Listening Test 04",
      module: "ACADEMIC",
      sections: [
        {
          skill: "LISTENING",
          durationMin: 30,
          groups: [
            { title: "Part 1 — Easy Life Cleaning Services", instructions: "Q1-10", questions: mkQs(1, 10) },
            { title: "Part 2 — Local Volunteering", instructions: "Q11-14", questions: mkQs(11, 14) },
            { title: "Part 3 — Map of the Park", instructions: "Q15-20", questions: mkQs(15, 20) },
            { title: "Part 4 — Research Discussion", instructions: "Q21-22", questions: mkQs(21, 22) },
            { title: "Part 5 — Choose Two Letters", instructions: "Q23-24", questions: mkQs(23, 24) },
            { title: "Part 6 — Flowchart", instructions: "Q25-30", questions: mkQs(25, 30) },
            { title: "Part 7 — Maple Syrup", instructions: "Q31-40", questions: mkQs(31, 40) },
          ],
        },
      ],
    });

    const parsed = parseIeltsTestJson(json);
    expect(parsed.errors).toEqual([]);
    const listening = parsed.test!.sections[0];
    expect(listening.groups).toHaveLength(4);
    expect(listening.groups.map((g) => g.questions.length)).toEqual([10, 10, 10, 10]);
    expect(listening.groups[0].title).toBe("Part 1 — Easy Life Cleaning Services");
    expect(listening.groups[1].title).toBe("Part 2 — Local Volunteering");
    expect(listening.groups[2].title).toBe("Part 3 — Research Discussion");
    expect(listening.groups[3].title).toBe("Part 4 — Maple Syrup");
  });

  it("preserves small custom multi-part Listening quizzes (<=10 questions total) with distinct Part numbers", () => {
    const json = JSON.stringify({
      title: "Short Listening Drill",
      module: "ACADEMIC",
      sections: [
        {
          skill: "LISTENING",
          durationMin: 15,
          groups: [
            {
              title: "Part 1",
              questions: [{ questionNumber: 1, type: "SHORT_ANSWER", prompt: "Q1", acceptedAnswers: ["a"] }],
            },
            {
              title: "Part 2",
              questions: [{ questionNumber: 2, type: "SHORT_ANSWER", prompt: "Q2", acceptedAnswers: ["b"] }],
            },
          ],
        },
      ],
    });

    const parsed = parseIeltsTestJson(json);
    expect(parsed.test!.sections[0].groups).toHaveLength(2);
  });

  it("preserves distinct explicit Part 1 (Q1-8) and Part 2 (Q9-20) without false consolidation", () => {
    const mkQs = (from: number, to: number) =>
      Array.from({ length: to - from + 1 }, (_, i) => ({
        questionNumber: from + i,
        type: "SHORT_ANSWER",
        prompt: `Question ${from + i}`,
        acceptedAnswers: [`ans${from + i}`],
      }));

    const json = JSON.stringify({
      title: "Custom Split Listening",
      module: "ACADEMIC",
      sections: [
        {
          skill: "LISTENING",
          durationMin: 30,
          groups: [
            { title: "Part 1 — Intro", questions: mkQs(1, 8) },
            { title: "Part 2 — Campus Tour", questions: mkQs(9, 20) },
          ],
        },
      ],
    });

    const parsed = parseIeltsTestJson(json);
    expect(parsed.test!.sections[0].groups).toHaveLength(2);
    expect(parsed.test!.sections[0].groups[0].questions).toHaveLength(8);
    expect(parsed.test!.sections[0].groups[1].questions).toHaveLength(12);
  });

  it("merges duplicate skill sections in JSON instead of silently dropping earlier ones", () => {
    const json = JSON.stringify({
      title: "Duplicate Skill Sections",
      module: "ACADEMIC",
      sections: [
        {
          skill: "READING",
          durationMin: 60,
          groups: [
            {
              title: "Passage 1",
              passageText: "First passage",
              questions: [{ questionNumber: 1, type: "SHORT_ANSWER", prompt: "Q1", acceptedAnswers: ["one"] }],
            },
          ],
        },
        {
          skill: "READING",
          durationMin: 60,
          groups: [
            {
              title: "Passage 2",
              passageText: "Second passage",
              questions: [{ questionNumber: 2, type: "SHORT_ANSWER", prompt: "Q2", acceptedAnswers: ["two"] }],
            },
          ],
        },
      ],
    });

    const parsed = parseIeltsTestJson(json);
    expect(parsed.errors).toEqual([]);
    expect(parsed.test!.sections).toHaveLength(1);
    expect(parsed.test!.sections[0].groups).toHaveLength(2);
  });

  it("extracts JSON surrounded by AI commentary and normalizes multi-choice, TFNG shorthands, maxWords, and promptMeta", () => {
    const aiReply = [
      "Sure! Here is the converted test JSON:",
      "```json",
      JSON.stringify({
        title: "AI Commentary Wrap Test",
        module: "ACADEMIC",
        sections: [
          {
            skill: "READING",
            durationMin: 60,
            groups: [
              {
                title: "Passage 1 — Bridges",
                instructions: "Write NO MORE THAN TWO WORDS for questions 1-2.",
                passageText: "Bridges connect regions.",
                options: [
                  { key: "i", label: "Early stone arches" },
                  { key: "ii", label: "Steel suspension spans" },
                  { key: "ii", label: "Duplicate key should be ignored" },
                ],
                questions: [
                  { number: 1, type: "FILL_BLANK", prompt: "First material: ______", correctAnswer: "stone" },
                  { number: 2, type: "TFNG", prompt: "Bridges only span rivers.", answer: "F" },
                  { number: 3, type: "TFNG", prompt: "Steel was used in 1800.", answer: "NG" },
                  {
                    number: 4,
                    type: "MULTIPLE_CHOICE",
                    prompt: "Choose TWO benefits.",
                    options: ["A. Speed", "B. Cost", "C. Safety", "D. Weight"],
                    correctAnswers: ["A, C"],
                  },
                  {
                    number: 5,
                    type: "MATCHING_HEADINGS",
                    prompt: "Paragraph A",
                    answer: "i",
                  },
                ],
              },
            ],
          },
          {
            skill: "WRITING",
            durationMin: 60,
            groups: [
              { title: "Writing Task 1", passageText: "Chart prompt", questions: [{ number: 1, type: "SHORT_ANSWER", prompt: "Write Task 1" }] },
              { title: "Writing Task 2", passageText: "Essay prompt", questions: [{ number: 2, type: "FREE_WRITING", prompt: "Write Task 2" }] },
            ],
          },
        ],
      }),
      "```",
      "Let me know if you want changes!",
    ].join("\n");

    const parsed = parseIeltsTestJson(aiReply);
    expect(parsed.errors).toEqual([]);
    expect(parsed.test).not.toBeNull();

    const readingQs = parsed.test!.sections[0].groups[0].questions;
    expect(readingQs[0].maxWords).toBe("2");
    expect(readingQs[0].acceptedAnswersText).toBe("stone");
    expect(readingQs[1].acceptedAnswersText).toBe("FALSE");
    expect(readingQs[1].maxWords).toBe("");
    expect(readingQs[2].acceptedAnswersText).toBe("NOT GIVEN");
    expect(readingQs[3].acceptedAnswersText).toBe("A | C");
    expect(readingQs[4].options).toEqual([
      { key: "i", label: "Early stone arches" },
      { key: "ii", label: "Steel suspension spans" },
    ]);

    const writingGroups = parsed.test!.sections[1].groups;
    expect(writingGroups[0].questions[0].type).toBe("FREE_WRITING");
    expect(writingGroups[0].promptMeta).toMatchObject({ minWords: 150, recommendedMinutes: 20 });
    expect(writingGroups[1].promptMeta).toMatchObject({ minWords: 250, recommendedMinutes: 40 });
    expect(IeltsTestInputSchema.safeParse(buildIeltsApiPayload(parsed.test!)).success).toBe(true);
  });

  it("parses plain-text shared Matching Headings (including v, x, xi, xii) and preserves split Part 2 boundaries", () => {
    const raw = `Title: Reading Headings & Listening Split
Module: Academic

# Reading (60m)
## Passage 1 — Ancient Trade
Silk and spices travelled thousands of kilometres across Eurasia.

### Questions 1-2 (MATCHING_HEADINGS)
List of Headings:
i. Maritime shortcuts
v. Caravan taxation
x. Modern rediscovery
xi. Silk weaving methods
xii. Coastal harbours
1. Paragraph A => v
2. Paragraph B => xii
`;
    const parsed = parseIeltsTestText(raw);
    expect(parsed.errors).toEqual([]);
    const qs = parsed.test!.sections[0].groups[0].questions;
    expect(qs).toHaveLength(2);
    expect(qs[0].options.map((o) => o.key)).toEqual(["i", "v", "x", "xi", "xii"]);
    expect(qs[1].options.map((o) => o.key)).toEqual(["i", "v", "x", "xi", "xii"]);
    expect(qs[0].acceptedAnswersText).toBe("v");
    expect(qs[1].acceptedAnswersText).toBe("xii");

    // Also verify split Part 2 (Q9-14 + Q15-20) stays in Part 2 rather than leaking Q9-10 into Part 1
    const mkQs = (from: number, to: number) =>
      Array.from({ length: to - from + 1 }, (_, i) => ({
        questionNumber: from + i,
        type: "SHORT_ANSWER",
        prompt: `Question ${from + i}`,
        acceptedAnswers: [`ans${from + i}`],
      }));
    const splitListening = parseIeltsTestJson(
      JSON.stringify({
        title: "Non-10 Split Listening",
        module: "ACADEMIC",
        sections: [
          {
            skill: "LISTENING",
            durationMin: 30,
            groups: [
              { title: "Part 1 — Reception", questions: mkQs(1, 8) },
              { title: "Part 2 — Tour (Questions 9-14)", questions: mkQs(9, 14) },
              { title: "Part 2 — Map (Questions 15-20)", questions: mkQs(15, 20) },
            ],
          },
        ],
      }),
    );
    expect(splitListening.test!.sections[0].groups).toHaveLength(2);
    expect(splitListening.test!.sections[0].groups[0].questions).toHaveLength(8);
    expect(splitListening.test!.sections[0].groups[1].questions).toHaveLength(12);
  });

  it("does NOT merge distinct topic-titled or 2-part Listening sections via 10-question bands", () => {
    const mkQs = (from: number, to: number) =>
      Array.from({ length: to - from + 1 }, (_, i) => ({
        questionNumber: from + i,
        type: "SHORT_ANSWER",
        prompt: `Question ${from + i}`,
        acceptedAnswers: [`ans${from + i}`],
      }));

    // 3 distinct topic-titled Listening sections covering Q1-20 (Q1-5, Q6-10, Q11-20)
    const topicTitled = parseIeltsTestJson(
      JSON.stringify({
        title: "Topic-Titled Listening Drill",
        module: "ACADEMIC",
        sections: [
          {
            skill: "LISTENING",
            durationMin: 30,
            groups: [
              { title: "Campus Reception", questions: mkQs(1, 5) },
              { title: "Library Tour", questions: mkQs(6, 10) },
              { title: "Seminar Discussion", questions: mkQs(11, 20) },
            ],
          },
        ],
      }),
    );
    expect(topicTitled.errors).toEqual([]);
    expect(topicTitled.test!.sections[0].groups).toHaveLength(3);
    expect(topicTitled.test!.sections[0].groups.map((g) => g.title)).toEqual([
      "Campus Reception",
      "Library Tour",
      "Seminar Discussion",
    ]);

    // 2-part custom Listening test with topic titles across Q1-15
    const twoPart = parseIeltsTestJson(
      JSON.stringify({
        title: "Two-Part Custom Listening",
        module: "ACADEMIC",
        sections: [
          {
            skill: "LISTENING",
            durationMin: 20,
            groups: [
              { title: "Hotel Booking Dialogue", questions: mkQs(1, 6) },
              { title: "Museum Orientation Talk", questions: mkQs(7, 15) },
            ],
          },
        ],
      }),
    );
    expect(twoPart.errors).toEqual([]);
    expect(twoPart.test!.sections[0].groups).toHaveLength(2);
    expect(twoPart.test!.sections[0].groups[0].questions).toHaveLength(6);
    expect(twoPart.test!.sections[0].groups[1].questions).toHaveLength(9);
  });

  it("exits per-section Answers mode on plain-text top-level skill headers", () => {
    const raw = `Title: Plain Text Multi-Skill With Mid-File Answers
Module: Academic

LISTENING
PART 1 — Reception
1. Guest name: ______
2. Room number: ______

Answers:
1. Taylor
2. 402

READING
Passage 1 — Urban Farming
Rooftop gardens cool cities and supply fresh produce locally.

Questions 1-2 (TRUE_FALSE_NOT_GIVEN)
1. Rooftop gardens help lower city temperatures.
2. Every city mandates rooftop gardens by law.

Answers:
1. TRUE
2. NOT GIVEN
`;
    const parsed = parseIeltsTestText(raw);
    expect(parsed.errors).toEqual([]);
    expect(parsed.test!.sections.map((s) => s.skill)).toEqual(["LISTENING", "READING"]);
    expect(parsed.test!.sections[0].groups[0].questions.map((q) => q.acceptedAnswersText)).toEqual([
      "Taylor",
      "402",
    ]);
    expect(parsed.test!.sections[1].groups[0].questions.map((q) => q.acceptedAnswersText)).toEqual([
      "TRUE",
      "NOT GIVEN",
    ]);
  });

  it("carries runningQNum across duplicate skill sections in JSON when questionNumber is omitted", () => {
    const json = JSON.stringify({
      title: "Duplicate Reading Unnumbered",
      module: "ACADEMIC",
      sections: [
        {
          skill: "READING",
          durationMin: 60,
          groups: [
            {
              title: "Passage 1",
              passageText: "Passage one.",
              questions: [
                { type: "SHORT_ANSWER", prompt: "First?", acceptedAnswers: ["a"] },
                { type: "SHORT_ANSWER", prompt: "Second?", acceptedAnswers: ["b"] },
              ],
            },
          ],
        },
        {
          skill: "READING",
          durationMin: 60,
          groups: [
            {
              title: "Passage 2",
              passageText: "Passage two.",
              questions: [
                { type: "SHORT_ANSWER", prompt: "Third?", acceptedAnswers: ["c"] },
                { type: "SHORT_ANSWER", prompt: "Fourth?", acceptedAnswers: ["d"] },
              ],
            },
          ],
        },
      ],
    });

    const parsed = parseIeltsTestJson(json);
    expect(parsed.errors).toEqual([]);
    expect(parsed.test!.sections).toHaveLength(1);
    const allNums = parsed.test!.sections[0].groups.flatMap((g) =>
      g.questions.map((q) => q.questionNumber),
    );
    expect(allNums).toEqual([1, 2, 3, 4]);
  });

  it("routes ## Listening and ## Reading subheadings inside global # Answers blocks without creating bogus groups", () => {
    const raw = `Title: Multi-Skill Global Answers
Module: Academic

# Listening (30m)
## Part 1 — Reception
1. Guest surname: ______
2. Check-in day: ______

# Reading (60m)
## Passage 1 — Solar Roads
Solar panels embedded in pavements generate clean power.

### Questions 1-2 (TRUE_FALSE_NOT_GIVEN)
1. Solar pavements can produce electricity.
2. Every highway uses solar panels today.

# Answers
## Listening
1. Miller
2. Friday

## Reading
1. TRUE
2. FALSE
`;
    const parsed = parseIeltsTestText(raw);
    expect(parsed.errors).toEqual([]);
    expect(parsed.test).not.toBeNull();
    expect(parsed.test!.sections.map((s) => s.skill)).toEqual(["LISTENING", "READING"]);
    expect(parsed.test!.sections[0].groups).toHaveLength(1);
    expect(parsed.test!.sections[1].groups).toHaveLength(1);
    expect(parsed.test!.sections[0].groups[0].questions.map((q) => q.acceptedAnswersText)).toEqual([
      "Miller",
      "Friday",
    ]);
    expect(parsed.test!.sections[1].groups[0].questions.map((q) => q.acceptedAnswersText)).toEqual([
      "TRUE",
      "FALSE",
    ]);
  });

  it("sanitizes non-finite durationMin and negative/invalid maxWords in buildIeltsApiPayload", () => {
    const payload = buildIeltsApiPayload({
      title: "Numeric Guards Test",
      description: "",
      module: "ACADEMIC",
      sections: [
        {
          skill: "READING",
          durationMin: Number.NaN,
          audioMode: "SINGLE",
          audioFileId: null,
          audioName: null,
          instructions: "",
          groups: [
            {
              title: "Passage 1",
              instructions: "",
              passageText: "Sample text",
              mediaFileId: null,
              mediaFileName: null,
              audioFileId: null,
              audioFileName: null,
              promptMeta: null,
              questions: [
                {
                  questionNumber: Number.NaN,
                  type: "FILL_BLANK",
                  prompt: "Fill ______",
                  options: [],
                  acceptedAnswersText: "solar",
                  maxWords: "-2",
                  points: "NaN",
                  explanation: "",
                },
              ],
            },
          ],
        },
      ],
    });

    expect(payload.sections[0].durationSec).toBe(3600);
    expect(payload.sections[0].groups[0].questions[0].maxWords).toBeNull();
    expect(payload.sections[0].groups[0].questions[0].points).toBe(1);
    expect(payload.sections[0].groups[0].questions[0].questionNumber).toBe(1);
    expect(IeltsTestInputSchema.safeParse(payload).success).toBe(true);
  });

  it("clamps extreme durationMin, questionNumber, points, maxWords, and whitespace prompts in buildIeltsApiPayload", () => {
    const payload = buildIeltsApiPayload({
      title: "  Clamped Bounds Test  ",
      description: "",
      module: "ACADEMIC",
      sections: [
        {
          skill: "READING",
          durationMin: 999,
          audioMode: "SINGLE",
          audioFileId: null,
          audioName: null,
          instructions: "",
          groups: [
            {
              title: "Passage 1",
              instructions: "",
              passageText: "Sample text",
              mediaFileId: null,
              mediaFileName: null,
              audioFileId: null,
              audioFileName: null,
              promptMeta: null,
              questions: [
                {
                  questionNumber: 350,
                  type: "FILL_BLANK",
                  prompt: "   ",
                  options: [],
                  acceptedAnswersText: "solar",
                  maxWords: "42",
                  points: "250",
                  explanation: "",
                },
                {
                  questionNumber: 2,
                  type: "SINGLE_CHOICE",
                  prompt: "Pick one",
                  options: [
                    { key: "A", label: "First" },
                    { key: "B", label: "Second" },
                  ],
                  acceptedAnswersText: "A",
                  maxWords: "5",
                  points: "0",
                  explanation: "",
                },
              ],
            },
          ],
        },
        {
          skill: "LISTENING",
          durationMin: 0.2,
          audioMode: "SINGLE",
          audioFileId: null,
          audioName: null,
          instructions: "",
          groups: [
            {
              title: "Part 1",
              instructions: "",
              passageText: "",
              mediaFileId: null,
              mediaFileName: null,
              audioFileId: null,
              audioFileName: null,
              promptMeta: null,
              questions: [
                {
                  questionNumber: 1,
                  type: "SHORT_ANSWER",
                  prompt: "City?",
                  options: [],
                  acceptedAnswersText: "London",
                  maxWords: "1",
                  points: "-5",
                  explanation: "",
                },
              ],
            },
          ],
        },
      ],
    });

    expect(payload.title).toBe("Clamped Bounds Test");
    expect(payload.sections[0].durationSec).toBe(10800);
    expect(payload.sections[0].groups[0].questions[0].questionNumber).toBe(200);
    expect(payload.sections[0].groups[0].questions[0].prompt).toBe("Question");
    expect(payload.sections[0].groups[0].questions[0].maxWords).toBe(10);
    expect(payload.sections[0].groups[0].questions[0].points).toBe(100);
    expect(payload.sections[0].groups[0].questions[1].maxWords).toBeNull();
    expect(payload.sections[0].groups[0].questions[1].points).toBe(1);
    expect(payload.sections[1].durationSec).toBe(60);
    expect(payload.sections[1].groups[0].questions[0].points).toBe(1);
    expect(IeltsTestInputSchema.safeParse(payload).success).toBe(true);
  });

  it("localizes JSON and plain-text diagnostics in EN and VI without raw skill or question-type enums", () => {
    const badJsonVi = parseIeltsTestJson("{not-json", "vi");
    expect(badJsonVi.errors[0]).toContain("JSON không hợp lệ");

    const badSkillVi = parseIeltsTestJson(
      JSON.stringify({ sections: [{ skill: "UNKNOWN", groups: [] }] }),
      "vi",
    );
    expect(badSkillVi.errors[0]).toContain("Phần 1:");
    expect(badSkillVi.errors[0]).toContain("Nghe, Đọc, Viết hoặc Nói");
    expect(badSkillVi.errors[0]).not.toContain("LISTENING");

    const warnVi = parseIeltsTestJson(
      JSON.stringify({
        sections: [
          {
            skill: "READING",
            groups: [
              {
                title: "Passage 1",
                questions: [
                  { questionNumber: 1, type: "SINGLE_CHOICE", prompt: "Pick one", options: ["A. Only one"] },
                ],
              },
            ],
          },
        ],
      }),
      "vi",
    );
    expect(warnVi.warnings[0]).toContain("Đọc Câu 1:");
    expect(warnVi.warnings[0]).toContain("Chọn một đáp án");
    expect(warnVi.warnings[0]).not.toContain("SINGLE_CHOICE");
    expect(warnVi.warnings[0]).not.toContain("READING");

    const warnEn = parseIeltsTestJson(
      JSON.stringify({
        sections: [
          {
            skill: "READING",
            groups: [
              {
                title: "Passage 1",
                questions: [
                  { questionNumber: 1, type: "SINGLE_CHOICE", prompt: "Pick one", options: ["A. Only one"] },
                ],
              },
            ],
          },
        ],
      }),
      "en",
    );
    expect(warnEn.warnings[0]).toContain("Reading Q1:");
    expect(warnEn.warnings[0]).toContain("Single Choice");
    expect(warnEn.warnings[0]).not.toContain("SINGLE_CHOICE");

    const emptyTextVi = parseIeltsTestText("Just plain text without questions", "vi");
    expect(emptyTextVi.errors[0]).toContain("Không nhận diện được câu hỏi nào");
  });

  it("preserves optional word/label banks on SUMMARY_COMPLETION, DIAGRAM_LABEL, and TABLE_COMPLETION without leaking maxWords or group options", () => {
    const json = JSON.stringify({
      title: "Word Bank & Map Labeling Test",
      module: "ACADEMIC",
      sections: [
        {
          skill: "LISTENING",
          durationMin: 30,
          groups: [
            {
              title: "Part 2 — Campus Tour",
              instructions:
                "Questions 11–12: Write ONE WORD ONLY.\nQuestions 15–16: Label the map, A–E.",
              options: ["A. A", "B. B", "C. C", "D. D", "E. E"],
              questions: [
                {
                  questionNumber: 11,
                  type: "FILL_BLANK",
                  prompt: "Tour meets at the ______ gate.",
                  acceptedAnswers: ["north"],
                },
                {
                  questionNumber: 15,
                  type: "map_labelling",
                  prompt: "Visitor Desk",
                  acceptedAnswers: ["b"],
                },
                {
                  questionNumber: 16,
                  type: "plan_label",
                  prompt: "Bike Shed",
                  acceptedAnswers: ["E"],
                },
              ],
            },
          ],
        },
        {
          skill: "READING",
          durationMin: 60,
          groups: [
            {
              title: "Passage 1 — Passive Cooling",
              instructions: "Complete the summary using the list of words, A–D.",
              passageText: "Traditional courtyards cooled interior rooms.",
              questions: [
                {
                  questionNumber: 1,
                  type: "summary_word_bank",
                  prompt: "Early buildings relied on ______.",
                  options: ["A. courtyards", "B. turbines", "C. pipelines", "D. glaciers"],
                  acceptedAnswers: ["a"],
                },
              ],
            },
          ],
        },
      ],
    });

    const parsed = parseIeltsTestJson(json);
    expect(parsed.errors).toEqual([]);
    const listeningQs = parsed.test!.sections[0].groups[0].questions;
    // group.options must NOT leak onto FILL_BLANK Q11
    expect(listeningQs[0].type).toBe("FILL_BLANK");
    expect(listeningQs[0].options).toEqual([]);
    expect(listeningQs[0].maxWords).toBe("1");
    // Q15 & Q16 inherit map options and must NOT inherit maxWords="1"
    expect(listeningQs[1].type).toBe("DIAGRAM_LABEL");
    expect(listeningQs[1].options).toHaveLength(5);
    expect(listeningQs[1].maxWords).toBe("");

    const payload = buildIeltsApiPayload(parsed.test!);
    const schemaCheck = IeltsTestInputSchema.safeParse(payload);
    expect(schemaCheck.success).toBe(true);
    // buildIeltsApiPayload preserves DIAGRAM_LABEL & SUMMARY_COMPLETION options + canonicalizes keys
    expect(payload.sections[0].groups[0].questions[1].options).toHaveLength(5);
    expect(payload.sections[0].groups[0].questions[1].acceptedAnswers).toEqual(["B"]);
    expect(payload.sections[0].groups[0].questions[1].maxWords).toBeNull();
    expect(payload.sections[1].groups[0].questions[0].type).toBe("SUMMARY_COMPLETION");
    expect(payload.sections[1].groups[0].questions[0].options).toHaveLength(4);
    expect(payload.sections[1].groups[0].questions[0].acceptedAnswers).toEqual(["A"]);
  });

  it("supports shared option banks in parseBulkGroupQuestions, parseOptionBankText, and plain-text import without coercing word-bank types", () => {
    const bank = parseOptionBankText(
      "Comments:\nA. Too heavy\nB) Too expensive\nC - Hard to recycle",
      "MATCHING_INFO",
    );
    expect(bank).toEqual([
      { key: "A", label: "Too heavy" },
      { key: "B", label: "Too expensive" },
      { key: "C", label: "Hard to recycle" },
    ]);

    const romanBank = parseOptionBankText("First heading\nSecond heading", "MATCHING_HEADINGS");
    expect(romanBank).toEqual([
      { key: "i", label: "First heading" },
      { key: "ii", label: "Second heading" },
    ]);

    // Inline shared option box above numbered questions in bulk paste
    const bulkInline = parseBulkGroupQuestions(
      "Comments:\nA. Too heavy\nB. Too expensive\nC. Hard to recycle\n25. the cycle helmet\n26. the folding lock",
      "25. A\n26. B",
      { defaultType: "MATCHING_INFO", startNumber: 25 },
    );
    expect(bulkInline.questions).toHaveLength(2);
    expect(bulkInline.questions[0].options).toHaveLength(3);
    expect(bulkInline.questions[1].options).toHaveLength(3);
    expect(bulkInline.questions[0].acceptedAnswersText).toBe("A");

    // Explicit sharedOptions on SUMMARY_COMPLETION must NOT coerce to SINGLE_CHOICE and clears maxWords
    const bulkWordBank = parseBulkGroupQuestions(
      "31. Early builders used ______.\n32. Modern designs prefer ______.",
      "31. A\n32. B",
      {
        defaultType: "SUMMARY_COMPLETION",
        startNumber: 31,
        maxWords: "2",
        sharedOptions: [
          { key: "A", label: "stone" },
          { key: "B", label: "steel" },
        ],
      },
    );
    expect(bulkWordBank.questions[0].type).toBe("SUMMARY_COMPLETION");
    expect(bulkWordBank.questions[0].options).toHaveLength(2);
    expect(bulkWordBank.questions[0].maxWords).toBe("");

    // Plain-text import with shared Word Bank up to N
    const plainRes = parseIeltsTestText(`# Reading
## Passage 1
Sample reading passage.

### Questions 1-2 (SUMMARY_COMPLETION)
Word Bank:
A. airflow
M. sunlight
N. moisture
1. Shade improves ______ inside rooms. => A
2. High windows increase ______. => M
`);
    expect(plainRes.errors).toEqual([]);
    const qs = plainRes.test!.sections[0].groups[0].questions;
    expect(qs[0].type).toBe("SUMMARY_COMPLETION");
    expect(qs[0].options.map((o) => o.key)).toEqual(["A", "M", "N"]);
    expect(qs[1].options.map((o) => o.key)).toEqual(["A", "M", "N"]);

    // AI prompt covers Matching Info, Map Labeling, and Word-Bank Summary examples
    expect(IELTS_AI_CONVERSION_PROMPT).toContain('"type": "MATCHING_INFO"');
    expect(IELTS_AI_CONVERSION_PROMPT).toContain('"type": "DIAGRAM_LABEL"');
    expect(IELTS_AI_CONVERSION_PROMPT).toContain('"type": "SUMMARY_COMPLETION"');
  });

  it("preserves Markdown subheadings, nested lists, and tables in plain-text passages and instructs AI to preserve Markdown formatting", () => {
    const mdText = `# Listening (30m)
## Part 1 — City Sports Centre
Instructions: Write **ONE WORD ONLY**.
### Opening Hours
- Weekdays: 6am – 10pm
  - Pool closes at *9pm*
- Weekends: 8am – 8pm

| Facility | Status |
| --- | --- |
| Sauna | Open |

### Questions 1-1 (FILL_BLANK, max 1 word)
1. Reception desk closes at ______ => 9pm
`;
    const parsed = parseIeltsTestText(mdText);
    expect(parsed.errors).toEqual([]);
    const group = parsed.test!.sections[0].groups[0];
    expect(group.passageText).toContain("### Opening Hours");
    expect(group.passageText).toContain("  - Pool closes at *9pm*");
    expect(group.passageText).toContain("| Facility | Status |");
    expect(group.questions).toHaveLength(1);
    expect(group.questions[0].acceptedAnswersText).toBe("9pm");

    expect(IELTS_AI_CONVERSION_PROMPT).toContain("Preserve ALL original formatting using clean Markdown");
    expect(IELTS_AI_CONVERSION_PROMPT).toContain("Markdown pipe tables");
    expect(IELTS_AI_CONVERSION_PROMPT).toContain("never output raw HTML tags");
  });

  it("infers multi-answer MULTIPLE_CHOICE points in plain-text and bulk importers when points is unspecified (#19)", () => {
    const plain = `Title: Multi-Answer Points Inference
Module: Academic

# Listening (30m)
## Part 3 — Seminar
### Questions 21-25 (MULTIPLE_CHOICE)
21. Which THREE topics will the students cover? => A, C, E
A. transport
B. housing
C. energy
D. tourism
E. waste
24. Which TWO sources are most recent?
A. journal
B. census
C. podcast
D. report

Answers:
24. B, D
`;
    const parsed = parseIeltsTestText(plain);
    expect(parsed.errors).toEqual([]);
    const qs = parsed.test!.sections[0].groups[0].questions;
    expect(qs).toHaveLength(2);
    expect(qs[0]).toMatchObject({
      questionNumber: 21,
      type: "MULTIPLE_CHOICE",
      acceptedAnswersText: "A | C | E",
      points: "3",
    });
    expect(qs[1]).toMatchObject({
      questionNumber: 24,
      type: "MULTIPLE_CHOICE",
      acceptedAnswersText: "B | D",
      points: "2",
    });

    // Bulk paste infers points from answer count (both numbered and unnumbered modes)
    const bulkNumbered = parseBulkGroupQuestions(
      "21. Choose THREE features.\nA. solar\nB. wind\nC. hydro\nD. tidal\nE. nuclear\n24. Choose TWO dates.\nA. Mon\nB. Tue\nC. Wed\nD. Thu",
      "21. A, C, E\n24. B, D",
      { defaultType: "MULTIPLE_CHOICE", startNumber: 21, points: "1" },
    );
    expect(bulkNumbered.questions).toHaveLength(2);
    expect(bulkNumbered.questions[0]).toMatchObject({
      questionNumber: 21,
      points: "3",
      acceptedAnswersText: "A | C | E",
    });
    expect(bulkNumbered.questions[1]).toMatchObject({
      questionNumber: 24,
      points: "2",
      acceptedAnswersText: "B | D",
    });

    // Unnumbered one-question-per-line bulk paste advances questionNumber across multi-mark spans
    const bulkUnnumbered = parseBulkGroupQuestions(
      "Choose THREE features. => A, C, E\nChoose TWO dates. => B, D",
      "",
      {
        defaultType: "MULTIPLE_CHOICE",
        startNumber: 21,
        sharedOptions: [
          { key: "A", label: "Opt A" },
          { key: "B", label: "Opt B" },
          { key: "C", label: "Opt C" },
          { key: "D", label: "Opt D" },
          { key: "E", label: "Opt E" },
        ],
      },
    );
    expect(bulkUnnumbered.questions).toHaveLength(2);
    expect(bulkUnnumbered.questions[0]).toMatchObject({
      questionNumber: 21,
      points: "3",
      acceptedAnswersText: "A | C | E",
    });
    expect(bulkUnnumbered.questions[1]).toMatchObject({
      questionNumber: 24,
      points: "2",
      acceptedAnswersText: "B | D",
    });

    // Custom explicit defaults.points (e.g. "5") is respected
    const bulkCustomPts = parseBulkGroupQuestions(
      "1. Pick TWO.\nA. One\nB. Two\nC. Three",
      "1. A, B",
      { defaultType: "MULTIPLE_CHOICE", startNumber: 1, points: "5" },
    );
    expect(bulkCustomPts.questions[0].points).toBe("5");
  });

  it("uses multi-answer question spans in merged instruction range prefixes (#29)", () => {
    const merged = mergeIeltsGroups(
      {
        title: "Part 3",
        instructions: "Choose TWO letters, A–E.",
        passageText: "",
        mediaFileId: null,
        mediaFileName: null,
        audioFileId: null,
        audioFileName: null,
        promptMeta: null,
        questions: [
          {
            questionNumber: 21,
            type: "MULTIPLE_CHOICE",
            prompt: "Which TWO features?",
            options: [
              { key: "A", label: "One" },
              { key: "B", label: "Two" },
              { key: "C", label: "Three" },
            ],
            acceptedAnswersText: "A | C",
            maxWords: "",
            points: "2",
            explanation: "",
          },
        ],
      },
      {
        title: "Part 3 — Part B",
        instructions: "Choose THREE letters, A–F.",
        passageText: "",
        mediaFileId: null,
        mediaFileName: null,
        audioFileId: null,
        audioFileName: null,
        promptMeta: null,
        questions: [
          {
            questionNumber: 23,
            type: "MULTIPLE_CHOICE",
            prompt: "Which THREE risks?",
            options: [
              { key: "A", label: "R1" },
              { key: "B", label: "R2" },
              { key: "C", label: "R3" },
              { key: "D", label: "R4" },
            ],
            acceptedAnswersText: "A | B | D",
            maxWords: "",
            points: "3",
            explanation: "",
          },
        ],
      },
      "LISTENING",
      3,
    );

    expect(merged.instructions).toContain("Questions 21–22: Choose TWO letters, A–E.");
    expect(merged.instructions).toContain("Questions 23–25: Choose THREE letters, A–F.");
  });
});
