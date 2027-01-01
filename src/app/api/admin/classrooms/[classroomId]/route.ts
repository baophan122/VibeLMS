import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { requireRoleApi, handleApiError, AuthError } from "@/lib/auth/guards";
import {
  pruneConflictingMembersAndSyncOnUnarchive,
  syncClassroomTeacherReassignment,
} from "@/lib/classrooms/placement";
import { cleanupOrphanedFileAssets } from "@/lib/storage/cleanup";
import { recordAuditLog } from "@/lib/admin/audit";

const AdminClassroomPatchSchema = z.object({
  joinEnabled: z.boolean().optional(),
  isArchived: z.boolean().optional(),
  teacherId: z.string().min(1).optional(),
});

export async function PATCH(
  request: Request,
  context: { params: Promise<{ classroomId: string }> },
) {
  try {
    const admin = await requireRoleApi(["ADMIN"]);
    const { classroomId } = await context.params;
    const body = await request.json();
    const parsed = AdminClassroomPatchSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid classroom update" },
        { status: 400 },
      );
    }

    const exists = await prisma.classroom.findUnique({
      where: { id: classroomId },
      select: { id: true, title: true, teacherId: true },
    });
    if (!exists) throw new AuthError(404, "Classroom not found");

    if (parsed.data.teacherId && parsed.data.teacherId !== exists.teacherId) {
      const nextTeacher = await prisma.user.findUnique({
        where: { id: parsed.data.teacherId },
        select: { id: true, role: true, isActive: true },
      });
      if (
        !nextTeacher ||
        !nextTeacher.isActive ||
        (nextTeacher.role !== "TEACHER" && nextTeacher.role !== "ADMIN")
      ) {
        throw new AuthError(400, "Selected teacher is invalid or inactive");
      }
    }

    const classroom = await prisma.$transaction(async (tx) => {
      const nextTeacherId = parsed.data.teacherId ?? exists.teacherId;

      // Preserve single-active-classroom & teacher invariants when unarchiving:
      // prune memberships for students who joined another class or teacher, and sync assignedTeacherId.
      if (parsed.data.isArchived === false) {
        await pruneConflictingMembersAndSyncOnUnarchive(tx, {
          classroomId,
          teacherId: nextTeacherId,
          previousTeacherId: exists.teacherId,
        });
      }

      const updated = await tx.classroom.update({
        where: { id: classroomId },
        data: parsed.data,
        select: {
          id: true,
          joinEnabled: true,
          isArchived: true,
          teacherId: true,
          teacher: { select: { name: true } },
        },
      });
      if (parsed.data.teacherId && parsed.data.teacherId !== exists.teacherId) {
        await syncClassroomTeacherReassignment(tx, {
          classroomId,
          newTeacherId: parsed.data.teacherId,
          isArchived: updated.isArchived,
        });
      }
      return updated;
    });

    await recordAuditLog({
      actorId: admin.id,
      actorEmail: admin.email,
      action:
        parsed.data.teacherId && parsed.data.teacherId !== exists.teacherId
          ? "CLASSROOM_TEACHER_CHANGED"
          : "CLASSROOM_UPDATED",
      target: exists.title,
      details: JSON.stringify(parsed.data),
    });

    return NextResponse.json({
      classroom: {
        id: classroom.id,
        joinEnabled: classroom.joinEnabled,
        isArchived: classroom.isArchived,
        teacherId: classroom.teacherId,
        teacherName: classroom.teacher.name,
      },
    });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ classroomId: string }> },
) {
  try {
    const admin = await requireRoleApi(["ADMIN"]);
    const { classroomId } = await context.params;
    const exists = await prisma.classroom.findUnique({
      where: { id: classroomId },
      select: { id: true, title: true },
    });
    if (!exists) throw new AuthError(404, "Classroom not found");

    const [submissions, materials] = await Promise.all([
      prisma.exerciseSubmission.findMany({
        where: { assignment: { classroomId } },
        select: {
          attachedFileId: true,
          correctedFileId: true,
          answers: { select: { fileAssetId: true } },
          annotations: { select: { replyAudioFileId: true } },
        },
      }),
      prisma.learningMaterial.findMany({
        where: { classroomId },
        select: { fileAssetId: true },
      }),
    ]);

    const orphanCandidates: Array<string | null | undefined> = [
      ...materials.map((m) => m.fileAssetId),
      ...submissions.flatMap((s) => [
        s.attachedFileId,
        s.correctedFileId,
        ...s.answers.map((a) => a.fileAssetId),
        ...s.annotations.map((a) => a.replyAudioFileId),
      ]),
    ];

    await prisma.classroom.delete({ where: { id: classroomId } });
    await cleanupOrphanedFileAssets(orphanCandidates);

    await recordAuditLog({
      actorId: admin.id,
      actorEmail: admin.email,
      action: "CLASSROOM_DELETED",
      target: exists.title,
      details: `Deleted classroom ${exists.id}`,
    });

    return NextResponse.json({ ok: true });
  } catch (error) {
    return handleApiError(error);
  }
}
