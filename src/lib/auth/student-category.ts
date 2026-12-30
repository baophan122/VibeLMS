import crypto from "node:crypto";
import { prisma } from "@/lib/db";
import { AuthError } from "@/lib/auth/guards";

const CODE_ALPHABET = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";

export function generateTeacherCode(): string {
  const bytes = crypto.randomBytes(6);
  let suffix = "";
  for (let i = 0; i < 6; i++) {
    suffix += CODE_ALPHABET[bytes[i] % CODE_ALPHABET.length];
  }
  return `TCH-${suffix}`;
}

export async function generateUniqueTeacherCode(): Promise<string> {
  for (let i = 0; i < 10; i++) {
    const code = generateTeacherCode();
    const existing = await prisma.user.findUnique({
      where: { teacherCode: code },
      select: { id: true },
    });
    if (!existing) return code;
  }
  return `TCH-${crypto.randomBytes(4).toString("hex").toUpperCase()}`;
}

export type JoinDecision =
  | "ALREADY_MEMBER"
  | "DIRECT_JOIN"
  | "REQUIRE_TEACHER_IELTS_APPROVAL"
  | "REQUIRE_ADMIN_SWITCH";

/**
 * Pure policy for a student attempting to join a classroom after registration:
 * - Already in target class -> ALREADY_MEMBER
 * - Already enrolled in another class -> REQUIRE_ADMIN_SWITCH (single-class limit; admins approve switches)
 * - No current class & target is an IELTS class -> REQUIRE_TEACHER_IELTS_APPROVAL (teacher approves IELTS promotion)
 * - No current class & target is a general class -> DIRECT_JOIN
 */
export function classifyStudentJoinAction(params: {
  existingClassroomId: string | null;
  targetClassroomId: string;
  targetIsIeltsClass: boolean;
}): JoinDecision {
  if (params.existingClassroomId && params.existingClassroomId === params.targetClassroomId) {
    return "ALREADY_MEMBER";
  }
  if (params.existingClassroomId) {
    return "REQUIRE_ADMIN_SWITCH";
  }
  if (params.targetIsIeltsClass) {
    return "REQUIRE_TEACHER_IELTS_APPROVAL";
  }
  return "DIRECT_JOIN";
}

/**
 * Pure access check for resources targeted specifically to a teacher's 1-on-1 / General students.
 * A 1-on-1 student who has admin-enabled IELTS Practice still retains access to their teacher's
 * 1-on-1 resources (only enrollment in an IELTS classroom excludes general-only items).
 */
export function canAccessGeneralStudentResource(params: {
  role: "ADMIN" | "TEACHER" | "STUDENT";
  userId: string;
  resourceOwnerId: string | null | undefined;
  studentAssignedTeacherId: string | null | undefined;
  studentIsIelts: boolean;
  studentEnrolledInIeltsClass?: boolean;
}): boolean {
  if (params.role === "ADMIN") return true;
  if (params.resourceOwnerId && params.resourceOwnerId === params.userId) return true;
  const blockedByIeltsClass =
    params.studentEnrolledInIeltsClass !== undefined
      ? params.studentEnrolledInIeltsClass
      : params.studentIsIelts;
  if (
    params.role === "STUDENT" &&
    !blockedByIeltsClass &&
    Boolean(params.resourceOwnerId) &&
    params.studentAssignedTeacherId === params.resourceOwnerId
  ) {
    return true;
  }
  return false;
}

export interface StudentCategoryContext {
  assignedTeacherId: string | null;
  assignedTeacherName: string | null;
  classroomId: string | null;
  classroomTitle: string | null;
  enrolledInIeltsClass: boolean;
  ieltsAccessEnabled: boolean;
  isOneOnOneStudent: boolean;
  isIeltsStudent: boolean;
  classroomIds: string[];
}

export async function getStudentCategoryContext(userId: string): Promise<StudentCategoryContext> {
  const row = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      assignedTeacherId: true,
      ieltsAccessEnabled: true,
      assignedTeacher: { select: { name: true } },
      memberships: {
        where: { classroom: { isArchived: false } },
        orderBy: { joinedAt: "desc" },
        select: {
          classroomId: true,
          classroom: { select: { id: true, title: true, isIeltsClass: true, teacherId: true } },
        },
      },
    },
  });

  const active = row?.memberships[0] ?? null;
  const classroomIds = row?.memberships.map((m) => m.classroomId) ?? [];
  const enrolledInIeltsClass = Boolean(row?.memberships.some((m) => m.classroom.isIeltsClass));
  const ieltsAccessEnabled = Boolean(row?.ieltsAccessEnabled);
  const assignedTeacherId = row?.assignedTeacherId ?? active?.classroom.teacherId ?? null;
  return {
    assignedTeacherId,
    assignedTeacherName: row?.assignedTeacher?.name ?? null,
    classroomId: active?.classroomId ?? null,
    classroomTitle: active?.classroom.title ?? null,
    enrolledInIeltsClass,
    ieltsAccessEnabled,
    isOneOnOneStudent: classroomIds.length === 0 && Boolean(assignedTeacherId),
    isIeltsStudent: enrolledInIeltsClass || ieltsAccessEnabled,
    classroomIds,
  };
}


export function getAssignmentOwnerId(assignment: {
  classroom?: { teacherId: string } | null;
  assignedById?: string | null;
  exercise?: { authorId: string } | null;
}): string | null {
  return assignment.classroom?.teacherId ?? assignment.assignedById ?? assignment.exercise?.authorId ?? null;
}

export function teacherOwnedAssignmentWhere(teacherId: string) {
  return {
    OR: [
      { classroom: { teacherId } },
      { assignedById: teacherId },
    ],
  };
}

export function studentAssignmentsWhere(ctx: StudentCategoryContext, userId: string) {
  const branches: Array<Record<string, unknown>> = [
    { targetScope: "DIRECT_STUDENT", targetStudentId: userId },
  ];
  if (ctx.classroomIds.length > 0) {
    branches.push({ classroomId: { in: ctx.classroomIds } });
  }
  if (!ctx.enrolledInIeltsClass && ctx.assignedTeacherId) {
    branches.push({
      targetScope: "GENERAL_STUDENTS",
      assignedById: ctx.assignedTeacherId,
    });
  }
  return { OR: branches };
}

export async function canUserAccessAssignment(
  user: { id: string; role: "ADMIN" | "TEACHER" | "STUDENT" },
  assignment: {
    classroomId: string | null;
    assignedById?: string | null;
    targetScope?: string;
    targetStudentId?: string | null;
    classroom?: { teacherId: string } | null;
    exercise?: { authorId: string } | null;
  },
): Promise<boolean> {
  if (user.role === "ADMIN") return true;
  if (user.role === "TEACHER") {
    return getAssignmentOwnerId(assignment) === user.id;
  }
  if (assignment.targetScope === "DIRECT_STUDENT") {
    return assignment.targetStudentId === user.id;
  }
  const ctx = await getStudentCategoryContext(user.id);
  if (assignment.classroomId && ctx.classroomIds.includes(assignment.classroomId)) {
    return true;
  }
  if (
    assignment.targetScope === "GENERAL_STUDENTS" &&
    !ctx.enrolledInIeltsClass &&
    assignment.assignedById &&
    ctx.assignedTeacherId === assignment.assignedById
  ) {
    return true;
  }
  return false;
}


export async function userCanViewVocabDeck(
  user: { id: string; role: "ADMIN" | "TEACHER" | "STUDENT" },
  deck: { authorId: string; visibility: string; classroomId: string | null; targetStudentId?: string | null },
): Promise<boolean> {
  if (user.role === "ADMIN" || deck.authorId === user.id) return true;
  if (deck.visibility === "PUBLIC_TEMPLATE") return true;
  if (deck.visibility === "DIRECT_STUDENT") {
    return deck.targetStudentId === user.id;
  }
  if (user.role === "TEACHER") {
    if (deck.visibility === "CLASSROOM" && deck.classroomId) {
      const cls = await prisma.classroom.findFirst({
        where: { id: deck.classroomId, teacherId: user.id },
        select: { id: true },
      });
      return Boolean(cls);
    }
    return false;
  }
  if (deck.visibility === "CLASSROOM" && deck.classroomId) {
    const member = await prisma.classroomMember.findFirst({
      where: {
        classroomId: deck.classroomId,
        studentId: user.id,
        classroom: { isArchived: false },
      },
      select: { id: true },
    });
    return Boolean(member);
  }
  if (deck.visibility === "GENERAL_STUDENTS") {
    const ctx = await getStudentCategoryContext(user.id);
    return !ctx.enrolledInIeltsClass && ctx.assignedTeacherId === deck.authorId;
  }
  return false;
}

/**
 * Single source of truth for which Vocabulary Decks a user can browse/review.
 */
export function buildVisibleVocabDecksWhere(
  user: { id: string; role: "ADMIN" | "TEACHER" | "STUDENT" },
  studentCtx: StudentCategoryContext | null,
): Record<string, unknown> {
  if (user.role === "ADMIN") return {};
  const classroomIds = studentCtx?.classroomIds ?? [];
  return {
    OR: [
      { authorId: user.id },
      { visibility: "PUBLIC_TEMPLATE" },
      ...(user.role === "STUDENT"
        ? [{ visibility: "DIRECT_STUDENT", targetStudentId: user.id }]
        : []),
      ...(user.role === "TEACHER"
        ? [{ visibility: "CLASSROOM", classroom: { teacherId: user.id, isArchived: false } }]
        : []),
      ...(classroomIds.length > 0
        ? [{ visibility: "CLASSROOM", classroomId: { in: classroomIds } }]
        : []),
      ...(studentCtx && !studentCtx.enrolledInIeltsClass && studentCtx.assignedTeacherId
        ? [{ visibility: "GENERAL_STUDENTS", authorId: studentCtx.assignedTeacherId }]
        : []),
    ],
  };
}

/**
 * Single source of truth for listing active students taught by a teacher (or all active students for an admin).
 */
export async function getTeacherStudents(user: {
  id: string;
  role: "ADMIN" | "TEACHER" | "STUDENT";
}): Promise<Array<{ id: string; name: string; email: string }>> {
  if (user.role === "STUDENT") return [];
  return prisma.user.findMany({
    where:
      user.role === "ADMIN"
        ? { role: "STUDENT", isActive: true }
        : {
            role: "STUDENT",
            isActive: true,
            OR: [
              { assignedTeacherId: user.id },
              { memberships: { some: { classroom: { teacherId: user.id, isArchived: false } } } },
            ],
          },
    orderBy: { name: "asc" },
    select: { id: true, name: true, email: true },
  });
}

/**
 * Verifies an admin or teacher can target a specific active student (for 1-on-1 sessions, personal decks, etc.).
 */
export async function assertTeacherCanTargetStudent(
  user: { id: string; role: "ADMIN" | "TEACHER" | "STUDENT" },
  studentId: string,
  forbiddenMessage = "You can only target your own students.",
): Promise<{ id: string; name: string }> {
  if (user.role === "STUDENT") {
    throw new AuthError(403, forbiddenMessage);
  }
  const target = await prisma.user.findUnique({
    where: { id: studentId },
    select: {
      id: true,
      name: true,
      role: true,
      isActive: true,
      assignedTeacherId: true,
      memberships: {
        where: { classroom: { isArchived: false } },
        select: { classroom: { select: { teacherId: true } } },
      },
    },
  });
  if (!target || target.role !== "STUDENT" || !target.isActive) {
    throw new AuthError(404, "Student not found.");
  }
  if (
    user.role === "TEACHER" &&
    target.assignedTeacherId !== user.id &&
    !target.memberships.some((m) => m.classroom.teacherId === user.id)
  ) {
    throw new AuthError(403, forbiddenMessage);
  }
  return { id: target.id, name: target.name };
}
