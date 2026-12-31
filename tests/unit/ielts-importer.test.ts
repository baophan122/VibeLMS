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
});
