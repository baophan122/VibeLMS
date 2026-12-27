import Link from "next/link";
import {
  Users,
  ClipboardCheck,
  Award,
  BookOpen,
  ArrowRight,
  Clock,
  TrendingUp,
} from "lucide-react";
import { Card, Heading, Text, Badge } from "@/components/ui/amplify";
import { prisma } from "@/lib/db";
import { requireUserPage } from "@/lib/auth/guards";
import { PageHeader, StatCard, BandBadge, StatusBadge } from "@/components/ui";
import { BandTrajectoryChart, SkillBarChart } from "@/components/charts/AnalyticsCharts";
import { formatDateShort } from "@/lib/utils";

export default async function DashboardPage() {
  const user = await requireUserPage();

  if (user.role === "TEACHER" || user.role === "ADMIN") {
    const classroomWhere = user.role === "ADMIN" ? {} : { teacherId: user.id };
    const [classrooms, pendingSubs, pendingAttempts, gradedAttempts, exerciseCount] =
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
        prisma.exerciseSubmission.findMany({
          where: {
            status: { in: ["SUBMITTED", "IN_REVIEW"] },
            ...(user.role === "TEACHER"
              ? { assignment: { classroom: { teacherId: user.id } } }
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
            { skill: "Listening", band: avgOf(gradedAttempts.map((a) => a.listeningBand)) },
            { skill: "Reading", band: avgOf(gradedAttempts.map((a) => a.readingBand)) },
            { skill: "Writing", band: avgOf(gradedAttempts.map((a) => a.writingBand)) },
            { skill: "Speaking", band: avgOf(gradedAttempts.map((a) => a.speakingBand)) },
          ]
        : [];

    const totalStudents = classrooms.reduce((s, c) => s + c._count.members, 0);
    const overallAvg =
      gradedAttempts.length > 0
        ? avgOf(gradedAttempts.map((a) => a.overallBand)).toFixed(1)
        : "—";

    return (
      <div>
        <PageHeader
          eyebrow={user.role === "ADMIN" ? "System Overview" : "Instructor Hub"}
          title={`Welcome back, ${user.name.split(" ")[0]}`}
          subtitle="Track pending essays, manage English cohorts, and monitor average IELTS bands."
          actions={
            <>
              <Link
                href="/exercises/new"
                className="vibe-btn-secondary"
              >
                New Exercise
              </Link>
              <Link
                href="/grading"
                className="vibe-btn-primary px-4 py-2 text-sm"
              >
                Open Grading Queue
                <ArrowRight className="h-4 w-4" />
              </Link>
            </>
          }
        />

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <StatCard
            label="Active Classrooms"
            value={classrooms.length}
            hint={`${totalStudents} enrolled student${totalStudents === 1 ? "" : "s"}`}
            icon={<Users className="h-5 w-5" />}
            accentColor="#1D4E89"
          />
          <StatCard
            label="Pending Grading"
            value={pendingSubs.length + pendingAttempts.length}
            hint={`${pendingAttempts.length} IELTS · ${pendingSubs.length} exercise${pendingSubs.length === 1 ? "" : "s"}`}
            icon={<ClipboardCheck className="h-5 w-5" />}
            accentColor="#D97706"
          />
          <StatCard
            label="Average Overall Band"
            value={overallAvg}
            hint={`${gradedAttempts.length} graded mock exam${gradedAttempts.length === 1 ? "" : "s"}`}
            icon={<Award className="h-5 w-5" />}
            accentColor="#0E7490"
          />
          <StatCard
            label="Exercise Library"
            value={exerciseCount}
            hint="Reusable across classrooms"
            icon={<BookOpen className="h-5 w-5" />}
            accentColor="#059669"
          />
        </div>

        <div className="mt-6 grid gap-6 lg:grid-cols-5">
          <div className="space-y-6 lg:col-span-3">
            <Card variation="outlined" padding="1.25rem">
              <div className="mb-4 flex items-center justify-between">
                <Heading level={5} className="font-bold">
                  Needs Your Feedback
                </Heading>
                <Link
                  href="/grading"
                  className="text-xs font-semibold text-[#1D4E89] hover:underline dark:text-[#60A5FA]"
                >
                  View all
                </Link>
              </div>
              {pendingSubs.length === 0 && pendingAttempts.length === 0 ? (
                <Text variation="tertiary" fontSize="0.875rem">
                  Every submission has been graded. Great work!
                </Text>
              ) : (
                <div className="divide-y divide-vibe-border">
                  {pendingAttempts.map((a) => (
                    <Link
                      key={a.id}
                      href={`/grading/ielts/${a.id}`}
                      className="flex items-center justify-between gap-3 py-3 transition hover:bg-vibe-muted/50"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <Badge size="small" variation="info">
                            IELTS
                          </Badge>
                          <span className="truncate text-sm font-bold text-vibe-ink">
                            {a.student.name}
                          </span>
                        </div>
                        <div className="mt-0.5 truncate text-xs text-vibe-sub">
                          {a.test.title} · L:{a.listeningBand?.toFixed(1) ?? "—"} R:{a.readingBand?.toFixed(1) ?? "—"}
                        </div>
                      </div>
                      <StatusBadge status={a.status} />
                    </Link>
                  ))}
                  {pendingSubs.map((s) => (
                    <Link
                      key={s.id}
                      href={`/grading/exercise/${s.id}`}
                      className="flex items-center justify-between gap-3 py-3 transition hover:bg-vibe-muted/50"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <Badge size="small">Exercise</Badge>
                          <span className="truncate text-sm font-bold text-vibe-ink">
                            {s.student.name}
                          </span>
                        </div>
                        <div className="mt-0.5 truncate text-xs text-vibe-sub">
                          {s.assignment.title} · {s.assignment.classroom.title}
                        </div>
                      </div>
                      <StatusBadge status={s.status} />
                    </Link>
                  ))}
                </div>
              )}
            </Card>

            <Card variation="outlined" padding="1.25rem">
              <div className="mb-4 flex items-center justify-between">
                <Heading level={5} className="font-bold">
                  Your Classrooms
                </Heading>
                <Link
                  href="/classrooms"
                  className="text-xs font-semibold text-[#1D4E89] hover:underline dark:text-[#60A5FA]"
                >
                  Manage all
                </Link>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                {classrooms.map((c) => (
                  <Link
                    key={c.id}
                    href={`/classrooms/${c.id}`}
                    className="rounded-xl border border-vibe-border bg-vibe-canvas p-4 transition hover:border-[#1D4E89]"
                  >
                    <div className="flex items-center justify-between">
                      <span
                        className="h-2.5 w-2.5 rounded-full"
                        style={{ backgroundColor: c.accentColor }}
                      />
                      <span className="rounded bg-vibe-surface px-2 py-0.5 font-mono text-[11px] font-bold text-vibe-sub">
                        {c.joinCode}
                      </span>
                    </div>
                    <div className="mt-2 font-bold text-vibe-ink">{c.title}</div>
                    <div className="mt-1 text-xs text-vibe-sub">
                      {c.levelLabel} · {c._count.members} students
                    </div>
                  </Link>
                ))}
              </div>
            </Card>
          </div>

          <div className="lg:col-span-2">
            <Card variation="outlined" padding="1.25rem">
              <Heading level={5} className="mb-1 font-bold">
                Cohort IELTS Averages
              </Heading>
              <Text variation="tertiary" fontSize="0.8rem" marginBottom="1rem" className="block">
                Mean band scores across all graded mock exams.
              </Text>
              <SkillBarChart data={skillData} />
            </Card>
          </div>
        </div>
      </div>
    );
  }

  // Student Dashboard
  const [memberships, attempts, recentSubs] = await Promise.all([
    prisma.classroomMember.findMany({
      where: { studentId: user.id },
      include: {
        classroom: {
          include: {
            teacher: { select: { name: true } },
            assignments: {
              orderBy: { dueAt: "asc" },
              take: 5,
              select: {
                id: true,
                title: true,
                dueAt: true,
                exerciseId: true,
                submissions: {
                  where: { studentId: user.id },
                  orderBy: { attemptNumber: "desc" },
                  take: 1,
                  select: { id: true, status: true, overallScore: true, maxScore: true },
                },
              },
            },
            ieltsAssignments: {
              orderBy: { dueAt: "asc" },
              take: 3,
              select: { id: true, title: true, dueAt: true, testId: true },
            },
          },
        },
      },
    }),
    prisma.ieltsAttempt.findMany({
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
    }),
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
  ]);

  const gradedAttempts = attempts.filter((a) => a.status === "GRADED");
  const latestBand = gradedAttempts.at(-1)?.overallBand ?? null;
  const chartData = gradedAttempts.map((a, idx) => ({
    label: `Mock ${idx + 1}`,
    overall: a.overallBand,
    listening: a.listeningBand,
    reading: a.readingBand,
    writing: a.writingBand,
    speaking: a.speakingBand,
  }));

  return (
    <div>
      <PageHeader
        eyebrow="Student Learning Hub"
        title={`Hi, ${user.name.split(" ")[0]}`}
        subtitle="Jump into assigned exercises, practice full IELTS mock tests, and review teacher feedback."
        actions={
          <>
            <Link
              href="/classrooms"
              className="vibe-btn-secondary"
            >
              Join Classroom
            </Link>
            <Link
              href="/ielts"
              className="vibe-btn-primary px-4 py-2 text-sm"
            >
              Start IELTS Practice
              <ArrowRight className="h-4 w-4" />
            </Link>
          </>
        }
      />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <StatCard
            label="Latest Overall Band"
            value={latestBand != null ? latestBand.toFixed(1) : "—"}
            hint={`${gradedAttempts.length} graded mock exam${gradedAttempts.length === 1 ? "" : "s"}`}
            icon={<Award className="h-5 w-5" />}
            accentColor="#1D4E89"
          />
        <StatCard
          label="Enrolled Classrooms"
          value={memberships.length}
          hint="Active English cohorts"
          icon={<Users className="h-5 w-5" />}
          accentColor="#0E7490"
        />
        <StatCard
          label="IELTS Attempts"
          value={attempts.length}
          hint="Exam & Practice sessions"
          icon={<TrendingUp className="h-5 w-5" />}
          accentColor="#059669"
        />
        <StatCard
          label="Returned Feedback"
          value={recentSubs.length}
          hint="Annotated teacher reviews"
          icon={<BookOpen className="h-5 w-5" />}
          accentColor="#7C3AED"
        />
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-5">
        <div className="space-y-6 lg:col-span-3">
          <Card variation="outlined" padding="1.25rem">
            <Heading level={5} className="mb-1 font-bold">
              Band Score Trajectory
            </Heading>
            <Text variation="tertiary" fontSize="0.8rem" marginBottom="1rem" className="block">
              Track how your four IELTS skills improve across completed mock exams.
            </Text>
            <BandTrajectoryChart data={chartData} />
          </Card>

          <Card variation="outlined" padding="1.25rem">
            <Heading level={5} className="mb-3 font-bold">
              Recent IELTS Reports
            </Heading>
            {attempts.length === 0 ? (
              <Text variation="tertiary" fontSize="0.875rem">
                You haven&apos;t taken an IELTS mock test yet. Visit IELTS Practice to begin.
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
                    className="flex flex-wrap items-center justify-between gap-2 py-3 transition hover:bg-vibe-muted/40"
                  >
                    <div>
                      <div className="text-sm font-bold text-vibe-ink">{a.test.title}</div>
                      <div className="mt-0.5 text-xs text-vibe-sub">
                        {a.mode} Mode · {formatDateShort(a.startedAt)}
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      {a.overallBand != null && <BandBadge band={a.overallBand} label="Band" />}
                      <StatusBadge status={a.status} />
                    </div>
                  </Link>
                ))}
              </div>
            )}
          </Card>
        </div>

        <div className="space-y-6 lg:col-span-2">
          <Card variation="outlined" padding="1.25rem">
            <Heading level={5} className="mb-3 font-bold">
              Upcoming Work
            </Heading>
            <div className="space-y-3">
              {memberships.flatMap((m) =>
                m.classroom.assignments.map((a) => {
                  const sub = a.submissions[0];
                  return (
                    <Link
                      key={a.id}
                      href={
                        sub && (sub.status === "GRADED" || sub.status === "SUBMITTED")
                          ? `/submissions/${sub.id}`
                          : `/exercises/${a.exerciseId}/submit?assignmentId=${a.id}`
                      }
                      className="block rounded-lg border border-vibe-border bg-vibe-canvas p-3 transition hover:border-[#1D4E89]"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate text-sm font-bold text-vibe-ink">{a.title}</span>
                        {sub ? <StatusBadge status={sub.status} /> : <Badge size="small">To do</Badge>}
                      </div>
                      <div className="mt-1 flex items-center gap-1.5 text-xs text-vibe-sub">
                        <Clock className="h-3.5 w-3.5" />
                        <span>{formatDateShort(a.dueAt)}</span>
                      </div>
                    </Link>
                  );
                }),
              )}
              {memberships.length === 0 && (
                <Text variation="tertiary" fontSize="0.85rem">
                  Join a classroom using code <span className="font-mono font-bold">IELTS7</span> to see assigned work.
                </Text>
              )}
            </div>
          </Card>

          <Card variation="outlined" padding="1.25rem">
            <Heading level={5} className="mb-3 font-bold">
              Latest Graded Feedback
            </Heading>
            {recentSubs.length === 0 ? (
              <Text variation="tertiary" fontSize="0.85rem">
                Graded exercises and teacher notes will appear here.
              </Text>
            ) : (
              <div className="divide-y divide-vibe-border">
                {recentSubs.map((s) => (
                  <Link
                    key={s.id}
                    href={`/submissions/${s.id}`}
                    className="flex items-center justify-between py-2.5 text-sm hover:underline"
                  >
                    <span className="truncate font-semibold">{s.assignment.title}</span>
                    <span className="font-mono text-xs font-bold text-[#1D4E89] dark:text-[#60A5FA]">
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
