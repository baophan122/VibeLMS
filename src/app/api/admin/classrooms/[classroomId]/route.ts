import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { requireRoleApi, handleApiError, AuthError } from "@/lib/auth/guards";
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
      // Preserve single-active-classroom invariant when unarchiving a classroom:
      // prune memberships for students who have since joined another active classroom.
      if (parsed.data.isArchived === false) {
        const archivedMembers = await tx.classroomMember.findMany({
          where: { classroomId },
          select: { studentId: true },
        });
        if (archivedMembers.length > 0) {
          const conflicting = await tx.classroomMember.findMany({
            where: {
              studentId: { in: archivedMembers.map((m) => m.studentId) },
              classroomId: { not: classroomId },
              classroom: { isArchived: false },
            },
            select: { studentId: true },
          });
          if (conflicting.length > 0) {
            await tx.classroomMember.deleteMany({
              where: {
                classroomId,
                studentId: { in: conflicting.map((c) => c.studentId) },
              },
            });
          }
        }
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
        await tx.user.updateMany({
          where: {
            assignedTeacherId: exists.teacherId,
            memberships: { some: { classroomId } },
          },
          data: { assignedTeacherId: parsed.data.teacherId },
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

    await prisma.classroom.delete({ where: { id: classroomId } });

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
