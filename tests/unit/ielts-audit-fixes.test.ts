import { describe, expect, it } from "vitest";
import {
  canRevealIeltsAnswerKey,
  isSectionLockedBack,
  isSectionResponseForbidden,
} from "@/lib/ielts/exam-policy";
import { redactIeltsAttemptForViewer } from "@/lib/grading/submission-visibility";
import {
  expandOptionalAcceptedAnswer,
  gradeQuestionAnswer,
} from "@/lib/ielts/answer-grader";
import {
  rawToListeningBand,
  rawToReadingBand,
} from "@/lib/ielts/band-conversion";
import {
  WRITING_TASK_1_GT_RUBRIC,
  WRITING_TASK_1_RUBRIC,
  getWritingTask1Rubric,
} from "@/lib/ielts/rubrics";
import { IeltsTestInputSchema } from "@/lib/schemas";
import { normalizePassageMarks } from "@/lib/ielts/passage-marks";
import { resolveWritingTaskSlots } from "@/lib/ielts/writing-slots";
import {
  buildIeltsApiPayload,
  parseBulkGroupQuestions,
  parseIeltsTestText,
} from "@/lib/ielts/test-importer";
import {
  formatDuplicateTitle,
  localizeAutoNotification,
} from "@/lib/i18n/auto-content";

describe("C1: Exam section locking and forward-write prevention", () => {
  const orderedSkills = ["LISTENING", "READING", "WRITING", "SPEAKING"];

  it("rejects invalid targetSkill in isSectionLockedBack when locked in EXAM mode", () => {
    expect(
      isSectionLockedBack({
        orderedSkills: ["LISTENING", "READING"],
        currentSkill: "LISTENING",
        targetSkill: "WRITING",
        lockSections: true,
        mode: "EXAM",
      }),
    ).toBe(true);
  });

  it("prevents writing responses into future sections while parked on an earlier section", () => {
    expect(
      isSectionResponseForbidden({
        orderedSkills,
        currentSkill: "LISTENING",
        responseSkill: "READING",
        lockSections: true,
        mode: "EXAM",
      }),
    ).toBe(true);
    expect(
      isSectionResponseForbidden({
        orderedSkills,
        currentSkill: "LISTENING",
        nextSkill: "LISTENING",
        responseSkill: "WRITING",
        lockSections: true,
        mode: "EXAM",
      }),
    ).toBe(true);
    expect(
      isSectionResponseForbidden({
        orderedSkills,
        currentSkill: "LISTENING",
        responseSkill: "LISTENING",
        lockSections: true,
        mode: "EXAM",
      }),
    ).toBe(false);
  });

  it("allows flushing currentSkill responses during a valid forward section switch", () => {
    expect(
      isSectionResponseForbidden({
        orderedSkills,
        currentSkill: "LISTENING",
        nextSkill: "READING",
        responseSkill: "LISTENING",
        lockSections: true,
        mode: "EXAM",
      }),
    ).toBe(false);
    expect(
      isSectionResponseForbidden({
        orderedSkills,
        currentSkill: "LISTENING",
        nextSkill: "READING",
        responseSkill: "READING",
        lockSections: true,
        mode: "EXAM",
      }),
    ).toBe(false);
    expect(
      isSectionResponseForbidden({
        orderedSkills,
        currentSkill: "LISTENING",
        nextSkill: "READING",
        responseSkill: "WRITING",
        lockSections: true,
        mode: "EXAM",
      }),
    ).toBe(true);
  });

  it("allows free cross-section writes in PRACTICE mode or when lockSections is false", () => {
    expect(
      isSectionResponseForbidden({
        orderedSkills,
        currentSkill: "LISTENING",
        responseSkill: "READING",
        lockSections: true,
        mode: "PRACTICE",
      }),
    ).toBe(false);
    expect(
      isSectionResponseForbidden({
        orderedSkills,
        currentSkill: "WRITING",
        responseSkill: "LISTENING",
        lockSections: false,
        mode: "EXAM",
      }),
    ).toBe(false);
  });
});

describe("C3: Answer key redaction during REVISION_REQUESTED and showAnswerKey=false", () => {
  const baseAttempt = {
    status: "SUBMITTED",
    mode: "PRACTICE",
    writingT1Band: 6.5,
    writingT2Band: 7.0,
    writingBand: 7.0,
    speakingBand: null,
    overallBand: 7.0,
    rubricScoresJson: "{}",
    overallFeedback: "Revise task 2 conclusion.",
    correctedFileId: null,
    correctedFile: null,
    assignment: { showAnswerKey: false },
    responses: [
      {
        autoIsCorrect: true,
        autoScore: 1,
        overrideScore: 1,
        overrideNote: "Good",
      },
    ],
    annotations: [],
    revisions: [],
  };

  it("hides answer verdicts in PRACTICE mode when assignment showAnswerKey is false", () => {
    expect(
      canRevealIeltsAnswerKey({
        isTeacher: false,
        status: "SUBMITTED",
        mode: "PRACTICE",
        showAnswerKey: false,
      }),
    ).toBe(false);

    const redacted = redactIeltsAttemptForViewer(baseAttempt, false);
    expect(redacted.responses[0].autoIsCorrect).toBeNull();
    expect(redacted.responses[0].autoScore).toBeNull();
    expect(redacted.responses[0].overrideScore).toBeNull();
  });

  it("hides answer verdicts during REVISION_REQUESTED even when showAnswerKey is true", () => {
    const revAttempt = {
      ...baseAttempt,
      status: "REVISION_REQUESTED",
      mode: "PRACTICE",
      assignment: { showAnswerKey: true },
    };
    const redacted = redactIeltsAttemptForViewer(revAttempt, false);
    expect(redacted.responses[0].autoIsCorrect).toBeNull();
    expect(redacted.responses[0].autoScore).toBeNull();
    expect(redacted.overallFeedback).toBe("Revise task 2 conclusion.");
  });

  it("reveals answer verdicts in unassigned Practice Library attempts once submitted", () => {
    const libraryAttempt = {
      ...baseAttempt,
      status: "SUBMITTED",
      mode: "PRACTICE",
      assignment: null,
    };
    const redacted = redactIeltsAttemptForViewer(libraryAttempt, false);
    expect(redacted.responses[0].autoIsCorrect).toBe(true);
    expect(redacted.responses[0].autoScore).toBe(1);
  });
});

describe("C4 & S4: IELTS answer grader accuracy improvements", () => {
  it("checks accepted-answer match before failing maxWords for word+number answers", () => {
    const dateRes = gradeQuestionAnswer(
      {
        type: "FILL_BLANK",
        points: 1,
        maxWords: 1,
        acceptedAnswers: ["15 October"],
      },
      { responseText: "15 October" },
    );
    expect(dateRes.isCorrect).toBe(true);
    expect(dateRes.score).toBe(1);

    const numWordsRes = gradeQuestionAnswer(
      {
        type: "SHORT_ANSWER",
        points: 1,
        maxWords: 2,
        acceptedAnswers: ["250 solar panels"],
      },
      { responseText: "250 solar panels" },
    );
    expect(numWordsRes.isCorrect).toBe(true);

    const overLimitWrong = gradeQuestionAnswer(
      {
        type: "FILL_BLANK",
        points: 1,
        maxWords: 2,
        acceptedAnswers: ["public transport"],
      },
      { responseText: "the public transport" },
    );
    expect(overLimitWrong.isCorrect).toBe(false);
    expect(overLimitWrong.reason).toContain("Exceeded word limit");
  });

  it("normalizes time abbreviations, numeric commas, periods, and hyphens", () => {
    expect(
      gradeQuestionAnswer(
        { type: "SHORT_ANSWER", points: 1, acceptedAnswers: ["9 am"] },
        { responseText: "9 a.m." },
      ).isCorrect,
    ).toBe(true);
    expect(
      gradeQuestionAnswer(
        { type: "SHORT_ANSWER", points: 1, acceptedAnswers: ["9 am"] },
        { responseText: "9am" },
      ).isCorrect,
    ).toBe(true);
    expect(
      gradeQuestionAnswer(
        { type: "FILL_BLANK", points: 1, acceptedAnswers: ["1500"] },
        { responseText: "1,500" },
      ).isCorrect,
    ).toBe(true);
    expect(
      gradeQuestionAnswer(
        { type: "FILL_BLANK", points: 1, acceptedAnswers: ["part-time"] },
        { responseText: "part time" },
      ).isCorrect,
    ).toBe(true);
    expect(
      gradeQuestionAnswer(
        { type: "FILL_BLANK", points: 1, acceptedAnswers: ["part-time"] },
        { responseText: "part - time" },
      ).isCorrect,
    ).toBe(true);
    expect(
      gradeQuestionAnswer(
        { type: "FILL_BLANK", points: 1, acceptedAnswers: ["Dr Smith"] },
        { responseText: "Dr. Smith" },
      ).isCorrect,
    ).toBe(true);
  });

  it("matches UK/US plurals, inflections, and possessives", () => {
    const pairs: Array<[string, string]> = [
      ["colours", "colors"],
      ["centres", "centers"],
      ["metres", "meters"],
      ["analysed", "analyzed"],
      ["centre's", "center's"],
      ["cheque", "check"],
      ["jewellery", "jewelry"],
      ["catalogue", "catalog"],
    ];
    for (const [accepted, response] of pairs) {
      expect(
        gradeQuestionAnswer(
          { type: "FILL_BLANK", points: 1, acceptedAnswers: [accepted] },
          { responseText: response },
        ).isCorrect,
      ).toBe(true);
    }
  });

  it("accepts not-given and n.g. variants for TFNG and YNNG", () => {
    expect(
      gradeQuestionAnswer(
        { type: "TRUE_FALSE_NOT_GIVEN", points: 1, acceptedAnswers: ["NOT GIVEN"] },
        { responseText: "not-given" },
      ).isCorrect,
    ).toBe(true);
    expect(
      gradeQuestionAnswer(
        { type: "YES_NO_NOT_GIVEN", points: 1, acceptedAnswers: ["NOT GIVEN"] },
        { responseText: "n.g." },
      ).isCorrect,
    ).toBe(true);
  });

  it("expands Cambridge parenthetical optional tokens in acceptedAnswers", () => {
    expect(expandOptionalAcceptedAnswer("(the) library")).toEqual(
      expect.arrayContaining(["library", "the library"]),
    );
    expect(expandOptionalAcceptedAnswer("book(s)")).toEqual(
      expect.arrayContaining(["book", "books"]),
    );
    expect(expandOptionalAcceptedAnswer("(19)84")).toEqual(
      expect.arrayContaining(["84", "1984"]),
    );

    expect(
      gradeQuestionAnswer(
        { type: "FILL_BLANK", points: 1, acceptedAnswers: ["(the) library"] },
        { responseText: "library" },
      ).isCorrect,
    ).toBe(true);
    expect(
      gradeQuestionAnswer(
        { type: "FILL_BLANK", points: 1, acceptedAnswers: ["(the) library"] },
        { responseText: "the library" },
      ).isCorrect,
    ).toBe(true);
    expect(
      gradeQuestionAnswer(
        { type: "FILL_BLANK", points: 1, acceptedAnswers: ["book(s)"] },
        { responseText: "books" },
      ).isCorrect,
    ).toBe(true);
  });
});

describe("S5: Band conversion non-zero floor & General Training Task 1 rubric", () => {
  it("never drops a positive raw score down to Band 0.0 when scaling to 40", () => {
    expect(rawToListeningBand(0, 40)).toBe(0);
    expect(rawToListeningBand(0.4, 40)).toBeGreaterThanOrEqual(1);
    expect(rawToListeningBand(1, 100)).toBeGreaterThanOrEqual(1);
    expect(rawToReadingBand(0, "ACADEMIC", 40)).toBe(0);
    expect(rawToReadingBand(0.4, "ACADEMIC", 40)).toBeGreaterThanOrEqual(1);
    expect(rawToReadingBand(1, "GENERAL_TRAINING", 100)).toBeGreaterThanOrEqual(1);
  });

  it("selects the General Training letter rubric for GENERAL_TRAINING Task 1", () => {
    expect(getWritingTask1Rubric("GENERAL_TRAINING")).toBe(WRITING_TASK_1_GT_RUBRIC);
    expect(getWritingTask1Rubric("GENERAL_TRAINING")[0].description).toContain("letter");
    expect(getWritingTask1Rubric("ACADEMIC")).toBe(WRITING_TASK_1_RUBRIC);
    expect(getWritingTask1Rubric(undefined)).toBe(WRITING_TASK_1_RUBRIC);
  });
});

describe("H1: IeltsTestInputSchema hardening", () => {
  const validBase = {
    title: "Cambridge Practice Test 1",
    module: "ACADEMIC" as const,
    status: "DRAFT" as const,
    sections: [
      {
        skill: "LISTENING" as const,
        durationSec: 1800,
        groups: [
          {
            title: "Part 1",
            questions: [
              {
                questionNumber: 1,
                type: "FILL_BLANK" as const,
                prompt: "Name: ______",
                points: 1,
                acceptedAnswers: ["Smith"],
              },
            ],
          },
        ],
      },
    ],
  };

  it("rejects duplicate skill sections", () => {
    const res = IeltsTestInputSchema.safeParse({
      ...validBase,
      sections: [validBase.sections[0], validBase.sections[0]],
    });
    expect(res.success).toBe(false);
  });

  it("accepts long listening transcripts up to 120,000 characters", () => {
    const longTranscript = "Speaker A: Welcome to the orientation session.\n".repeat(1200);
    expect(longTranscript.length).toBeGreaterThan(30_000);
    expect(longTranscript.length).toBeLessThan(120_000);
    const res = IeltsTestInputSchema.safeParse({
      ...validBase,
      sections: [{ ...validBase.sections[0], transcript: longTranscript }],
    });
    expect(res.success).toBe(true);
  });

  it("rejects zero-point IELTS questions", () => {
    const res = IeltsTestInputSchema.safeParse({
      ...validBase,
      sections: [
        {
          ...validBase.sections[0],
          groups: [
            {
              title: "Part 1",
              questions: [
                {
                  questionNumber: 1,
                  type: "FILL_BLANK",
                  prompt: "Name: ______",
                  points: 0,
                  acceptedAnswers: ["Smith"],
                },
              ],
            },
          ],
        },
      ],
    });
    expect(res.success).toBe(false);
  });

  it("rejects FILE_UPLOAD questions inside LISTENING or READING sections", () => {
    const res = IeltsTestInputSchema.safeParse({
      ...validBase,
      sections: [
        {
          ...validBase.sections[0],
          groups: [
            {
              title: "Part 1",
              questions: [
                {
                  questionNumber: 1,
                  type: "FILE_UPLOAD",
                  prompt: "Upload sheet",
                  points: 1,
                },
              ],
            },
          ],
        },
      ],
    });
    expect(res.success).toBe(false);
  });
});

describe("H2: Passage marks, Writing slots, Importer, Duplicate title, and Notifications", () => {
  it("sanitizes passage mark IDs so they are always safe for CSS attribute selectors", () => {
    const marks = normalizePassageMarks([
      {
        id: 'bad "id" [1]',
        groupId: "g1",
        quote: "climate change",
        color: "yellow",
      },
      {
        groupId: "g1",
        quote: '"urban" heat [island]',
        color: "green",
      },
    ]);
    expect(marks).toHaveLength(2);
    for (const m of marks) {
      expect(m.id).toMatch(/^[A-Za-z0-9_-]+$/);
    }
  });

  it("prefers explicit taskNumber / promptMeta.taskNumber in resolveWritingTaskSlots", () => {
    const items = [
      { id: "a", label: "Bài viết học thuật", promptMeta: { taskNumber: 2 } },
      { id: "b", label: "Biểu đồ cột", taskNumber: 1 },
    ];
    const resolved = resolveWritingTaskSlots(items);
    expect(resolved.task1?.id).toBe("b");
    expect(resolved.task2?.id).toBe("a");

    const singleTask2 = resolveWritingTaskSlots([
      { id: "only", label: "Bài luận", promptMeta: { taskNumber: 2 } },
    ]);
    expect(singleTask2.task1).toBeNull();
    expect(singleTask2.task2?.id).toBe("only");
  });

  it("parses Vietnamese headings, N/G answers, and colon/dash question separators", () => {
    const raw = `Title: Đề thi thử Đọc IELTS
Module: Academic

# Đọc (60m)
## Passage 1 — Năng lượng tái tạo
Solar energy capacity doubled between 2020 and 2025.

### Questions 1-3 (TFNG)
1: Solar capacity doubled between 2020 and 2025.
2 - Wind turbines were banned in 2024.
3. Hydro power fell by 10 - 20 percent.

Đáp án:
1. T
2. N/G
3. NOTGIVEN
`;
    const parsed = parseIeltsTestText(raw, "vi");
    expect(parsed.errors).toEqual([]);
    expect(parsed.test?.sections).toHaveLength(1);
    expect(parsed.test?.sections[0].skill).toBe("READING");
    const qs = parsed.test!.sections[0].groups[0].questions;
    expect(qs).toHaveLength(3);
    expect(qs[0].acceptedAnswersText).toBe("TRUE");
    expect(qs[1].acceptedAnswersText).toBe("NOT GIVEN");
    expect(qs[2].acceptedAnswersText).toBe("NOT GIVEN");
  });

  it("applies maxWords only to completion types and joins wrapped lines in parseBulkGroupQuestions", () => {
    const mcq = parseBulkGroupQuestions(
      `1. Which factor is mentioned first
in the opening paragraph?
A. Cost of materials
and shipping fees
B. Weather conditions`,
      "1. A",
      { defaultType: "SINGLE_CHOICE", startNumber: 1, maxWords: "2", points: "1" },
    );
    expect(mcq.questions).toHaveLength(1);
    expect(mcq.questions[0].maxWords).toBe("");
    expect(mcq.questions[0].prompt).toContain("opening paragraph?");
    expect(mcq.questions[0].options[0].label).toContain("shipping fees");

    const fill = parseBulkGroupQuestions("1. Main venue: ______", "1. Town Hall | Hall", {
      defaultType: "FILL_BLANK",
      startNumber: 1,
      maxWords: "2",
      points: "1",
    });
    expect(fill.questions[0].maxWords).toBe("2");
  });

  it("uses canonical answer splitting in buildIeltsApiPayload", () => {
    const payload = buildIeltsApiPayload({
      title: "Canonical Answer Test",
      description: "",
      module: "ACADEMIC",
      sections: [
        {
          skill: "LISTENING",
          durationMin: 30,
          audioMode: "SINGLE",
          audioFileId: null,
          audioName: null,
          instructions: "",
          transcript: "",
          groups: [
            {
              title: "Part 1",
              instructions: "",
              passageText: "",
              mediaFileId: null,
              mediaFileName: null,
              audioFileId: null,
              audioFileName: null,
              promptMeta: {},
              questions: [
                {
                  questionNumber: 1,
                  type: "FILL_BLANK",
                  prompt: "Fee: ______",
                  options: [],
                  acceptedAnswersText: "15 | fifteen | £15",
                  explanation: "",
                  maxWords: "2",
                  points: "1",
                },
                {
                  questionNumber: 2,
                  type: "MULTIPLE_CHOICE",
                  prompt: "Choose TWO letters",
                  options: [
                    { key: "A", label: "Solar" },
                    { key: "B", label: "Wind" },
                    { key: "C", label: "Hydro" },
                  ],
                  acceptedAnswersText: "a, c",
                  explanation: "",
                  maxWords: "",
                  points: "2",
                },
                {
                  questionNumber: 3,
                  type: "TRUE_FALSE_NOT_GIVEN",
                  prompt: "Statement",
                  options: [],
                  acceptedAnswersText: "N/G",
                  explanation: "",
                  maxWords: "",
                  points: "1",
                },
              ],
            },
          ],
        },
      ],
    });
    expect(payload.sections[0].groups[0].questions[0].acceptedAnswers).toEqual([
      "15",
      "fifteen",
      "£15",
    ]);
    expect(payload.sections[0].groups[0].questions[1].acceptedAnswers).toEqual(["A", "C"]);
    expect(payload.sections[0].groups[0].questions[2].acceptedAnswers).toEqual(["NOT GIVEN"]);
  });

  it("clamps duplicated titles to 160 characters and localizes mode-specific assign notifications", () => {
    const longTitle = "A".repeat(160);
    expect(formatDuplicateTitle(longTitle, "en", 160).length).toBeLessThanOrEqual(160);
    expect(formatDuplicateTitle(longTitle, "vi", 160).length).toBeLessThanOrEqual(160);

    const examOnly = localizeAutoNotification(
      {
        title: "New IELTS Mock Test: Cambridge 19",
        body: "Ready in Exam Mode.",
      },
      "vi",
    );
    expect(examOnly.title).toBe("Đề thi thử IELTS mới: Cambridge 19");
    expect(examOnly.body).toBe("Sẵn sàng ở chế độ Thi.");

    const practiceOnly = localizeAutoNotification(
      {
        title: "New IELTS Mock Test: Cambridge 19",
        body: "Ready in Practice Mode.",
      },
      "vi",
    );
    expect(practiceOnly.body).toBe("Sẵn sàng ở chế độ Luyện tập.");
  });
});
