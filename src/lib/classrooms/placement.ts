import type { Prisma } from "@/generated/prisma/client";
import { AuthError } from "@/lib/auth/guards";

export type PlacementTx = Prisma.TransactionClient;

export interface AssignStudentPlacementParams {
  studentId: string;
  /** Target active classroom ID, or `null` to remove from active classrooms / assign 1-on-1. */
  classroomId: string | null;
  /**
   * Teacher ID to assign. Whenever `classroomId` is non-null, the student's `assignedTeacherId`
   * is always forced to match the target classroom's `teacherId`.
   */
  assignedTeacherId?: string | null;
  /** Actor ID recorded on auto-closed pending classroom requests. */
  actorId?: string | null;
  /** Optional request ID to exclude when closing sibling pending requests. */
  excludeRequestId?: string;
  /** When true, deletes conflicting active classroom memberships before upserting `classroomId`. */
  replaceExistingClassroom?: boolean;
  /** Close pending classroom requests for this student (defaults to `true` when `classroomId` is non-null). */
  cancelPendingRequests?: boolean;
  /** Restrict auto-cancelled pending requests to a specific kind when provided. */
  cancelPendingKind?: "IELTS_JOIN" | "CLASS_SWITCH";
}

/**
 * Single transactional domain service for placing a student into an active classroom
 * or updating their 1-on-1 teacher assignment while keeping `ClassroomMember`,
 * `User.assignedTeacherId`, and `ClassroomRequest` atomically consistent.
 */
export async function assignStudentPlacement(
  tx: PlacementTx,
  params: AssignStudentPlacementParams,
): Promise<{ teacherId: string | null }> {
  const now = new Date();

  if (params.classroomId) {
    let targetTeacherId = params.assignedTeacherId ?? null;
    if (!targetTeacherId) {
      const cls = await tx.classroom.findUnique({
        where: { id: params.classroomId },
        select: { teacherId: true, isArchived: true },
      });
      if (!cls || cls.isArchived) {
        throw new AuthError(400, "Target classroom is unavailable or archived", "CLASSROOM_ARCHIVED");
      }
      targetTeacherId = cls.teacherId;
    }

    if (params.replaceExistingClassroom) {
      await tx.classroomMember.deleteMany({
        where: {
          studentId: params.studentId,
          classroomId: { not: params.classroomId },
          classroom: { isArchived: false },
        },
      });
    }

    await tx.classroomMember.upsert({
      where: {
        classroomId_studentId: {
          classroomId: params.classroomId,
          studentId: params.studentId,
        },
      },
      update: {},
      create: {
        classroomId: params.classroomId,
        studentId: params.studentId,
      },
    });

    // Re-verify single-active-classroom invariant inside the transaction to defeat races.
    const activeMembershipCount = await tx.classroomMember.count({
      where: { studentId: params.studentId, classroom: { isArchived: false } },
    });
    if (activeMembershipCount > 1) {
      throw new AuthError(
        409,
        "Student is already enrolled in another active classroom. Please retry.",
        "ALREADY_IN_CLASSROOM",
      );
    }

    await tx.user.update({
      where: { id: params.studentId },
      data: { assignedTeacherId: targetTeacherId },
    });

    if (params.cancelPendingRequests !== false) {
      await tx.classroomRequest.updateMany({
        where: {
          studentId: params.studentId,
          status: "PENDING",
          ...(params.excludeRequestId ? { id: { not: params.excludeRequestId } } : {}),
          ...(params.cancelPendingKind ? { kind: params.cancelPendingKind } : {}),
        },
        data: {
          status: "REJECTED",
          reviewedById: params.actorId ?? null,
          reviewedAt: now,
        },
      });
    }

    return { teacherId: targetTeacherId };
  }

  // Removing from active classrooms / assigning 1-on-1 teacher
  if (params.replaceExistingClassroom) {
    await tx.classroomMember.deleteMany({
      where: {
        studentId: params.studentId,
        classroom: { isArchived: false },
      },
    });
  }

  if (params.assignedTeacherId !== undefined) {
    await tx.user.update({
      where: { id: params.studentId },
      data: { assignedTeacherId: params.assignedTeacherId },
    });
  }

  if (params.cancelPendingRequests) {
    await tx.classroomRequest.updateMany({
      where: {
        studentId: params.studentId,
        status: "PENDING",
        ...(params.excludeRequestId ? { id: { not: params.excludeRequestId } } : {}),
        ...(params.cancelPendingKind ? { kind: params.cancelPendingKind } : {}),
      },
      data: {
        status: "REJECTED",
        reviewedById: params.actorId ?? null,
        reviewedAt: now,
      },
    });
  }

  return { teacherId: params.assignedTeacherId ?? null };
}

/**
 * Removes a student from a classroom and clears `assignedTeacherId` when it pointed
 * to the classroom's teacher and the student has no other active classroom with them.
 */
export async function removeStudentFromClassroom(
  tx: PlacementTx,
  params: {
    classroomId: string;
    classroomTeacherId: string;
    studentId: string;
  },
): Promise<void> {
  await tx.classroomMember.deleteMany({
    where: { classroomId: params.classroomId, studentId: params.studentId },
  });

  const [student, otherActiveWithTeacher] = await Promise.all([
    tx.user.findUnique({
      where: { id: params.studentId },
      select: { assignedTeacherId: true },
    }),
    tx.classroomMember.findFirst({
      where: {
        studentId: params.studentId,
        classroom: { isArchived: false, teacherId: params.classroomTeacherId },
      },
      select: { id: true },
    }),
  ]);

  if (
    student?.assignedTeacherId === params.classroomTeacherId &&
    !otherActiveWithTeacher
  ) {
    await tx.user.update({
      where: { id: params.studentId },
      data: { assignedTeacherId: null },
    });
  }
}

/**
 * Preserves the single-active-classroom & teacher-ownership invariants when unarchiving
 * a classroom: prunes memberships for students who have since joined another active class
 * or become 1-on-1 students of another teacher, then syncs `assignedTeacherId` for all
 * remaining members.
 */
export async function pruneConflictingMembersAndSyncOnUnarchive(
  tx: PlacementTx,
  params: {
    classroomId: string;
    teacherId: string;
    previousTeacherId?: string;
  },
): Promise<void> {
  const archivedMembers = await tx.classroomMember.findMany({
    where: { classroomId: params.classroomId },
    select: { studentId: true },
  });
  if (archivedMembers.length === 0) return;

  const allMemberIds = archivedMembers.map((m) => m.studentId);
  const conflictingActive = await tx.classroomMember.findMany({
    where: {
      studentId: { in: allMemberIds },
      classroomId: { not: params.classroomId },
      classroom: { isArchived: false },
    },
    select: { studentId: true },
  });
  const conflictingSet = new Set(conflictingActive.map((c) => c.studentId));

  const remainingIds = allMemberIds.filter((id) => !conflictingSet.has(id));
  if (remainingIds.length > 0) {
    const remainingStudents = await tx.user.findMany({
      where: { id: { in: remainingIds } },
      select: { id: true, assignedTeacherId: true },
    });
    for (const s of remainingStudents) {
      if (
        s.assignedTeacherId &&
        s.assignedTeacherId !== params.teacherId &&
        s.assignedTeacherId !== params.previousTeacherId
      ) {
        conflictingSet.add(s.id);
      }
    }
  }

  if (conflictingSet.size > 0) {
    await tx.classroomMember.deleteMany({
      where: {
        classroomId: params.classroomId,
        studentId: { in: Array.from(conflictingSet) },
      },
    });
  }

  const keptIds = allMemberIds.filter((id) => !conflictingSet.has(id));
  if (keptIds.length > 0) {
    await tx.user.updateMany({
      where: { id: { in: keptIds } },
      data: { assignedTeacherId: params.teacherId },
    });
  }
}

/**
 * Syncs `assignedTeacherId` for all student members when an active classroom's teacher
 * is reassigned. Does nothing when the classroom is archived so 1-on-1 students of the
 * previous teacher are never hijacked.
 */
export async function syncClassroomTeacherReassignment(
  tx: PlacementTx,
  params: {
    classroomId: string;
    newTeacherId: string;
    isArchived: boolean;
  },
): Promise<void> {
  if (params.isArchived) return;
  await tx.user.updateMany({
    where: {
      role: "STUDENT",
      memberships: { some: { classroomId: params.classroomId } },
    },
    data: { assignedTeacherId: params.newTeacherId },
  });
}
