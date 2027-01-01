import Link from "next/link";
import {
  Users,
  ClipboardCheck,
  Award,
  BookOpen,
  ArrowRight,
  Calendar,
  Clock,
  ExternalLink,
  TrendingUp,
  UserX,
  Video,
} from "lucide-react";
import { Card, Heading, Text, Badge } from "@/components/ui/amplify";
import { prisma } from "@/lib/db";
import { requireUserPage } from "@/lib/auth/guards";
import {
  getStudentCategoryContext,
  studentAssignmentsWhere,
  teacherOwnedAssignmentWhere,
} from "@/lib/auth/student-category";
import { ONLINE_WINDOW_MS, formatLastSeen } from "@/lib/auth/presence";
import { computeStudyStreaks } from "@/lib/vocab/streak";
import { getServerMessages } from "@/lib/i18n/server";
import { PageHeader, StatCard, BandBadge, StatusBadge } from "@/components/ui";
import { BandTrajectoryChart, SkillBarChart } from "@/components/charts/AnalyticsCharts";
import { OnlineStudentsCard } from "@/components/dashboard/OnlineStudentsCard";
import { LocalSessionDateTime } from "@/components/schedule/LocalSessionDateTime";
import { CancelClassRequestButton } from "@/components/classrooms/CancelClassRequestButton";
import { WeeklyGoalCard } from "@/components/vocab/WeeklyGoalCard";
import { formatDateShort, getInitials } from "@/lib/utils";

export default async function DashboardPage() {
  const [user, { t, locale }] = await Promise.all([requireUserPage(), getServerMessages()]);

  if (user.role === "TEACHER" || user.role === "ADMIN") {
    const classroomWhere =
      user.role === "ADMIN" ? { isArchived: false } : { teacherId: user.id, isArchived: false };
    const nowDate = new Date();
    const onlineCutoff = new Date(nowDate.getTime() - ONLINE_WINDOW_MS);
    const inactiveCutoff = new Date(nowDate.getTime() - 5 * 24 * 3600 * 1000);
    const [
      classrooms,
      classroomCount,
      enrolledStudentRows,
      generalStudentRows,
      onlineStudents,
      inactiveStudents,
      upcomingTeacherSessions,
      pendingSubs,
      pendingSubCount,
      pendingAttempts,
      pendingAttemptCount,
      gradedAttempts,
      exerciseCount,
    ] =
      await Promise.all([
        prisma.classroom.findMany({
          where: classroomWhere,
          orderBy: { createdAt: "desc" },
          take: 6,
          select: {
            id: true,
            title: true,
            levelLabel: true,
            joinCode: true,
            accentColor: true,
            _count: { select: { members: true, assignments: true, ieltsAssignments: true } },
          },
        }),
        prisma.classroom.count({ where: classroomWhere }),
        prisma.classroomMember.findMany({
          where:
            user.role === "ADMIN"
              ? { classroom: { isArchived: false }, student: { isActive: true } }
              : { classroom: { teacherId: user.id, isArchived: false }, student: { isActive: true } },
          distinct: ["studentId"],
          select: { studentId: true },
        }),
        prisma.user.findMany({
          where:
            user.role === "ADMIN"
              ? { role: "STUDENT", isActive: true }
              : { role: "STUDENT", isActive: true, assignedTeacherId: user.id },
          select: { id: true },
        }),
        prisma.user.findMany({
          where: {
            role: "STUDENT",
            isActive: true,
            lastSeenAt: { gte: onlineCutoff },
            ...(user.role === "TEACHER"
              ? {
                  OR: [
                    { assignedTeacherId: user.id },
                    { memberships: { some: { classroom: { teacherId: user.id, isArchived: false } } } },
                  ],
                }
              : {}),
          },
          orderBy: { lastSeenAt: "desc" },
          select: {
            id: true,
            name: true,
            avatarColor: true,
            avatarFileId: true,
          },
        }),
        prisma.user.findMany({
          where: {
            role: "STUDENT",
            isActive: true,
            AND: [
              {
                OR: [
                  { lastSeenAt: null, createdAt: { lt: inactiveCutoff } },
                  { lastSeenAt: { lt: inactiveCutoff } },
                ],
              },
              ...(user.role === "TEACHER"
                ? [
                    {
                      OR: [
                        { assignedTeacherId: user.id },
                        { memberships: { some: { classroom: { teacherId: user.id, isArchived: false } } } },
                      ],
                    },
                  ]
                : []),
            ],
          },
          orderBy: [{ lastSeenAt: "asc" }, { createdAt: "asc" }],
          take: 6,
          select: {
            id: true,
            name: true,
            lastSeenAt: true,
            avatarColor: true,
            avatarFileId: true,
          },
        }),
        prisma.classroomSession.findMany({
          where: {
            endsAt: { gte: nowDate },
            ...(user.role === "ADMIN"
              ? { OR: [{ classroomId: null }, { classroom: { isArchived: false } }] }
              : {
                  OR: [
                    { classroom: { teacherId: user.id, isArchived: false } },
                    { creatorId: user.id, studentId: { not: null } },
                  ],
                }),
          },
          orderBy: { startsAt: "asc" },
          take: 5,
          select: {
            id: true,
            title: true,
            startsAt: true,
            endsAt: true,
            meetingUrl: true,
            classroom: { select: { title: true } },
            student: { select: { name: true } },
          },
        }),
        prisma.exerciseSubmission.findMany({
          where: {
            status: { in: ["SUBMITTED", "IN_REVIEW"] },
            ...(user.role === "TEACHER"
              ? { assignment: teacherOwnedAssignmentWhere(user.id) }
              : {}),
          },
          orderBy: { submittedAt: "desc" },
          take: 5,
          select: {
            id: true,
            status: true,
            submittedAt: true,
            student: { select: { name: true } },
            assignment: { select: { title: true, classroom: { select: { title: true } } } },
          },
        }),
        prisma.exerciseSubmission.count({
          where: {
            status: { in: ["SUBMITTED", "IN_REVIEW"] },
            ...(user.role === "TEACHER"
              ? { assignment: teacherOwnedAssignmentWhere(user.id) }
              : {}),
          },
        }),
        prisma.ieltsAttempt.findMany({
          where: {
            status: { in: ["SUBMITTED", "IN_REVIEW"] },
            ...(user.role === "TEACHER"
              ? {
                  OR: [
                    { test: { authorId: user.id } },
                    { assignment: { classroom: { teacherId: user.id } } },
                  ],
                }
              : {}),
          },
          orderBy: { submittedAt: "desc" },
          take: 5,
          select: {
            id: true,
            status: true,
            submittedAt: true,
            listeningBand: true,
            readingBand: true,
            student: { select: { name: true } },
            test: { select: { title: true } },
          },
        }),
        prisma.ieltsAttempt.count({
          where: {
            status: { in: ["SUBMITTED", "IN_REVIEW"] },
            ...(user.role === "TEACHER"
              ? {
                  OR: [
                    { test: { authorId: user.id } },
                    { assignment: { classroom: { teacherId: user.id } } },
                  ],
                }
              : {}),
          },
        }),
        prisma.ieltsAttempt.findMany({
          where: {
            status: "GRADED",
            ...(user.role === "TEACHER"
              ? {
                  OR: [
                    { test: { authorId: user.id } },
                    { assignment: { classroom: { teacherId: user.id } } },
                  ],
                }
              : {}),
          },
          select: {
            listeningBand: true,
            readingBand: true,
            writingBand: true,
            speakingBand: true,
            overallBand: true,
          },
        }),
        prisma.exercise.count({
          where: user.role === "ADMIN" ? {} : { authorId: user.id },
        }),
      ]);

    const avgOf = (vals: Array<number | null>) => {
      const nums = vals.filter((v): v is number => typeof v === "number");
      return nums.length ? Number((nums.reduce((a, b) => a + b, 0) / nums.length).toFixed(1)) : 0;
    };

    const skillData =
      gradedAttempts.length > 0
        ? [
            { skill: t.ielts.skillListening, band: avgOf(gradedAttempts.map((a) => a.listeningBand)) },
            { skill: t.ielts.skillReading, band: avgOf(gradedAttempts.map((a) => a.readingBand)) },
            { skill: t.ielts.skillWriting, band: avgOf(gradedAttempts.map((a) => a.writingBand)) },
            { skill: t.ielts.skillSpeaking, band: avgOf(gradedAttempts.map((a) => a.speakingBand)) },
          ]
        : [];

    const totalStudents = new Set([
      ...enrolledStudentRows.map((r) => r.studentId),
      ...generalStudentRows.map((r) => r.id),
    ]).size;
    const overallAvg =
      gradedAttempts.length > 0
        ? avgOf(gradedAttempts.map((a) => a.overallBand)).toFixed(1)
        : "—";

    return (
      <div>
        <PageHeader
          eyebrow={user.role === "ADMIN" ? t.roles.workspaceAdmin : t.roles.workspaceTeacher}
          title={`${t.dashboard.welcomeTeacher}, ${user.name.split(" ")[0]}`}
          subtitle={t.dashboard.teacherSubtitle}
          actions={
            <>
              <Link
                href="/exercises/new"
                className="vibe-btn-secondary"
              >
                {t.dashboard.newExercise}
              </Link>
              <Link
                href="/grading"
                className="vibe-btn-primary px-4 py-2 text-sm"
              >
                {t.dashboard.openGradingQueue}
                <ArrowRight className="h-4 w-4" />
              </Link>
            </>
          }
        />

        <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
          <StatCard
            label={t.dashboard.activeClassrooms}
            value={classroomCount}
            hint={`${totalStudents} ${totalStudents === 1 ? t.common.studentSingular : t.common.students}`}
            icon={<Users className="h-5 w-5" />}
            accentColor="var(--vibe-primary, #1D4E89)"
          />
          <StatCard
            label={t.dashboard.pendingGrading}
            value={pendingSubCount + pendingAttemptCount}
            hint={`${pendingAttemptCount} IELTS · ${pendingSubCount} ${
              pendingSubCount === 1
                ? t.dashboard.exerciseUnitSingular
                : t.classrooms.exercisesLabel.toLowerCase()
            }`}
            icon={<ClipboardCheck className="h-5 w-5" />}
            accentColor="#D97706"
          />
          <StatCard
            label={t.dashboard.avgOverallBand}
            value={overallAvg}
            hint={`${gradedAttempts.length} IELTS`}
            icon={<Award className="h-5 w-5" />}
            accentColor="var(--vibe-secondary, #0E7490)"
          />
          <StatCard
            label={t.dashboard.exerciseLibrary}
            value={exerciseCount}
            hint={t.nav.exercises}
            icon={<BookOpen className="h-5 w-5" />}
            accentColor="#059669"
          />
        </div>

        <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-5">
          <div className="min-w-0 space-y-6 lg:col-span-3">
            <Card variation="outlined" padding="1.25rem">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                <Heading level={5} className="font-bold">
                  {t.dashboard.needsFeedback}
                </Heading>
                <Link
                  href="/grading"
                  className="text-xs font-semibold text-[var(--vibe-primary,#1D4E89)] hover:underline dark:text-[#93C5FD]"
                >
                  {t.dashboard.viewAll}
                </Link>
              </div>
              {pendingSubs.length === 0 && pendingAttempts.length === 0 ? (
                <Text variation="tertiary" fontSize="0.875rem">
                  {t.dashboard.allGraded}
                </Text>
              ) : (
                <div className="divide-y divide-vibe-border">
                  {pendingAttempts.map((a) => (
                    <Link
                      key={a.id}
                      href={`/grading/ielts/${a.id}`}
                      className="-mx-2 flex flex-wrap items-center justify-between gap-2 rounded-lg px-2 py-3 transition hover:bg-vibe-muted/50 sm:flex-nowrap sm:gap-3"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <Badge size="small" variation="info">
                            IELTS
                          </Badge>
                          <span className="truncate text-sm font-bold text-vibe-ink">
                            {a.student.name}
                          </span>
                        </div>
                        <div className="mt-0.5 truncate text-xs text-vibe-sub">
                          {a.test.title} · {t.dashboard.listeningShortPrefix}:{" "}
                          {a.listeningBand?.toFixed(1) ?? "—"} · {t.dashboard.readingShortPrefix}:{" "}
                          {a.readingBand?.toFixed(1) ?? "—"}
                        </div>
                      </div>
                      <StatusBadge status={a.status} />
                    </Link>
                  ))}
                  {pendingSubs.map((s) => (
                    <Link
                      key={s.id}
                      href={`/grading/exercise/${s.id}`}
                      className="-mx-2 flex flex-wrap items-center justify-between gap-2 rounded-lg px-2 py-3 transition hover:bg-vibe-muted/50 sm:flex-nowrap sm:gap-3"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <Badge size="small">{t.classrooms.exerciseLabel}</Badge>
                          <span className="truncate text-sm font-bold text-vibe-ink">
                            {s.student.name}
                          </span>
                        </div>
                        <div className="mt-0.5 truncate text-xs text-vibe-sub">
                          {s.assignment.title} · {s.assignment.classroom?.title ?? t.roles.oneOnOne}
                        </div>
                      </div>
                      <StatusBadge status={s.status} />
                    </Link>
                  ))}
                </div>
              )}
            </Card>

            <Card variation="outlined" padding="1.25rem">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                <Heading level={5} className="font-bold">
                  {t.dashboard.yourClassrooms}
                </Heading>
                <Link
                  href="/classrooms"
                  className="text-xs font-semibold text-[var(--vibe-primary,#1D4E89)] hover:underline dark:text-[#93C5FD]"
                >
                  {t.dashboard.manageAll}
                </Link>
              </div>
              {classrooms.length === 0 ? (
                <Text variation="tertiary" fontSize="0.875rem">
                  {t.classrooms.noClassroomsTeacherDesc}
                </Text>
              ) : (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  {classrooms.map((c) => (
                    <Link
                      key={c.id}
                      href={`/classrooms/${c.id}`}
                      className="min-w-0 rounded-xl border border-vibe-border bg-vibe-canvas p-4 transition hover:border-[var(--vibe-primary,#1D4E89)]"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className="h-2.5 w-2.5 shrink-0 rounded-full"
                          style={{ backgroundColor: c.accentColor }}
                        />
                        <span className="rounded bg-vibe-surface px-2 py-0.5 font-mono text-[11px] font-bold text-vibe-sub">
                          {c.joinCode}
                        </span>
                      </div>
                      <div className="mt-2 truncate font-bold text-vibe-ink">{c.title}</div>
                      <div className="mt-1 truncate text-xs text-vibe-sub">
                        {c.levelLabel} · {c._count.members}{" "}
                        {c._count.members === 1 ? t.common.studentSingular : t.common.students}
                      </div>
                    </Link>
                  ))}
                </div>
              )}
            </Card>
          </div>

          <div className="min-w-0 space-y-6 lg:col-span-2">
            <OnlineStudentsCard initialOnline={onlineStudents} />

            {/* Upcoming Classes & 1-on-1 Sessions */}
            <Card variation="outlined" padding="0">
              <div className="p-4 sm:p-5">
                <div className="mb-3 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Calendar className="h-4 w-4 text-[var(--vibe-secondary,#0E7490)]" />
                    <Heading level={5} className="font-bold">
                      {t.classrooms.upcomingClasses}
                    </Heading>
                  </div>
                  <Link
                    href="/schedule"
                    className="text-xs font-semibold text-[var(--vibe-primary,#1D4E89)] hover:underline dark:text-[#93C5FD]"
                  >
                    {t.schedule.openFullSchedule}
                  </Link>
                </div>
                {upcomingTeacherSessions.length === 0 ? (
                  <p className="text-xs text-vibe-sub">{t.classrooms.noSessionsYet}</p>
                ) : (
                  <div className="space-y-2.5">
                    {upcomingTeacherSessions.map((s) => (
                      <div
                        key={s.id}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-vibe-border bg-vibe-canvas p-3"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="truncate text-xs font-bold text-vibe-ink">{s.title}</div>
                          <div className="mt-0.5 truncate text-[11px] text-vibe-sub">
                            {s.classroom?.title ?? s.student?.name ?? t.roles.oneOnOne} ·{" "}
                            <LocalSessionDateTime
                              startsAt={s.startsAt.toISOString()}
                              endsAt={s.endsAt.toISOString()}
                            />
                          </div>
                        </div>
                        {s.meetingUrl && (
                          <a
                            href={s.meetingUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex min-h-[32px] shrink-0 items-center gap-1 rounded-lg bg-[var(--vibe-primary,#1D4E89)] px-2.5 py-1 text-[11px] font-bold text-white hover:opacity-90"
                          >
                            <Video className="h-3 w-3" />
                            {t.classrooms.joinMeeting}
                            <ExternalLink className="h-2.5 w-2.5" />
                          </a>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </Card>

            {/* Inactive Students (5+ days) Nudge */}
            {inactiveStudents.length > 0 && (
              <Card variation="outlined" padding="0">
                <div className="p-4 sm:p-5">
                  <div className="mb-3 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <UserX className="h-4 w-4 text-amber-600" />
                      <Heading level={5} className="font-bold">
                        {t.dashboard.inactiveStudentsTitle}
                      </Heading>
                    </div>
                    <Badge size="small" variation="warning">
                      {inactiveStudents.length}
                    </Badge>
                  </div>
                  <p className="mb-3 text-xs text-vibe-sub">{t.dashboard.inactiveStudentsSub}</p>
                  <div className="divide-y divide-vibe-border">
                    {inactiveStudents.map((st) => (
                      <Link
                        key={st.id}
                        href={`/profile/${st.id}`}
                        className="-mx-2 flex items-center justify-between gap-2 rounded-lg px-2 py-2 transition hover:bg-vibe-muted/50"
                      >
                        <div className="flex min-w-0 items-center gap-2">
                          <div
                            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[11px] font-bold text-white"
                            style={{ backgroundColor: st.avatarColor }}
                          >
                            {getInitials(st.name)}
                          </div>
                          <span className="truncate text-xs font-bold text-vibe-ink">
                            {st.name}
                          </span>
                        </div>
                        <span className="shrink-0 text-[11px] text-amber-700 dark:text-amber-400">
                          {formatLastSeen(
                            st.lastSeenAt ? st.lastSeenAt.toISOString() : null,
                            locale,
                            nowDate.getTime(),
                          )}
                        </span>
                      </Link>
                    ))}
                  </div>
                </div>
              </Card>
            )}

            <Card variation="outlined" padding="1.25rem">
              <Heading level={5} className="mb-1 font-bold">
                {t.dashboard.cohortAverages}
              </Heading>
              <Text variation="tertiary" fontSize="0.8rem" marginBottom="1rem" className="block">
                {t.dashboard.cohortAveragesSub}
              </Text>
              <SkillBarChart data={skillData} />
            </Card>
          </div>
        </div>
      </div>
    );
  }

  // Student Dashboard
  const studentCtx = await getStudentCategoryContext(user.id);
  const hasIeltsAccess = studentCtx.isIeltsStudent;
  const assignedWhere = studentAssignmentsWhere(studentCtx, user.id);
  const nowDate = new Date();
  const fourteenDaysAgo = new Date(nowDate.getTime() - 14 * 24 * 3600 * 1000);

  const [
    meProfile,
    memberships,
    assignedTeacher,
    pendingRequests,
    upcomingAssignments,
    upcomingStudentSessions,
    recentVocabLogs,
    attempts,
    recentSubs,
    returnedFeedbackCount,
    todoCount,
  ] =
    await Promise.all([
      prisma.user.findUnique({
        where: { id: user.id },
        select: { weeklyReviewGoal: true, weeklyDaysGoal: true },
      }),
      prisma.classroomMember.findMany({
        where: { studentId: user.id, classroom: { isArchived: false } },
        include: {
          classroom: {
            select: {
              id: true,
              title: true,
              teacher: { select: { name: true } },
            },
          },
        },
      }),
      studentCtx.assignedTeacherId
        ? prisma.user.findUnique({
            where: { id: studentCtx.assignedTeacherId },
            select: { name: true },
          })
        : Promise.resolve(null),
      prisma.classroomRequest.findMany({
        where: { studentId: user.id, status: "PENDING" },
        orderBy: { createdAt: "desc" },
        select: {
          id: true,
          kind: true,
          toClassroom: { select: { title: true } },
        },
      }),
      prisma.assignment.findMany({
        where: assignedWhere,
        orderBy: [{ dueAt: "asc" }, { createdAt: "desc" }],
        take: 6,
        select: {
          id: true,
          title: true,
          dueAt: true,
          exerciseId: true,
          classroom: { select: { title: true } },
          submissions: {
            where: { studentId: user.id },
            orderBy: { attemptNumber: "desc" },
            take: 1,
            select: { id: true, status: true, overallScore: true, maxScore: true },
          },
        },
      }),
      prisma.classroomSession.findMany({
        where: {
          endsAt: { gte: nowDate },
          OR: [
            { studentId: user.id },
            ...(studentCtx.classroomIds.length > 0
              ? [{ classroomId: { in: studentCtx.classroomIds }, classroom: { isArchived: false } }]
              : []),
          ],
        },
        orderBy: { startsAt: "asc" },
        take: 4,
        select: {
          id: true,
          title: true,
          startsAt: true,
          endsAt: true,
          meetingUrl: true,
          classroom: { select: { title: true } },
        },
      }),
      prisma.vocabReviewLog.findMany({
        where: { userId: user.id, reviewedAt: { gte: fourteenDaysAgo } },
        select: { reviewedAt: true },
      }),
      hasIeltsAccess
        ? prisma.ieltsAttempt.findMany({
            where: { studentId: user.id },
            orderBy: { startedAt: "asc" },
            select: {
              id: true,
              status: true,
              mode: true,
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
        where: { studentId: user.id, status: { in: ["GRADED", "REVISION_REQUESTED"] } },
        orderBy: { gradedAt: "desc" },
        take: 4,
        select: {
          id: true,
          status: true,
          overallScore: true,
          maxScore: true,
          assignment: { select: { title: true } },
        },
      }),
      prisma.exerciseSubmission.count({
        where: { studentId: user.id, status: { in: ["GRADED", "REVISION_REQUESTED"] } },
      }),
      prisma.assignment.count({
        where: {
          AND: [
            assignedWhere,
            {
              NOT: {
                submissions: {
                  some: {
                    studentId: user.id,
                    status: { in: ["SUBMITTED", "IN_REVIEW", "GRADED"] },
                  },
                },
              },
            },
          ],
        },
      }),
    ]);

  const studentGoalStats = computeStudyStreaks(
    recentVocabLogs.map((l) => l.reviewedAt),
    nowDate,
    14,
  );

  const gradedAttempts = attempts.filter((a) => a.status === "GRADED");
  const latestBand = gradedAttempts.at(-1)?.overallBand ?? null;
  const chartData = gradedAttempts.map((a, idx) => ({
    label: `${t.profile.testLabel} ${idx + 1}`,
    overall: a.overallBand,
    listening: a.listeningBand,
    reading: a.readingBand,
    writing: a.writingBand,
    speaking: a.speakingBand,
  }));

  return (
    <div>
      <PageHeader
        eyebrow={t.roles.workspaceStudent}
        title={`${t.dashboard.hiStudent}, ${user.name.split(" ")[0]}`}
        subtitle={hasIeltsAccess ? t.dashboard.studentSubtitle : t.dashboard.studentSubtitleGeneral}
        actions={
          <>
            <Link
              href="/classrooms"
              className="vibe-btn-secondary"
            >
              {t.dashboard.joinClassroom}
            </Link>
            {hasIeltsAccess ? (
              <Link
                href="/ielts"
                className="vibe-btn-primary px-4 py-2 text-sm"
              >
                {t.dashboard.startIeltsPractice}
                <ArrowRight className="h-4 w-4" />
              </Link>
            ) : (
              <Link
                href="/exercises"
                className="vibe-btn-primary px-4 py-2 text-sm"
              >
                {t.ielts.goToExercises}
                <ArrowRight className="h-4 w-4" />
              </Link>
            )}
          </>
        }
      />

      {pendingRequests.length > 0 && (
        <div className="mb-5 rounded-xl border border-amber-300/70 bg-amber-50 px-4 py-3 text-xs text-amber-900 dark:border-amber-800/60 dark:bg-amber-950/40 dark:text-amber-200">
          <div className="font-bold">{t.dashboard.pendingClassRequest}</div>
          <div className="mt-1.5 space-y-1.5">
            {pendingRequests.map((req) => (
              <div key={req.id} className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <span className="font-semibold">{req.toClassroom.title}</span> ·{" "}
                  {req.kind === "CLASS_SWITCH"
                    ? t.dashboard.pendingAdminApproval
                    : t.dashboard.pendingTeacherApproval}
                </div>
                <CancelClassRequestButton requestId={req.id} />
              </div>
            ))}
          </div>
        </div>
      )}

      <div className={hasIeltsAccess ? "grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4" : "grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4"}>
        {hasIeltsAccess && (
          <StatCard
            label={t.dashboard.latestOverallBand}
            value={latestBand != null ? latestBand.toFixed(1) : "—"}
            hint={`${gradedAttempts.length} IELTS`}
            icon={<Award className="h-5 w-5" />}
            accentColor="var(--vibe-primary, #1D4E89)"
          />
        )}
        {memberships.length > 0 || !assignedTeacher ? (
          <div className={hasIeltsAccess ? undefined : "col-span-2 sm:col-span-1"}>
            <StatCard
              label={t.dashboard.enrolledClassrooms}
              value={memberships.length}
              hint={memberships[0]?.classroom.title ?? t.nav.classrooms}
              icon={<Users className="h-5 w-5" />}
              accentColor="var(--vibe-secondary, #0E7490)"
            />
          </div>
        ) : (
          <div className={hasIeltsAccess ? undefined : "col-span-2 sm:col-span-1"}>
            <StatCard
              label={t.dashboard.assignedTeacher}
              value={assignedTeacher.name}
              hint={t.dashboard.oneOnOneMode}
              icon={<Users className="h-5 w-5" />}
              accentColor="var(--vibe-secondary, #0E7490)"
            />
          </div>
        )}
        {hasIeltsAccess ? (
          <StatCard
            label={t.dashboard.ieltsAttempts}
            value={attempts.length}
            hint={`${t.ielts.examModeShort} / ${t.ielts.practiceModeShort}`}
            icon={<TrendingUp className="h-5 w-5" />}
            accentColor="#059669"
          />
        ) : (
          <StatCard
            label={t.dashboard.upcomingWork}
            value={todoCount}
            hint={t.status.TODO}
            icon={<ClipboardCheck className="h-5 w-5" />}
            accentColor="#059669"
          />
        )}
        <StatCard
          label={t.dashboard.returnedFeedback}
          value={returnedFeedbackCount}
          hint={t.status.GRADED}
          icon={<BookOpen className="h-5 w-5" />}
          accentColor="var(--vibe-accent, #7C3AED)"
        />
      </div>

      <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-5">
        <div className="min-w-0 space-y-6 lg:col-span-3">
          {hasIeltsAccess && (
            <>
              <Card variation="outlined" padding="1.25rem">
                <Heading level={5} className="mb-1 font-bold">
                  {t.dashboard.bandTrajectory}
                </Heading>
                <Text variation="tertiary" fontSize="0.8rem" marginBottom="1rem" className="block">
                  {t.dashboard.bandTrajectorySub}
                </Text>
                <BandTrajectoryChart data={chartData} />
              </Card>

              <Card variation="outlined" padding="1.25rem">
                <Heading level={5} className="mb-3 font-bold">
                  {t.dashboard.recentIeltsReports}
                </Heading>
                {attempts.length === 0 ? (
                  <Text variation="tertiary" fontSize="0.875rem">
                    {t.dashboard.noIeltsYet}
                  </Text>
                ) : (
                  <div className="divide-y divide-vibe-border">
                    {[...attempts].reverse().map((a) => (
                      <Link
                        key={a.id}
                        href={
                          a.status === "IN_PROGRESS"
                            ? `/ielts/run/${a.id}`
                            : `/ielts/attempts/${a.id}/report`
                        }
                        className="-mx-2 flex flex-wrap items-center justify-between gap-2 rounded-lg px-2 py-3 transition hover:bg-vibe-muted/40"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="truncate text-sm font-bold text-vibe-ink">{a.test.title}</div>
                          <div className="mt-0.5 text-xs text-vibe-sub">
                            {a.mode === "EXAM" ? t.ielts.examModeShort : t.ielts.practiceModeShort} · {formatDateShort(a.startedAt, locale)}
                          </div>
                        </div>
                        <div className="flex shrink-0 items-center gap-2">
                          {a.overallBand != null && <BandBadge band={a.overallBand} label={t.reports.bandPrefix} />}
                          <StatusBadge status={a.status} />
                        </div>
                      </Link>
                    ))}
                  </div>
                )}
              </Card>
            </>
          )}
          {!hasIeltsAccess && (
            <Card variation="outlined" padding="1.25rem">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <Heading level={5} className="font-bold">
                  {t.exercises.studentTitle}
                </Heading>
                <Link
                  href="/exercises"
                  className="text-xs font-semibold text-[var(--vibe-primary,#1D4E89)] hover:underline dark:text-[#93C5FD]"
                >
                  {t.dashboard.viewAll}
                </Link>
              </div>
              <Text variation="tertiary" fontSize="0.875rem" className="block">
                {t.exercises.studentSubtitle}
              </Text>
              <Link
                href="/exercises"
                className="vibe-btn-secondary mt-4 inline-flex items-center gap-1.5 text-sm"
              >
                {t.ielts.goToExercises}
                <ArrowRight className="h-4 w-4" />
              </Link>
            </Card>
          )}
        </div>

        <div className="min-w-0 space-y-6 lg:col-span-2">
          {meProfile && (
            <WeeklyGoalCard
              reviewGoal={meProfile.weeklyReviewGoal}
              daysGoal={meProfile.weeklyDaysGoal}
              reviews7d={studentGoalStats.learningRates?.d7.reviews ?? 0}
              activeDays7d={studentGoalStats.learningRates?.d7.activeDays ?? 0}
            />
          )}

          {upcomingStudentSessions.length > 0 && (
            <Card variation="outlined" padding="0">
              <div className="p-4 sm:p-5">
                <div className="mb-3 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Calendar className="h-4 w-4 text-[var(--vibe-secondary,#0E7490)]" />
                    <Heading level={5} className="font-bold">
                      {t.classrooms.upcomingClasses}
                    </Heading>
                  </div>
                  <Link
                    href="/schedule"
                    className="text-xs font-semibold text-[var(--vibe-primary,#1D4E89)] hover:underline dark:text-[#93C5FD]"
                  >
                    {t.schedule.openFullSchedule}
                  </Link>
                </div>
                <div className="space-y-2.5">
                  {upcomingStudentSessions.map((s) => (
                    <div
                      key={s.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-vibe-border bg-vibe-canvas p-3"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-xs font-bold text-vibe-ink">{s.title}</div>
                        <div className="mt-0.5 truncate text-[11px] text-vibe-sub">
                          {s.classroom?.title ?? t.roles.oneOnOne} ·{" "}
                          <LocalSessionDateTime
                            startsAt={s.startsAt.toISOString()}
                            endsAt={s.endsAt.toISOString()}
                          />
                        </div>
                      </div>
                      {s.meetingUrl && (
                        <a
                          href={s.meetingUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex min-h-[32px] shrink-0 items-center gap-1 rounded-lg bg-[var(--vibe-primary,#1D4E89)] px-2.5 py-1 text-[11px] font-bold text-white hover:opacity-90"
                        >
                          <Video className="h-3 w-3" />
                          {t.classrooms.joinMeeting}
                          <ExternalLink className="h-2.5 w-2.5" />
                        </a>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            </Card>
          )}

          <Card variation="outlined" padding="1.25rem">
            <Heading level={5} className="mb-3 font-bold">
              {t.dashboard.upcomingWork}
            </Heading>
            <div className="space-y-3">
              {upcomingAssignments.map((a) => {
                const sub = a.submissions[0];
                return (
                  <Link
                    key={a.id}
                    href={
                      sub &&
                      (sub.status === "GRADED" ||
                        sub.status === "SUBMITTED" ||
                        sub.status === "IN_REVIEW")
                        ? `/submissions/${sub.id}`
                        : `/exercises/${a.exerciseId}/submit?assignmentId=${a.id}`
                    }
                    className="block rounded-lg border border-vibe-border bg-vibe-canvas p-3 transition hover:border-[var(--vibe-primary,#1D4E89)]"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate text-sm font-bold text-vibe-ink">{a.title}</span>
                      {sub ? <StatusBadge status={sub.status} /> : <Badge size="small">{t.status.TODO}</Badge>}
                    </div>
                    <div className="mt-1 flex items-center justify-between gap-2 text-xs text-vibe-sub">
                      <span className="flex items-center gap-1.5">
                        <Clock className="h-3.5 w-3.5" />
                        <span>{formatDateShort(a.dueAt, locale)}</span>
                      </span>
                      <span className="truncate text-[11px] text-vibe-dim">
                        {a.classroom?.title ?? t.roles.oneOnOne}
                      </span>
                    </div>
                  </Link>
                );
              })}
              {upcomingAssignments.length === 0 && (
                <Text variation="tertiary" fontSize="0.85rem">
                  {memberships.length === 0 && !assignedTeacher
                    ? t.dashboard.joinHint
                    : t.dashboard.noUpcomingWork}
                </Text>
              )}
            </div>
          </Card>

          <Card variation="outlined" padding="1.25rem">
            <Heading level={5} className="mb-3 font-bold">
              {t.dashboard.latestGradedFeedback}
            </Heading>
            {recentSubs.length === 0 ? (
              <Text variation="tertiary" fontSize="0.85rem">
                {t.dashboard.noFeedbackYet}
              </Text>
            ) : (
              <div className="divide-y divide-vibe-border">
                {recentSubs.map((s) => (
                  <Link
                    key={s.id}
                    href={`/submissions/${s.id}`}
                    className="flex items-center justify-between gap-2 py-2.5 text-sm hover:underline"
                  >
                    <span className="min-w-0 truncate font-semibold">{s.assignment.title}</span>
                    <span className="shrink-0 font-mono text-xs font-bold text-[var(--vibe-primary,#1D4E89)] dark:text-[#93C5FD]">
                      {s.overallScore ?? "—"}/{s.maxScore ?? "—"}
                    </span>
                  </Link>
                ))}
              </div>
            )}
          </Card>
        </div>
      </div>
    </div>
  );
}
