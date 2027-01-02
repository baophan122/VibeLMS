import { notFound } from "next/navigation";
import { prisma } from "@/lib/db";
import { requireUserPage } from "@/lib/auth/guards";
import { getStudentCategoryContext } from "@/lib/auth/student-category";
import { canStudentAccessExerciseByAudience } from "@/lib/auth/audience";
import { getServerMessages } from "@/lib/i18n/server";
import type { Messages } from "@/lib/i18n/messages";
import { ClassroomCalendarClient } from "@/components/classrooms/ClassroomCalendarClient";
import {
  SESSION_RESOURCES_INCLUDE,
  serializeSessionResources,
} from "@/lib/classrooms/lesson-bundle";

function localizeExerciseSkill(skill: string, t: Messages): string {
  switch (skill) {
    case "LISTENING":
      return t.ielts.skillListening;
    case "READING":
      return t.ielts.skillReading;
    case "WRITING":
      return t.ielts.skillWriting;
    case "SPEAKING":
      return t.ielts.skillSpeaking;
    case "GRAMMAR":
      return t.exercises.skillGrammar;
    case "VOCABULARY":
      return t.exercises.skillVocabulary;
    case "MIXED":
      return t.exercises.skillMixed;
    default:
      return skill.replace(/_/g, " ");
  }
}

export default async function ClassroomCalendarPage({
  params,
}: {
  params: Promise<{ classroomId: string }>;
}) {
  const [user, { t }, { classroomId }] = await Promise.all([
    requireUserPage(),
    getServerMessages(),
    params,
  ]);

  const now = new Date();
  const sessionLookback = new Date(now.getTime() - 180 * 86_400_000);

  const [classroom, studentCtx] = await Promise.all([
    prisma.classroom.findUnique({
      where: { id: classroomId },
      include: {
        members: { where: { studentId: user.id }, select: { id: true } },
        sessions: {
          where: { startsAt: { gte: sessionLookback } },
          orderBy: { startsAt: "asc" },
          take: 300,
          include: {
            creator: { select: { name: true } },
            ...SESSION_RESOURCES_INCLUDE,
          },
        },
        assignments: {
          where: {
            dueAt: { not: null },
            ...(user.role === "STUDENT" ? { exercise: { status: "PUBLISHED" } } : {}),
          },
          orderBy: { dueAt: "asc" },
          take: 80,
          include: {
            exercise: {
              select: {
                skill: true,
                authorId: true,
                audienceScope: true,
                audienceClassroomId: true,
                audienceStudentId: true,
              },
            },
            submissions: {
              where: { studentId: user.id },
              orderBy: { attemptNumber: "desc" },
              take: 1,
              select: { id: true, status: true },
            },
          },
        },
        ieltsAssignments: {
          where: { dueAt: { not: null } },
          orderBy: { dueAt: "asc" },
          take: 80,
          include: { test: { select: { module: true } } },
        },
      },
    }),
    user.role === "STUDENT" ? getStudentCategoryContext(user.id) : Promise.resolve(null),
  ]);
  if (!classroom) notFound();
  const isTeacher = user.role === "ADMIN" || classroom.teacherId === user.id;
  if (!isTeacher && classroom.members.length === 0) notFound();

  const visibleAssignments =
    user.role === "STUDENT"
      ? classroom.assignments.filter((a) =>
          canStudentAccessExerciseByAudience(user, a.exercise, studentCtx),
        )
      : classroom.assignments;
  const resourceViewer = {
    role: user.role,
    isIeltsStudent: studentCtx?.isIeltsStudent ?? classroom.isIeltsClass,
  } as const;

  const deadlines = [
    ...visibleAssignments
      .filter((a) => a.dueAt)
      .map((a) => {
        const mySub = a.submissions[0];
        const viewSubmission =
          !isTeacher &&
          mySub &&
          ["SUBMITTED", "IN_REVIEW", "GRADED"].includes(mySub.status);
        return {
          id: `ex-${a.id}`,
          kind: "EXERCISE" as const,
          title: a.title,
          dueAt: a.dueAt!.toISOString(),
          href: isTeacher
            ? `/classrooms/${classroomId}`
            : viewSubmission
              ? `/submissions/${mySub.id}`
              : `/exercises/${a.exerciseId}/submit?assignmentId=${a.id}`,
          meta: localizeExerciseSkill(a.exercise.skill, t),
        };
      }),
    ...classroom.ieltsAssignments
      .filter((ia) => ia.dueAt)
      .map((ia) => ({
        id: `ia-${ia.id}`,
        kind: "IELTS" as const,
        title: ia.title,
        dueAt: ia.dueAt!.toISOString(),
        href: `/ielts/${ia.testId}?assignmentId=${ia.id}`,
        meta: ia.test.module === "ACADEMIC" ? t.ielts.academicModule : t.ielts.generalModule,
      })),
  ].sort((a, b) => Date.parse(a.dueAt) - Date.parse(b.dueAt));

  return (
    <ClassroomCalendarClient
      classroomId={classroom.id}
      classroomTitle={classroom.title}
      isTeacher={isTeacher}
      initialNowIso={now.toISOString()}
      initialSessions={classroom.sessions.map((s) => ({
        id: s.id,
        title: s.title,
        description: s.description,
        lessonSummary: s.lessonSummary,
        startsAt: s.startsAt.toISOString(),
        endsAt: s.endsAt.toISOString(),
        meetingUrl: s.meetingUrl,
        location: s.location,
        creatorName: s.creator.name,
        resources: serializeSessionResources(s.resources, resourceViewer),
      }))}
      deadlines={deadlines}
    />
  );
}
