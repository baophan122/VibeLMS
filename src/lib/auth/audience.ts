import { z } from "zod";
import { prisma } from "@/lib/db";
import { AuthError } from "@/lib/auth/guards";
import {
  assertTeacherCanTargetStudent,
  type StudentCategoryContext,
} from "@/lib/auth/student-category";
import {
  ASSIGNMENT_AUDIENCE_SCOPES,
  normalizeAudienceScope,
  UNIFIED_AUDIENCE_SCOPES,
  type AssignmentAudienceScope,
  type AudienceScope,
} from "@/lib/auth/audience-types";

export {
  ASSIGNMENT_AUDIENCE_SCOPES,
  normalizeAudienceScope,
  UNIFIED_AUDIENCE_SCOPES,
  type AssignmentAudienceScope,
  type AudienceScope,
};

export const AudienceScopeSchema = z.enum(UNIFIED_AUDIENCE_SCOPES);
export const AssignmentAudienceScopeSchema = z.enum(ASSIGNMENT_AUDIENCE_SCOPES);

/**
 * Validates and resolves audience scope + classroom/student targets for Materials,
 * Exercises, and IELTS Mock Tests.
 */
export async function resolveAudienceTarget(
  user: { id: string; role: "ADMIN" | "TEACHER" | "STUDENT" },
  input: {
    audienceScope?: string | null;
    classroomId?: string | null;
    studentId?: string | null;
  },
): Promise<{
  audienceScope: AudienceScope;
  classroomId: string | null;
  studentId: string | null;
}> {
  const scope = normalizeAudienceScope(input.audienceScope);

  if (scope === "CLASSROOM") {
    const clsId = input.classroomId?.trim() || null;
    if (!clsId) {
      throw new AuthError(400, "Please select a classroom.");
    }
    const cls = await prisma.classroom.findUnique({
      where: { id: clsId },
      select: { id: true, teacherId: true, isArchived: true },
    });
    if (!cls || (user.role !== "ADMIN" && cls.teacherId !== user.id)) {
      throw new AuthError(403, "You can only target your own classroom.");
    }
    if (cls.isArchived) {
      throw new AuthError(400, "Cannot target an archived classroom.");
    }
    return { audienceScope: "CLASSROOM", classroomId: cls.id, studentId: null };
  }

  if (scope === "DIRECT_STUDENT") {
    const stuId = input.studentId?.trim() || null;
    if (!stuId) {
      throw new AuthError(400, "Please select a student.");
    }
    await assertTeacherCanTargetStudent(user, stuId);
    return { audienceScope: "DIRECT_STUDENT", classroomId: null, studentId: stuId };
  }

  return { audienceScope: scope, classroomId: null, studentId: null };
}

/**
 * Prisma WHERE clause for LearningMaterial visibility across all unified scopes.
 */
export function buildVisibleMaterialsWhere(
  user: { id: string; role: "ADMIN" | "TEACHER" | "STUDENT" },
  studentCtx: StudentCategoryContext | null,
  taughtClassroomIds: string[] = [],
): Record<string, unknown> {
  if (user.role === "ADMIN") return {};

  const allowedClassroomIds =
    user.role === "STUDENT" ? (studentCtx?.classroomIds ?? []) : taughtClassroomIds;

  return {
    OR: [
      { visibility: "ALL" },
      { uploaderId: user.id },
      ...(user.role === "TEACHER"
        ? [{ visibility: { in: ["IELTS_STUDENTS", "COMMUNICATION_STUDENTS", "GENERAL_STUDENTS"] } }]
        : []),
      ...(user.role === "STUDENT"
        ? [{ visibility: "DIRECT_STUDENT", targetStudentId: user.id }]
        : []),
      ...(allowedClassroomIds.length > 0
        ? [{ visibility: "CLASSROOM", classroomId: { in: allowedClassroomIds } }]
        : []),
      ...(user.role === "STUDENT" && studentCtx?.isIeltsStudent
        ? [{ visibility: "IELTS_STUDENTS" }]
        : []),
      ...(user.role === "STUDENT" && studentCtx && !studentCtx.isIeltsStudent
        ? [{ visibility: { in: ["COMMUNICATION_STUDENTS", "GENERAL_STUDENTS"] } }]
        : []),
    ],
  };
}

/**
 * Pure access check for a single LearningMaterial item (used in file streaming guards & tests).
 */
export function canUserAccessMaterialByAudience(
  user: { id: string; role: "ADMIN" | "TEACHER" | "STUDENT" },
  material: {
    visibility: string;
    uploaderId: string;
    classroomId: string | null;
    targetStudentId?: string | null;
    classroomTeacherId?: string | null;
  },
  studentCtx: StudentCategoryContext | null,
): boolean {
  if (user.role === "ADMIN" || material.uploaderId === user.id) return true;
  const scope = normalizeAudienceScope(material.visibility);
  if (scope === "ALL") return true;
  if (scope === "PRIVATE") return false;
  if (scope === "DIRECT_STUDENT") {
    return user.role === "STUDENT" && material.targetStudentId === user.id;
  }
  if (scope === "CLASSROOM" && material.classroomId) {
    if (user.role === "TEACHER") {
      return material.classroomTeacherId === user.id;
    }
    return Boolean(studentCtx?.classroomIds.includes(material.classroomId));
  }
  if (scope === "IELTS_STUDENTS") {
    if (user.role === "TEACHER") return true;
    return Boolean(studentCtx?.isIeltsStudent);
  }
  if (scope === "COMMUNICATION_STUDENTS") {
    if (user.role === "TEACHER") return true;
    return Boolean(studentCtx && !studentCtx.isIeltsStudent);
  }
  return false;
}

/**
 * Pure access check for whether a TEACHER or ADMIN can see and use an IELTS Mock Test
 * (open lobby, preview/take, dictation, assign to own IELTS class, duplicate, export, stream media).
 * - Admins have full access (including Private and Draft tests).
 * - Teachers can use their own tests (including Private and Draft) plus any other
 *   PUBLISHED non-PRIVATE test regardless of audience.
 */
export function canTeacherUseIeltsTest(
  user: { id: string; role: "ADMIN" | "TEACHER" | "STUDENT" },
  test: { authorId: string; status: string; audienceScope: string },
): boolean {
  if (user.role === "ADMIN") return true;
  if (user.role !== "TEACHER") return false;
  if (test.authorId === user.id) return true;
  return test.status === "PUBLISHED" && normalizeAudienceScope(test.audienceScope) !== "PRIVATE";
}

/**
 * Pure write/delete guard for an IELTS Mock Test: strictly owner or Admin.
 */
export function canManageIeltsTest(
  user: { id: string; role: "ADMIN" | "TEACHER" | "STUDENT" },
  test: { authorId: string },
): boolean {
  return user.role === "ADMIN" || (user.role === "TEACHER" && test.authorId === user.id);
}

/**
 * Prisma WHERE clause for IELTS Mock Tests visible to a user.
 * Note: callers must already verify `userHasIeltsAccess(user)` for students.
 */
export function buildVisibleIeltsTestsWhere(
  user: { id: string; role: "ADMIN" | "TEACHER" | "STUDENT" },
  studentCtx: StudentCategoryContext | null,
): Record<string, unknown> {
  if (user.role === "ADMIN") return {};
  if (user.role === "TEACHER") {
    return {
      OR: [
        { authorId: user.id },
        { status: "PUBLISHED", audienceScope: { not: "PRIVATE" } },
      ],
    };
  }

  const classroomIds = studentCtx?.classroomIds ?? [];
  const branches: Array<Record<string, unknown>> = [
    { audienceScope: "ALL" },
    { audienceScope: "DIRECT_STUDENT", audienceStudentId: user.id },
  ];
  if (classroomIds.length > 0) {
    branches.push({
      audienceScope: "CLASSROOM",
      audienceClassroomId: { in: classroomIds },
    });
    branches.push({
      assignments: { some: { classroomId: { in: classroomIds } } },
    });
  }
  if (studentCtx?.isIeltsStudent) {
    branches.push({ audienceScope: "IELTS_STUDENTS" });
  }
  if (studentCtx && !studentCtx.isIeltsStudent) {
    branches.push({
      audienceScope: { in: ["COMMUNICATION_STUDENTS", "GENERAL_STUDENTS"] },
    });
  }
  return {
    status: "PUBLISHED",
    OR: branches,
  };
}

/**
 * Pure access check for an IELTS Mock Test's audience rules (after verifying IELTS access & PUBLISHED status).
 */
export function canStudentAccessIeltsTestByAudience(
  user: { id: string; role: "ADMIN" | "TEACHER" | "STUDENT" },
  test: {
    authorId: string;
    audienceScope: string;
    audienceClassroomId: string | null;
    audienceStudentId: string | null;
  },
  studentCtx: StudentCategoryContext | null,
  hasExplicitClassroomAssignment = false,
): boolean {
  if (user.role === "ADMIN" || test.authorId === user.id) return true;
  if (user.role !== "STUDENT") return true;
  if (hasExplicitClassroomAssignment) return true;

  const scope = normalizeAudienceScope(test.audienceScope);
  if (scope === "ALL") return true;
  if (scope === "PRIVATE") return false;
  if (scope === "DIRECT_STUDENT") {
    return test.audienceStudentId === user.id;
  }
  if (scope === "CLASSROOM") {
    return Boolean(
      test.audienceClassroomId && studentCtx?.classroomIds.includes(test.audienceClassroomId),
    );
  }
  if (scope === "IELTS_STUDENTS") {
    return Boolean(studentCtx?.isIeltsStudent);
  }
  if (scope === "COMMUNICATION_STUDENTS") {
    return Boolean(studentCtx && !studentCtx.isIeltsStudent);
  }
  return false;
}

/**
 * Pure audience guard for an Exercise.
 * Assignments still govern which exercises appear in a student's homework queue;
 * this guard enforces any stricter audience restriction configured on the Exercise itself.
 */
export function canStudentAccessExerciseByAudience(
  user: { id: string; role: "ADMIN" | "TEACHER" | "STUDENT" },
  exercise: {
    authorId: string;
    audienceScope?: string | null;
    audienceClassroomId?: string | null;
    audienceStudentId?: string | null;
  },
  studentCtx: StudentCategoryContext | null,
): boolean {
  if (user.role === "ADMIN" || exercise.authorId === user.id) return true;
  if (user.role !== "STUDENT") return true;

  const scope = normalizeAudienceScope(exercise.audienceScope);
  if (scope === "ALL") return true;
  if (scope === "PRIVATE") return false;
  if (scope === "DIRECT_STUDENT") {
    return exercise.audienceStudentId === user.id;
  }
  if (scope === "CLASSROOM") {
    return Boolean(
      exercise.audienceClassroomId &&
        studentCtx?.classroomIds.includes(exercise.audienceClassroomId),
    );
  }
  if (scope === "IELTS_STUDENTS") {
    return Boolean(studentCtx?.isIeltsStudent);
  }
  if (scope === "COMMUNICATION_STUDENTS") {
    return Boolean(studentCtx && !studentCtx.isIeltsStudent);
  }
  return false;
}
