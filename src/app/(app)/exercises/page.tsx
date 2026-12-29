import { prisma } from "@/lib/db";
import { requireUserPage } from "@/lib/auth/guards";
import { getServerMessages } from "@/lib/i18n/server";
import { getStudentCategoryContext, studentAssignmentsWhere } from "@/lib/auth/student-category";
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

  const [exercises, classrooms, generalStudents] = await Promise.all([
    prisma.exercise.findMany({
      where: user.role === "ADMIN" ? {} : { authorId: user.id },
      orderBy: { updatedAt: "desc" },
      include: {
        groups: { select: { _count: { select: { questions: true } } } },
        _count: { select: { assignments: true } },
      },
    }),
    prisma.classroom.findMany({
      where: user.role === "ADMIN" ? { isArchived: false } : { teacherId: user.id, isArchived: false },
      orderBy: { title: "asc" },
      select: { id: true, title: true },
    }),
    prisma.user.findMany({
      where: {
        role: "STUDENT",
        isActive: true,
        ...(user.role === "ADMIN" ? {} : { assignedTeacherId: user.id }),
        NOT: {
          memberships: {
            some: { classroom: { isIeltsClass: true, isArchived: false } },
          },
        },
      },
      orderBy: { name: "asc" },
      select: { id: true, name: true, email: true },
    }),
  ]);

  return (
    <ExercisesClient
      classrooms={classrooms}
      generalStudents={generalStudents}
      initialExercises={exercises.map((ex) => ({
        id: ex.id,
        title: ex.title,
        description: ex.description,
        skill: ex.skill,
        kind: ex.kind === "EXAM" ? "EXAM" : "ASSIGNMENT",
        level: ex.level,
        status: ex.status,
        isWorksheet: ex.isWorksheet,
        questionCount: ex.groups.reduce((s, g) => s + g._count.questions, 0),
        assignedCount: ex._count.assignments,
        updatedAt: ex.updatedAt.toISOString(),
      }))}
    />
  );
}
