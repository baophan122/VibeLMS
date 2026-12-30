import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { requireRoleApi, handleApiError, AuthError } from "@/lib/auth/guards";
import { recordAuditLog } from "@/lib/admin/audit";

const AdminClassroomPatchSchema = z.object({
  joinEnabled: z.boolean().optional(),
  isArchived: z.boolean().optional(),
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
      select: { id: true, title: true },
    });
    if (!exists) throw new AuthError(404, "Classroom not found");

    const classroom = await prisma.classroom.update({
      where: { id: classroomId },
      data: parsed.data,
      select: { id: true, joinEnabled: true, isArchived: true },
    });

    await recordAuditLog({
      actorId: admin.id,
      actorEmail: admin.email,
      action: "CLASSROOM_UPDATED",
      target: exists.title,
      details: JSON.stringify(parsed.data),
    });

    return NextResponse.json({ classroom });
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
