import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireRoleApi, requireClassroomAccess, readJsonBody, handleApiError, AuthError } from "@/lib/auth/guards";
import { canTeacherUseIeltsTest, normalizeAudienceScope } from "@/lib/auth/audience";
import { parseAssignmentBoundaryDate } from "@/lib/storage/cleanup";
import { invalidateFileReadGrantCache } from "@/lib/storage/file-access";
import { AssignIeltsSchema } from "@/lib/schemas";
import { normalizeSelectedGroupIds } from "@/lib/ielts/attempt-scope";

export async function POST(
  request: Request,
  context: { params: Promise<{ testId: string }> },
) {
  try {
    const user = await requireRoleApi(["TEACHER", "ADMIN"]);
    const { testId } = await context.params;
    const test = await prisma.ieltsTest.findUnique({
      where: { id: testId },
      select: {
        id: true,
        title: true,
        status: true,
        authorId: true,
        isTemplate: true,
        audienceScope: true,
        audienceClassroomId: true,
        audienceClassroom: { select: { teacherId: true, isArchived: true } },
        sections: {
          orderBy: { orderIndex: "asc" },
          select: {
            skill: true,
            durationSec: true,
            groups: {
              orderBy: { orderIndex: "asc" },
              select: { id: true },
            },
          },
        },
        _count: { select: { sections: true } },
      },
    });
    if (!test) throw new AuthError(404, "IELTS test not found");
    if (test.status !== "PUBLISHED") {
      throw new AuthError(400, "Only published IELTS tests can be assigned.");
    }
    if (test._count.sections === 0) {
      throw new AuthError(400, "Add at least one section to this IELTS test before assigning it.");
    }
    if (!canTeacherUseIeltsTest(user, test)) {
      throw new AuthError(403, "Forbidden: you do not have access to assign this mock test.");
    }

    const body = await readJsonBody(request);
    const parsed = AssignIeltsSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Invalid input" }, { status: 400 });
    }
    const testAudience = normalizeAudienceScope(test.audienceScope);
    if (testAudience === "PRIVATE") {
      throw new AuthError(
        400,
        "This IELTS test is set to Only Me (Private). Change its audience setting before assigning it to a classroom.",
      );
    }
    const classroomAccess = await requireClassroomAccess(user, parsed.data.classroomId, "manage");
    if (classroomAccess.isArchived) {
      throw new AuthError(400, "Cannot assign an IELTS mock test to an archived classroom.");
    }
    const targetClassroom = await prisma.classroom.findUnique({
      where: { id: parsed.data.classroomId },
      select: { isIeltsClass: true },
    });
    if (!targetClassroom?.isIeltsClass) {
      throw new AuthError(
        400,
        "Enable IELTS class mode in classroom settings before assigning an IELTS mock test.",
      );
    }

    const openAtDate = parseAssignmentBoundaryDate(parsed.data.openAt, "start");
    const dueAtDate = parseAssignmentBoundaryDate(parsed.data.dueAt, "end");
    if (openAtDate && dueAtDate && openAtDate.getTime() > dueAtDate.getTime()) {
      throw new AuthError(400, "Due date must be on or after the open date.");
    }

    const scopeRes = normalizeSelectedGroupIds(test.sections, parsed.data.assignedGroupIds);
    if (!scopeRes.ok) {
      return NextResponse.json({ error: scopeRes.error }, { status: 400 });
    }
    const assignedGroupIdsJson = scopeRes.selectedGroupIds
      ? JSON.stringify(scopeRes.selectedGroupIds)
      : null;

    const existingAssignment = await prisma.ieltsAssignment.findFirst({
      where: { classroomId: parsed.data.classroomId, testId },
      select: { id: true },
    });
    if (existingAssignment) {
      throw new AuthError(409, "This IELTS mock test is already assigned to this classroom.");
    }

    const assignment = await prisma.ieltsAssignment.create({
      data: {
        classroomId: parsed.data.classroomId,
        testId,
        title: parsed.data.title ?? test.title,
        openAt: openAtDate,
        dueAt: dueAtDate,
        allowExam: parsed.data.allowExam,
        allowPractice: parsed.data.allowPractice,
        showAnswerKey: parsed.data.showAnswerKey,
        lockSections: parsed.data.lockSections,
        maxAttempts: parsed.data.maxAttempts,
        assignedGroupIdsJson,
      },
    });
    invalidateFileReadGrantCache();

    const modeBody =
      assignment.allowExam && assignment.allowPractice
        ? "Ready in Exam or Practice Mode."
        : assignment.allowExam
          ? "Ready in Exam Mode."
          : "Ready in Practice Mode.";

    const members = await prisma.classroomMember.findMany({
      where: { classroomId: parsed.data.classroomId },
      select: { studentId: true },
    });
    if (members.length > 0) {
      await prisma.notification.createMany({
        data: members.map((m) => ({
          userId: m.studentId,
          type: "IELTS_ASSIGNED",
          title: `New IELTS Mock Test: ${assignment.title}`,
          body: assignment.dueAt
            ? `Due ${assignment.dueAt.toLocaleDateString("en-US")}`
            : modeBody,
          href: `/ielts/${testId}?assignmentId=${assignment.id}`,
        })),
      });
    }

    return NextResponse.json({ assignment }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
