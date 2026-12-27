import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireRoleApi, requireClassroomAccess, handleApiError, AuthError } from "@/lib/auth/guards";
import { AssignExerciseSchema } from "@/lib/schemas";

export async function POST(
  request: Request,
  context: { params: Promise<{ exerciseId: string }> },
) {
  try {
    const user = await requireRoleApi(["TEACHER", "ADMIN"]);
    const { exerciseId } = await context.params;
    const exercise = await prisma.exercise.findUnique({
      where: { id: exerciseId },
      select: { id: true, title: true, authorId: true },
    });
    if (!exercise) throw new AuthError(404, "Exercise not found");
    if (user.role !== "ADMIN" && exercise.authorId !== user.id) {
      throw new AuthError(403, "Forbidden");
    }

    const body = await request.json();
    const parsed = AssignExerciseSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Invalid assignment" }, { status: 400 });
    }

    await requireClassroomAccess(user, parsed.data.classroomId, "manage");

    const assignment = await prisma.assignment.create({
      data: {
        classroomId: parsed.data.classroomId,
        exerciseId,
        title: parsed.data.title ?? exercise.title,
        instructions: parsed.data.instructions,
        dueAt: parsed.data.dueAt ? new Date(parsed.data.dueAt) : null,
        timeLimitMin: parsed.data.timeLimitMin ?? null,
        maxAttempts: parsed.data.maxAttempts,
        allowLate: parsed.data.allowLate,
        showAnswerKey: parsed.data.showAnswerKey,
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
          type: "ASSIGNMENT_NEW",
          title: `New Exercise: ${assignment.title}`,
          body: assignment.dueAt
            ? `Due ${assignment.dueAt.toLocaleDateString("en-US")}`
            : "Open for submission now.",
          href: `/classrooms/${parsed.data.classroomId}`,
        })),
      });
    }

    return NextResponse.json({ assignment }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
