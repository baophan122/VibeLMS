import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireRoleApi, readJsonBody, handleApiError, AuthError } from "@/lib/auth/guards";
import { generateUniqueTeacherCode } from "@/lib/auth/student-category";
import { assignStudentPlacement } from "@/lib/classrooms/placement";
import { recordAuditLog } from "@/lib/admin/audit";
import { AdminPatchUserSchema, validateUserDeletion } from "@/lib/admin/user-management";
import { cleanupOrphanedFileAssets } from "@/lib/storage/cleanup";
import {
  invalidateFileReadGrantCache,
  invalidateFileReadGrantsForUser,
} from "@/lib/storage/file-access";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ userId: string }> },
) {
  try {
    const admin = await requireRoleApi(["ADMIN"]);
    const { userId } = await context.params;
    const body = await readJsonBody(request);
    const parsed = AdminPatchUserSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid user update" },
        { status: 400 },
      );
    }
    if (userId === admin.id && parsed.data.isActive === false) {
      throw new AuthError(400, "You cannot deactivate your own admin account");
    }
    if (userId === admin.id && parsed.data.role && parsed.data.role !== "ADMIN") {
      throw new AuthError(400, "You cannot remove your own admin role");
    }

    const existing = await prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        email: true,
        role: true,
        teacherCode: true,
        assignedTeacherId: true,
        ieltsAccessEnabled: true,
      },
    });
    if (!existing) throw new AuthError(404, "User not found");

    if (parsed.data.email && parsed.data.email !== existing.email) {
      const conflict = await prisma.user.findUnique({
        where: { email: parsed.data.email },
        select: { id: true },
      });
      if (conflict && conflict.id !== userId) {
        throw new AuthError(409, "An account with this email already exists");
      }
    }

    const nextRole = parsed.data.role ?? existing.role;
    const isTeacherRole = nextRole === "TEACHER";
    if (parsed.data.regenerateTeacherCode && !isTeacherRole) {
      throw new AuthError(400, "Only teachers have teacher codes");
    }
    let nextTeacherCode: string | null | undefined;
    if (parsed.data.regenerateTeacherCode && isTeacherRole) {
      nextTeacherCode = await generateUniqueTeacherCode();
    } else if (isTeacherRole && !existing.teacherCode) {
      nextTeacherCode = await generateUniqueTeacherCode();
    } else if (!isTeacherRole) {
      nextTeacherCode = null;
    }

    let targetClassroom: { id: string; teacherId: string; title: string; isIeltsClass: boolean } | null =
      null;
    const hasClassroomChange = parsed.data.classroomId !== undefined;
    if (nextRole === "STUDENT" && hasClassroomChange && parsed.data.classroomId) {
      const cls = await prisma.classroom.findUnique({
        where: { id: parsed.data.classroomId },
        select: { id: true, teacherId: true, title: true, isIeltsClass: true, isArchived: true },
      });
      if (!cls) {
        throw new AuthError(404, "Selected classroom not found");
      }
      if (cls.isArchived) {
        throw new AuthError(400, "Cannot assign a student to an archived classroom");
      }
      targetClassroom = {
        id: cls.id,
        teacherId: cls.teacherId,
        title: cls.title,
        isIeltsClass: cls.isIeltsClass,
      };
    }

    let nextAssignedTeacherId = parsed.data.assignedTeacherId;
    if (nextRole !== "STUDENT") {
      nextAssignedTeacherId = null;
    } else if (targetClassroom) {
      // Whenever placing a student in an active classroom, ALWAYS force assignedTeacherId to match its teacher.
      nextAssignedTeacherId = targetClassroom.teacherId;
    } else if (nextAssignedTeacherId) {
      const assignedTeacher = await prisma.user.findUnique({
        where: { id: nextAssignedTeacherId },
        select: { id: true, role: true, isActive: true },
      });
      if (
        !assignedTeacher ||
        (assignedTeacher.role !== "TEACHER" && assignedTeacher.role !== "ADMIN")
      ) {
        throw new AuthError(400, "Selected assigned teacher is invalid");
      }
      if (
        !assignedTeacher.isActive &&
        nextAssignedTeacherId !== existing.assignedTeacherId
      ) {
        throw new AuthError(400, "Cannot assign a student to an inactive teacher");
      }
    }

    const updateData: Record<string, unknown> = {};
    if (parsed.data.name !== undefined) updateData.name = parsed.data.name;
    if (parsed.data.email !== undefined) updateData.email = parsed.data.email;
    if (parsed.data.role !== undefined) updateData.role = parsed.data.role;
    if (parsed.data.isActive !== undefined) updateData.isActive = parsed.data.isActive;
    if (parsed.data.bio !== undefined) updateData.bio = parsed.data.bio;
    if (nextRole !== "STUDENT") {
      updateData.targetBand = null;
      updateData.ieltsAccessEnabled = false;
    } else {
      if (parsed.data.targetBand !== undefined) {
        updateData.targetBand = parsed.data.targetBand;
      }
      if (parsed.data.ieltsAccessEnabled !== undefined) {
        updateData.ieltsAccessEnabled = parsed.data.ieltsAccessEnabled;
      }
    }
    if (nextAssignedTeacherId !== undefined) {
      updateData.assignedTeacherId = nextAssignedTeacherId;
    }
    if (nextTeacherCode !== undefined) {
      updateData.teacherCode = nextTeacherCode;
    }

    const isP2002 = (err: unknown): err is { code: string; meta?: { target?: unknown } } =>
      Boolean(
        err &&
          typeof err === "object" &&
          "code" in err &&
          (err as { code?: string }).code === "P2002",
      );

    let updated: {
      id: string;
      name: string;
      email: string;
      role: string;
      teacherCode: string | null;
      assignedTeacherId: string | null;
      ieltsAccessEnabled: boolean;
      bio: string;
      targetBand: number | null;
      isActive: boolean;
      createdAt: Date;
      memberships: Array<{
        classroomId: string;
        classroom: { title: string; isIeltsClass: boolean };
      }>;
    } | null = null;

    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        updated = await prisma.$transaction(async (tx) => {
          // Block demoting a teacher to student while they still own active classrooms or assigned students
          if (existing.role === "TEACHER" && nextRole === "STUDENT") {
            const [activeClassroomsCount, assignedStudentsCount] = await Promise.all([
              tx.classroom.count({
                where: { teacherId: userId, isArchived: false },
              }),
              tx.user.count({
                where: { role: "STUDENT", isActive: true, assignedTeacherId: userId },
              }),
            ]);
            if (activeClassroomsCount > 0 || assignedStudentsCount > 0) {
              throw new AuthError(
                409,
                "Cannot demote this teacher to student while they still own active classrooms or have assigned students. Reassign them first.",
              );
            }
          }

          if (nextRole !== "STUDENT") {
            await tx.classroomMember.deleteMany({ where: { studentId: userId } });
            await tx.classroomRequest.updateMany({
              where: { studentId: userId, status: "PENDING" },
              data: { status: "REJECTED", reviewedById: admin.id, reviewedAt: new Date() },
            });
          } else if (hasClassroomChange) {
            if (targetClassroom) {
              await assignStudentPlacement(tx, {
                studentId: userId,
                classroomId: targetClassroom.id,
                assignedTeacherId: targetClassroom.teacherId,
                actorId: admin.id,
                replaceExistingClassroom: true,
                cancelPendingRequests: true,
              });
            } else {
              await assignStudentPlacement(tx, {
                studentId: userId,
                classroomId: null,
                assignedTeacherId: nextAssignedTeacherId,
                actorId: admin.id,
                replaceExistingClassroom: true,
                cancelPendingRequests: false,
              });
            }
          } else if (nextAssignedTeacherId !== undefined) {
            // If student remains in an active classroom, keep assignedTeacherId synced to that classroom's teacher
            const currentActiveMembership = await tx.classroomMember.findFirst({
              where: { studentId: userId, classroom: { isArchived: false } },
              select: { classroom: { select: { teacherId: true } } },
            });
            if (currentActiveMembership) {
              updateData.assignedTeacherId = currentActiveMembership.classroom.teacherId;
            }
          }

          if (parsed.data.email && parsed.data.email !== existing.email) {
            await tx.authToken.updateMany({
              where: { userId, usedAt: null },
              data: { usedAt: new Date() },
            });
          }

          const row = await tx.user.update({
            where: { id: userId },
            data: updateData,
            select: {
              id: true,
              name: true,
              email: true,
              role: true,
              teacherCode: true,
              assignedTeacherId: true,
              ieltsAccessEnabled: true,
              bio: true,
              targetBand: true,
              isActive: true,
              createdAt: true,
              memberships: {
                where: { classroom: { isArchived: false } },
                orderBy: { joinedAt: "desc" },
                take: 1,
                select: {
                  classroomId: true,
                  classroom: { select: { title: true, isIeltsClass: true } },
                },
              },
            },
          });
          if (parsed.data.isActive === false) {
            await tx.session.deleteMany({ where: { userId } });
            await tx.authToken.updateMany({
              where: { userId, usedAt: null },
              data: { usedAt: new Date() },
            });
          }
          return row;
        });
        break;
      } catch (err) {
        if (!isP2002(err)) throw err;

        const targetRaw = err.meta?.target;
        const targetText = Array.isArray(targetRaw)
          ? targetRaw.join(",")
          : typeof targetRaw === "string"
            ? targetRaw
            : "";

        let isEmailConflict = targetText.includes("email");
        if (!isEmailConflict && parsed.data.email && parsed.data.email !== existing.email) {
          const emailConflict = await prisma.user.findUnique({
            where: { email: parsed.data.email },
            select: { id: true },
          });
          if (emailConflict && emailConflict.id !== userId) {
            isEmailConflict = true;
          }
        }

        if (isEmailConflict) {
          throw new AuthError(409, "An account with this email already exists");
        }

        if (isTeacherRole && typeof nextTeacherCode === "string" && attempt < 2) {
          nextTeacherCode = await generateUniqueTeacherCode();
          updateData.teacherCode = nextTeacherCode;
          continue;
        }

        throw new AuthError(409, "A unique field conflict occurred. Please try again.");
      }
    }

    if (!updated) {
      throw new AuthError(409, "Unable to update user due to a unique field conflict.");
    }

    invalidateFileReadGrantsForUser(userId);
    if (existing.role !== updated.role || parsed.data.assignedTeacherId !== undefined) {
      invalidateFileReadGrantCache();
    }

    await recordAuditLog({
      actorId: admin.id,
      actorEmail: admin.email,
      action: "USER_UPDATED",
      target: updated.email,
      details: JSON.stringify(parsed.data),
    });
    const activeMembership = updated.memberships[0] ?? null;
    return NextResponse.json({
      user: {
        id: updated.id,
        name: updated.name,
        email: updated.email,
        role: updated.role,
        teacherCode: updated.teacherCode,
        assignedTeacherId: updated.assignedTeacherId,
        ieltsAccessEnabled: updated.ieltsAccessEnabled,
        bio: updated.bio,
        targetBand: updated.targetBand,
        isActive: updated.isActive,
        createdAt: updated.createdAt,
        classroomId: activeMembership?.classroomId ?? null,
        classroomTitle: activeMembership?.classroom.title ?? null,
        classroomIsIelts: activeMembership?.classroom.isIeltsClass ?? false,
      },
    });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ userId: string }> },
) {
  try {
    const admin = await requireRoleApi(["ADMIN"]);
    const { userId } = await context.params;

    const orphanCandidateIds = new Set<string>();

    const target = await prisma.$transaction(async (tx) => {
      const userRow = await tx.user.findUnique({
        where: { id: userId },
        select: {
          id: true,
          name: true,
          email: true,
          role: true,
          isActive: true,
          avatarFileId: true,
        },
      });
      if (!userRow) throw new AuthError(404, "User not found");

      const activeAdminCount = await tx.user.count({
        where: { role: "ADMIN", isActive: true },
      });
      const check = validateUserDeletion({
        actingAdminId: admin.id,
        targetUserId: userRow.id,
        targetRole: userRow.role,
        targetIsActive: userRow.isActive,
        activeAdminCount,
      });
      if (!check.ok) {
        throw new AuthError(check.status, check.error);
      }

      // Collect all candidate FileAsset IDs before deleting student submissions/attempts
      // (including teacher-uploaded correctedFileId & annotation replyAudioFileId)
      const [studentSubmissions, studentAttempts, uploadedFiles] = await Promise.all([
        tx.exerciseSubmission.findMany({
          where: { studentId: userId },
          select: {
            attachedFileId: true,
            correctedFileId: true,
            answers: { select: { fileAssetId: true } },
            annotations: { select: { replyAudioFileId: true } },
          },
        }),
        tx.ieltsAttempt.findMany({
          where: { studentId: userId },
          select: {
            correctedFileId: true,
            responses: { select: { fileAssetId: true } },
            annotations: { select: { replyAudioFileId: true } },
          },
        }),
        tx.fileAsset.findMany({
          where: { uploaderId: userId },
          select: { id: true },
        }),
      ]);

      if (userRow.avatarFileId) orphanCandidateIds.add(userRow.avatarFileId);
      for (const f of uploadedFiles) orphanCandidateIds.add(f.id);
      for (const s of studentSubmissions) {
        if (s.attachedFileId) orphanCandidateIds.add(s.attachedFileId);
        if (s.correctedFileId) orphanCandidateIds.add(s.correctedFileId);
        for (const a of s.answers) {
          if (a.fileAssetId) orphanCandidateIds.add(a.fileAssetId);
        }
        for (const ann of s.annotations) {
          if (ann.replyAudioFileId) orphanCandidateIds.add(ann.replyAudioFileId);
        }
      }
      for (const att of studentAttempts) {
        if (att.correctedFileId) orphanCandidateIds.add(att.correctedFileId);
        for (const r of att.responses) {
          if (r.fileAssetId) orphanCandidateIds.add(r.fileAssetId);
        }
        for (const ann of att.annotations) {
          if (ann.replyAudioFileId) orphanCandidateIds.add(ann.replyAudioFileId);
        }
      }

      // Remove student-owned submissions and IELTS attempts (cascades answers, annotations, revisions)
      await tx.exerciseSubmission.deleteMany({ where: { studentId: userId } });
      await tx.ieltsAttempt.deleteMany({ where: { studentId: userId } });

      // Preserve remaining students' graded records & feedback history
      await tx.exerciseSubmission.updateMany({
        where: { gradedById: userId },
        data: { gradedById: null },
      });
      await tx.ieltsAttempt.updateMany({
        where: { gradedById: userId },
        data: { gradedById: null },
      });
      await tx.annotation.updateMany({
        where: { authorId: userId },
        data: { authorId: admin.id },
      });
      await tx.gradeRevision.updateMany({
        where: { graderId: userId },
        data: { graderId: admin.id },
      });

      // Preserve classrooms, schedules, announcements, assignments, exercises, tests, materials, and shared vocab decks
      const transferredClassrooms = await tx.classroom.findMany({
        where: { teacherId: userId },
        select: { id: true },
      });
      if (transferredClassrooms.length > 0) {
        const transferredIds = transferredClassrooms.map((c) => c.id);
        await tx.classroom.updateMany({
          where: { id: { in: transferredIds } },
          data: { teacherId: admin.id },
        });
        await tx.user.updateMany({
          where: {
            assignedTeacherId: userId,
            memberships: { some: { classroomId: { in: transferredIds } } },
          },
          data: { assignedTeacherId: admin.id },
        });
      }
      await tx.classroomSession.updateMany({
        where: { creatorId: userId },
        data: { creatorId: admin.id },
      });
      await tx.announcement.updateMany({
        where: { authorId: userId },
        data: { authorId: admin.id },
      });
      await tx.assignment.updateMany({
        where: { assignedById: userId },
        data: { assignedById: admin.id },
      });
      await tx.exercise.updateMany({
        where: { authorId: userId },
        data: { authorId: admin.id },
      });
      await tx.ieltsTest.updateMany({
        where: { authorId: userId },
        data: { authorId: admin.id },
      });
      await tx.learningMaterial.updateMany({
        where: { uploaderId: userId },
        data: { uploaderId: admin.id },
      });
      if (userRow.role !== "STUDENT") {
        // Delete private system decks (e.g. IELTS_CAPTURE) and clear systemKey on any remaining
        // transferred decks so @@unique([authorId, systemKey]) never collides with admin's decks.
        await tx.vocabDeck.deleteMany({
          where: { authorId: userId, systemKey: { not: null }, visibility: "PRIVATE" },
        });
        await tx.vocabDeck.updateMany({
          where: { authorId: userId },
          data: { authorId: admin.id, systemKey: null },
        });
      }

      // Detach avatar FK before deleting user
      if (userRow.avatarFileId) {
        await tx.user.update({
          where: { id: userId },
          data: { avatarFileId: null },
        });
      }

      // Transfer FileAsset ownership to acting admin so FK constraints succeed during user delete;
      // unreferenced candidates are then pruned cleanly by cleanupOrphanedFileAssets below.
      await tx.fileAsset.updateMany({
        where: { uploaderId: userId },
        data: { uploaderId: admin.id },
      });

      await tx.user.delete({ where: { id: userId } });
      return userRow;
    });

    invalidateFileReadGrantsForUser(userId);
    if (target.role !== "STUDENT") {
      invalidateFileReadGrantCache();
    }

    await cleanupOrphanedFileAssets(Array.from(orphanCandidateIds));

    await recordAuditLog({
      actorId: admin.id,
      actorEmail: admin.email,
      action: "USER_DELETED",
      target: target.email,
      details: `Deleted ${target.role} account (${target.name})`,
    });

    return NextResponse.json({ ok: true, deletedUserId: target.id });
  } catch (error) {
    return handleApiError(error);
  }
}
