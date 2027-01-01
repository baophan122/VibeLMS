import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import {
  canAccessGeneralStudentResource,
  classifyStudentJoinAction,
  generateTeacherCode,
} from "@/lib/auth/student-category";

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
