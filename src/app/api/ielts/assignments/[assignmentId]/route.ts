import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { requireRoleApi, readJsonBody, handleApiError, AuthError } from "@/lib/auth/guards";
import { parseAssignmentBoundaryDate } from "@/lib/storage/cleanup";
import { invalidateFileReadGrantCache } from "@/lib/storage/file-access";
import {
  normalizeSelectedGroupIds,
  parseAssignedGroupIdsForTest,
} from "@/lib/ielts/attempt-scope";

const PatchIeltsAssignmentSchema = z.object({
  title: z.string().trim().min(2).max(160).optional(),
  openAt: z.string().nullable().optional(),
  dueAt: z.string().nullable().optional(),
  allowExam: z.boolean().optional(),
  allowPractice: z.boolean().optional(),
  showAnswerKey: z.boolean().optional(),
  maxAttempts: z.number().int().min(1).max(20).optional(),
  lockSections: z.boolean().optional(),
  assignedGroupIds: z.array(z.string().min(1).max(128)).max(100).nullable().optional(),
});

async function assertCanManageIeltsAssignment(
  user: { id: string; role: "ADMIN" | "TEACHER" | "STUDENT" },
  assignmentId: string,
) {
  const assignment = await prisma.ieltsAssignment.findUnique({
    where: { id: assignmentId },
    include: {
      classroom: { select: { teacherId: true, isArchived: true } },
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
    const current = await assertCanManageIeltsAssignment(user, assignmentId);
    if (current.classroom.isArchived) {
      throw new AuthError(400, "Cannot modify an assignment in an archived classroom.");
    }

    const body = await readJsonBody(request);
    const parsed = PatchIeltsAssignmentSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid IELTS assignment update" },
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

    const effectiveAllowExam = parsed.data.allowExam ?? current.allowExam;
    const effectiveAllowPractice = parsed.data.allowPractice ?? current.allowPractice;
    if (!effectiveAllowExam && !effectiveAllowPractice) {
      return NextResponse.json(
        { error: "Enable at least one mode (Exam or Practice)." },
        { status: 400 },
      );
    }

    let assignedGroupIdsJsonValue: string | null | undefined;
    if (parsed.data.assignedGroupIds !== undefined) {
      const testSections = await prisma.ieltsSection.findMany({
        where: { testId: current.testId },
        orderBy: { orderIndex: "asc" },
        select: {
          skill: true,
          durationSec: true,
          groups: {
            orderBy: { orderIndex: "asc" },
            select: { id: true },
          },
        },
      });
      const scopeRes = normalizeSelectedGroupIds(testSections, parsed.data.assignedGroupIds);
      if (!scopeRes.ok) {
        return NextResponse.json({ error: scopeRes.error }, { status: 400 });
      }
      const nextAssignedJson = scopeRes.selectedGroupIds
        ? JSON.stringify(scopeRes.selectedGroupIds)
        : null;
      const currentAssigned = parseAssignedGroupIdsForTest(
        testSections,
        current.assignedGroupIdsJson,
      );
      const currentNormalizedJson = currentAssigned ? JSON.stringify(currentAssigned) : null;
      if (nextAssignedJson !== currentNormalizedJson) {
        const existingAttemptCount = await prisma.ieltsAttempt.count({
          where: { assignmentId },
        });
        if (existingAttemptCount > 0) {
          return NextResponse.json(
            {
              error:
                "Cannot change the assigned test scope after students have already started or submitted attempts.",
            },
            { status: 409 },
          );
        }
      }
      assignedGroupIdsJsonValue = nextAssignedJson;
    }

    const updated = await prisma.ieltsAssignment.update({
      where: { id: assignmentId },
      data: {
        ...(parsed.data.title !== undefined ? { title: parsed.data.title } : {}),
        ...(openAtValue !== undefined ? { openAt: openAtValue } : {}),
        ...(dueAtValue !== undefined ? { dueAt: dueAtValue } : {}),
        ...(parsed.data.allowExam !== undefined ? { allowExam: parsed.data.allowExam } : {}),
        ...(parsed.data.allowPractice !== undefined ? { allowPractice: parsed.data.allowPractice } : {}),
        ...(parsed.data.showAnswerKey !== undefined ? { showAnswerKey: parsed.data.showAnswerKey } : {}),
        ...(parsed.data.maxAttempts !== undefined ? { maxAttempts: parsed.data.maxAttempts } : {}),
        ...(parsed.data.lockSections !== undefined ? { lockSections: parsed.data.lockSections } : {}),
        ...(assignedGroupIdsJsonValue !== undefined
          ? { assignedGroupIdsJson: assignedGroupIdsJsonValue }
          : {}),
      },
      select: {
        id: true,
        title: true,
        openAt: true,
        dueAt: true,
        allowExam: true,
        allowPractice: true,
        showAnswerKey: true,
        maxAttempts: true,
        lockSections: true,
        assignedGroupIdsJson: true,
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
    await assertCanManageIeltsAssignment(user, assignmentId);
    await prisma.ieltsAssignment.delete({ where: { id: assignmentId } });
    invalidateFileReadGrantCache();
    return NextResponse.json({ ok: true });
  } catch (error) {
    return handleApiError(error);
  }
}
