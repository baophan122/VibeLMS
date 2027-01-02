import { notFound } from "next/navigation";
import { prisma } from "@/lib/db";
import { requireUserPage } from "@/lib/auth/guards";
import { parseAssignedGroupIdsForTest } from "@/lib/ielts/attempt-scope";
import { ClassroomDetailClient } from "@/components/classrooms/ClassroomDetailClient";

export default async function ClassroomDetailPage({
  params,
}: {
  params: Promise<{ classroomId: string }>;
}) {
  const [user, { classroomId }] = await Promise.all([requireUserPage(), params]);
  const isStaff = user.role !== "STUDENT";

  const [classroom, rawAvailableExercises, rawAvailableTests] = await Promise.all([
    prisma.classroom.findUnique({
      where: { id: classroomId },
      include: {
        teacher: { select: { id: true, name: true } },
        members: { where: { studentId: user.id }, select: { id: true } },
        _count: { select: { members: true } },
        announcements: {
          orderBy: [{ pinned: "desc" }, { createdAt: "desc" }],
          take: 50,
          include: {
            author: { select: { name: true } },
            comments: {
              orderBy: { createdAt: "asc" },
              take: 50,
              include: { author: { select: { id: true, name: true, role: true } } },
            },
          },
        },
        assignments: {
          where: user.role === "STUDENT" ? { exercise: { status: "PUBLISHED" } } : undefined,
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
            test: {
              select: {
                module: true,
                sections: {
                  orderBy: { orderIndex: "asc" },
                  select: {
                    id: true,
                    skill: true,
                    durationSec: true,
                    groups: {
                      orderBy: { orderIndex: "asc" },
                      select: { id: true, title: true },
                    },
                  },
                },
              },
            },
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
    }),
    isStaff
      ? prisma.exercise.findMany({
          where: {
            status: "PUBLISHED",
            ...(user.role === "ADMIN" ? {} : { authorId: user.id }),
            OR: [
              { audienceScope: "ALL" },
              { audienceScope: "CLASSROOM", audienceClassroomId: classroomId },
              {
                audienceScope: {
                  in: ["IELTS_STUDENTS", "COMMUNICATION_STUDENTS", "GENERAL_STUDENTS"],
                },
              },
            ],
          },
          orderBy: { updatedAt: "desc" },
          take: 300,
          select: { id: true, title: true, skill: true, audienceScope: true },
        })
      : Promise.resolve([]),
    isStaff
      ? prisma.ieltsTest.findMany({
          where: {
            status: "PUBLISHED",
            audienceScope: { not: "PRIVATE" },
          },
          orderBy: { createdAt: "desc" },
          take: 200,
          select: {
            id: true,
            title: true,
            module: true,
            sections: {
              orderBy: { orderIndex: "asc" },
              select: {
                id: true,
                skill: true,
                groups: {
                  orderBy: { orderIndex: "asc" },
                  select: { id: true, title: true },
                },
              },
            },
          },
        })
      : Promise.resolve([]),
  ]);

  if (!classroom) notFound();
  const isTeacher = user.role === "ADMIN" || classroom.teacherId === user.id;
  const isEnrolled = classroom.members.length > 0;
  if (!isTeacher && !isEnrolled) notFound();

  const availableExercises = isTeacher
    ? rawAvailableExercises
        .filter((e) => {
          if (e.audienceScope === "IELTS_STUDENTS") return classroom.isIeltsClass;
          if (
            e.audienceScope === "COMMUNICATION_STUDENTS" ||
            e.audienceScope === "GENERAL_STUDENTS"
          ) {
            return !classroom.isIeltsClass;
          }
          return true;
        })
        .slice(0, 200)
        .map(({ id, title, skill }) => ({ id, title, skill }))
    : [];
  const availableTests = isTeacher
    ? rawAvailableTests.map((testItem) => {
        const totalGroups = testItem.sections.reduce((sum, s) => sum + s.groups.length, 0);
        return {
          id: testItem.id,
          title: testItem.title,
          module: testItem.module,
          sections:
            totalGroups > 1
              ? testItem.sections.map((s) => ({
                  id: s.id,
                  skill: s.skill,
                  groups: s.groups.map((g) => ({ id: g.id, title: g.title })),
                }))
              : [],
        };
      })
    : [];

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
          authorId: c.author?.id ?? null,
          authorName: c.author?.name ?? null,
          authorRole: c.author?.role ?? null,
        })),
      }))}
      assignments={classroom.assignments.map((a) => {
        const mySub = a.submissions[0] ?? null;
        return {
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
          mySubmission: mySub
            ? {
                ...mySub,
                overallScore: mySub.status === "GRADED" ? mySub.overallScore : null,
                maxScore: mySub.status === "GRADED" ? mySub.maxScore : null,
              }
            : null,
        };
      })}
      ieltsAssignments={classroom.ieltsAssignments.map((ia) => {
        const totalGroupCount = ia.test.sections.reduce((sum, s) => sum + s.groups.length, 0);
        const assignedGroupIds = parseAssignedGroupIdsForTest(
          ia.test.sections,
          ia.assignedGroupIdsJson,
        );
        return {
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
          assignedGroupIds,
          totalGroupCount,
          sections:
            isTeacher && totalGroupCount > 1
              ? ia.test.sections.map((s) => ({
                  id: s.id,
                  skill: s.skill,
                  groups: s.groups.map((g) => ({ id: g.id, title: g.title })),
                }))
              : [],
          attemptCount: ia._count.attempts,
        };
      })}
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
