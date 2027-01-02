import { describe, expect, it } from "vitest";
import {
  READING_PASSAGE_PLACEHOLDER_DEFAULT,
  clampPromptMeta,
  computeFallbackQuestionNumber,
  evaluateIeltsTestReadiness,
  getNextOptionKey,
  hasEditableOptionBank,
  isFixedVerdictOptionSet,
  isQuestionAnswerKeyValidForOptions,
  OPTIONAL_WORD_BANK_TYPES,
  pruneAnswerOnOptionDelete,
  reconcileSavedSectionIds,
  resolveSpeakingPartNumber,
  resolveWritingTaskSlotNumber,
  sanitizeAnswersForType,
  syncAnswersOnOptionKeyRename,
  transitionQuestionType,
  type InternalQuestion,
  type InternalSection,
} from "@/lib/ielts/builder-readiness";

function makeUidSeq() {
  let n = 0;
  return () => `uid-${++n}`;
}

function makeQuestion(overrides: Partial<InternalQuestion> = {}): InternalQuestion {
  return {
    _uid: "q-1",
    questionNumber: 1,
    type: "SINGLE_CHOICE",
    prompt: "Which statement is correct?",
    options: [
      { key: "A", label: "Alpha", _uid: "o-1" },
      { key: "B", label: "Beta", _uid: "o-2" },
      { key: "C", label: "Gamma", _uid: "o-3" },
    ],
    acceptedAnswersText: "B",
    maxWords: "",
    points: "1",
    explanation: "",
    ...overrides,
  };
}

describe("IELTS builder option-key sync & type transitions", () => {
  it("syncs acceptedAnswersText when an option key is renamed (SINGLE_CHOICE, MATCHING, MULTIPLE_CHOICE)", () => {
    const opts = [{ key: "A" }, { key: "ii" }, { key: "C" }];
    expect(syncAnswersOnOptionKeyRename("SINGLE_CHOICE", "B", "B", "ii", opts)).toBe("ii");
    expect(syncAnswersOnOptionKeyRename("MATCHING_HEADINGS", "b", "B", "ii", opts)).toBe("ii");
    expect(
      syncAnswersOnOptionKeyRename("MULTIPLE_CHOICE", "A|B", "B", "ii", opts),
    ).toBe("A|ii");
    // Renaming an unrelated key leaves the answer intact
    expect(syncAnswersOnOptionKeyRename("SINGLE_CHOICE", "A", "C", "Z", opts)).toBe("A");
  });

  it("prunes deleted option keys from acceptedAnswersText unless another option shares the key", () => {
    const remaining = [{ key: "A" }, { key: "C" }];
    expect(pruneAnswerOnOptionDelete("SINGLE_CHOICE", "B", "B", remaining)).toBe("");
    expect(pruneAnswerOnOptionDelete("MULTIPLE_CHOICE", "A|B|C", "B", remaining)).toBe("A|C");
    expect(pruneAnswerOnOptionDelete("MATCHING_INFO", "b", "B", remaining)).toBe("");
    // Duplicate key still present -> keep answer
    expect(
      pruneAnswerOnOptionDelete("SINGLE_CHOICE", "B", "B", [{ key: "A" }, { key: "B" }]),
    ).toBe("B");
  });

  it("resets stale TFNG/YNNG options to fresh A-D options when switching to choice/matching types", () => {
    const createUid = makeUidSeq();
    const tfngQuestion = makeQuestion({
      type: "TRUE_FALSE_NOT_GIVEN",
      options: [
        { key: "TRUE", label: "TRUE", _uid: "t1" },
        { key: "FALSE", label: "FALSE", _uid: "t2" },
        { key: "NOT GIVEN", label: "NOT GIVEN", _uid: "t3" },
      ],
      acceptedAnswersText: "TRUE",
    });

    expect(isFixedVerdictOptionSet(tfngQuestion.options)).toBe(true);

    const switched = transitionQuestionType(tfngQuestion, "SINGLE_CHOICE", createUid);
    expect(switched.type).toBe("SINGLE_CHOICE");
    expect(switched.options.map((o) => o.key)).toEqual(["A", "B", "C", "D"]);
    expect(switched.options.every((o) => o.label === "")).toBe(true);
    expect(switched.acceptedAnswersText).toBe("");
  });

  it("sanitizes answers when switching between FILL_BLANK, MULTIPLE_CHOICE, SINGLE_CHOICE, and TFNG/YNNG", () => {
    const createUid = makeUidSeq();
    expect(sanitizeAnswersForType("TRUE_FALSE_NOT_GIVEN", "n/g")).toBe("NOT GIVEN");
    expect(sanitizeAnswersForType("TRUE_FALSE_NOT_GIVEN", "NOTGIVEN")).toBe("NOT GIVEN");
    expect(sanitizeAnswersForType("YES_NO_NOT_GIVEN", "y")).toBe("YES");
    expect(sanitizeAnswersForType("FREE_WRITING", "A")).toBe("");

    const multi = makeQuestion({
      type: "MULTIPLE_CHOICE",
      acceptedAnswersText: "A|C",
    });
    const toSingle = transitionQuestionType(multi, "SINGLE_CHOICE", createUid);
    expect(toSingle.acceptedAnswersText).toBe("A");

    const fill = makeQuestion({
      type: "FILL_BLANK",
      options: [],
      acceptedAnswersText: "solar panels | panels",
      maxWords: "2",
    });
    const fillToSingle = transitionQuestionType(fill, "SINGLE_CHOICE", createUid);
    expect(fillToSingle.maxWords).toBe("");
    expect(fillToSingle.options.map((o) => o.key)).toEqual(["A", "B", "C", "D"]);
    expect(fillToSingle.acceptedAnswersText).toBe("");
  });

  it("validates answer keys against current option sets", () => {
    const opts = [{ key: "A" }, { key: "B" }, { key: "C" }];
    expect(isQuestionAnswerKeyValidForOptions("SINGLE_CHOICE", "B", opts)).toBe(true);
    expect(isQuestionAnswerKeyValidForOptions("SINGLE_CHOICE", "D", opts)).toBe(false);
    expect(isQuestionAnswerKeyValidForOptions("MULTIPLE_CHOICE", "A|C", opts)).toBe(true);
    expect(isQuestionAnswerKeyValidForOptions("MULTIPLE_CHOICE", "A|Z", opts)).toBe(false);
    expect(isQuestionAnswerKeyValidForOptions("TRUE_FALSE_NOT_GIVEN", "n/g", [])).toBe(true);
    expect(isQuestionAnswerKeyValidForOptions("TRUE_FALSE_NOT_GIVEN", "YES", [])).toBe(false);
    expect(isQuestionAnswerKeyValidForOptions("FILL_BLANK", "library", [])).toBe(true);
    expect(isQuestionAnswerKeyValidForOptions("FILL_BLANK", "   ", [])).toBe(false);
  });
});

describe("IELTS builder numbering, promptMeta & DB ID reconciliation", () => {
  it("computes sequential fallback question numbers across Passage 2+ instead of resetting to 1", () => {
    const sec = {
      groups: [
        { questions: [{ questionNumber: 1 }, { questionNumber: 2 }, { questionNumber: 13 }] },
        { questions: [{ questionNumber: 0 }, { questionNumber: 15 }] },
      ],
    };
    expect(computeFallbackQuestionNumber(sec, 1, 0)).toBe(14);
    expect(computeFallbackQuestionNumber(sec, 0, 0)).toBe(1);
  });

  it("resolves Writing task slots and Speaking parts cleanly and clamps promptMeta", () => {
    expect(
      resolveWritingTaskSlotNumber({ title: "Bài viết học thuật", promptMeta: { taskNumber: 2 } }, 0),
    ).toBe(2);
    expect(resolveWritingTaskSlotNumber({ title: "Writing Task 2", promptMeta: null }, 0)).toBe(2);
    expect(resolveWritingTaskSlotNumber({ title: "Custom Essay", promptMeta: null }, 0)).toBe(1);

    expect(
      resolveSpeakingPartNumber({ title: "Speaking Cue Card", promptMeta: { part: 2 } }, 0),
    ).toBe(2);
    expect(resolveSpeakingPartNumber({ title: "Speaking Part 3 — Follow up", promptMeta: null }, 0)).toBe(3);

    expect(
      clampPromptMeta("WRITING", { taskNumber: 5, minWords: 10, recommendedMinutes: 200 }),
    ).toEqual({ taskNumber: 2, minWords: 50, recommendedMinutes: 120 });
    expect(
      clampPromptMeta("SPEAKING", { part: 0, prepSec: -10, talkSec: 5 }),
    ).toEqual({ part: 1, prepSec: 0, talkSec: 15 });
  });

  it("reconciles newly persisted DB IDs into live client sections without dropping _uid", () => {
    const current: InternalSection[] = [
      {
        skill: "READING",
        durationMin: 60,
        audioMode: "SINGLE",
        audioFileId: null,
        audioName: null,
        instructions: "",
        groups: [
          {
            _uid: "g-1",
            title: "Passage 1",
            instructions: "",
            passageText: "Passage body",
            mediaFileId: null,
            mediaFileName: null,
            audioFileId: null,
            audioFileName: null,
            promptMeta: null,
            questions: [makeQuestion({ _uid: "q-new-1", id: undefined, questionNumber: 1 })],
          },
        ],
      },
    ];

    const reconciled = reconcileSavedSectionIds(current, [
      {
        id: "sec-db-1",
        skill: "READING",
        groups: [
          {
            id: "grp-db-1",
            orderIndex: 0,
            questions: [{ id: "q-db-1", orderIndex: 0, questionNumber: 1 }],
          },
        ],
      },
    ]);

    expect(reconciled[0].id).toBe("sec-db-1");
    expect(reconciled[0].groups[0].id).toBe("grp-db-1");
    expect(reconciled[0].groups[0]._uid).toBe("g-1");
    expect(reconciled[0].groups[0].questions[0].id).toBe("q-db-1");
    expect(reconciled[0].groups[0].questions[0]._uid).toBe("q-new-1");
  });
});

describe("evaluateIeltsTestReadiness", () => {
  it("flags missing audio, placeholder Reading passages, missing answer keys, empty prompts, and >2 Writing tasks", () => {
    const report = evaluateIeltsTestReadiness({
      title: "Hi",
      description: "",
      sections: [
        {
          skill: "LISTENING",
          audioMode: "PER_SECTION",
          audioFileId: null,
          instructions: "",
          transcript: "",
          groups: [
            {
              title: "Part 1",
              instructions: "",
              passageText: "",
              audioFileId: "audio-1",
              promptMeta: null,
              questions: [
                makeQuestion({
                  type: "FILL_BLANK",
                  options: [],
                  prompt: "",
                  acceptedAnswersText: "",
                }),
              ],
            },
            {
              title: "Part 2",
              instructions: "",
              passageText: "",
              audioFileId: null,
              promptMeta: null,
              questions: [
                makeQuestion({
                  questionNumber: 1,
                  type: "SINGLE_CHOICE",
                  options: [{ key: "A", label: "Only one", _uid: "o1" }],
                  acceptedAnswersText: "A",
                }),
              ],
            },
          ],
        },
        {
          skill: "READING",
          audioMode: "SINGLE",
          audioFileId: null,
          instructions: "",
          groups: [
            {
              title: "Passage 1",
              instructions: "",
              passageText: READING_PASSAGE_PLACEHOLDER_DEFAULT,
              audioFileId: null,
              promptMeta: null,
              questions: [makeQuestion({ acceptedAnswersText: "Z" })],
            },
          ],
        },
        {
          skill: "WRITING",
          audioMode: "SINGLE",
          audioFileId: null,
          instructions: "",
          groups: [
            {
              title: "Writing Task 1",
              instructions: "",
              passageText: "Chart prompt",
              audioFileId: null,
              promptMeta: { taskNumber: 1, minWords: 150, recommendedMinutes: 20 },
              questions: [makeQuestion({ type: "FREE_WRITING", options: [], acceptedAnswersText: "" })],
            },
            {
              title: "Writing Task 2",
              instructions: "",
              passageText: "Essay prompt",
              audioFileId: null,
              promptMeta: { taskNumber: 2, minWords: 250, recommendedMinutes: 40 },
              questions: [
                makeQuestion({ questionNumber: 2, type: "FREE_WRITING", options: [], acceptedAnswersText: "" }),
                makeQuestion({ questionNumber: 3, type: "FREE_WRITING", options: [], acceptedAnswersText: "" }),
              ],
            },
          ],
        },
      ],
    });

    expect(report.readyToPublish).toBe(false);
    const codes = report.issues.map((i) => i.code);
    expect(codes).toContain("TITLE_TOO_SHORT");
    expect(codes).toContain("MISSING_PART_AUDIO");
    expect(codes).toContain("EMPTY_PROMPTS");
    expect(codes).toContain("INVALID_OPTIONS");
    expect(codes).toContain("DUPLICATE_QUESTION_NUMBERS");
    expect(codes).toContain("EMPTY_PASSAGE");
    expect(codes).toContain("MISSING_ANSWER_KEYS");
    expect(codes).toContain("EXTRA_WRITING_TASKS");
    expect(codes).toContain("QUESTION_COUNT_BENCHMARK");
  });

  it("reports readyToPublish=true for a well-formed 40-question Listening test with audio and keys", () => {
    const questions = Array.from({ length: 40 }, (_, i) =>
      makeQuestion({
        _uid: `q-${i + 1}`,
        questionNumber: i + 1,
        type: "FILL_BLANK",
        options: [],
        prompt: `Blank ${i + 1}`,
        acceptedAnswersText: `answer${i + 1}`,
      }),
    );
    const report = evaluateIeltsTestReadiness({
      title: "Cambridge IELTS 19 Listening Test 1",
      description: "Official format test",
      sections: [
        {
          skill: "LISTENING",
          audioMode: "SINGLE",
          audioFileId: "audio-full-1",
          instructions: "",
          transcript: "",
          groups: [
            {
              title: "Part 1",
              instructions: "",
              passageText: "",
              audioFileId: null,
              promptMeta: null,
              questions,
            },
          ],
        },
      ],
    });

    expect(report.readyToPublish).toBe(true);
    expect(report.blockingCount).toBe(0);
    expect(report.warningCount).toBe(0);
    expect(report.issues).toEqual([]);
  });

  it("counts multi-answer MULTIPLE_CHOICE mark spans toward the 40-mark Listening/Reading benchmark", () => {
    const questions: InternalQuestion[] = [];
    // Q1–20: 20 single-mark items
    for (let n = 1; n <= 20; n += 1) {
      questions.push(
        makeQuestion({
          _uid: `q-${n}`,
          questionNumber: n,
          type: "FILL_BLANK",
          options: [],
          prompt: `Blank ${n}`,
          acceptedAnswersText: `ans${n}`,
          points: "1",
        }),
      );
    }
    // Q21–22 and Q23–24: two 2-mark MULTIPLE_CHOICE items (2 records covering 4 marks)
    for (const start of [21, 23]) {
      questions.push(
        makeQuestion({
          _uid: `q-${start}`,
          questionNumber: start,
          type: "MULTIPLE_CHOICE",
          prompt: `Choose TWO letters for ${start}–${start + 1}`,
          options: [
            { key: "A", label: "Alpha", _uid: `o-${start}-a` },
            { key: "B", label: "Beta", _uid: `o-${start}-b` },
            { key: "C", label: "Gamma", _uid: `o-${start}-c` },
            { key: "D", label: "Delta", _uid: `o-${start}-d` },
            { key: "E", label: "Epsilon", _uid: `o-${start}-e` },
          ],
          acceptedAnswersText: "C | E",
          points: "2",
        }),
      );
    }
    // Q25–40: 16 single-mark items -> 38 question records totaling 40 question marks
    for (let n = 25; n <= 40; n += 1) {
      questions.push(
        makeQuestion({
          _uid: `q-${n}`,
          questionNumber: n,
          type: "FILL_BLANK",
          options: [],
          prompt: `Blank ${n}`,
          acceptedAnswersText: `ans${n}`,
          points: "1",
        }),
      );
    }

    expect(questions).toHaveLength(38);

    const fullReport = evaluateIeltsTestReadiness({
      title: "Cambridge IELTS 19 Listening Test 2",
      description: "38 question items covering 40 marks via two 2-mark MCQs",
      sections: [
        {
          skill: "LISTENING",
          audioMode: "SINGLE",
          audioFileId: "audio-full-2",
          instructions: "",
          transcript: "",
          groups: [
            {
              title: "All Parts",
              instructions: "",
              passageText: "",
              audioFileId: null,
              promptMeta: null,
              questions,
            },
          ],
        },
      ],
    });

    expect(fullReport.readyToPublish).toBe(true);
    expect(fullReport.issues).toEqual([]);

    // Removing one 1-mark item drops total marks to 39 -> benchmark reports count: 39, total: 40
    const shortReport = evaluateIeltsTestReadiness({
      title: "Short Listening Test",
      sections: [
        {
          skill: "LISTENING",
          audioMode: "SINGLE",
          audioFileId: "audio-full-2",
          instructions: "",
          transcript: "",
          groups: [
            {
              title: "All Parts",
              instructions: "",
              passageText: "",
              audioFileId: null,
              promptMeta: null,
              questions: questions.slice(0, -1),
            },
          ],
        },
      ],
    });

    const benchmarkIssue = shortReport.issues.find(
      (i) => i.code === "QUESTION_COUNT_BENCHMARK",
    );
    expect(benchmarkIssue).toMatchObject({
      code: "QUESTION_COUNT_BENCHMARK",
      count: 39,
      total: 40,
    });
  });

  it("flags overlapping multi-answer MULTIPLE_CHOICE question number spans as DUPLICATE_QUESTION_NUMBERS (#29)", () => {
    const overlappingReport = evaluateIeltsTestReadiness({
      title: "Overlapping Multi-Answer Span Test",
      sections: [
        {
          skill: "LISTENING",
          audioMode: "SINGLE",
          audioFileId: "audio-1",
          instructions: "",
          transcript: "",
          groups: [
            {
              title: "Part 3",
              instructions: "",
              passageText: "",
              audioFileId: null,
              promptMeta: null,
              questions: [
                makeQuestion({
                  _uid: "q-21",
                  questionNumber: 21,
                  type: "MULTIPLE_CHOICE",
                  prompt: "Choose TWO letters.",
                  options: [
                    { key: "A", label: "Alpha", _uid: "o-a" },
                    { key: "B", label: "Beta", _uid: "o-b" },
                    { key: "C", label: "Gamma", _uid: "o-c" },
                  ],
                  acceptedAnswersText: "A | C",
                  points: "2",
                }),
                makeQuestion({
                  _uid: "q-22-collision",
                  questionNumber: 22,
                  type: "SINGLE_CHOICE",
                  prompt: "Collides with Q21–22 span",
                  acceptedAnswersText: "B",
                  points: "1",
                }),
              ],
            },
          ],
        },
      ],
    });
    expect(overlappingReport.issues.map((i) => i.code)).toContain("DUPLICATE_QUESTION_NUMBERS");

    // Advancing to Q23 clears the overlap cleanly
    const cleanReport = evaluateIeltsTestReadiness({
      title: "Non-Overlapping Multi-Answer Span Test",
      sections: [
        {
          skill: "LISTENING",
          audioMode: "SINGLE",
          audioFileId: "audio-1",
          instructions: "",
          transcript: "",
          groups: [
            {
              title: "Part 3",
              instructions: "",
              passageText: "",
              audioFileId: null,
              promptMeta: null,
              questions: [
                makeQuestion({
                  _uid: "q-21",
                  questionNumber: 21,
                  type: "MULTIPLE_CHOICE",
                  prompt: "Choose TWO letters.",
                  options: [
                    { key: "A", label: "Alpha", _uid: "o-a" },
                    { key: "B", label: "Beta", _uid: "o-b" },
                    { key: "C", label: "Gamma", _uid: "o-c" },
                  ],
                  acceptedAnswersText: "A | C",
                  points: "2",
                }),
                makeQuestion({
                  _uid: "q-23-ok",
                  questionNumber: 23,
                  type: "SINGLE_CHOICE",
                  prompt: "Starts cleanly after Q21–22",
                  acceptedAnswersText: "B",
                  points: "1",
                }),
              ],
            },
          ],
        },
      ],
    });
    expect(cleanReport.issues.map((i) => i.code)).not.toContain("DUPLICATE_QUESTION_NUMBERS");
  });

  it("supports Roman numeral keys for MATCHING_HEADINGS and optional word-bank validation/sync", () => {
    const createUid = makeUidSeq();
    expect(getNextOptionKey([], "MATCHING_HEADINGS")).toBe("i");
    expect(
      getNextOptionKey([{ key: "i" }, { key: "ii" }, { key: "iii" }], "MATCHING_HEADINGS"),
    ).toBe("iv");
    // Respects existing letter keys if teacher used letters on MATCHING_HEADINGS
    expect(getNextOptionKey([{ key: "A" }, { key: "B" }], "MATCHING_HEADINGS")).toBe("C");

    const headingQ = transitionQuestionType(
      makeQuestion({ type: "SHORT_ANSWER", options: [], acceptedAnswersText: "text" }),
      "MATCHING_HEADINGS",
      createUid,
    );
    expect(headingQ.options.map((o) => o.key)).toEqual(["i", "ii", "iii", "iv"]);

    // Switching from TFNG to SUMMARY_COMPLETION clears stale TRUE/FALSE/NOT GIVEN options
    const fromTfng = transitionQuestionType(
      makeQuestion({
        type: "TRUE_FALSE_NOT_GIVEN",
        options: [
          { key: "TRUE", label: "TRUE", _uid: "t1" },
          { key: "FALSE", label: "FALSE", _uid: "t2" },
          { key: "NOT GIVEN", label: "NOT GIVEN", _uid: "t3" },
        ],
        acceptedAnswersText: "TRUE",
      }),
      "SUMMARY_COMPLETION",
      createUid,
    );
    expect(fromTfng.options).toEqual([]);

    // Switching from populated MATCHING_INFO to DIAGRAM_LABEL keeps filled option bank and clears maxWords
    const toDiagram = transitionQuestionType(
      makeQuestion({
        type: "MATCHING_INFO",
        maxWords: "2",
        acceptedAnswersText: "B",
      }),
      "DIAGRAM_LABEL",
      createUid,
    );
    expect(toDiagram.options).toHaveLength(3);
    expect(toDiagram.maxWords).toBe("");
    expect(toDiagram.acceptedAnswersText).toBe("B");

    // Rename sync & delete pruning work on OPTIONAL_WORD_BANK_TYPES
    expect(OPTIONAL_WORD_BANK_TYPES.has("SUMMARY_COMPLETION")).toBe(true);
    expect(hasEditableOptionBank("SUMMARY_COMPLETION", [])).toBe(false);
    expect(hasEditableOptionBank("SUMMARY_COMPLETION", toDiagram.options)).toBe(true);
    expect(
      syncAnswersOnOptionKeyRename("SUMMARY_COMPLETION", "B", "B", "E", [
        { key: "A" },
        { key: "E" },
      ]),
    ).toBe("E");
    expect(
      pruneAnswerOnOptionDelete("DIAGRAM_LABEL", "B", "B", [{ key: "A" }, { key: "C" }]),
    ).toBe("");
    expect(
      isQuestionAnswerKeyValidForOptions("SUMMARY_COMPLETION", "B", [
        { key: "A", label: "solar" },
        { key: "B", label: "wind" },
      ]),
    ).toBe(true);
    expect(
      isQuestionAnswerKeyValidForOptions("SUMMARY_COMPLETION", "wind", [
        { key: "A", label: "solar" },
        { key: "B", label: "wind" },
      ]),
    ).toBe(true);
    expect(
      isQuestionAnswerKeyValidForOptions("SUMMARY_COMPLETION", "Z", [
        { key: "A", label: "solar" },
        { key: "B", label: "wind" },
      ]),
    ).toBe(false);

    // sanitizeAnswersForType maps label-based word-bank answers to their canonical option key
    expect(
      sanitizeAnswersForType("SUMMARY_COMPLETION", "  courtyards  ", [
        { key: "A", label: "courtyards" },
        { key: "B", label: "turbines" },
      ]),
    ).toBe("A");
    expect(
      sanitizeAnswersForType("DIAGRAM_LABEL", "b", [
        { key: "A", label: "North Gate" },
        { key: "B", label: "South Gate" },
      ]),
    ).toBe("B");
    expect(
      sanitizeAnswersForType("TABLE_COMPLETION", "unknown phrase", [
        { key: "A", label: "solar" },
        { key: "B", label: "wind" },
      ]),
    ).toBe("");

    // Readiness catches malformed 1-option word bank as INVALID_OPTIONS
    const badBankReport = evaluateIeltsTestReadiness({
      title: "Word Bank Validation Test",
      sections: [
        {
          skill: "READING",
          audioMode: "SINGLE",
          audioFileId: null,
          instructions: "",
          groups: [
            {
              title: "Passage 1",
              instructions: "",
              passageText: "Valid reading passage body.",
              audioFileId: null,
              promptMeta: null,
              questions: [
                makeQuestion({
                  type: "SUMMARY_COMPLETION",
                  options: [{ key: "A", label: "Only one", _uid: "o1" }],
                  acceptedAnswersText: "A",
                }),
              ],
            },
          ],
        },
      ],
    });
    expect(badBankReport.issues.map((i) => i.code)).toContain("INVALID_OPTIONS");
  });
});
