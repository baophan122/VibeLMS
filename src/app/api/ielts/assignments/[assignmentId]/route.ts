import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { requireRoleApi, handleApiError, AuthError } from "@/lib/auth/guards";

const PatchIeltsAssignmentSchema = z.object({
  title: z.string().trim().min(2).max(160).optional(),
  dueAt: z.string().nullable().optional(),
  maxAttempts: z.number().int().min(1).max(20).optional(),
  lockSections: z.boolean().optional(),
});

async function assertCanManageIeltsAssignment(
  user: { id: string; role: "ADMIN" | "TEACHER" | "STUDENT" },
  assignmentId: string,
) {
  const assignment = await prisma.ieltsAssignment.findUnique({
    where: { id: assignmentId },
    include: {
      classroom: { select: { teacherId: true } },
    },
  });
  if (!assignment) throw new AuthError(404, "IELTS assignment not found");
  if (user.role !== "ADMIN" && assignment.classroom.teacherId !== user.id) {
    throw new AuthError(403, "Forbidden");
  }
  return assignment;
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ assignmentId: string }> },
) {
  try {
    const user = await requireRoleApi(["TEACHER", "ADMIN"]);
    const { assignmentId } = await context.params;
    await assertCanManageIeltsAssignment(user, assignmentId);

    const body = await request.json().catch(() => null);
    const parsed = PatchIeltsAssignmentSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid IELTS assignment update" },
        { status: 400 },
      );
    }

    let dueAtValue: Date | null | undefined;
    if (parsed.data.dueAt !== undefined) {
      if (!parsed.data.dueAt) {
        dueAtValue = null;
      } else {
        const d = new Date(parsed.data.dueAt);
        if (Number.isNaN(d.getTime())) {
          return NextResponse.json({ error: "Invalid due date" }, { status: 400 });
        }
        dueAtValue = d;
      }
    }

    const updated = await prisma.ieltsAssignment.update({
      where: { id: assignmentId },
      data: {
        ...(parsed.data.title !== undefined ? { title: parsed.data.title } : {}),
        ...(dueAtValue !== undefined ? { dueAt: dueAtValue } : {}),
        ...(parsed.data.maxAttempts !== undefined ? { maxAttempts: parsed.data.maxAttempts } : {}),
        ...(parsed.data.lockSections !== undefined ? { lockSections: parsed.data.lockSections } : {}),
      },
      select: {
        id: true,
        title: true,
        dueAt: true,
        maxAttempts: true,
        lockSections: true,
      },
    });

    return NextResponse.json({
      assignment: {
        ...updated,
        dueAt: updated.dueAt ? updated.dueAt.toISOString() : null,
      },
    });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ assignmentId: string }> },
) {
  try {
    const user = await requireRoleApi(["TEACHER", "ADMIN"]);
    const { assignmentId } = await context.params;
    await assertCanManageIeltsAssignment(user, assignmentId);
    await prisma.ieltsAssignment.delete({ where: { id: assignmentId } });
    return NextResponse.json({ ok: true });
  } catch (error) {
    return handleApiError(error);
  }
}
