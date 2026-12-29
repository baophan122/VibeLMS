import crypto from "node:crypto";
import { prisma } from "@/lib/db";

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
 * Pure access check for resources targeted specifically to a teacher's General students (1-on-1).
 */
export function canAccessGeneralStudentResource(params: {
  role: "ADMIN" | "TEACHER" | "STUDENT";
  userId: string;
  resourceOwnerId: string | null | undefined;
  studentAssignedTeacherId: string | null | undefined;
  studentIsIelts: boolean;
}): boolean {
  if (params.role === "ADMIN") return true;
  if (params.resourceOwnerId && params.resourceOwnerId === params.userId) return true;
  if (
    params.role === "STUDENT" &&
    !params.studentIsIelts &&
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
  isIeltsStudent: boolean;
  classroomIds: string[];
}

export async function getStudentCategoryContext(userId: string): Promise<StudentCategoryContext> {
  const row = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      assignedTeacherId: true,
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
  const isIeltsStudent = Boolean(row?.memberships.some((m) => m.classroom.isIeltsClass));
  return {
    assignedTeacherId: row?.assignedTeacherId ?? active?.classroom.teacherId ?? null,
    assignedTeacherName: row?.assignedTeacher?.name ?? null,
    classroomId: active?.classroomId ?? null,
    classroomTitle: active?.classroom.title ?? null,
    isIeltsStudent,
    classroomIds: row?.memberships.map((m) => m.classroomId) ?? [],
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
  if (!ctx.isIeltsStudent && ctx.assignedTeacherId) {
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
    !ctx.isIeltsStudent &&
    assignment.assignedById &&
    ctx.assignedTeacherId === assignment.assignedById
  ) {
    return true;
  }
  return false;
}


export async function userCanViewVocabDeck(
  user: { id: string; role: "ADMIN" | "TEACHER" | "STUDENT" },
  deck: { authorId: string; visibility: string; classroomId: string | null },
): Promise<boolean> {
  if (user.role === "ADMIN" || deck.authorId === user.id) return true;
  if (deck.visibility === "PUBLIC_TEMPLATE") return true;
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
    return !ctx.isIeltsStudent && ctx.assignedTeacherId === deck.authorId;
  }
  return false;
}
