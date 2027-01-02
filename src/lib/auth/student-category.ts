import crypto from "node:crypto";
import { cache } from "react";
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

export interface StudentMembershipSummary {
  classroomId: string;
  classroom: {
    id: string;
    title: string;
    isIeltsClass: boolean;
    teacherId: string;
    teacher: { name: string };
  };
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
  memberships?: StudentMembershipSummary[];
}

export const getStudentCategoryContext = cache(
  async function getStudentCategoryContext(userId: string): Promise<StudentCategoryContext> {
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
            classroom: {
              select: {
                id: true,
                title: true,
                isIeltsClass: true,
                teacherId: true,
                teacher: { select: { name: true } },
              },
            },
          },
        },
      },
    });

    const memberships = row?.memberships ?? [];
    const active = memberships[0] ?? null;
    const classroomIds = memberships.map((m) => m.classroomId);
    const enrolledInIeltsClass = memberships.some((m) => m.classroom.isIeltsClass);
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
      memberships,
    };
  },
);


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
  const ownerScopeBranches: Array<Record<string, unknown>> = [
    { assignedBy: { role: "ADMIN" } },
  ];
  if (ctx.assignedTeacherId) {
    ownerScopeBranches.push({ assignedById: ctx.assignedTeacherId });
  }
  if (ctx.classroomIds.length > 0) {
    ownerScopeBranches.push({
      assignedBy: {
        taughtClassrooms: { some: { id: { in: ctx.classroomIds }, isArchived: false } },
      },
    });
  }

  const trackScopes: string[] = ["ALL"];
  if (ctx.isIeltsStudent) {
    trackScopes.push("IELTS_STUDENTS");
  } else {
    trackScopes.push("COMMUNICATION_STUDENTS", "GENERAL_STUDENTS");
  }

  const branches: Array<Record<string, unknown>> = [
    { targetScope: "DIRECT_STUDENT", targetStudentId: userId },
    {
      targetScope: { in: trackScopes },
      OR: ownerScopeBranches,
    },
  ];
  if (ctx.classroomIds.length > 0) {
    branches.push({ classroomId: { in: ctx.classroomIds } });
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
  const scope = String(assignment.targetScope ?? "CLASSROOM").toUpperCase();
  const trackMatches =
    scope === "ALL" ||
    (scope === "IELTS_STUDENTS" && ctx.isIeltsStudent) ||
    ((scope === "COMMUNICATION_STUDENTS" || scope === "GENERAL_STUDENTS") && !ctx.isIeltsStudent);

  if (trackMatches && assignment.assignedById) {
    if (ctx.assignedTeacherId === assignment.assignedById) {
      return true;
    }
    const assigner = await prisma.user.findUnique({
      where: { id: assignment.assignedById },
      select: { role: true },
    });
    if (assigner?.role === "ADMIN") {
      return true;
    }
    if (ctx.classroomIds.length > 0) {
      const teachesStudentClass = await prisma.classroom.findFirst({
        where: {
          id: { in: ctx.classroomIds },
          teacherId: assignment.assignedById,
          isArchived: false,
        },
        select: { id: true },
      });
      if (teachesStudentClass) return true;
    }
  }
  return false;
}


export interface PreloadedVocabDeckAuthor {
  role: string;
  assignedTeacherId: string | null;
  memberships: Array<{ classroom: { teacherId: string } }>;
}

export async function userCanViewVocabDeck(
  user: { id: string; role: "ADMIN" | "TEACHER" | "STUDENT" },
  deck: {
    authorId: string;
    visibility: string;
    classroomId: string | null;
    targetStudentId: string | null;
    author?: PreloadedVocabDeckAuthor | null;
  },
): Promise<boolean> {
  if (user.role === "ADMIN" || deck.authorId === user.id) return true;

  const author =
    deck.author !== undefined
      ? deck.author
      : await prisma.user.findUnique({
          where: { id: deck.authorId },
          select: {
            role: true,
            assignedTeacherId: true,
            memberships: {
              where: { classroom: { isArchived: false } },
              select: { classroom: { select: { teacherId: true } } },
            },
          },
        });

  // Student-created vocab decks are visible only to the student, their teacher(s), and admins — never other students.
  if (author?.role === "STUDENT") {
    if (user.role !== "TEACHER") return false;
    return (
      author.assignedTeacherId === user.id ||
      author.memberships.some((m) => m.classroom.teacherId === user.id)
    );
  }

  if (deck.visibility === "PRIVATE") return false;
  if (user.role === "TEACHER") {
    return true;
  }
  if (deck.visibility === "PUBLIC_TEMPLATE" || deck.visibility === "ALL") return true;
  if (deck.visibility === "DIRECT_STUDENT") {
    return deck.targetStudentId === user.id;
  }
  if (deck.visibility === "CLASSROOM" && deck.classroomId) {
    const ctx = await getStudentCategoryContext(user.id);
    return ctx.classroomIds.includes(deck.classroomId);
  }
  if (deck.visibility === "IELTS_STUDENTS") {
    const ctx = await getStudentCategoryContext(user.id);
    return ctx.isIeltsStudent;
  }
  if (deck.visibility === "COMMUNICATION_STUDENTS" || deck.visibility === "GENERAL_STUDENTS") {
    const ctx = await getStudentCategoryContext(user.id);
    return !ctx.isIeltsStudent;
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
  if (user.role === "TEACHER") {
    return {
      OR: [
        { authorId: user.id },
        {
          visibility: { not: "PRIVATE" },
          author: { role: { not: "STUDENT" } },
        },
        {
          author: {
            role: "STUDENT",
            OR: [
              { assignedTeacherId: user.id },
              {
                memberships: {
                  some: { classroom: { teacherId: user.id, isArchived: false } },
                },
              },
            ],
          },
        },
      ],
    };
  }
  const classroomIds = studentCtx?.classroomIds ?? [];
  const sharedStaffDecks: Array<Record<string, unknown>> = [
    { visibility: { in: ["PUBLIC_TEMPLATE", "ALL"] } },
    { visibility: "DIRECT_STUDENT", targetStudentId: user.id },
    ...(classroomIds.length > 0
      ? [{ visibility: "CLASSROOM", classroomId: { in: classroomIds } }]
      : []),
    ...(studentCtx?.isIeltsStudent ? [{ visibility: "IELTS_STUDENTS" }] : []),
    ...(studentCtx && !studentCtx.isIeltsStudent
      ? [{ visibility: { in: ["COMMUNICATION_STUDENTS", "GENERAL_STUDENTS"] } }]
      : []),
  ];
  return {
    OR: [
      { authorId: user.id },
      {
        author: { role: { not: "STUDENT" } },
        OR: sharedStaffDecks,
      },
    ],
  };
}

/**
 * Resolves the distinct student IDs enrolled in a teacher's active classrooms via the
 * indexed `ClassroomMember_classroomId_studentId_key` lookup (avoids full-table User scans).
 */
export async function getTeacherClassroomMemberIds(
  teacherId: string,
  preloadedTaughtClassroomIds?: string[],
): Promise<string[]> {
  const classroomIds =
    preloadedTaughtClassroomIds ??
    (
      await prisma.classroom.findMany({
        where: { teacherId, isArchived: false },
        select: { id: true },
      })
    ).map((c) => c.id);
  if (classroomIds.length === 0) return [];
  const members = await prisma.classroomMember.findMany({
    where: { classroomId: { in: classroomIds } },
    select: { studentId: true },
  });
  return Array.from(new Set(members.map((m) => m.studentId)));
}

/**
 * Single source of truth for listing active students taught by a teacher (or all active students for an admin).
 */
export async function getTeacherStudents(
  user: {
    id: string;
    role: "ADMIN" | "TEACHER" | "STUDENT";
  },
  preloadedTaughtClassroomIds?: string[],
): Promise<Array<{ id: string; name: string; email: string }>> {
  if (user.role === "STUDENT") return [];
  if (user.role === "ADMIN") {
    return prisma.user.findMany({
      where: { role: "STUDENT", isActive: true },
      orderBy: { name: "asc" },
      select: { id: true, name: true, email: true },
    });
  }
  const memberIds = await getTeacherClassroomMemberIds(user.id, preloadedTaughtClassroomIds);
  return prisma.user.findMany({
    where: {
      role: "STUDENT",
      isActive: true,
      ...(memberIds.length > 0
        ? { OR: [{ assignedTeacherId: user.id }, { id: { in: memberIds } }] }
        : { assignedTeacherId: user.id }),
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
