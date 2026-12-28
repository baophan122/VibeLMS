import { prisma } from "@/lib/db";
import { requireUserPage } from "@/lib/auth/guards";
import { ExercisesClient } from "@/components/exercises/ExercisesClient";
import { StudentExercisesClient } from "@/components/exercises/StudentExercisesClient";

export default async function ExercisesPage() {
  const user = await requireUserPage();

  if (user.role === "STUDENT") {
    const memberships = await prisma.classroomMember.findMany({
      where: { studentId: user.id },
      select: { classroomId: true },
    });
    const classroomIds = memberships.map((m) => m.classroomId);

    const assignments =
      classroomIds.length > 0
        ? await prisma.assignment.findMany({
            where: { classroomId: { in: classroomIds } },
            orderBy: [{ dueAt: "asc" }, { createdAt: "desc" }],
            include: {
              classroom: { select: { title: true } },
              exercise: { select: { id: true, skill: true, kind: true } },
              submissions: {
                where: { studentId: user.id },
                orderBy: { attemptNumber: "desc" },
                take: 1,
                select: { id: true, status: true, overallScore: true, maxScore: true },
              },
            },
          })
        : [];

    return (
      <StudentExercisesClient
        items={assignments.map((a) => ({
          assignmentId: a.id,
          exerciseId: a.exercise.id,
          title: a.title,
          classroomTitle: a.classroom.title,
          skill: a.exercise.skill,
          kind: a.exercise.kind === "EXAM" ? "EXAM" : "ASSIGNMENT",
          dueAt: a.dueAt ? a.dueAt.toISOString() : null,
          submissionId: a.submissions[0]?.id ?? null,
          status: a.submissions[0]?.status ?? null,
          overallScore: a.submissions[0]?.overallScore ?? null,
          maxScore: a.submissions[0]?.maxScore ?? null,
        }))}
      />
    );
  }

  const [exercises, classrooms] = await Promise.all([
    prisma.exercise.findMany({
      where: user.role === "ADMIN" ? {} : { authorId: user.id },
      orderBy: { updatedAt: "desc" },
      include: {
        groups: { select: { _count: { select: { questions: true } } } },
        _count: { select: { assignments: true } },
      },
    }),
    prisma.classroom.findMany({
      where: user.role === "ADMIN" ? {} : { teacherId: user.id },
      orderBy: { title: "asc" },
      select: { id: true, title: true },
    }),
  ]);

  return (
    <ExercisesClient
      classrooms={classrooms}
      initialExercises={exercises.map((ex) => ({
        id: ex.id,
        title: ex.title,
        description: ex.description,
        skill: ex.skill,
        kind: ex.kind === "EXAM" ? "EXAM" : "ASSIGNMENT",
        level: ex.level,
        isWorksheet: ex.isWorksheet,
        questionCount: ex.groups.reduce((s, g) => s + g._count.questions, 0),
        assignedCount: ex._count.assignments,
        updatedAt: ex.updatedAt.toISOString(),
      }))}
    />
  );
}
