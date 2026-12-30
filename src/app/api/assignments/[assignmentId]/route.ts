import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { requireRoleApi, handleApiError, AuthError } from "@/lib/auth/guards";
import { getAssignmentOwnerId } from "@/lib/auth/student-category";

const PatchAssignmentSchema = z.object({
  title: z.string().trim().min(2).max(160).optional(),
  dueAt: z.string().nullable().optional(),
  maxAttempts: z.number().int().min(1).max(20).optional(),
  allowLate: z.boolean().optional(),
  showAnswerKey: z.boolean().optional(),
});

async function assertCanManageAssignment(
  user: { id: string; role: "ADMIN" | "TEACHER" | "STUDENT" },
  assignmentId: string,
) {
  const assignment = await prisma.assignment.findUnique({
    where: { id: assignmentId },
    include: {
      classroom: { select: { teacherId: true } },
      exercise: { select: { authorId: true } },
    },
  });
  if (!assignment) throw new AuthError(404, "Assignment not found");
  const ownerId = getAssignmentOwnerId(assignment);
  if (user.role !== "ADMIN" && ownerId !== user.id) {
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
    await assertCanManageAssignment(user, assignmentId);

    const body = await request.json().catch(() => null);
    const parsed = PatchAssignmentSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid assignment update" },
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

    const updated = await prisma.assignment.update({
      where: { id: assignmentId },
      data: {
        ...(parsed.data.title !== undefined ? { title: parsed.data.title } : {}),
        ...(dueAtValue !== undefined ? { dueAt: dueAtValue } : {}),
        ...(parsed.data.maxAttempts !== undefined ? { maxAttempts: parsed.data.maxAttempts } : {}),
        ...(parsed.data.allowLate !== undefined ? { allowLate: parsed.data.allowLate } : {}),
        ...(parsed.data.showAnswerKey !== undefined ? { showAnswerKey: parsed.data.showAnswerKey } : {}),
      },
      select: {
        id: true,
        title: true,
        dueAt: true,
        maxAttempts: true,
        allowLate: true,
        showAnswerKey: true,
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
    await assertCanManageAssignment(user, assignmentId);
    await prisma.assignment.delete({ where: { id: assignmentId } });
    return NextResponse.json({ ok: true });
  } catch (error) {
    return handleApiError(error);
  }
}
