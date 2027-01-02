import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import {
  canAccessGeneralStudentResource,
  classifyStudentJoinAction,
  generateTeacherCode,
} from "@/lib/auth/student-category";
import { createKeyedAsyncLock } from "@/lib/server/async-lock";
import { escapeCsvCell } from "@/lib/server/csv";
import { localizeExerciseSkill, revisionActionLabel } from "@/lib/i18n/helpers";
import { MESSAGES } from "@/lib/i18n/all-messages";

describe("student category & class join rules", () => {
  it("generates TCH-prefixed teacher codes", () => {
    const code = generateTeacherCode();
    expect(code).toMatch(/^TCH-[23456789A-HJ-NP-Z]{6}$/);
  });

  it("enforces single-class limit and IELTS teacher approval", () => {
    expect(
      classifyStudentJoinAction({
        existingClassroomId: "cls_1",
        targetClassroomId: "cls_1",
        targetIsIeltsClass: false,
      }),
    ).toBe("ALREADY_MEMBER");

    // Any switch from an existing class requires admin approval
    expect(
      classifyStudentJoinAction({
        existingClassroomId: "cls_1",
        targetClassroomId: "cls_2",
        targetIsIeltsClass: false,
      }),
    ).toBe("REQUIRE_ADMIN_SWITCH");

    expect(
      classifyStudentJoinAction({
        existingClassroomId: "cls_1",
        targetClassroomId: "cls_ielts",
        targetIsIeltsClass: true,
      }),
    ).toBe("REQUIRE_ADMIN_SWITCH");

    // General 1-on-1 student (no class) joining an IELTS class requires teacher approval
    expect(
      classifyStudentJoinAction({
        existingClassroomId: null,
        targetClassroomId: "cls_ielts",
        targetIsIeltsClass: true,
      }),
    ).toBe("REQUIRE_TEACHER_IELTS_APPROVAL");

    // General 1-on-1 student joining a general class joins directly
    expect(
      classifyStudentJoinAction({
        existingClassroomId: null,
        targetClassroomId: "cls_gen",
        targetIsIeltsClass: false,
      }),
    ).toBe("DIRECT_JOIN");
  });

  it("scopes GENERAL_STUDENTS resources to the teacher's non-IELTS students", () => {
    expect(
      canAccessGeneralStudentResource({
        role: "STUDENT",
        userId: "s1",
        resourceOwnerId: "t1",
        studentAssignedTeacherId: "t1",
        studentIsIelts: false,
      }),
    ).toBe(true);

    // IELTS classroom students do not receive general-only teacher resources
    expect(
      canAccessGeneralStudentResource({
        role: "STUDENT",
        userId: "s2",
        resourceOwnerId: "t1",
        studentAssignedTeacherId: "t1",
        studentIsIelts: true,
        studentEnrolledInIeltsClass: true,
      }),
    ).toBe(false);

    // 1-on-1 students with admin-enabled IELTS mode still access their teacher's 1-on-1 resources
    expect(
      canAccessGeneralStudentResource({
        role: "STUDENT",
        userId: "s2b",
        resourceOwnerId: "t1",
        studentAssignedTeacherId: "t1",
        studentIsIelts: true,
        studentEnrolledInIeltsClass: false,
      }),
    ).toBe(true);

    // Students assigned to another teacher cannot access
    expect(
      canAccessGeneralStudentResource({
        role: "STUDENT",
        userId: "s3",
        resourceOwnerId: "t1",
        studentAssignedTeacherId: "t2",
        studentIsIelts: false,
      }),
    ).toBe(false);

    expect(
      canAccessGeneralStudentResource({
        role: "ADMIN",
        userId: "a1",
        resourceOwnerId: "t1",
        studentAssignedTeacherId: null,
        studentIsIelts: false,
      }),
    ).toBe(true);
  });
});

describe("shared server & i18n helpers", () => {
  it("serializes same-key work in FIFO order and allows distinct keys concurrently", async () => {
    const withLock = createKeyedAsyncLock();
    const events: string[] = [];

    const p1 = withLock("k1", async () => {
      events.push("k1-a-start");
      await new Promise((r) => setTimeout(r, 25));
      events.push("k1-a-end");
      return "a";
    });
    const p2 = withLock("k1", async () => {
      events.push("k1-b-start");
      events.push("k1-b-end");
      return "b";
    });
    const p3 = withLock("k2", async () => {
      events.push("k2-start");
      return "c";
    });

    const results = await Promise.all([p1, p2, p3]);
    expect(results).toEqual(["a", "b", "c"]);
    expect(events.indexOf("k1-a-end")).toBeLessThan(events.indexOf("k1-b-start"));
    expect(events.indexOf("k2-start")).toBeLessThan(events.indexOf("k1-a-end"));

    // Rejections must release the lock so subsequent callers proceed cleanly
    await expect(
      withLock("k1", async () => {
        throw new Error("boom");
      }),
    ).rejects.toThrow("boom");
    await expect(withLock("k1", async () => "recovered")).resolves.toBe("recovered");
  });

  it("escapes CSV cells and blocks spreadsheet formula injection", () => {
    expect(escapeCsvCell("hello")).toBe("hello");
    expect(escapeCsvCell("a, b")).toBe('"a, b"');
    expect(escapeCsvCell('say "hi"')).toBe('"say ""hi"""');
    expect(escapeCsvCell("line1\nline2")).toBe("line1 line2");
    expect(escapeCsvCell("=CMD()")).toBe("'=CMD()");
    expect(escapeCsvCell("  +1+1")).toBe("'  +1+1");
    expect(escapeCsvCell("@SUM(A1)")).toBe("'@SUM(A1)");
    expect(escapeCsvCell(-42)).toBe("-42");
    expect(escapeCsvCell(null)).toBe("");
  });

  it("localizes exercise skills and grade revision actions including REGRADED", () => {
    expect(localizeExerciseSkill("READING", MESSAGES.en)).toBe(MESSAGES.en.ielts.skillReading);
    expect(localizeExerciseSkill("GRAMMAR", MESSAGES.vi)).toBe(MESSAGES.vi.exercises.skillGrammar);
    expect(localizeExerciseSkill("CUSTOM_SKILL", MESSAGES.en)).toBe("CUSTOM SKILL");

    expect(revisionActionLabel("DRAFT_SAVED", MESSAGES.en, "en")).toBe(
      MESSAGES.en.grading.revisionActionDraft,
    );
    expect(revisionActionLabel("PUBLISHED", MESSAGES.vi, "vi")).toBe(
      MESSAGES.vi.grading.revisionActionPublished,
    );
    expect(revisionActionLabel("REVISION_REQUESTED", MESSAGES.en, "en")).toBe(
      MESSAGES.en.grading.revisionActionRevision,
    );
    expect(revisionActionLabel("REGRADED", MESSAGES.en, "en")).toBe("Regraded");
    expect(revisionActionLabel("REGRADED", MESSAGES.vi, "vi")).toBe("Đã chấm lại");
  });
});
