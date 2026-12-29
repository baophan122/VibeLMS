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
      select: { id: true, title: true, authorId: true, status: true },
    });
    if (!exercise) throw new AuthError(404, "Exercise not found");
    if (user.role !== "ADMIN" && exercise.authorId !== user.id) {
      throw new AuthError(403, "Forbidden");
    }
    if (exercise.status !== "PUBLISHED") {
      throw new AuthError(
        400,
        "Publish this exercise before assigning it so students can access all questions and attachments.",
      );
    }

    const body = await request.json();
    const parsed = AssignExerciseSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid assignment" },
        { status: 400 },
      );
    }

    const scope = parsed.data.targetScope;
    let classroomId: string | null = null;
    let targetStudentId: string | null = null;
    let notifyStudentIds: string[] = [];
    let notifyHref = "/exercises";

    if (scope === "CLASSROOM") {
      if (!parsed.data.classroomId) {
        throw new AuthError(400, "Select a classroom to assign this exercise.");
      }
      const classroomAccess = await requireClassroomAccess(user, parsed.data.classroomId, "manage");
      if (classroomAccess.isArchived) {
        throw new AuthError(400, "Cannot assign an exercise to an archived classroom.");
      }
      classroomId = parsed.data.classroomId;
      notifyHref = `/classrooms/${classroomId}`;
      const members = await prisma.classroomMember.findMany({
        where: { classroomId },
        select: { studentId: true },
      });
      notifyStudentIds = members.map((m) => m.studentId);
    } else if (scope === "GENERAL_STUDENTS") {
      const students = await prisma.user.findMany({
        where: {
          role: "STUDENT",
          isActive: true,
          assignedTeacherId: user.id,
          NOT: {
            memberships: {
              some: { classroom: { isIeltsClass: true, isArchived: false } },
            },
          },
        },
        select: { id: true },
      });
      notifyStudentIds = students.map((s) => s.id);
    } else if (scope === "DIRECT_STUDENT") {
      if (!parsed.data.targetStudentId) {
        throw new AuthError(400, "Select a student to assign this exercise.");
      }
      const stu = await prisma.user.findUnique({
        where: { id: parsed.data.targetStudentId },
        select: { id: true, role: true, isActive: true, assignedTeacherId: true },
      });
      if (!stu || stu.role !== "STUDENT") {
        throw new AuthError(404, "Student not found");
      }
      if (!stu.isActive) {
        throw new AuthError(400, "Cannot assign an exercise to an inactive student");
      }
      if (user.role !== "ADMIN" && stu.assignedTeacherId !== user.id) {
        throw new AuthError(403, "You can only assign 1-on-1 exercises to your assigned students");
      }
      targetStudentId = stu.id;
      notifyStudentIds = [stu.id];
    }

    const assignment = await prisma.assignment.create({
      data: {
        classroomId,
        assignedById: user.id,
        targetScope: scope,
        targetStudentId,
        exerciseId,
        title: parsed.data.title ?? exercise.title,
        instructions: parsed.data.instructions,
        openAt: parsed.data.openAt ? new Date(parsed.data.openAt) : null,
        dueAt: parsed.data.dueAt ? new Date(parsed.data.dueAt) : null,
        timeLimitMin: parsed.data.timeLimitMin ?? null,
        maxAttempts: parsed.data.maxAttempts,
        allowLate: parsed.data.allowLate,
        showAnswerKey: parsed.data.showAnswerKey,
      },
    });

    if (notifyStudentIds.length > 0) {
      await prisma.notification.createMany({
        data: notifyStudentIds.map((studentId) => ({
          userId: studentId,
          type: "ASSIGNMENT_NEW",
          title: `New Exercise: ${assignment.title}`,
          body: assignment.dueAt
            ? `Due ${assignment.dueAt.toLocaleDateString("en-US")}`
            : "Open for submission now.",
          href: notifyHref,
        })),
      });
    }

    return NextResponse.json({ assignment }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
