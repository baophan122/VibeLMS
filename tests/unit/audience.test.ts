import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import {
  ASSIGNMENT_AUDIENCE_SCOPES,
  buildVisibleIeltsTestsWhere,
  canManageIeltsTest,
  canStudentAccessExerciseByAudience,
  canStudentAccessIeltsTestByAudience,
  canTeacherUseIeltsTest,
  canUserAccessMaterialByAudience,
  normalizeAudienceScope,
  UNIFIED_AUDIENCE_SCOPES,
} from "@/lib/auth/audience";
import type { StudentCategoryContext } from "@/lib/auth/student-category";

function makeCtx(overrides: Partial<StudentCategoryContext> = {}): StudentCategoryContext {
  return {
    assignedTeacherId: "t1",
    assignedTeacherName: "Teacher One",
    classroomId: null,
    classroomTitle: null,
    enrolledInIeltsClass: false,
    ieltsAccessEnabled: false,
    isOneOnOneStudent: true,
    isIeltsStudent: false,
    classroomIds: [],
    ...overrides,
  };
}

describe("unified audience rules", () => {
  it("exposes the exact unified audience categories in canonical order without 1-on-1", () => {
    expect(ASSIGNMENT_AUDIENCE_SCOPES).toEqual([
      "CLASSROOM",
      "DIRECT_STUDENT",
      "ALL",
      "IELTS_STUDENTS",
      "COMMUNICATION_STUDENTS",
    ]);
    expect(UNIFIED_AUDIENCE_SCOPES).toEqual([
      "CLASSROOM",
      "DIRECT_STUDENT",
      "ALL",
      "IELTS_STUDENTS",
      "COMMUNICATION_STUDENTS",
      "PRIVATE",
    ]);
    expect(normalizeAudienceScope("unknown")).toBe("ALL");
    expect(normalizeAudienceScope("direct_student")).toBe("DIRECT_STUDENT");
    expect(normalizeAudienceScope("general_students")).toBe("COMMUNICATION_STUDENTS");
    expect(normalizeAudienceScope("public_template")).toBe("ALL");
  });

  it("enforces all unified audience categories on learning materials", () => {
    const commOneOnOneCtx = makeCtx({
      ieltsAccessEnabled: false,
      isIeltsStudent: false,
      enrolledInIeltsClass: false,
    });
    const ieltsOneOnOneCtx = makeCtx({
      ieltsAccessEnabled: true,
      isIeltsStudent: true,
      enrolledInIeltsClass: false,
    });
    const ieltsClassCtx = makeCtx({
      classroomId: "cls_ielts",
      classroomIds: ["cls_ielts"],
      isOneOnOneStudent: false,
      enrolledInIeltsClass: true,
      isIeltsStudent: true,
    });
    const commClassCtx = makeCtx({
      classroomId: "cls_comm",
      classroomIds: ["cls_comm"],
      isOneOnOneStudent: false,
      enrolledInIeltsClass: false,
      isIeltsStudent: false,
    });

    const student = { id: "s1", role: "STUDENT" as const };

    expect(
      canUserAccessMaterialByAudience(
        student,
        { visibility: "ALL", uploaderId: "t2", classroomId: null },
        commOneOnOneCtx,
      ),
    ).toBe(true);

    expect(
      canUserAccessMaterialByAudience(
        student,
        { visibility: "PRIVATE", uploaderId: "t1", classroomId: null },
        ieltsOneOnOneCtx,
      ),
    ).toBe(false);

    expect(
      canUserAccessMaterialByAudience(
        student,
        { visibility: "DIRECT_STUDENT", uploaderId: "t1", classroomId: null, targetStudentId: "s1" },
        ieltsOneOnOneCtx,
      ),
    ).toBe(true);

    expect(
      canUserAccessMaterialByAudience(
        student,
        { visibility: "DIRECT_STUDENT", uploaderId: "t1", classroomId: null, targetStudentId: "s2" },
        ieltsOneOnOneCtx,
      ),
    ).toBe(false);

    // IELTS_STUDENTS matches both IELTS classroom and 1-on-1 IELTS students, excluding Communication students
    expect(
      canUserAccessMaterialByAudience(
        student,
        { visibility: "IELTS_STUDENTS", uploaderId: "t2", classroomId: null },
        ieltsClassCtx,
      ),
    ).toBe(true);
    expect(
      canUserAccessMaterialByAudience(
        student,
        { visibility: "IELTS_STUDENTS", uploaderId: "t2", classroomId: null },
        ieltsOneOnOneCtx,
      ),
    ).toBe(true);
    expect(
      canUserAccessMaterialByAudience(
        student,
        { visibility: "IELTS_STUDENTS", uploaderId: "t2", classroomId: null },
        commClassCtx,
      ),
    ).toBe(false);
    expect(
      canUserAccessMaterialByAudience(
        student,
        { visibility: "IELTS_STUDENTS", uploaderId: "t2", classroomId: null },
        commOneOnOneCtx,
      ),
    ).toBe(false);

    // COMMUNICATION_STUDENTS (and legacy GENERAL_STUDENTS) matches Communication class + Communication 1-on-1 only
    expect(
      canUserAccessMaterialByAudience(
        student,
        { visibility: "COMMUNICATION_STUDENTS", uploaderId: "t2", classroomId: null },
        commClassCtx,
      ),
    ).toBe(true);
    expect(
      canUserAccessMaterialByAudience(
        student,
        { visibility: "COMMUNICATION_STUDENTS", uploaderId: "t2", classroomId: null },
        commOneOnOneCtx,
      ),
    ).toBe(true);
    expect(
      canUserAccessMaterialByAudience(
        student,
        { visibility: "GENERAL_STUDENTS", uploaderId: "t2", classroomId: null },
        commClassCtx,
      ),
    ).toBe(true);
    expect(
      canUserAccessMaterialByAudience(
        student,
        { visibility: "COMMUNICATION_STUDENTS", uploaderId: "t2", classroomId: null },
        ieltsClassCtx,
      ),
    ).toBe(false);
    expect(
      canUserAccessMaterialByAudience(
        student,
        { visibility: "COMMUNICATION_STUDENTS", uploaderId: "t2", classroomId: null },
        ieltsOneOnOneCtx,
      ),
    ).toBe(false);

    expect(
      canUserAccessMaterialByAudience(
        student,
        { visibility: "CLASSROOM", uploaderId: "t1", classroomId: "cls_ielts" },
        ieltsClassCtx,
      ),
    ).toBe(true);
  });

  it("enforces audience categories on IELTS mock tests and exercises", () => {
    const student = { id: "s1", role: "STUDENT" as const };
    const oneOnOneIelts = makeCtx({
      ieltsAccessEnabled: true,
      isIeltsStudent: true,
      enrolledInIeltsClass: false,
    });
    const classIelts = makeCtx({
      classroomId: "cls_ielts",
      classroomIds: ["cls_ielts"],
      enrolledInIeltsClass: true,
      isIeltsStudent: true,
      isOneOnOneStudent: false,
    });
    const commStudent = makeCtx({
      classroomId: "cls_comm",
      classroomIds: ["cls_comm"],
      enrolledInIeltsClass: false,
      ieltsAccessEnabled: false,
      isIeltsStudent: false,
      isOneOnOneStudent: false,
    });

    const classScopedTest = {
      authorId: "t1",
      audienceScope: "CLASSROOM",
      audienceClassroomId: "cls_ielts",
      audienceStudentId: null,
    };
    expect(canStudentAccessIeltsTestByAudience(student, classScopedTest, classIelts)).toBe(true);
    expect(canStudentAccessIeltsTestByAudience(student, classScopedTest, oneOnOneIelts)).toBe(false);

    const directTest = {
      authorId: "t1",
      audienceScope: "DIRECT_STUDENT",
      audienceClassroomId: null,
      audienceStudentId: "s1",
    };
    expect(canStudentAccessIeltsTestByAudience(student, directTest, oneOnOneIelts)).toBe(true);

    const ieltsOnlyTest = {
      authorId: "t1",
      audienceScope: "IELTS_STUDENTS",
      audienceClassroomId: null,
      audienceStudentId: null,
    };
    expect(canStudentAccessIeltsTestByAudience(student, ieltsOnlyTest, oneOnOneIelts)).toBe(true);
    expect(canStudentAccessIeltsTestByAudience(student, ieltsOnlyTest, classIelts)).toBe(true);
    expect(canStudentAccessIeltsTestByAudience(student, ieltsOnlyTest, commStudent)).toBe(false);

    const commOnlyTest = {
      authorId: "t1",
      audienceScope: "COMMUNICATION_STUDENTS",
      audienceClassroomId: null,
      audienceStudentId: null,
    };
    expect(canStudentAccessIeltsTestByAudience(student, commOnlyTest, commStudent)).toBe(true);
    expect(canStudentAccessIeltsTestByAudience(student, commOnlyTest, classIelts)).toBe(false);

    const privateTest = {
      authorId: "t1",
      audienceScope: "PRIVATE",
      audienceClassroomId: null,
      audienceStudentId: null,
    };
    expect(canStudentAccessIeltsTestByAudience(student, privateTest, classIelts)).toBe(false);
    // Explicit classroom assignment overrides test audience restriction
    expect(canStudentAccessIeltsTestByAudience(student, privateTest, classIelts, true)).toBe(true);

    expect(
      canStudentAccessExerciseByAudience(
        student,
        {
          authorId: "t1",
          audienceScope: "IELTS_STUDENTS",
          audienceClassroomId: null,
          audienceStudentId: null,
        },
        oneOnOneIelts,
      ),
    ).toBe(true);
    expect(
      canStudentAccessExerciseByAudience(
        student,
        {
          authorId: "t1",
          audienceScope: "IELTS_STUDENTS",
          audienceClassroomId: null,
          audienceStudentId: null,
        },
        commStudent,
      ),
    ).toBe(false);
    expect(
      canStudentAccessExerciseByAudience(
        student,
        {
          authorId: "t1",
          audienceScope: "COMMUNICATION_STUDENTS",
          audienceClassroomId: null,
          audienceStudentId: null,
        },
        commStudent,
      ),
    ).toBe(true);
    expect(
      canStudentAccessExerciseByAudience(
        student,
        {
          authorId: "t1",
          audienceScope: "PRIVATE",
          audienceClassroomId: null,
          audienceStudentId: null,
        },
        oneOnOneIelts,
      ),
    ).toBe(false);
  });

  it("allows all teachers to use any published non-private IELTS mock test while keeping edits owner-only and private tests isolated", () => {
    const owner = { id: "t1", role: "TEACHER" as const };
    const otherTeacher = { id: "t2", role: "TEACHER" as const };
    const admin = { id: "a1", role: "ADMIN" as const };
    const student = { id: "s1", role: "STUDENT" as const };

    const scopes = ["ALL", "CLASSROOM", "DIRECT_STUDENT", "IELTS_STUDENTS", "COMMUNICATION_STUDENTS"];
    for (const audienceScope of scopes) {
      const pubTest = { authorId: "t1", status: "PUBLISHED", audienceScope };
      expect(canTeacherUseIeltsTest(otherTeacher, pubTest)).toBe(true);
      expect(canTeacherUseIeltsTest(owner, pubTest)).toBe(true);
      expect(canTeacherUseIeltsTest(admin, pubTest)).toBe(true);
      expect(canTeacherUseIeltsTest(student, pubTest)).toBe(false);

      expect(canManageIeltsTest(owner, pubTest)).toBe(true);
      expect(canManageIeltsTest(admin, pubTest)).toBe(true);
      expect(canManageIeltsTest(otherTeacher, pubTest)).toBe(false);
    }

    const privatePublished = { authorId: "t1", status: "PUBLISHED", audienceScope: "PRIVATE" };
    expect(canTeacherUseIeltsTest(owner, privatePublished)).toBe(true);
    expect(canTeacherUseIeltsTest(admin, privatePublished)).toBe(true);
    expect(canTeacherUseIeltsTest(otherTeacher, privatePublished)).toBe(false);

    const draftShared = { authorId: "t1", status: "DRAFT", audienceScope: "ALL" };
    expect(canTeacherUseIeltsTest(owner, draftShared)).toBe(true);
    expect(canTeacherUseIeltsTest(admin, draftShared)).toBe(true);
    expect(canTeacherUseIeltsTest(otherTeacher, draftShared)).toBe(false);

    expect(buildVisibleIeltsTestsWhere(otherTeacher, null)).toEqual({
      OR: [
        { authorId: "t2" },
        { status: "PUBLISHED", audienceScope: { not: "PRIVATE" } },
      ],
    });
    expect(buildVisibleIeltsTestsWhere(admin, null)).toEqual({});
  });
});
