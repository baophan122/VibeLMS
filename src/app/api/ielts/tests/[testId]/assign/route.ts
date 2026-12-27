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
      select: { id: true, title: true, status: true },
    });
    if (!test) throw new AuthError(404, "IELTS test not found");

    const body = await request.json();
    const parsed = AssignIeltsSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Invalid input" }, { status: 400 });
    }
    await requireClassroomAccess(user, parsed.data.classroomId, "manage");

    const assignment = await prisma.ieltsAssignment.create({
      data: {
        classroomId: parsed.data.classroomId,
        testId,
        title: parsed.data.title ?? test.title,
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
          href: `/ielts/${testId}`,
        })),
      });
    }

    return NextResponse.json({ assignment }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
