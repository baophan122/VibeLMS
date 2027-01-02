import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import {
  requireRoleApi,
  readJsonBody,
  readOptionalJsonBody,
  handleApiError,
  AuthError,
} from "@/lib/auth/guards";
import {
  pruneConflictingMembersAndSyncOnUnarchive,
  syncClassroomTeacherReassignment,
} from "@/lib/classrooms/placement";
import { deleteClassroomWithCleanup } from "@/lib/classrooms/delete-classroom";
import { recordAuditLog } from "@/lib/admin/audit";
import { invalidateFileReadGrantCache } from "@/lib/storage/file-access";

const AdminClassroomPatchSchema = z.object({
  joinEnabled: z.boolean().optional(),
  isArchived: z.boolean().optional(),
  teacherId: z.string().min(1).optional(),
});

const AdminDeleteClassroomSchema = z.object({
  resourcePolicy: z.enum(["keep_private", "delete"]).default("keep_private"),
});

export async function PATCH(
  request: Request,
  context: { params: Promise<{ classroomId: string }> },
) {
  try {
    const admin = await requireRoleApi(["ADMIN"]);
    const { classroomId } = await context.params;
    const body = await readJsonBody(request);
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

    invalidateFileReadGrantCache();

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
  request: Request,
  context: { params: Promise<{ classroomId: string }> },
) {
  try {
    const admin = await requireRoleApi(["ADMIN"]);
    const { classroomId } = await context.params;
    const body = await readOptionalJsonBody(request);
    const parsed = AdminDeleteClassroomSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid delete options" },
        { status: 400 },
      );
    }

    const exists = await prisma.classroom.findUnique({
      where: { id: classroomId },
      select: { id: true, title: true },
    });
    if (!exists) throw new AuthError(404, "Classroom not found");

    await deleteClassroomWithCleanup(classroomId, {
      resourcePolicy: parsed.data.resourcePolicy,
    });
    invalidateFileReadGrantCache();

    await recordAuditLog({
      actorId: admin.id,
      actorEmail: admin.email,
      action: "CLASSROOM_DELETED",
      target: exists.title,
      details: `Deleted classroom ${exists.id} (policy: ${parsed.data.resourcePolicy})`,
    });

    return NextResponse.json({ ok: true });
  } catch (error) {
    return handleApiError(error);
  }
}
