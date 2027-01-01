import Link from "next/link";
import { notFound } from "next/navigation";
import { Lock } from "lucide-react";
import { Card, Heading } from "@/components/ui/amplify";
import { prisma } from "@/lib/db";
import { requireUserPage } from "@/lib/auth/guards";
import {
  canEditUserProfile,
  canManageStudentNotes,
  canModifyStudentNote,
  canViewUserProfile,
} from "@/lib/auth/profile-access";
import { canAccessIeltsPractice } from "@/lib/auth/ielts-access";
import { teacherOwnedAssignmentWhere } from "@/lib/auth/student-category";
import { getServerMessages } from "@/lib/i18n/server";
import { computeStudyStreaks, getVocabLogLookbackDate } from "@/lib/vocab/streak";
import { computeQuestionTypeBreakdown } from "@/lib/ielts/question-type-analytics";
import {
  SESSION_RESOURCES_INCLUDE,
  serializeSessionResources,
} from "@/lib/classrooms/lesson-bundle";
import { ProfileClient } from "@/components/profile/ProfileClient";
import type { AttendanceStatus } from "@/lib/classrooms/attendance";

export default async function UserProfilePage({
  params,
}: {
  params: Promise<{ userId: string }>;
}) {
  const [viewer, { t }] = await Promise.all([requireUserPage(), getServerMessages()]);
  const { userId } = await params;

  const target = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      name: true,
      email: true,
      role: true,
      avatarColor: true,
      avatarFileId: true,
      bio: true,
      targetBand: true,
      weeklyReviewGoal: true,
      weeklyDaysGoal: true,
      teacherCode: true,
      assignedTeacherId: true,
      ieltsAccessEnabled: true,
      lastSeenAt: true,
      assignedTeacher: { select: { id: true, name: true } },
      createdAt: true,
      memberships: {
        where: { classroom: { isArchived: false } },
        select: {
          classroom: { select: { id: true, title: true, teacherId: true, isIeltsClass: true } },
        },
      },
      taughtClassrooms: {
        where: { isArchived: false },
        orderBy: { createdAt: "desc" },
        select: {
          id: true,
          title: true,
          levelLabel: true,
          _count: { select: { members: true } },
        },
      },
    },
  });

  if (!target) notFound();

  const teachesTargetStudent =
    viewer.role === "TEACHER" &&
    (target.assignedTeacherId === viewer.id ||
      target.memberships.some((m) => m.classroom.teacherId === viewer.id));

  const allowed = canViewUserProfile({
    viewerId: viewer.id,
    viewerRole: viewer.role,
    targetUserId: target.id,
    teachesTargetStudent,
  });

  if (!allowed) {
    return (
      <Card variation="outlined" padding="2.5rem" className="mx-auto max-w-lg text-center">
        <Lock className="mx-auto mb-3 h-8 w-8 text-vibe-dim" />
        <Heading level={4} className="font-bold">
          {t.profile.accessDeniedTitle}
        </Heading>
        <p className="mt-2 text-sm text-vibe-sub">{t.profile.accessDeniedBody}</p>
        <Link
          href="/dashboard"
          className="vibe-link mt-5 inline-block text-sm underline"
        >
          {t.profile.backToDashboard}
        </Link>
      </Card>
    );
  }

  const isOwner = canEditUserProfile(viewer.id, target.id);
  const isStaffProfile = target.role === "TEACHER" || target.role === "ADMIN";

  if (isStaffProfile) {
    const isAdminProfile = target.role === "ADMIN";
    const [
      pendingSubCount,
      pendingIeltsCount,
      exercisesCreated,
      testsCreated,
      materialsUploaded,
      vocabDecksCreated,
      totalUsers,
      activeClassrooms,
      uniqueStudentMembers,
      assignedGeneralStudents,
    ] = await Promise.all([
      prisma.exerciseSubmission.count({
        where: {
          status: { in: ["SUBMITTED", "IN_REVIEW"] },
          ...(isAdminProfile ? {} : { assignment: teacherOwnedAssignmentWhere(target.id) }),
        },
      }),
      prisma.ieltsAttempt.count({
        where: {
          status: { in: ["SUBMITTED", "IN_REVIEW"] },
          ...(isAdminProfile
            ? {}
            : {
                OR: [
                  { test: { authorId: target.id } },
                  { assignment: { classroom: { teacherId: target.id } } },
                ],
              }),
        },
      }),
      prisma.exercise.count({ where: isAdminProfile ? {} : { authorId: target.id } }),
      prisma.ieltsTest.count({ where: isAdminProfile ? {} : { authorId: target.id } }),
      prisma.learningMaterial.count({ where: isAdminProfile ? {} : { uploaderId: target.id } }),
      prisma.vocabDeck.count({ where: isAdminProfile ? {} : { authorId: target.id } }),
      isAdminProfile ? prisma.user.count() : Promise.resolve(0),
      isAdminProfile ? prisma.classroom.count({ where: { isArchived: false } }) : Promise.resolve(0),
      prisma.classroomMember.findMany({
        where: isAdminProfile
          ? { classroom: { isArchived: false }, student: { isActive: true } }
          : { classroom: { teacherId: target.id, isArchived: false }, student: { isActive: true } },
        distinct: ["studentId"],
        select: { studentId: true },
      }),
      prisma.user.findMany({
        where: isAdminProfile
          ? { role: "STUDENT", isActive: true }
          : { role: "STUDENT", isActive: true, assignedTeacherId: target.id },
        select: { id: true },
      }),
    ]);

    const totalUniqueStudents = new Set([
      ...uniqueStudentMembers.map((m) => m.studentId),
      ...assignedGeneralStudents.map((s) => s.id),
    ]).size;

    return (
      <ProfileClient
        key={target.id}
        isOwner={isOwner}
        viewerRole={viewer.role}
        teacherCode={target.role === "TEACHER" ? target.teacherCode : null}
        profile={{
          id: target.id,
          name: target.name,
          email: target.email,
          role: target.role,
          avatarColor: target.avatarColor,
          avatarFileId: target.avatarFileId,
          bio: target.bio,
          joinedAt: target.createdAt.toISOString(),
          classrooms: target.taughtClassrooms.map((c) => ({
            id: c.id,
            title: c.title,
            studentCount: c._count.members,
          })),
        }}
        staffStats={{
          classroomsCount: isAdminProfile ? activeClassrooms : target.taughtClassrooms.length,
          studentsCount: totalUniqueStudents,
          pendingGradingCount: pendingSubCount + pendingIeltsCount,
          exercisesCount: exercisesCreated,
          testsCount: testsCreated,
          materialsCount: materialsUploaded,
          vocabDecksCount: vocabDecksCreated,
          totalUsersCount: totalUsers,
        }}
        stats={{
          bestBand: null,
          completedMockExams: 0,
          vocabMasteredCount: 0,
          gradedExercisesCount: 0,
        }}
        trajectory={[]}
        radar={[]}
        attempts={[]}
        exercises={[]}
      />
    );
  }

  // Student profile: scope data strictly when viewed by a teacher (not the owner/admin)
  const targetHasIeltsAccess = canAccessIeltsPractice(
    "STUDENT",
    target.memberships.some((m) => m.classroom.isIeltsClass),
    target.ieltsAccessEnabled,
  );
  const isScopedTeacher = viewer.role === "TEACHER" && !isOwner;
  const vocabScopeWhere = isScopedTeacher
    ? {
        OR: [
          { classroom: { teacherId: viewer.id } },
          { visibility: "PUBLIC_TEMPLATE" },
          { visibility: "DIRECT_STUDENT", targetStudentId: target.id, authorId: viewer.id },
          ...(target.assignedTeacherId === viewer.id && !targetHasIeltsAccess
            ? [{ visibility: "GENERAL_STUDENTS", authorId: viewer.id }]
            : []),
        ],
      }
    : undefined;

  const isStudentViewer = viewer.role === "STUDENT";
  const submissionWhere = {
    studentId: target.id,
    status: { in: ["SUBMITTED", "IN_REVIEW", "GRADED"] },
    ...(isScopedTeacher ? { assignment: teacherOwnedAssignmentWhere(viewer.id) } : {}),
  };
  const vocabLogWhere = {
    userId: target.id,
    ...(vocabScopeWhere ? { deck: vocabScopeWhere } : {}),
  };
  const lookbackDate = getVocabLogLookbackDate();

  const canNotes = canManageStudentNotes({
    viewerRole: viewer.role,
    targetRole: target.role,
    teachesTargetStudent,
  });

  const targetClassroomIds = target.memberships
    .filter((m) => (!isScopedTeacher ? true : m.classroom.teacherId === viewer.id))
    .map((m) => m.classroom.id);

  const [
    attempts,
    submissions,
    totalSubmissionsCount,
    scoredSubmissions,
    vocabMasteredCount,
    vocabReviewLogs,
    totalVocabReviewCount,
    studentNotes,
    studentSessions,
    missedReviewLogs,
    ieltsObjectiveResponses,
    exerciseObjectiveAnswers,
    dictationAttempts,
  ] = await Promise.all([
    targetHasIeltsAccess
      ? prisma.ieltsAttempt.findMany({
          where: {
            studentId: target.id,
            ...(isScopedTeacher
              ? {
                  OR: [
                    { test: { authorId: viewer.id } },
                    { assignment: { classroom: { teacherId: viewer.id } } },
                  ],
                }
              : {}),
          },
          orderBy: { startedAt: "asc" },
          select: {
            id: true,
            status: true,
            startedAt: true,
            listeningBand: true,
            readingBand: true,
            writingBand: true,
            speakingBand: true,
            overallBand: true,
            test: { select: { title: true, module: true } },
          },
        })
      : Promise.resolve([]),
    prisma.exerciseSubmission.findMany({
      where: submissionWhere,
      orderBy: [{ gradedAt: "desc" }, { submittedAt: "desc" }],
      take: 10,
      select: {
        id: true,
        status: true,
        overallScore: true,
        maxScore: true,
        gradedAt: true,
        submittedAt: true,
        assignment: { select: { title: true, classroom: { select: { title: true } } } },
      },
    }),
    prisma.exerciseSubmission.count({ where: submissionWhere }),
    prisma.exerciseSubmission.findMany({
      where: {
        ...submissionWhere,
        ...(isStudentViewer ? { status: "GRADED" } : { status: { not: "IN_REVIEW" } }),
        overallScore: { not: null },
        maxScore: { gt: 0 },
      },
      select: { overallScore: true, maxScore: true },
    }),
    prisma.vocabProgress.count({
      where: {
        userId: target.id,
        isMastered: true,
        ...(vocabScopeWhere ? { card: { deck: vocabScopeWhere } } : {}),
      },
    }),
    prisma.vocabReviewLog.findMany({
      where: {
        ...vocabLogWhere,
        reviewedAt: { gte: lookbackDate },
      },
      orderBy: { reviewedAt: "asc" },
      select: { reviewedAt: true },
    }),
    prisma.vocabReviewLog.count({ where: vocabLogWhere }),
    canNotes
      ? prisma.studentNote.findMany({
          where: { studentId: target.id },
          orderBy: { createdAt: "desc" },
          select: {
            id: true,
            content: true,
            createdAt: true,
            updatedAt: true,
            authorId: true,
            author: {
              select: {
                id: true,
                name: true,
                role: true,
                avatarColor: true,
                avatarFileId: true,
              },
            },
          },
        })
      : Promise.resolve([]),
    prisma.classroomSession.findMany({
      where: {
        OR: [
          {
            studentId: target.id,
            ...(isScopedTeacher ? { creatorId: viewer.id } : {}),
          },
          ...(targetClassroomIds.length > 0
            ? [{ classroomId: { in: targetClassroomIds } }]
            : []),
        ],
      },
      orderBy: { startsAt: "desc" },
      take: 12,
      include: {
        classroom: { select: { id: true, title: true } },
        attendances: {
          where: { studentId: target.id },
          select: { status: true },
          take: 1,
        },
        ...SESSION_RESOURCES_INCLUDE,
      },
    }),
    prisma.vocabReviewLog.findMany({
      where: {
        ...vocabLogWhere,
        reviewedAt: { gte: lookbackDate },
      },
      select: {
        cardId: true,
        deckId: true,
        rating: true,
        card: { select: { term: true, partOfSpeech: true, definition: true } },
      },
    }),
    targetHasIeltsAccess
      ? prisma.ieltsResponse.findMany({
          where: {
            skill: { in: ["LISTENING", "READING"] },
            attempt: {
              studentId: target.id,
              status: { in: ["SUBMITTED", "IN_REVIEW", "GRADED"] },
              ...(isScopedTeacher
                ? {
                    OR: [
                      { test: { authorId: viewer.id } },
                      { assignment: { classroom: { teacherId: viewer.id } } },
                    ],
                  }
                : {}),
            },
          },
          select: {
            skill: true,
            autoIsCorrect: true,
            overrideScore: true,
            question: { select: { type: true, points: true } },
          },
        })
      : Promise.resolve([]),
    prisma.submissionAnswer.findMany({
      where: {
        submission: {
          ...submissionWhere,
          ...(isStudentViewer ? { status: "GRADED" } : {}),
        },
      },
      select: {
        autoIsCorrect: true,
        overrideScore: true,
        question: { select: { type: true, points: true } },
      },
    }),
    prisma.dictationAttempt.findMany({
      where: { userId: target.id },
      orderBy: { updatedAt: "desc" },
      take: 10,
      select: {
        id: true,
        fileAssetId: true,
        materialId: true,
        ieltsTestId: true,
        title: true,
        completedSegments: true,
        totalSegments: true,
        avgAccuracy: true,
        bestAccuracy: true,
        attemptsCount: true,
        completedAt: true,
        updatedAt: true,
      },
    }),
  ]);

  const questionTypeStats = computeQuestionTypeBreakdown([
    ...ieltsObjectiveResponses.map((r) => ({
      type: r.question.type,
      skill: r.skill,
      points: r.question.points,
      autoIsCorrect: r.autoIsCorrect,
      overrideScore: r.overrideScore,
    })),
    ...exerciseObjectiveAnswers.map((a) => ({
      type: a.question.type,
      skill: null,
      points: a.question.points,
      autoIsCorrect: a.autoIsCorrect,
      overrideScore: a.overrideScore,
    })),
  ]);

  // Aggregate student's most-missed words (rating === 1)
  const missedMap = new Map<
    string,
    {
      cardId: string;
      deckId: string;
      term: string;
      partOfSpeech: string | null;
      definition: string;
      missedCount: number;
      totalReviews: number;
    }
  >();
  for (const log of missedReviewLogs) {
    const existing = missedMap.get(log.cardId) ?? {
      cardId: log.cardId,
      deckId: log.deckId,
      term: log.card.term,
      partOfSpeech: log.card.partOfSpeech,
      definition: log.card.definition,
      missedCount: 0,
      totalReviews: 0,
    };
    existing.totalReviews++;
    if (log.rating === 1) existing.missedCount++;
    missedMap.set(log.cardId, existing);
  }
  const studentMissedWords = Array.from(missedMap.values())
    .filter((w) => w.missedCount > 0)
    .map((w) => ({
      ...w,
      missRatePct: Math.round((w.missedCount / w.totalReviews) * 100),
    }))
    .sort((a, b) => b.missedCount - a.missedCount || b.missRatePct - a.missRatePct)
    .slice(0, 8);

  const graded = attempts.filter((a) => a.status === "GRADED");
  const avg = (vals: Array<number | null>) => {
    const nums = vals.filter((v): v is number => typeof v === "number");
    return nums.length ? Number((nums.reduce((a, b) => a + b, 0) / nums.length).toFixed(1)) : 0;
  };

  const trajectory = graded.map((a, i) => ({
    label: `${t.profile.testLabel} ${i + 1}`,
    overall: a.overallBand,
    listening: a.listeningBand,
    reading: a.readingBand,
    writing: a.writingBand,
    speaking: a.speakingBand,
  }));

  const radar = [
    { skill: t.ielts.skillListening, band: avg(graded.map((a) => a.listeningBand)) },
    { skill: t.ielts.skillReading, band: avg(graded.map((a) => a.readingBand)) },
    { skill: t.ielts.skillWriting, band: avg(graded.map((a) => a.writingBand)) },
    { skill: t.ielts.skillSpeaking, band: avg(graded.map((a) => a.speakingBand)) },
  ];

  const streakStats = computeStudyStreaks(
    vocabReviewLogs.map((l) => l.reviewedAt),
    new Date(),
    84,
    totalVocabReviewCount,
  );
  const gradedBands = graded
    .map((a) => a.overallBand)
    .filter((b): b is number => typeof b === "number");
  const bestBand = gradedBands.length ? Math.max(...gradedBands).toFixed(1) : null;

  const visibleClassrooms = isScopedTeacher
    ? target.memberships
        .filter((m) => m.classroom.teacherId === viewer.id)
        .map((m) => ({ id: m.classroom.id, title: m.classroom.title }))
    : target.memberships.map((m) => ({ id: m.classroom.id, title: m.classroom.title }));

  const averageScorePct = scoredSubmissions.length
    ? Math.round(
        (scoredSubmissions.reduce((sum, s) => sum + s.overallScore! / s.maxScore!, 0) /
          scoredSubmissions.length) *
          100,
      )
    : null;
  const serverNowMs = Date.now();

  return (
    <ProfileClient
      key={target.id}
      isOwner={isOwner}
      viewerRole={viewer.role}
      hasIeltsAccess={targetHasIeltsAccess}
      assignedTeacherName={target.assignedTeacher?.name ?? null}
      lastSeenAt={target.lastSeenAt ? target.lastSeenAt.toISOString() : null}
      initialNowMs={serverNowMs}
      averageScorePct={averageScorePct}
      canManageNotes={canNotes}
      initialNotes={studentNotes.map((n) => ({
        id: n.id,
        content: n.content,
        createdAt: n.createdAt.toISOString(),
        updatedAt: n.updatedAt.toISOString(),
        author: n.author,
        canModify: canModifyStudentNote({
          viewerId: viewer.id,
          viewerRole: viewer.role,
          noteAuthorId: n.authorId,
          teachesTargetStudent,
        }),
      }))}
      initialSessions={studentSessions.map((s) => ({
        id: s.id,
        title: s.title,
        description: s.description,
        lessonSummary: s.lessonSummary,
        startsAt: s.startsAt.toISOString(),
        endsAt: s.endsAt.toISOString(),
        meetingUrl: s.meetingUrl,
        location: s.location,
        classroomId: s.classroomId,
        classroomTitle: s.classroom?.title ?? null,
        canEdit: viewer.role === "ADMIN" || s.creatorId === viewer.id,
        attendanceStatus: (s.attendances[0]?.status as AttendanceStatus | undefined) ?? null,
        resources: serializeSessionResources(s.resources),
      }))}
      missedWords={studentMissedWords}
      questionTypeStats={questionTypeStats}
      dictationHistory={dictationAttempts.map((d) => ({
        id: d.id,
        title: d.title,
        completedSegments: d.completedSegments,
        totalSegments: d.totalSegments,
        bestAccuracy: d.bestAccuracy,
        attemptsCount: d.attemptsCount,
        completed: Boolean(d.completedAt),
        updatedAt: d.updatedAt.toISOString(),
        href: d.materialId
          ? `/materials/${d.materialId}/dictation`
          : d.ieltsTestId
            ? `/ielts/${d.ieltsTestId}/dictation`
            : null,
      }))}
      weeklyGoal={{
        reviewGoal: target.weeklyReviewGoal,
        daysGoal: target.weeklyDaysGoal,
        reviews7d: streakStats.learningRates?.d7.reviews ?? 0,
        activeDays7d: streakStats.learningRates?.d7.activeDays ?? 0,
      }}
      profile={{
        id: target.id,
        name: target.name,
        email: target.email,
        role: target.role,
        avatarColor: target.avatarColor,
        avatarFileId: target.avatarFileId,
        bio: target.bio,
        targetBand: target.targetBand,
        joinedAt: target.createdAt.toISOString(),
        classrooms: visibleClassrooms,
      }}
      stats={{
        bestBand,
        completedMockExams: graded.length,
        vocabMasteredCount,
        gradedExercisesCount: totalSubmissionsCount,
      }}
      trajectory={trajectory}
      radar={radar}
      streakStats={streakStats}
      attempts={attempts
        .slice()
        .reverse()
        .map((a) => ({
          id: a.id,
          testTitle: a.test.title,
          startedAt: a.startedAt.toISOString(),
          overallBand: isStudentViewer && a.status !== "GRADED" ? null : a.overallBand,
          status: a.status,
        }))}
      exercises={submissions.map((s) => ({
        id: s.id,
        title: s.assignment.title,
        classroomTitle: s.assignment.classroom?.title ?? t.roles.oneOnOne,
        status: s.status,
        overallScore: isStudentViewer && s.status !== "GRADED" ? null : s.overallScore,
        maxScore: s.maxScore,
        gradedAt: (s.gradedAt ?? s.submittedAt) ? (s.gradedAt ?? s.submittedAt)!.toISOString() : null,
      }))}
    />
  );
}
