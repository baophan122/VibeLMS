import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireRoleApi, requireClassroomAccess, handleApiError, AuthError } from "@/lib/auth/guards";
import { AssignIeltsSchema } from "@/lib/schemas";

export async function POST(
  request: Request,
  context: { params: Promise<{ testId: string }> },
) {
  try {
    const user = await requireRoleApi(["TEACHER", "ADMIN"]);
    const { testId } = await context.params;
    const test = await prisma.ieltsTest.findUnique({
      where: { id: testId },
      select: { id: true, title: true, status: true, authorId: true, isTemplate: true },
    });
    if (!test) throw new AuthError(404, "IELTS test not found");
    if (test.status !== "PUBLISHED") {
      throw new AuthError(400, "Only published IELTS tests can be assigned.");
    }
    if (user.role !== "ADMIN" && test.authorId !== user.id && !test.isTemplate) {
      throw new AuthError(403, "Forbidden: you can only assign your own tests or published templates.");
    }

    const body = await request.json();
    const parsed = AssignIeltsSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Invalid input" }, { status: 400 });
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

    const assignment = await prisma.ieltsAssignment.create({
      data: {
        classroomId: parsed.data.classroomId,
        testId,
        title: parsed.data.title ?? test.title,
        openAt: parsed.data.openAt ? new Date(parsed.data.openAt) : null,
        dueAt: parsed.data.dueAt ? new Date(parsed.data.dueAt) : null,
        allowExam: parsed.data.allowExam,
        allowPractice: parsed.data.allowPractice,
        showAnswerKey: parsed.data.showAnswerKey,
        lockSections: parsed.data.lockSections,
        maxAttempts: parsed.data.maxAttempts,
      },
    });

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
            : "Ready in Exam or Practice Mode.",
          href: `/ielts/${testId}?assignmentId=${assignment.id}`,
        })),
      });
    }

    return NextResponse.json({ assignment }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
