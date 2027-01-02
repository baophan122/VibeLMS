import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireRoleApi, requireClassroomAccess, readJsonBody, handleApiError, AuthError } from "@/lib/auth/guards";
import {
  assertTeacherCanTargetStudent,
  getStudentCategoryContext,
} from "@/lib/auth/student-category";
import { normalizeAudienceScope } from "@/lib/auth/audience";
import { parseAssignmentBoundaryDate } from "@/lib/storage/cleanup";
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
      select: {
        id: true,
        title: true,
        authorId: true,
        status: true,
        audienceScope: true,
        audienceClassroomId: true,
        audienceStudentId: true,
      },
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

    const body = await readJsonBody(request);
    const parsed = AssignExerciseSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid assignment" },
        { status: 400 },
      );
    }

    const scope = parsed.data.targetScope;
    const exAudience = normalizeAudienceScope(exercise.audienceScope);
    if (exAudience === "PRIVATE") {
      throw new AuthError(
        400,
        "This exercise is set to Only Me (Private). Change its audience setting before assigning it to students.",
      );
    }

    let classroomId: string | null = null;
    let targetStudentId: string | null = null;
    let notifyStudentIds: string[] = [];
    let notifyHref = "/exercises";
    // When an Admin assigns another teacher's exercise, attribute assignedById to the exercise author
    // so students and author maintain consistent visibility & management, EXCEPT on DIRECT_STUDENT
    // when the exercise author does not teach the target student (keep Admin as owner).
    const effectiveOwnerId =
      user.role === "ADMIN" && exercise.authorId !== user.id ? exercise.authorId : user.id;
    let assignedById = effectiveOwnerId;
    const isSchoolWideAdminAssign = user.role === "ADMIN" && effectiveOwnerId === user.id;

    const teacherScopeFilter = isSchoolWideAdminAssign
      ? {}
      : {
          OR: [
            { assignedTeacherId: effectiveOwnerId },
            {
              memberships: {
                some: { classroom: { teacherId: effectiveOwnerId, isArchived: false } },
              },
            },
          ],
        };

    const ieltsTrackWhere = {
      OR: [
        { ieltsAccessEnabled: true },
        { memberships: { some: { classroom: { isIeltsClass: true, isArchived: false } } } },
      ],
    };

    const communicationTrackWhere = {
      ieltsAccessEnabled: false,
      NOT: {
        memberships: {
          some: { classroom: { isIeltsClass: true, isArchived: false } },
        },
      },
    };

    if (scope === "CLASSROOM") {
      if (!parsed.data.classroomId) {
        throw new AuthError(400, "Select a classroom to assign this exercise.");
      }
      if (
        (exAudience === "CLASSROOM" &&
          exercise.audienceClassroomId &&
          exercise.audienceClassroomId !== parsed.data.classroomId) ||
        exAudience === "DIRECT_STUDENT"
      ) {
        throw new AuthError(
          400,
          "This exercise's audience setting restricts it from this classroom. Update the exercise audience first.",
        );
      }
      const classroomAccess = await requireClassroomAccess(user, parsed.data.classroomId, "manage");
      if (classroomAccess.isArchived) {
        throw new AuthError(400, "Cannot assign an exercise to an archived classroom.");
      }
      const targetClassroom = await prisma.classroom.findUnique({
        where: { id: parsed.data.classroomId },
        select: { isIeltsClass: true },
      });
      if (exAudience === "IELTS_STUDENTS" && !targetClassroom?.isIeltsClass) {
        throw new AuthError(
          400,
          "This exercise is restricted to IELTS students. Update its audience setting before assigning it to a Communication class.",
        );
      }
      if (exAudience === "COMMUNICATION_STUDENTS" && targetClassroom?.isIeltsClass) {
        throw new AuthError(
          400,
          "This exercise is restricted to Communication students. Update its audience setting before assigning it to an IELTS class.",
        );
      }
      classroomId = parsed.data.classroomId;
      notifyHref = `/classrooms/${classroomId}`;
      const members = await prisma.classroomMember.findMany({
        where: { classroomId },
        select: { studentId: true },
      });
      notifyStudentIds = members.map((m) => m.studentId);
    } else if (scope === "ALL") {
      if (exAudience !== "ALL") {
        throw new AuthError(
          400,
          "This exercise's audience setting is narrower than All students. Update the exercise audience first.",
        );
      }
      const students = await prisma.user.findMany({
        where: {
          role: "STUDENT",
          isActive: true,
          ...teacherScopeFilter,
        },
        select: { id: true },
      });
      notifyStudentIds = students.map((s) => s.id);
    } else if (scope === "IELTS_STUDENTS") {
      if (exAudience !== "ALL" && exAudience !== "IELTS_STUDENTS") {
        throw new AuthError(
          400,
          "This exercise's audience setting restricts it from IELTS students. Update the exercise audience first.",
        );
      }
      const students = await prisma.user.findMany({
        where: {
          AND: [
            { role: "STUDENT", isActive: true },
            teacherScopeFilter,
            ieltsTrackWhere,
          ],
        },
        select: { id: true },
      });
      notifyStudentIds = students.map((s) => s.id);
    } else if (scope === "COMMUNICATION_STUDENTS") {
      if (exAudience !== "ALL" && exAudience !== "COMMUNICATION_STUDENTS") {
        throw new AuthError(
          400,
          "This exercise's audience setting restricts it from Communication students. Update the exercise audience first.",
        );
      }
      const students = await prisma.user.findMany({
        where: {
          AND: [
            { role: "STUDENT", isActive: true },
            teacherScopeFilter,
            communicationTrackWhere,
          ],
        },
        select: { id: true },
      });
      notifyStudentIds = students.map((s) => s.id);
    } else if (scope === "DIRECT_STUDENT") {
      if (!parsed.data.targetStudentId) {
        throw new AuthError(400, "Select a student to assign this exercise.");
      }
      if (
        exAudience === "DIRECT_STUDENT" &&
        exercise.audienceStudentId &&
        exercise.audienceStudentId !== parsed.data.targetStudentId
      ) {
        throw new AuthError(
          400,
          "This exercise is restricted to a different student. Update the exercise audience first.",
        );
      }
      const stu = await assertTeacherCanTargetStudent(
        user,
        parsed.data.targetStudentId,
        "You can only assign direct exercises to your students.",
      );
      if (exAudience === "CLASSROOM") {
        const inRequiredClass = exercise.audienceClassroomId
          ? await prisma.classroomMember.findFirst({
              where: {
                studentId: stu.id,
                classroomId: exercise.audienceClassroomId,
                classroom: { isArchived: false },
              },
              select: { id: true },
            })
          : null;
        if (!inRequiredClass) {
          throw new AuthError(
            400,
            "This exercise is restricted to a specific classroom. Update its audience setting before assigning it directly to this student.",
          );
        }
      } else if (exAudience === "IELTS_STUDENTS" || exAudience === "COMMUNICATION_STUDENTS") {
        const stuCtx = await getStudentCategoryContext(stu.id);
        if (exAudience === "IELTS_STUDENTS" && !stuCtx.isIeltsStudent) {
          throw new AuthError(
            400,
            "This exercise is restricted to IELTS students. Update its audience setting before assigning it to a Communication student.",
          );
        }
        if (exAudience === "COMMUNICATION_STUDENTS" && stuCtx.isIeltsStudent) {
          throw new AuthError(
            400,
            "This exercise is restricted to Communication students. Update its audience setting before assigning it to an IELTS student.",
          );
        }
      }
      if (user.role === "ADMIN" && exercise.authorId !== user.id) {
        const authorTeachesStudent = await prisma.user.findFirst({
          where: {
            id: stu.id,
            OR: [
              { assignedTeacherId: exercise.authorId },
              {
                memberships: {
                  some: { classroom: { teacherId: exercise.authorId, isArchived: false } },
                },
              },
            ],
          },
          select: { id: true },
        });
        if (!authorTeachesStudent) {
          assignedById = user.id;
        }
      }
      targetStudentId = stu.id;
      notifyStudentIds = [stu.id];
    }

    const openAtDate = parseAssignmentBoundaryDate(parsed.data.openAt, "start");
    const dueAtDate = parseAssignmentBoundaryDate(parsed.data.dueAt, "end");
    if (openAtDate && dueAtDate && openAtDate.getTime() > dueAtDate.getTime()) {
      throw new AuthError(400, "Due date must be on or after the open date.");
    }

    const assignment = await prisma.assignment.create({
      data: {
        classroomId,
        assignedById,
        targetScope: scope,
        targetStudentId,
        exerciseId,
        title: parsed.data.title ?? exercise.title,
        instructions: parsed.data.instructions,
        openAt: openAtDate,
        dueAt: dueAtDate,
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
