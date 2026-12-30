import { prisma } from "@/lib/db";
import { requireUserPage } from "@/lib/auth/guards";
import { getServerMessages } from "@/lib/i18n/server";
import {
  getStudentCategoryContext,
  getTeacherStudents,
  studentAssignmentsWhere,
} from "@/lib/auth/student-category";
import { ExercisesClient } from "@/components/exercises/ExercisesClient";
import { StudentExercisesClient } from "@/components/exercises/StudentExercisesClient";

export default async function ExercisesPage() {
  const [user, { t }] = await Promise.all([requireUserPage(), getServerMessages()]);

  if (user.role === "STUDENT") {
    const ctx = await getStudentCategoryContext(user.id);
    const assignments = await prisma.assignment.findMany({
      where: studentAssignmentsWhere(ctx, user.id),
      orderBy: [{ dueAt: "asc" }, { createdAt: "desc" }],
      include: {
        classroom: { select: { title: true } },
        assignedBy: { select: { name: true } },
        exercise: { select: { id: true, skill: true, kind: true } },
        submissions: {
          where: { studentId: user.id },
          orderBy: { attemptNumber: "desc" },
          select: { id: true, status: true, overallScore: true, maxScore: true },
        },
      },
    });

    return (
      <StudentExercisesClient
        items={assignments.map((a) => ({
          assignmentId: a.id,
          exerciseId: a.exercise.id,
          title: a.title,
          classroomTitle: a.classroom?.title ?? a.assignedBy?.name ?? t.roles.oneOnOne,
          skill: a.exercise.skill,
          kind: a.exercise.kind === "EXAM" ? "EXAM" : "ASSIGNMENT",
          dueAt: a.dueAt ? a.dueAt.toISOString() : null,
          maxAttempts: a.maxAttempts,
          attemptsUsed: a.submissions.filter((s) => s.status !== "IN_PROGRESS").length,
          submissionId: a.submissions[0]?.id ?? null,
          status: a.submissions[0]?.status ?? null,
          overallScore:
            a.submissions[0]?.status === "GRADED" ? (a.submissions[0]?.overallScore ?? null) : null,
          maxScore:
            a.submissions[0]?.status === "GRADED" ? (a.submissions[0]?.maxScore ?? null) : null,
        }))}
      />
    );
  }

  const [exercises, classrooms, generalStudents, directAssignments] = await Promise.all([
    prisma.exercise.findMany({
      where: user.role === "ADMIN" ? {} : { authorId: user.id },
      orderBy: { updatedAt: "desc" },
      include: {
        audienceClassroom: { select: { id: true, title: true } },
        audienceStudent: { select: { id: true, name: true } },
        groups: { select: { _count: { select: { questions: true } } } },
        _count: { select: { assignments: true } },
      },
    }),
    prisma.classroom.findMany({
      where: user.role === "ADMIN" ? { isArchived: false } : { teacherId: user.id, isArchived: false },
      orderBy: { title: "asc" },
      select: { id: true, title: true },
    }),
    getTeacherStudents(user),
    prisma.assignment.findMany({
      where: {
        classroomId: null,
        ...(user.role === "ADMIN"
          ? {}
          : {
              OR: [
                { assignedById: user.id },
                { exercise: { authorId: user.id } },
              ],
            }),
      },
      orderBy: { createdAt: "desc" },
      take: 40,
      select: {
        id: true,
        title: true,
        targetScope: true,
        dueAt: true,
        maxAttempts: true,
        createdAt: true,
        exercise: { select: { id: true, title: true, skill: true } },
        targetStudent: { select: { id: true, name: true, email: true } },
        _count: { select: { submissions: true } },
      },
    }),
  ]);

  return (
    <ExercisesClient
      classrooms={classrooms}
      generalStudents={generalStudents}
      initialDirectAssignments={directAssignments.map((a) => ({
        id: a.id,
        title: a.title,
        targetScope: a.targetScope,
        targetStudentName: a.targetStudent?.name ?? null,
        exerciseTitle: a.exercise.title,
        skill: a.exercise.skill,
        dueAt: a.dueAt ? a.dueAt.toISOString() : null,
        maxAttempts: a.maxAttempts,
        submittedCount: a._count.submissions,
      }))}
      initialExercises={exercises.map((ex) => ({
        id: ex.id,
        title: ex.title,
        description: ex.description,
        skill: ex.skill,
        kind: ex.kind === "EXAM" ? "EXAM" : "ASSIGNMENT",
        level: ex.level,
        status: ex.status,
        audienceScope: ex.audienceScope,
        audienceClassroomId: ex.audienceClassroomId,
        audienceClassroomTitle: ex.audienceClassroom?.title ?? null,
        audienceStudentId: ex.audienceStudentId,
        audienceStudentName: ex.audienceStudent?.name ?? null,
        isWorksheet: ex.isWorksheet,
        questionCount: ex.groups.reduce((s, g) => s + g._count.questions, 0),
        assignedCount: ex._count.assignments,
        updatedAt: ex.updatedAt.toISOString(),
      }))}
    />
  );
}
