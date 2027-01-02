import type { Metadata } from "next";
import { prisma } from "@/lib/db";
import { requireUserPage } from "@/lib/auth/guards";
import { getServerMessages } from "@/lib/i18n/server";
import { resolveNavLabel } from "@/lib/i18n/messages";
import { getSiteSettings } from "@/lib/settings/site-settings";
import {
  getStudentCategoryContext,
  getTeacherStudents,
  studentAssignmentsWhere,
} from "@/lib/auth/student-category";
import { canStudentAccessExerciseByAudience } from "@/lib/auth/audience";
import { isDirectAssignmentActive } from "@/lib/exercises/direct-assignments";
import { ExercisesClient } from "@/components/exercises/ExercisesClient";
import { StudentExercisesClient } from "@/components/exercises/StudentExercisesClient";

export async function generateMetadata(): Promise<Metadata> {
  const [settings, { locale }] = await Promise.all([getSiteSettings(), getServerMessages()]);
  return { title: resolveNavLabel(settings.navExercisesLabel, "exercises", locale) };
}

export default async function ExercisesPage() {
  const [user, { t }] = await Promise.all([requireUserPage(), getServerMessages()]);

  if (user.role === "STUDENT") {
    const ctx = await getStudentCategoryContext(user.id);
    const assignments = await prisma.assignment.findMany({
      where: {
        AND: [
          studentAssignmentsWhere(ctx, user.id),
          { exercise: { status: "PUBLISHED" } },
        ],
      },
      orderBy: [{ dueAt: "asc" }, { createdAt: "desc" }],
      include: {
        classroom: { select: { title: true } },
        assignedBy: { select: { name: true } },
        exercise: {
          select: {
            id: true,
            skill: true,
            kind: true,
            isGraded: true,
            status: true,
            authorId: true,
            audienceScope: true,
            audienceClassroomId: true,
            audienceStudentId: true,
          },
        },
        submissions: {
          where: { studentId: user.id },
          orderBy: { attemptNumber: "desc" },
          select: {
            id: true,
            attemptNumber: true,
            status: true,
            overallScore: true,
            maxScore: true,
          },
        },
      },
    });

    const visibleAssignments = assignments.filter(
      (a) =>
        a.exercise.status === "PUBLISHED" &&
        canStudentAccessExerciseByAudience(user, a.exercise, ctx),
    );

    return (
      <StudentExercisesClient
        items={visibleAssignments.map((a) => ({
          assignmentId: a.id,
          exerciseId: a.exercise.id,
          title: a.title,
          classroomTitle: a.classroom?.title ?? a.assignedBy?.name ?? t.audience.allStudents,
          skill: a.exercise.skill,
          kind: a.exercise.kind === "EXAM" ? "EXAM" : "ASSIGNMENT",
          isGraded: a.exercise.isGraded,
          openAt: a.openAt ? a.openAt.toISOString() : null,
          dueAt: a.dueAt ? a.dueAt.toISOString() : null,
          allowLate: a.allowLate,
          timeLimitMin: a.timeLimitMin ?? null,
          maxAttempts: a.maxAttempts,
          attemptsUsed: a.submissions.filter((s) => s.status !== "IN_PROGRESS").length,
          submissionId: a.submissions[0]?.id ?? null,
          status: a.submissions[0]?.status ?? null,
          overallScore:
            a.submissions[0]?.status === "GRADED" ? (a.submissions[0]?.overallScore ?? null) : null,
          maxScore:
            a.submissions[0]?.status === "GRADED" ? (a.submissions[0]?.maxScore ?? null) : null,
          submissions: a.submissions.map((s) => ({
            id: s.id,
            attemptNumber: s.attemptNumber,
            status: s.status,
            overallScore: s.status === "GRADED" ? (s.overallScore ?? null) : null,
            maxScore: s.status === "GRADED" ? (s.maxScore ?? null) : null,
          })),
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
      select: { id: true, title: true, isIeltsClass: true },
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
      take: 100,
      select: {
        id: true,
        title: true,
        instructions: true,
        targetScope: true,
        targetStudentId: true,
        assignedById: true,
        assignedBy: { select: { role: true } },
        openAt: true,
        dueAt: true,
        timeLimitMin: true,
        maxAttempts: true,
        allowLate: true,
        showAnswerKey: true,
        createdAt: true,
        exercise: { select: { id: true, title: true, skill: true } },
        targetStudent: { select: { id: true, name: true, email: true } },
        submissions: {
          select: { studentId: true, status: true, attemptNumber: true },
        },
      },
    }),
  ]);

  const studentTrackRows =
    generalStudents.length > 0
      ? await prisma.user.findMany({
          where: { id: { in: generalStudents.map((s) => s.id) } },
          select: {
            id: true,
            assignedTeacherId: true,
            ieltsAccessEnabled: true,
            memberships: {
              where: { classroom: { isArchived: false } },
              select: {
                classroom: { select: { isIeltsClass: true, teacherId: true } },
              },
            },
          },
        })
      : [];

  const eligibleTrackStudents = studentTrackRows.map((s) => ({
    id: s.id,
    assignedTeacherId: s.assignedTeacherId,
    classroomTeacherIds: s.memberships.map((m) => m.classroom.teacherId),
    isIeltsStudent:
      Boolean(s.ieltsAccessEnabled) || s.memberships.some((m) => m.classroom.isIeltsClass),
  }));

  const activeDirectAssignments = directAssignments
    .filter((a) =>
      isDirectAssignmentActive(
        {
          targetScope: a.targetScope,
          targetStudentId: a.targetStudentId,
          assignedById: a.assignedById,
          assignedByRole: a.assignedBy?.role ?? null,
          submissions: a.submissions,
        },
        eligibleTrackStudents,
      ),
    )
    .slice(0, 40);

  return (
    <ExercisesClient
      classrooms={classrooms}
      generalStudents={generalStudents}
      initialDirectAssignments={activeDirectAssignments.map((a) => ({
        id: a.id,
        title: a.title,
        instructions: a.instructions,
        targetScope: a.targetScope,
        targetStudentName: a.targetStudent?.name ?? null,
        exerciseId: a.exercise.id,
        exerciseTitle: a.exercise.title,
        skill: a.exercise.skill,
        openAt: a.openAt ? a.openAt.toISOString() : null,
        dueAt: a.dueAt ? a.dueAt.toISOString() : null,
        timeLimitMin: a.timeLimitMin ?? null,
        maxAttempts: a.maxAttempts,
        allowLate: a.allowLate,
        showAnswerKey: a.showAnswerKey,
        submittedCount: a.submissions.filter((s) => s.status !== "IN_PROGRESS").length,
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
        isGraded: ex.isGraded,
        isWorksheet: ex.isWorksheet,
        questionCount: ex.groups.reduce((s, g) => s + g._count.questions, 0),
        assignedCount: ex._count.assignments,
        updatedAt: ex.updatedAt.toISOString(),
      }))}
    />
  );
}
