import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { requireRoleApi, readJsonBody, handleApiError, AuthError } from "@/lib/auth/guards";
import { getAssignmentOwnerId } from "@/lib/auth/student-category";
import { cleanupOrphanedFileAssets, parseAssignmentBoundaryDate } from "@/lib/storage/cleanup";
import { invalidateFileReadGrantCache } from "@/lib/storage/file-access";

const PatchAssignmentSchema = z.object({
  title: z.string().trim().min(2).max(160).optional(),
  instructions: z.string().max(2000).optional(),
  openAt: z.string().nullable().optional(),
  dueAt: z.string().nullable().optional(),
  timeLimitMin: z.number().int().positive().max(300).nullable().optional(),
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
    const current = await assertCanManageAssignment(user, assignmentId);

    const body = await readJsonBody(request);
    const parsed = PatchAssignmentSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid assignment update" },
        { status: 400 },
      );
    }

    let openAtValue: Date | null | undefined;
    if (parsed.data.openAt !== undefined) {
      if (!parsed.data.openAt) {
        openAtValue = null;
      } else {
        const d = parseAssignmentBoundaryDate(parsed.data.openAt, "start");
        if (!d) return NextResponse.json({ error: "Invalid open date" }, { status: 400 });
        openAtValue = d;
      }
    }

    let dueAtValue: Date | null | undefined;
    if (parsed.data.dueAt !== undefined) {
      if (!parsed.data.dueAt) {
        dueAtValue = null;
      } else {
        const d = parseAssignmentBoundaryDate(parsed.data.dueAt, "end");
        if (!d) return NextResponse.json({ error: "Invalid due date" }, { status: 400 });
        dueAtValue = d;
      }
    }

    const effectiveOpen = openAtValue !== undefined ? openAtValue : current.openAt;
    const effectiveDue = dueAtValue !== undefined ? dueAtValue : current.dueAt;
    if (effectiveOpen && effectiveDue && effectiveOpen.getTime() > effectiveDue.getTime()) {
      return NextResponse.json(
        { error: "Due date must be on or after the open date." },
        { status: 400 },
      );
    }

    const updated = await prisma.assignment.update({
      where: { id: assignmentId },
      data: {
        ...(parsed.data.title !== undefined ? { title: parsed.data.title } : {}),
        ...(parsed.data.instructions !== undefined ? { instructions: parsed.data.instructions } : {}),
        ...(openAtValue !== undefined ? { openAt: openAtValue } : {}),
        ...(dueAtValue !== undefined ? { dueAt: dueAtValue } : {}),
        ...(parsed.data.timeLimitMin !== undefined ? { timeLimitMin: parsed.data.timeLimitMin } : {}),
        ...(parsed.data.maxAttempts !== undefined ? { maxAttempts: parsed.data.maxAttempts } : {}),
        ...(parsed.data.allowLate !== undefined ? { allowLate: parsed.data.allowLate } : {}),
        ...(parsed.data.showAnswerKey !== undefined ? { showAnswerKey: parsed.data.showAnswerKey } : {}),
      },
      select: {
        id: true,
        title: true,
        instructions: true,
        openAt: true,
        dueAt: true,
        timeLimitMin: true,
        maxAttempts: true,
        allowLate: true,
        showAnswerKey: true,
      },
    });

    invalidateFileReadGrantCache();

    return NextResponse.json({
      assignment: {
        ...updated,
        openAt: updated.openAt ? updated.openAt.toISOString() : null,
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
    const submissions = await prisma.exerciseSubmission.findMany({
      where: { assignmentId },
      select: {
        attachedFileId: true,
        correctedFileId: true,
        answers: { select: { fileAssetId: true } },
        annotations: { select: { replyAudioFileId: true } },
      },
    });
    const orphanCandidates = Array.from(
      new Set(
        submissions
          .flatMap((s) => [
            s.attachedFileId,
            s.correctedFileId,
            ...s.answers.map((a) => a.fileAssetId),
            ...s.annotations.map((ann) => ann.replyAudioFileId),
          ])
          .filter((id): id is string => Boolean(id)),
      ),
    );
    await prisma.assignment.delete({ where: { id: assignmentId } });
    invalidateFileReadGrantCache();
    if (orphanCandidates.length > 0) {
      await cleanupOrphanedFileAssets(orphanCandidates);
    }
    return NextResponse.json({ ok: true });
  } catch (error) {
    return handleApiError(error);
  }
}
