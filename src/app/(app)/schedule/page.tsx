import type { Metadata } from "next";
import { prisma } from "@/lib/db";
import { requireUserPage } from "@/lib/auth/guards";
import {
  getStudentCategoryContext,
  getTeacherStudents,
  studentAssignmentsWhere,
  teacherOwnedAssignmentWhere,
} from "@/lib/auth/student-category";
import { canStudentAccessExerciseByAudience } from "@/lib/auth/audience";
import { getServerMessages } from "@/lib/i18n/server";
import { resolveNavLabel } from "@/lib/i18n/messages";
import { getSiteSettings } from "@/lib/settings/site-settings";
import { localizeExerciseSkill } from "@/lib/i18n/helpers";
import { UnifiedScheduleClient, type ScheduleDeadlineItem } from "@/components/schedule/UnifiedScheduleClient";
import {
  SESSION_RESOURCES_INCLUDE,
  serializeSessionResources,
} from "@/lib/classrooms/lesson-bundle";
import type { AttendanceStatus } from "@/lib/classrooms/attendance";

export async function generateMetadata(): Promise<Metadata> {
  const [settings, { locale }] = await Promise.all([getSiteSettings(), getServerMessages()]);
  return { title: resolveNavLabel(settings.navScheduleLabel, "schedule", locale) };
}

export default async function SchedulePage() {
  const [user, { t }] = await Promise.all([requireUserPage(), getServerMessages()]);
  const now = new Date();
  const initialNowIso = now.toISOString();
  const sessionLookback = new Date(now.getTime() - 180 * 86_400_000);

  if (user.role === "STUDENT") {
    const ctx = await getStudentCategoryContext(user.id);
    const visibleExerciseWhere = {
      status: "PUBLISHED",
      OR: [
        { audienceScope: "ALL" },
        { audienceScope: "DIRECT_STUDENT", audienceStudentId: user.id },
        ...(ctx.classroomIds.length > 0
          ? [{ audienceScope: "CLASSROOM", audienceClassroomId: { in: ctx.classroomIds } }]
          : []),
        ...(ctx.isIeltsStudent
          ? [{ audienceScope: "IELTS_STUDENTS" }]
          : [{ audienceScope: { in: ["COMMUNICATION_STUDENTS", "GENERAL_STUDENTS"] } }]),
      ],
    };
    const [sessions, rawExerciseAssignments, ieltsAssignments] = await Promise.all([
      prisma.classroomSession.findMany({
        where: {
          startsAt: { gte: sessionLookback },
          OR: [
            { studentId: user.id },
            ...(ctx.classroomIds.length > 0
              ? [{ classroomId: { in: ctx.classroomIds } }]
              : []),
          ],
        },
        orderBy: { startsAt: "asc" },
        take: 300,
        include: {
          creator: { select: { name: true } },
          classroom: { select: { id: true, title: true } },
          student: { select: { id: true, name: true } },
          attendances: {
            where: { studentId: user.id },
            select: { status: true },
            take: 1,
          },
          ...SESSION_RESOURCES_INCLUDE,
        },
      }),
      prisma.assignment.findMany({
        where: {
          AND: [
            studentAssignmentsWhere(ctx, user.id),
            { dueAt: { not: null } },
            { exercise: visibleExerciseWhere },
          ],
        },
        orderBy: { dueAt: "asc" },
        take: 80,
        select: {
          id: true,
          title: true,
          dueAt: true,
          exerciseId: true,
          classroom: { select: { title: true } },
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
      }),
      ctx.isIeltsStudent && ctx.classroomIds.length > 0
        ? prisma.ieltsAssignment.findMany({
            where: {
              classroomId: { in: ctx.classroomIds },
              classroom: { isArchived: false },
              dueAt: { not: null },
            },
            orderBy: { dueAt: "asc" },
            take: 80,
            select: {
              id: true,
              title: true,
              dueAt: true,
              testId: true,
              classroom: { select: { title: true } },
            },
          })
        : Promise.resolve([]),
    ]);

    const exerciseAssignments = rawExerciseAssignments.filter((a) =>
      canStudentAccessExerciseByAudience(user, a.exercise, ctx),
    );
    const studentResourceViewer = { role: "STUDENT" as const, isIeltsStudent: ctx.isIeltsStudent };

    const deadlines: ScheduleDeadlineItem[] = [
      ...exerciseAssignments
        .filter((a) => a.dueAt)
        .map((a) => {
          const mySub = a.submissions[0];
          const viewSub =
            mySub && ["SUBMITTED", "IN_REVIEW", "GRADED"].includes(mySub.status);
          return {
            id: `ex-${a.id}`,
            kind: "EXERCISE" as const,
            title: a.title,
            dueAt: a.dueAt!.toISOString(),
            href: viewSub
              ? `/submissions/${mySub.id}`
              : `/exercises/${a.exerciseId}/submit?assignmentId=${a.id}`,
            contextLabel: a.classroom?.title ?? localizeExerciseSkill(a.exercise.skill, t),
          };
        }),
      ...ieltsAssignments
        .filter((ia) => ia.dueAt)
        .map((ia) => ({
          id: `ia-${ia.id}`,
          kind: "IELTS" as const,
          title: ia.title,
          dueAt: ia.dueAt!.toISOString(),
          href: `/ielts/${ia.testId}?assignmentId=${ia.id}`,
          contextLabel: ia.classroom.title,
        })),
    ].sort((a, b) => Date.parse(a.dueAt) - Date.parse(b.dueAt));

    return (
      <UnifiedScheduleClient
        role="STUDENT"
        initialNowIso={initialNowIso}
        classrooms={[]}
        students={[]}
        deadlines={deadlines}
        initialSessions={sessions.map((s) => ({
          id: s.id,
          title: s.title,
          description: s.description,
          lessonSummary: s.lessonSummary,
          startsAt: s.startsAt.toISOString(),
          endsAt: s.endsAt.toISOString(),
          meetingUrl: s.meetingUrl,
          location: s.location,
          creatorName: s.creator.name,
          classroomId: s.classroomId,
          classroomTitle: s.classroom?.title ?? null,
          studentId: s.studentId,
          studentName: s.student?.name ?? null,
          attendanceCount: s.attendances.length,
          myAttendanceStatus: (s.attendances[0]?.status as AttendanceStatus | undefined) ?? null,
          resources: serializeSessionResources(s.resources, studentResourceViewer),
        }))}
      />
    );
  }

  const classrooms = await prisma.classroom.findMany({
    where: user.role === "ADMIN" ? { isArchived: false } : { teacherId: user.id, isArchived: false },
    orderBy: { title: "asc" },
    select: { id: true, title: true },
  });
  const taughtClassroomIds = user.role === "TEACHER" ? classrooms.map((c) => c.id) : undefined;

  const [sessions, students, exerciseAssignments, ieltsAssignments] = await Promise.all([
    prisma.classroomSession.findMany({
      where: {
        startsAt: { gte: sessionLookback },
        ...(user.role === "ADMIN"
          ? { OR: [{ classroomId: null }, { classroom: { isArchived: false } }] }
          : {
              OR: [
                ...(taughtClassroomIds && taughtClassroomIds.length > 0
                  ? [{ classroomId: { in: taughtClassroomIds } }]
                  : []),
                { creatorId: user.id, studentId: { not: null } },
              ],
            }),
      },
      orderBy: { startsAt: "asc" },
      take: 300,
      include: {
        creator: { select: { name: true } },
        classroom: { select: { id: true, title: true } },
        student: { select: { id: true, name: true } },
        _count: { select: { attendances: true } },
        ...SESSION_RESOURCES_INCLUDE,
      },
    }),
    getTeacherStudents(user, taughtClassroomIds),
    prisma.assignment.findMany({
      where: {
        dueAt: { not: null },
        ...(user.role === "ADMIN" ? {} : teacherOwnedAssignmentWhere(user.id)),
      },
      orderBy: { dueAt: "asc" },
      take: 80,
      select: {
        id: true,
        title: true,
        dueAt: true,
        classroomId: true,
        classroom: { select: { title: true } },
        targetStudent: { select: { name: true } },
      },
    }),
    prisma.ieltsAssignment.findMany({
      where: {
        dueAt: { not: null },
        classroom: {
          isArchived: false,
          ...(user.role === "ADMIN" ? {} : { teacherId: user.id }),
        },
      },
      orderBy: { dueAt: "asc" },
      take: 80,
      select: {
        id: true,
        title: true,
        dueAt: true,
        classroomId: true,
        classroom: { select: { title: true } },
      },
    }),
  ]);

  const deadlines: ScheduleDeadlineItem[] = [
    ...exerciseAssignments
      .filter((a) => a.dueAt)
      .map((a) => ({
        id: `ex-${a.id}`,
        kind: "EXERCISE" as const,
        title: a.title,
        dueAt: a.dueAt!.toISOString(),
        href: a.classroomId ? `/classrooms/${a.classroomId}` : "/exercises",
        contextLabel: a.classroom?.title ?? a.targetStudent?.name ?? t.roles.oneOnOne,
      })),
    ...ieltsAssignments
      .filter((ia) => ia.dueAt)
      .map((ia) => ({
        id: `ia-${ia.id}`,
        kind: "IELTS" as const,
        title: ia.title,
        dueAt: ia.dueAt!.toISOString(),
        href: `/classrooms/${ia.classroomId}`,
        contextLabel: ia.classroom.title,
      })),
  ].sort((a, b) => Date.parse(a.dueAt) - Date.parse(b.dueAt));

  return (
    <UnifiedScheduleClient
      role={user.role}
      initialNowIso={initialNowIso}
      classrooms={classrooms}
      students={students}
      deadlines={deadlines}
      initialSessions={sessions.map((s) => ({
        id: s.id,
        title: s.title,
        description: s.description,
        lessonSummary: s.lessonSummary,
        startsAt: s.startsAt.toISOString(),
        endsAt: s.endsAt.toISOString(),
        meetingUrl: s.meetingUrl,
        location: s.location,
        creatorName: s.creator.name,
        classroomId: s.classroomId,
        classroomTitle: s.classroom?.title ?? null,
        studentId: s.studentId,
        studentName: s.student?.name ?? null,
        attendanceCount: s._count.attendances,
        resources: serializeSessionResources(s.resources),
      }))}
    />
  );
}
