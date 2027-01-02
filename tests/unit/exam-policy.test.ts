import { describe, expect, it } from "vitest";
import {
  canRevealIeltsAnswerKey,
  evaluateIeltsAssignmentWindow,
  formatExpectedAnswerDisplay,
  formatStudentAnswerDisplay,
  isSectionLockedBack,
  isSectionResponseForbidden,
} from "@/lib/ielts/exam-policy";
import { AssignIeltsSchema, QuestionInputSchema } from "@/lib/schemas";

describe("evaluateIeltsAssignmentWindow", () => {
  const now = new Date("2026-12-29T10:00:00.000Z");

  it("allows when neither openAt nor dueAt is set", () => {
    expect(evaluateIeltsAssignmentWindow({ openAt: null, dueAt: null, now })).toEqual({
      allowed: true,
    });
  });

  it("blocks before openAt", () => {
    const res = evaluateIeltsAssignmentWindow({
      openAt: new Date("2026-12-29T10:00:01.000Z"),
      dueAt: null,
      now,
    });
    expect(res.allowed).toBe(false);
    if (!res.allowed) expect(res.code).toBe("NOT_OPEN");
  });

  it("blocks after dueAt", () => {
    const res = evaluateIeltsAssignmentWindow({
      openAt: new Date("2026-12-29T08:00:00.000Z"),
      dueAt: new Date("2026-12-29T09:59:59.000Z"),
      now,
    });
    expect(res.allowed).toBe(false);
    if (!res.allowed) expect(res.code).toBe("DEADLINE_PASSED");
  });

  it("allows exact boundary timestamps openAt === now and dueAt === now", () => {
    expect(evaluateIeltsAssignmentWindow({ openAt: now, dueAt: now, now })).toEqual({
      allowed: true,
    });
  });
});

describe("isSectionLockedBack", () => {
  const order = ["LISTENING", "READING", "WRITING", "SPEAKING"];

  it("locks earlier sections in EXAM mode when lockSections is true", () => {
    expect(
      isSectionLockedBack({
        orderedSkills: order,
        currentSkill: "WRITING",
        targetSkill: "LISTENING",
        lockSections: true,
        mode: "EXAM",
      }),
    ).toBe(true);
    expect(
      isSectionLockedBack({
        orderedSkills: order,
        currentSkill: "WRITING",
        targetSkill: "READING",
        lockSections: true,
        mode: "EXAM",
      }),
    ).toBe(true);
  });

  it("allows current and forward sections in EXAM mode when lockSections is true", () => {
    expect(
      isSectionLockedBack({
        orderedSkills: order,
        currentSkill: "READING",
        targetSkill: "READING",
        lockSections: true,
        mode: "EXAM",
      }),
    ).toBe(false);
    expect(
      isSectionLockedBack({
        orderedSkills: order,
        currentSkill: "READING",
        targetSkill: "WRITING",
        lockSections: true,
        mode: "EXAM",
      }),
    ).toBe(false);
  });

  it("never locks in PRACTICE mode or when lockSections is false", () => {
    expect(
      isSectionLockedBack({
        orderedSkills: order,
        currentSkill: "SPEAKING",
        targetSkill: "LISTENING",
        lockSections: true,
        mode: "PRACTICE",
      }),
    ).toBe(false);
    expect(
      isSectionLockedBack({
        orderedSkills: order,
        currentSkill: "SPEAKING",
        targetSkill: "LISTENING",
        lockSections: false,
        mode: "EXAM",
      }),
    ).toBe(false);
  });

  it("blocks invalid targetSkill not in orderedSkills when locked in EXAM mode", () => {
    expect(
      isSectionLockedBack({
        orderedSkills: ["LISTENING", "READING"],
        currentSkill: "LISTENING",
        targetSkill: "SPEAKING",
        lockSections: true,
        mode: "EXAM",
      }),
    ).toBe(true);
  });
});

describe("isSectionResponseForbidden", () => {
  const order = ["LISTENING", "READING", "WRITING"];

  it("blocks writing ahead into future sections when parked on LISTENING", () => {
    expect(
      isSectionResponseForbidden({
        orderedSkills: order,
        currentSkill: "LISTENING",
        responseSkill: "READING",
        lockSections: true,
        mode: "EXAM",
      }),
    ).toBe(true);
    expect(
      isSectionResponseForbidden({
        orderedSkills: order,
        currentSkill: "LISTENING",
        responseSkill: "LISTENING",
        lockSections: true,
        mode: "EXAM",
      }),
    ).toBe(false);
  });

  it("allows flushing currentSkill responses when transitioning forward to nextSkill", () => {
    expect(
      isSectionResponseForbidden({
        orderedSkills: order,
        currentSkill: "LISTENING",
        nextSkill: "READING",
        responseSkill: "LISTENING",
        lockSections: true,
        mode: "EXAM",
      }),
    ).toBe(false);
    expect(
      isSectionResponseForbidden({
        orderedSkills: order,
        currentSkill: "LISTENING",
        nextSkill: "READING",
        responseSkill: "WRITING",
        lockSections: true,
        mode: "EXAM",
      }),
    ).toBe(true);
  });
});

describe("canRevealIeltsAnswerKey", () => {
  it("always allows teachers", () => {
    expect(
      canRevealIeltsAnswerKey({
        isTeacher: true,
        status: "IN_PROGRESS",
        mode: "EXAM",
        showAnswerKey: false,
      }),
    ).toBe(true);
  });

  it("never leaks answer keys to students while IN_PROGRESS (even in PRACTICE mode)", () => {
    expect(
      canRevealIeltsAnswerKey({
        isTeacher: false,
        status: "IN_PROGRESS",
        mode: "PRACTICE",
        showAnswerKey: true,
      }),
    ).toBe(false);
    expect(
      canRevealIeltsAnswerKey({
        isTeacher: false,
        status: "IN_PROGRESS",
        mode: "EXAM",
        showAnswerKey: true,
      }),
    ).toBe(false);
  });

  it("never leaks answer keys during REVISION_REQUESTED", () => {
    expect(
      canRevealIeltsAnswerKey({
        isTeacher: false,
        status: "REVISION_REQUESTED",
        mode: "PRACTICE",
        showAnswerKey: true,
      }),
    ).toBe(false);
    expect(
      canRevealIeltsAnswerKey({
        isTeacher: false,
        status: "REVISION_REQUESTED",
        mode: "EXAM",
        showAnswerKey: true,
      }),
    ).toBe(false);
  });

  it("respects showAnswerKey in PRACTICE mode once submitted, and in EXAM mode only when GRADED & showAnswerKey", () => {
    expect(
      canRevealIeltsAnswerKey({
        isTeacher: false,
        status: "SUBMITTED",
        mode: "PRACTICE",
        showAnswerKey: false,
      }),
    ).toBe(false);
    expect(
      canRevealIeltsAnswerKey({
        isTeacher: false,
        status: "SUBMITTED",
        mode: "PRACTICE",
        showAnswerKey: true,
      }),
    ).toBe(true);
    expect(
      canRevealIeltsAnswerKey({
        isTeacher: false,
        status: "SUBMITTED",
        mode: "EXAM",
        showAnswerKey: true,
      }),
    ).toBe(false);
    expect(
      canRevealIeltsAnswerKey({
        isTeacher: false,
        status: "GRADED",
        mode: "EXAM",
        showAnswerKey: false,
      }),
    ).toBe(false);
    expect(
      canRevealIeltsAnswerKey({
        isTeacher: false,
        status: "GRADED",
        mode: "EXAM",
        showAnswerKey: true,
      }),
    ).toBe(true);
  });
});

describe("formatStudentAnswerDisplay", () => {
  it("falls back to responseText when selectedOptionsJson is an empty JSON array", () => {
    expect(formatStudentAnswerDisplay("[]", "sustainability")).toBe("sustainability");
    expect(formatStudentAnswerDisplay(null, "9:00 am")).toBe("9:00 am");
  });

  it("joins non-empty selectedOptions over responseText", () => {
    expect(formatStudentAnswerDisplay('["A","C"]', "A,C")).toBe("A, C");
  });

  it("handles malformed JSON and empty/whitespace inputs safely", () => {
    expect(formatStudentAnswerDisplay("{bad", "fallback")).toBe("fallback");
    expect(formatStudentAnswerDisplay("[]", "   ")).toBe("");
    expect(formatStudentAnswerDisplay(null, null)).toBe("");
  });
});

describe("formatExpectedAnswerDisplay", () => {
  it("joins all required keys with commas for MULTIPLE_CHOICE", () => {
    expect(formatExpectedAnswerDisplay("MULTIPLE_CHOICE", ["A", "C"])).toBe("A, C");
  });

  it("joins alternative accepted answers with slashes for other objective types", () => {
    expect(formatExpectedAnswerDisplay("SHORT_ANSWER", ["9:00", "9 am"])).toBe("9:00 / 9 am");
    expect(formatExpectedAnswerDisplay("TRUE_FALSE_NOT_GIVEN", ["TRUE"])).toBe("TRUE");
  });

  it("returns null when acceptedAnswers is empty or whitespace", () => {
    expect(formatExpectedAnswerDisplay("MULTIPLE_CHOICE", [])).toBeNull();
    expect(formatExpectedAnswerDisplay("SHORT_ANSWER", ["  ", ""])).toBeNull();
  });
});

describe("QuestionInputSchema choice option validation", () => {
  it("rejects choice/matching questions with fewer than 2 options or duplicate keys", () => {
    const emptyOpts = QuestionInputSchema.safeParse({
      type: "MULTIPLE_CHOICE",
      prompt: "Choose two letters",
      options: [],
      acceptedAnswers: ["A", "C"],
    });
    expect(emptyOpts.success).toBe(false);

    const dupKeys = QuestionInputSchema.safeParse({
      type: "SINGLE_CHOICE",
      prompt: "Pick one",
      options: [
        { key: "A", label: "First" },
        { key: "a", label: "Second" },
      ],
    });
    expect(dupKeys.success).toBe(false);
  });

  it("accepts valid choice questions and text questions without options", () => {
    const validMc = QuestionInputSchema.safeParse({
      type: "MULTIPLE_CHOICE",
      prompt: "Choose two letters",
      options: [
        { key: "A", label: "Solar" },
        { key: "B", label: "Wind" },
      ],
      acceptedAnswers: ["A", "B"],
    });
    expect(validMc.success).toBe(true);

    const validShort = QuestionInputSchema.safeParse({
      type: "SHORT_ANSWER",
      prompt: "City name",
      options: [],
      acceptedAnswers: ["Lyon"],
      maxWords: 2,
    });
    expect(validShort.success).toBe(true);
  });
});

describe("AssignIeltsSchema policy validation", () => {
  it("rejects when both Exam and Practice modes are disabled", () => {
    const res = AssignIeltsSchema.safeParse({
      classroomId: "cls_1",
      allowExam: false,
      allowPractice: false,
    });
    expect(res.success).toBe(false);
  });

  it("rejects when openAt is later than dueAt", () => {
    const res = AssignIeltsSchema.safeParse({
      classroomId: "cls_1",
      openAt: "2027-02-10T10:00:00.000Z",
      dueAt: "2027-02-09T10:00:00.000Z",
    });
    expect(res.success).toBe(false);
  });

  it("accepts valid assignment window and modes", () => {
    const res = AssignIeltsSchema.safeParse({
      classroomId: "cls_1",
      openAt: "2027-02-01T10:00:00.000Z",
      dueAt: "2027-02-10T10:00:00.000Z",
      allowExam: true,
      allowPractice: false,
      lockSections: true,
    });
    expect(res.success).toBe(true);
  });
});
