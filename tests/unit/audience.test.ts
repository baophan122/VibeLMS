import { describe, expect, it } from "vitest";
import {
  canStudentAccessExerciseByAudience,
  canStudentAccessIeltsTestByAudience,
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
  it("exposes the exact 5 unified audience scopes", () => {
    expect(UNIFIED_AUDIENCE_SCOPES).toEqual([
      "ALL",
      "CLASSROOM",
      "GENERAL_STUDENTS",
      "DIRECT_STUDENT",
      "PRIVATE",
    ]);
    expect(normalizeAudienceScope("unknown")).toBe("ALL");
    expect(normalizeAudienceScope("direct_student")).toBe("DIRECT_STUDENT");
  });

  it("enforces all 5 audience scopes on learning materials", () => {
    const oneOnOneIeltsCtx = makeCtx({
      ieltsAccessEnabled: true,
      isIeltsStudent: true,
      enrolledInIeltsClass: false,
    });
    const classCtx = makeCtx({
      classroomId: "cls_1",
      classroomIds: ["cls_1"],
      isOneOnOneStudent: false,
      enrolledInIeltsClass: true,
      isIeltsStudent: true,
    });

    const student = { id: "s1", role: "STUDENT" as const };

    expect(
      canUserAccessMaterialByAudience(
        student,
        { visibility: "ALL", uploaderId: "t2", classroomId: null },
        oneOnOneIeltsCtx,
      ),
    ).toBe(true);

    expect(
      canUserAccessMaterialByAudience(
        student,
        { visibility: "PRIVATE", uploaderId: "t1", classroomId: null },
        oneOnOneIeltsCtx,
      ),
    ).toBe(false);

    expect(
      canUserAccessMaterialByAudience(
        student,
        { visibility: "DIRECT_STUDENT", uploaderId: "t1", classroomId: null, targetStudentId: "s1" },
        oneOnOneIeltsCtx,
      ),
    ).toBe(true);

    expect(
      canUserAccessMaterialByAudience(
        student,
        { visibility: "DIRECT_STUDENT", uploaderId: "t1", classroomId: null, targetStudentId: "s2" },
        oneOnOneIeltsCtx,
      ),
    ).toBe(false);

    // 1-on-1 student with IELTS mode still sees their teacher's 1-on-1 materials
    expect(
      canUserAccessMaterialByAudience(
        student,
        { visibility: "GENERAL_STUDENTS", uploaderId: "t1", classroomId: null },
        oneOnOneIeltsCtx,
      ),
    ).toBe(true);

    // Classroom-enrolled IELTS student does not see general 1-on-1 materials
    expect(
      canUserAccessMaterialByAudience(
        student,
        { visibility: "GENERAL_STUDENTS", uploaderId: "t1", classroomId: null },
        classCtx,
      ),
    ).toBe(false);

    expect(
      canUserAccessMaterialByAudience(
        student,
        { visibility: "CLASSROOM", uploaderId: "t1", classroomId: "cls_1" },
        classCtx,
      ),
    ).toBe(true);
  });

  it("enforces audience scopes on IELTS mock tests and exercises", () => {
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

    const oneOnOneTest = {
      authorId: "t1",
      audienceScope: "GENERAL_STUDENTS",
      audienceClassroomId: null,
      audienceStudentId: null,
    };
    expect(canStudentAccessIeltsTestByAudience(student, oneOnOneTest, oneOnOneIelts)).toBe(true);
    expect(canStudentAccessIeltsTestByAudience(student, oneOnOneTest, classIelts)).toBe(false);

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
          audienceScope: "DIRECT_STUDENT",
          audienceClassroomId: null,
          audienceStudentId: "s1",
        },
        oneOnOneIelts,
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
});
