import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireRoleApi, handleApiError, AuthError } from "@/lib/auth/guards";
import { generateUniqueTeacherCode } from "@/lib/auth/student-category";
import { recordAuditLog } from "@/lib/admin/audit";
import { AdminPatchUserSchema, validateUserDeletion } from "@/lib/admin/user-management";
import { fileStorage } from "@/lib/storage/local";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ userId: string }> },
) {
  try {
    const admin = await requireRoleApi(["ADMIN"]);
    const { userId } = await context.params;
    const body = await request.json();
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
    } else if (targetClassroom && nextAssignedTeacherId === undefined) {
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

    const updated = await prisma.$transaction(async (tx) => {
      if (nextRole !== "STUDENT") {
        await tx.classroomMember.deleteMany({ where: { studentId: userId } });
        await tx.classroomRequest.updateMany({
          where: { studentId: userId, status: "PENDING" },
          data: { status: "REJECTED", reviewedById: admin.id, reviewedAt: new Date() },
        });
      } else if (hasClassroomChange) {
        if (targetClassroom) {
          await tx.classroomMember.deleteMany({
            where: {
              studentId: userId,
              classroomId: { not: targetClassroom.id },
              classroom: { isArchived: false },
            },
          });
          await tx.classroomMember.upsert({
            where: {
              classroomId_studentId: { classroomId: targetClassroom.id, studentId: userId },
            },
            create: { classroomId: targetClassroom.id, studentId: userId },
            update: {},
          });
          await tx.classroomRequest.updateMany({
            where: { studentId: userId, status: "PENDING" },
            data: { status: "REJECTED", reviewedById: admin.id, reviewedAt: new Date() },
          });
        } else {
          await tx.classroomMember.deleteMany({
            where: { studentId: userId, classroom: { isArchived: false } },
          });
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
      }
      return row;
    });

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

    const target = await prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        isActive: true,
        avatarFileId: true,
        avatarFile: { select: { id: true, storageKey: true } },
      },
    });
    if (!target) throw new AuthError(404, "User not found");

    const activeAdminCount = await prisma.user.count({
      where: { role: "ADMIN", isActive: true },
    });
    const check = validateUserDeletion({
      actingAdminId: admin.id,
      targetUserId: target.id,
      targetRole: target.role,
      targetIsActive: target.isActive,
      activeAdminCount,
    });
    if (!check.ok) {
      throw new AuthError(check.status, check.error);
    }

    const storageKeysToDelete = new Set<string>();

    await prisma.$transaction(async (tx) => {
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
      if (target.role !== "STUDENT") {
        await tx.vocabDeck.updateMany({
          where: { authorId: userId },
          data: { authorId: admin.id },
        });
      }

      // Detach avatar FK before scanning orphaned FileAssets & deleting user
      if (target.avatarFileId) {
        await tx.user.update({
          where: { id: userId },
          data: { avatarFileId: null },
        });
      }

      // Delete orphaned FileAssets uploaded by this user (e.g. student recordings, attachments, avatar)
      const siteSettings = await tx.siteSetting.findUnique({
        where: { id: "default" },
        select: { logoFileId: true, faviconFileId: true },
      });
      const protectedFileIds = [siteSettings?.logoFileId, siteSettings?.faviconFileId].filter(
        (id): id is string => Boolean(id),
      );

      const orphanedFiles = await tx.fileAsset.findMany({
        where: {
          OR: [
            { uploaderId: userId },
            ...(target.avatarFileId ? [{ id: target.avatarFileId }] : []),
          ],
          ...(protectedFileIds.length > 0 ? { id: { notIn: protectedFileIds } } : {}),
          worksheetExercises: { none: {} },
          questionGroupMedia: { none: {} },
          questionGroupAudio: { none: {} },
          ieltsSectionAudio: { none: {} },
          submissionAttachments: { none: {} },
          submissionCorrections: { none: {} },
          submissionAnswerFiles: { none: {} },
          ieltsResponseFiles: { none: {} },
          ieltsAttemptCorrections: { none: {} },
          learningMaterial: { is: null },
          avatarOwner: { is: null },
          annotationReplyAudios: { none: {} },
        },
        select: { id: true, storageKey: true },
      });

      if (orphanedFiles.length > 0) {
        for (const f of orphanedFiles) {
          storageKeysToDelete.add(f.storageKey);
        }
        await tx.fileAsset.deleteMany({
          where: { id: { in: orphanedFiles.map((f) => f.id) } },
        });
      }

      // Preserve any remaining referenced FileAssets by transferring ownership to acting admin
      await tx.fileAsset.updateMany({
        where: { uploaderId: userId },
        data: { uploaderId: admin.id },
      });

      await tx.user.delete({ where: { id: userId } });
    });

    for (const storageKey of storageKeysToDelete) {
      await fileStorage.delete(storageKey).catch(() => undefined);
    }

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
