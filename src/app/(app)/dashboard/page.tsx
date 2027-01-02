import type { Metadata } from "next";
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
  getTeacherClassroomMemberIds,
  studentAssignmentsWhere,
  teacherOwnedAssignmentWhere,
} from "@/lib/auth/student-category";
import { canStudentAccessExerciseByAudience } from "@/lib/auth/audience";
import { teacherOwnedIeltsAttemptWhere } from "@/lib/grading/submission-visibility";
import { getPendingGradingCounts } from "@/lib/grading/pending-counts";
import { ONLINE_WINDOW_MS, formatLastSeen } from "@/lib/auth/presence";
import { computeStudyStreaks } from "@/lib/vocab/streak";
import { getServerMessages } from "@/lib/i18n/server";
import { resolveNavLabel } from "@/lib/i18n/messages";
import { getSiteSettings } from "@/lib/settings/site-settings";
import { PageHeader, StatCard, BandBadge, StatusBadge } from "@/components/ui";
import { UserAvatar } from "@/components/ui/UserAvatar";
import { BandTrajectoryChart, SkillBarChart } from "@/components/charts/AnalyticsCharts";
import { OnlineStudentsCard } from "@/components/dashboard/OnlineStudentsCard";
import { LocalSessionDateTime } from "@/components/schedule/LocalSessionDateTime";
import { CancelClassRequestButton } from "@/components/classrooms/CancelClassRequestButton";
import { WeeklyGoalCard } from "@/components/vocab/WeeklyGoalCard";
import { formatDateShort } from "@/lib/utils";

export async function generateMetadata(): Promise<Metadata> {
  const [settings, { locale }] = await Promise.all([getSiteSettings(), getServerMessages()]);
  return { title: resolveNavLabel(settings.navDashboardLabel, "dashboard", locale) };
}

function getGreetingName(fullName: string, locale: "en" | "vi"): string {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return fullName;
  return locale === "vi" ? parts[parts.length - 1] : parts[0];
}

export default async function DashboardPage() {
  const [user, { t, locale }] = await Promise.all([requireUserPage(), getServerMessages()]);

  if (user.role === "TEACHER" || user.role === "ADMIN") {
    const classroomWhere =
      user.role === "ADMIN" ? { isArchived: false } : { teacherId: user.id, isArchived: false };
    const nowDate = new Date();
    const sessionStartFloor = new Date(nowDate.getTime() - 24 * 60 * 60 * 1000);
    const onlineCutoff = new Date(nowDate.getTime() - ONLINE_WINDOW_MS);
    const inactiveCutoff = new Date(nowDate.getTime() - 5 * 24 * 3600 * 1000);

    const taughtClassroomIds =
      user.role === "TEACHER"
        ? (
            await prisma.classroom.findMany({
              where: { teacherId: user.id, isArchived: false },
              select: { id: true },
            })
          ).map((c) => c.id)
        : [];
    const taughtMemberIds =
      user.role === "TEACHER"
        ? await getTeacherClassroomMemberIds(user.id, taughtClassroomIds)
        : [];
    const teacherStudentScope =
      taughtMemberIds.length > 0
        ? { OR: [{ assignedTeacherId: user.id }, { id: { in: taughtMemberIds } }] }
        : { assignedTeacherId: user.id };

    const [
      classrooms,
      classroomCount,
      totalStudents,
      onlineStudents,
      inactiveStudents,
      upcomingTeacherSessions,
      pendingSubs,
      pendingCounts,
      pendingAttempts,
      gradedAgg,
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
        user.role === "TEACHER"
          ? Promise.resolve(taughtClassroomIds.length)
          : prisma.classroom.count({ where: classroomWhere }),
        prisma.user.count({
          where:
            user.role === "ADMIN"
              ? { role: "STUDENT", isActive: true }
              : {
                  role: "STUDENT",
                  isActive: true,
                  ...teacherStudentScope,
                },
        }),
        prisma.user.findMany({
          where: {
            role: "STUDENT",
            isActive: true,
            lastSeenAt: { gte: onlineCutoff },
            ...(user.role === "TEACHER" ? teacherStudentScope : {}),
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
              ...(user.role === "TEACHER" ? [teacherStudentScope] : []),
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
            startsAt: { gte: sessionStartFloor },
            endsAt: { gte: nowDate },
            ...(user.role === "ADMIN"
              ? { OR: [{ classroomId: null }, { classroom: { isArchived: false } }] }
              : {
                  OR: [
                    ...(taughtClassroomIds.length > 0
                      ? [{ classroomId: { in: taughtClassroomIds } }]
                      : []),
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
        getPendingGradingCounts(user.id, user.role),
        prisma.ieltsAttempt.findMany({
          where: {
            status: { in: ["SUBMITTED", "IN_REVIEW"] },
            ...(user.role === "TEACHER" ? teacherOwnedIeltsAttemptWhere(user.id) : {}),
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
        prisma.ieltsAttempt.aggregate({
          where: {
            status: "GRADED",
            ...(user.role === "TEACHER" ? teacherOwnedIeltsAttemptWhere(user.id) : {}),
          },
          _avg: {
            listeningBand: true,
            readingBand: true,
            writingBand: true,
            speakingBand: true,
            overallBand: true,
          },
          _count: { _all: true },
        }),
        prisma.exercise.count({
          where: user.role === "ADMIN" ? {} : { authorId: user.id },
        }),
      ]);

    const { pendingSubCount, pendingAttemptCount } = pendingCounts;
    const gradedAttemptCount = gradedAgg._count._all;
    const roundBand = (val: number | null) =>
      typeof val === "number" ? Number(val.toFixed(1)) : 0;

    const skillData =
      gradedAttemptCount > 0
        ? [
            { skill: t.ielts.skillListening, band: roundBand(gradedAgg._avg.listeningBand) },
            { skill: t.ielts.skillReading, band: roundBand(gradedAgg._avg.readingBand) },
            { skill: t.ielts.skillWriting, band: roundBand(gradedAgg._avg.writingBand) },
            { skill: t.ielts.skillSpeaking, band: roundBand(gradedAgg._avg.speakingBand) },
          ]
        : [];

    const overallAvg =
      gradedAttemptCount > 0 && gradedAgg._avg.overallBand != null
        ? gradedAgg._avg.overallBand.toFixed(1)
        : "—";

    return (
      <div className="space-y-6">
        <PageHeader
          eyebrow={user.role === "ADMIN" ? t.roles.workspaceAdmin : t.roles.workspaceTeacher}
          title={`${t.dashboard.welcomeTeacher}, ${getGreetingName(user.name, locale)}`}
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
                className="vibe-btn-primary"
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
            hint={`${gradedAttemptCount} IELTS`}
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

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-5">
          <div className="min-w-0 space-y-6 lg:col-span-3">
            <Card variation="outlined" padding="1.25rem">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                <Heading level={5} className="font-bold">
                  {t.dashboard.needsFeedback}
                </Heading>
                <Link
                  href="/grading"
                  className="vibe-link inline-flex min-h-[40px] items-center text-xs sm:min-h-0"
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
                  className="vibe-link inline-flex min-h-[40px] items-center text-xs sm:min-h-0"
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
            <Card variation="outlined" padding="1.25rem">
                <div className="mb-3 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Calendar className="h-4 w-4 text-vibe-secondary" />
                    <Heading level={5} className="font-bold">
                      {t.classrooms.upcomingClasses}
                    </Heading>
                  </div>
                  <Link
                    href="/schedule"
                    className="vibe-link inline-flex min-h-[40px] items-center text-xs sm:min-h-0"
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
                            className="vibe-btn-primary vibe-btn-sm"
                          >
                            <Video className="h-3.5 w-3.5" />
                            {t.classrooms.joinMeeting}
                            <ExternalLink className="h-3 w-3" />
                          </a>
                        )}
                      </div>
                    ))}
                  </div>
                )}
            </Card>

            {/* Inactive Students (5+ days) Nudge */}
            {inactiveStudents.length > 0 && (
              <Card variation="outlined" padding="1.25rem">
                  <div className="mb-3 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <UserX className="h-4 w-4 text-amber-600 dark:text-amber-400" />
                      <Heading level={5} className="font-bold">
                        {t.dashboard.inactiveStudentsTitle}
                      </Heading>
                    </div>
                    <Badge size="small" variation="warning" className="shrink-0 whitespace-nowrap">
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
                          <UserAvatar
                            name={st.name}
                            avatarFileId={st.avatarFileId}
                            avatarColor={st.avatarColor}
                            size="sm"
                          />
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
  const visibleExerciseWhere = {
    status: "PUBLISHED",
    OR: [
      { audienceScope: "ALL" },
      { audienceScope: "DIRECT_STUDENT", audienceStudentId: user.id },
      ...(studentCtx.classroomIds.length > 0
        ? [{ audienceScope: "CLASSROOM", audienceClassroomId: { in: studentCtx.classroomIds } }]
        : []),
      ...(studentCtx.isIeltsStudent
        ? [{ audienceScope: "IELTS_STUDENTS" }]
        : [{ audienceScope: { in: ["COMMUNICATION_STUDENTS", "GENERAL_STUDENTS"] } }]),
    ],
  };
  const nowDate = new Date();
  const studentSessionStartFloor = new Date(nowDate.getTime() - 24 * 60 * 60 * 1000);
  const fourteenDaysAgo = new Date(nowDate.getTime() - 14 * 24 * 3600 * 1000);

  const [
    settings,
    meProfile,
    pendingRequests,
    rawUpcomingAssignments,
    upcomingStudentSessions,
    recentVocabLogs,
    attempts,
    rawRecentSubs,
    returnedFeedbackCount,
    todoCount,
  ] =
    await Promise.all([
      getSiteSettings(),
      prisma.user.findUnique({
        where: { id: user.id },
        select: { weeklyReviewGoal: true, weeklyDaysGoal: true },
      }),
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
        where: {
          AND: [assignedWhere, { exercise: visibleExerciseWhere }],
        },
        orderBy: [{ dueAt: "asc" }, { createdAt: "desc" }],
        take: 12,
        select: {
          id: true,
          title: true,
          dueAt: true,
          exerciseId: true,
          classroom: { select: { title: true } },
          exercise: {
            select: {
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
            select: { id: true, status: true, overallScore: true, maxScore: true },
          },
        },
      }),
      prisma.classroomSession.findMany({
        where: {
          startsAt: { gte: studentSessionStartFloor },
          endsAt: { gte: nowDate },
          OR: [
            { studentId: user.id },
            ...(studentCtx.classroomIds.length > 0
              ? [{ classroomId: { in: studentCtx.classroomIds } }]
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
            { exercise: visibleExerciseWhere },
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

  const memberships = studentCtx.memberships ?? [];
  const assignedTeacher = studentCtx.assignedTeacherName
    ? { name: studentCtx.assignedTeacherName }
    : null;
  const upcomingAssignments = rawUpcomingAssignments
    .filter((a) => canStudentAccessExerciseByAudience(user, a.exercise, studentCtx))
    .slice(0, 6);
  const recentSubs = rawRecentSubs.map((s) => ({
    ...s,
    overallScore: s.status === "GRADED" ? s.overallScore : null,
    maxScore: s.status === "GRADED" ? s.maxScore : null,
  }));

  const studentGoalStats = computeStudyStreaks(
    recentVocabLogs.map((l) => l.reviewedAt),
    nowDate,
    14,
    undefined,
    settings.timezone,
  );

  const gradedAttempts = attempts.filter((a) => a.status === "GRADED");
  const latestBand =
    gradedAttempts.filter((a) => a.overallBand != null).at(-1)?.overallBand ?? null;
  const chartData = gradedAttempts.map((a, idx) => ({
    label: `${t.profile.testLabel} ${idx + 1}`,
    overall: a.overallBand,
    listening: a.listeningBand,
    reading: a.readingBand,
    writing: a.writingBand,
    speaking: a.speakingBand,
  }));

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={t.roles.workspaceStudent}
        title={`${t.dashboard.hiStudent}, ${getGreetingName(user.name, locale)}`}
        subtitle={hasIeltsAccess ? t.dashboard.studentSubtitle : t.dashboard.studentSubtitleGeneral}
        actions={
          <>
            <Link
              href="/classrooms"
              className="vibe-btn-secondary"
            >
              {memberships.length > 0 ? t.dashboard.myClassroom : t.dashboard.joinClassroom}
            </Link>
            {hasIeltsAccess ? (
              <Link
                href="/ielts"
                className="vibe-btn-primary"
              >
                {t.dashboard.startIeltsPractice}
                <ArrowRight className="h-4 w-4" />
              </Link>
            ) : (
              <Link
                href="/exercises"
                className="vibe-btn-primary"
              >
                {t.ielts.goToExercises}
                <ArrowRight className="h-4 w-4" />
              </Link>
            )}
          </>
        }
      />

      {pendingRequests.length > 0 && (
        <div className="rounded-xl border border-amber-300/70 bg-amber-50 px-4 py-3 text-xs text-amber-900 dark:border-amber-800/60 dark:bg-amber-950/40 dark:text-amber-200">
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

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-5">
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
                    {attempts.toReversed().slice(0, 8).map((a) => (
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
                          {a.status === "GRADED" && a.overallBand != null && (
                            <BandBadge band={a.overallBand} label={t.reports.bandPrefix} />
                          )}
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
                  className="vibe-link inline-flex min-h-[40px] items-center text-xs sm:min-h-0"
                >
                  {t.dashboard.viewAll}
                </Link>
              </div>
              <Text variation="tertiary" fontSize="0.875rem" className="block">
                {t.exercises.studentSubtitle}
              </Text>
              <Link
                href="/exercises"
                className="vibe-btn-secondary mt-4"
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
            <Card variation="outlined" padding="1.25rem">
                <div className="mb-3 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Calendar className="h-4 w-4 text-vibe-secondary" />
                    <Heading level={5} className="font-bold">
                      {t.classrooms.upcomingClasses}
                    </Heading>
                  </div>
                  <Link
                    href="/schedule"
                    className="vibe-link inline-flex min-h-[40px] items-center text-xs sm:min-h-0"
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
                          className="vibe-btn-primary vibe-btn-sm"
                        >
                          <Video className="h-3.5 w-3.5" />
                          {t.classrooms.joinMeeting}
                          <ExternalLink className="h-3 w-3" />
                        </a>
                      )}
                    </div>
                  ))}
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
                    prefetch={false}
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
                    {s.status === "GRADED" ? (
                      <span className="shrink-0 font-mono font-tabular text-xs font-bold text-vibe-brand">
                        {s.overallScore ?? "—"}/{s.maxScore ?? "—"}
                      </span>
                    ) : (
                      <StatusBadge status={s.status} />
                    )}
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
