import { notFound } from "next/navigation";
import { prisma } from "@/lib/db";
import { requireUserPage } from "@/lib/auth/guards";
import { ClassroomDetailClient } from "@/components/classrooms/ClassroomDetailClient";

export default async function ClassroomDetailPage({
  params,
}: {
  params: Promise<{ classroomId: string }>;
}) {
  const user = await requireUserPage();
  const { classroomId } = await params;

  const classroom = await prisma.classroom.findUnique({
    where: { id: classroomId },
    include: {
      teacher: { select: { id: true, name: true } },
      members: { where: { studentId: user.id }, select: { id: true } },
      _count: { select: { members: true } },
      announcements: {
        orderBy: [{ pinned: "desc" }, { createdAt: "desc" }],
        include: {
          author: { select: { name: true } },
          comments: {
            orderBy: { createdAt: "asc" },
            include: { author: { select: { id: true, name: true, role: true } } },
          },
        },
      },
      assignments: {
        orderBy: { createdAt: "desc" },
        include: {
          exercise: { select: { skill: true } },
          _count: { select: { submissions: true } },
          submissions: {
            where: { studentId: user.id },
            orderBy: { attemptNumber: "desc" },
            select: { id: true, status: true, overallScore: true, maxScore: true },
          },
        },
      },
      ieltsAssignments: {
        orderBy: { createdAt: "desc" },
        include: {
          test: { select: { module: true } },
          _count: { select: { attempts: true } },
        },
      },
      sessions: {
        where: { endsAt: { gte: new Date() } },
        orderBy: { startsAt: "asc" },
        take: 3,
        select: {
          id: true,
          title: true,
          startsAt: true,
          endsAt: true,
          meetingUrl: true,
          location: true,
        },
      },
    },
  });

  if (!classroom) notFound();
  const isTeacher = user.role === "ADMIN" || classroom.teacherId === user.id;
  const isEnrolled = classroom.members.length > 0;
  if (!isTeacher && !isEnrolled) notFound();

  const [availableExercises, availableTests] = isTeacher
    ? await Promise.all([
        prisma.exercise.findMany({
          where: {
            status: "PUBLISHED",
            ...(user.role === "ADMIN" ? {} : { authorId: user.id }),
            OR: [
              { audienceScope: "ALL" },
              { audienceScope: "CLASSROOM", audienceClassroomId: classroomId },
              ...(classroom.isIeltsClass ? [] : [{ audienceScope: "GENERAL_STUDENTS" }]),
            ],
          },
          orderBy: { updatedAt: "desc" },
          select: { id: true, title: true, skill: true },
        }),
        prisma.ieltsTest.findMany({
          where:
            user.role === "ADMIN"
              ? { status: "PUBLISHED" }
              : {
                  status: "PUBLISHED",
                  OR: [{ authorId: user.id }, { isTemplate: true }],
                },
          orderBy: { createdAt: "desc" },
          select: { id: true, title: true, module: true },
        }),
      ])
    : [[], []];

  return (
    <ClassroomDetailClient
      classroom={{
        id: classroom.id,
        title: classroom.title,
        description: classroom.description,
        levelLabel: classroom.levelLabel,
        accentColor: classroom.accentColor,
        joinCode: classroom.joinCode,
        joinEnabled: classroom.joinEnabled,
        isIeltsClass: classroom.isIeltsClass,
        teacherName: classroom.teacher.name,
        memberCount: classroom._count.members,
      }}
      isTeacher={isTeacher}
      currentUserId={user.id}
      announcements={classroom.announcements.map((a) => ({
        id: a.id,
        title: a.title,
        body: a.body,
        pinned: a.pinned,
        createdAt: a.createdAt.toISOString(),
        authorName: a.author.name,
        comments: a.comments.map((c) => ({
          id: c.id,
          body: c.body,
          createdAt: c.createdAt.toISOString(),
          authorId: c.author.id,
          authorName: c.author.name,
          authorRole: c.author.role,
        })),
      }))}
      assignments={classroom.assignments.map((a) => ({
        id: a.id,
        title: a.title,
        instructions: a.instructions,
        openAt: a.openAt ? a.openAt.toISOString() : null,
        dueAt: a.dueAt ? a.dueAt.toISOString() : null,
        timeLimitMin: a.timeLimitMin ?? null,
        allowLate: a.allowLate,
        showAnswerKey: a.showAnswerKey,
        exerciseId: a.exerciseId,
        skill: a.exercise.skill,
        maxAttempts: a.maxAttempts,
        attemptsUsed: a.submissions.filter((s) => s.status !== "IN_PROGRESS").length,
        submittedCount: a._count.submissions,
        mySubmission: a.submissions[0] ?? null,
      }))}
      ieltsAssignments={classroom.ieltsAssignments.map((ia) => ({
        id: ia.id,
        title: ia.title,
        testId: ia.testId,
        module: ia.test.module,
        openAt: ia.openAt ? ia.openAt.toISOString() : null,
        dueAt: ia.dueAt ? ia.dueAt.toISOString() : null,
        allowExam: ia.allowExam,
        allowPractice: ia.allowPractice,
        showAnswerKey: ia.showAnswerKey,
        maxAttempts: ia.maxAttempts,
        lockSections: ia.lockSections,
        attemptCount: ia._count.attempts,
      }))}
      upcomingSessions={classroom.sessions.map((s) => ({
        id: s.id,
        title: s.title,
        startsAt: s.startsAt.toISOString(),
        endsAt: s.endsAt.toISOString(),
        meetingUrl: s.meetingUrl,
        location: s.location,
      }))}
      availableExercises={availableExercises}
      availableTests={availableTests}
    />
  );
}
