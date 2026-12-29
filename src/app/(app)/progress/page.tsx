import Link from "next/link";
import { Award, TrendingUp, BookOpen, Layers, Flame, CheckCircle2 } from "lucide-react";
import { Card, Heading } from "@/components/ui/amplify";
import { prisma } from "@/lib/db";
import { requireRolePage } from "@/lib/auth/guards";
import { userHasIeltsAccess } from "@/lib/auth/ielts-access";
import { getServerMessages } from "@/lib/i18n/server";
import { computeStudyStreaks, getVocabLogLookbackDate } from "@/lib/vocab/streak";
import { PageHeader, StatCard, BandBadge, StatusBadge } from "@/components/ui";
import { BandTrajectoryChart, SkillRadarChart } from "@/components/charts/AnalyticsCharts";
import { VocabActivityCard } from "@/components/vocab/VocabActivityCard";
import { formatDateShort } from "@/lib/utils";

export default async function StudentProgressPage() {
  const [user, { t, locale }] = await Promise.all([
    requireRolePage(["STUDENT"]),
    getServerMessages(),
  ]);
  const hasIeltsAccess = await userHasIeltsAccess(user);

  if (user.role === "STUDENT" && !hasIeltsAccess) {
    const subWhere = {
      studentId: user.id,
      status: { in: ["SUBMITTED", "IN_REVIEW", "GRADED"] },
    };
    const lookbackDate = getVocabLogLookbackDate();
    const [submissions, totalSubmissionsCount, scoredSubmissions, vocabMasteredCount, reviewLogs, totalReviewCount] = await Promise.all([
      prisma.exerciseSubmission.findMany({
        where: subWhere,
        orderBy: [{ gradedAt: "desc" }, { submittedAt: "desc" }],
        take: 20,
        select: {
          id: true,
          status: true,
          overallScore: true,
          maxScore: true,
          gradedAt: true,
          submittedAt: true,
          assignment: {
            select: { title: true, classroom: { select: { title: true } } },
          },
        },
      }),
      prisma.exerciseSubmission.count({ where: subWhere }),
      prisma.exerciseSubmission.findMany({
        where: {
          ...subWhere,
          overallScore: { not: null },
          maxScore: { gt: 0 },
        },
        select: { overallScore: true, maxScore: true },
      }),
      prisma.vocabProgress.count({ where: { userId: user.id, isMastered: true } }),
      prisma.vocabReviewLog.findMany({
        where: { userId: user.id, reviewedAt: { gte: lookbackDate } },
        orderBy: { reviewedAt: "asc" },
        select: { reviewedAt: true },
      }),
      prisma.vocabReviewLog.count({ where: { userId: user.id } }),
    ]);

    const avgPct = scoredSubmissions.length
      ? Math.round(
          (scoredSubmissions.reduce((sum, s) => sum + s.overallScore! / s.maxScore!, 0) /
            scoredSubmissions.length) *
            100,
        )
      : null;
    const streakStats = computeStudyStreaks(
      reviewLogs.map((l) => l.reviewedAt),
      new Date(),
      84,
      totalReviewCount,
    );

    return (
      <div className="space-y-5 sm:space-y-6">
        <PageHeader
          eyebrow={t.progress.eyebrow}
          title={t.progress.title}
          subtitle={t.progress.generalSubtitle}
        />

        <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
          <StatCard
            label={t.progress.gradedExercises}
            value={totalSubmissionsCount}
            icon={<BookOpen className="h-5 w-5" />}
            accentColor="#059669"
          />
          <StatCard
            label={t.progress.averageScoreLabel}
            value={avgPct != null ? `${avgPct}%` : "—"}
            icon={<CheckCircle2 className="h-5 w-5" />}
            accentColor="var(--vibe-primary, #1D4E89)"
          />
          <StatCard
            label={t.progress.vocabMasteredLabel}
            value={vocabMasteredCount}
            icon={<Layers className="h-5 w-5" />}
            accentColor="#7C3AED"
          />
          <StatCard
            label={t.progress.studyStreakLabel}
            value={`${streakStats.currentStreak}${t.vocab.daysShort}`}
            icon={<Flame className="h-5 w-5" />}
            accentColor="#D97706"
          />
        </div>

        <VocabActivityCard
          streakStats={streakStats}
          title={t.profile.vocabActivity}
          showIcon
        />

        <Card variation="outlined" padding="0">
          <div className="p-4 sm:p-5">
            <Heading level={5} className="mb-3 font-bold">
              {t.progress.recentGradedExercises}
            </Heading>
            {submissions.length === 0 ? (
              <p className="py-4 text-center text-sm text-vibe-sub">{t.profile.noExercisesYet}</p>
            ) : (
              <div className="divide-y divide-vibe-border">
                {submissions.map((s) => {
                  const activityDate = s.gradedAt ?? s.submittedAt;
                  return (
                    <Link
                      key={s.id}
                      href={`/submissions/${s.id}`}
                      className="-mx-2 flex items-center justify-between gap-3 rounded-lg px-2 py-3 transition hover:bg-vibe-muted/40"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-sm font-bold text-vibe-ink">
                          {s.assignment.title}
                        </div>
                        <div className="mt-0.5 truncate text-xs text-vibe-sub">
                          {s.assignment.classroom?.title ?? t.roles.oneOnOne}
                          {activityDate ? ` · ${formatDateShort(activityDate, locale)}` : ""}
                        </div>
                      </div>
                      {s.overallScore != null ? (
                        <span className="shrink-0 font-mono text-sm font-extrabold text-emerald-700 dark:text-emerald-400">
                          {s.overallScore}/{s.maxScore ?? "—"}
                        </span>
                      ) : (
                        <StatusBadge status={s.status} />
                      )}
                    </Link>
                  );
                })}
              </div>
            )}
          </div>
        </Card>
      </div>
    );
  }

  const subWhere = {
    studentId: user.id,
    status: { in: ["SUBMITTED", "IN_REVIEW", "GRADED"] },
  };
  const lookbackDate = getVocabLogLookbackDate();
  const [me, attempts, totalSubmissionsCount, reviewLogs, totalReviewCount] = await Promise.all([
    prisma.user.findUnique({ where: { id: user.id }, select: { targetBand: true } }),
    prisma.ieltsAttempt.findMany({
      where: { studentId: user.id },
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
    }),
    prisma.exerciseSubmission.count({ where: subWhere }),
    prisma.vocabReviewLog.findMany({
      where: { userId: user.id, reviewedAt: { gte: lookbackDate } },
      orderBy: { reviewedAt: "asc" },
      select: { reviewedAt: true },
    }),
    prisma.vocabReviewLog.count({ where: { userId: user.id } }),
  ]);

  const streakStats = computeStudyStreaks(
    reviewLogs.map((l) => l.reviewedAt),
    new Date(),
    84,
    totalReviewCount,
  );

  const graded = attempts.filter((a) => a.status === "GRADED");
  const avg = (vals: Array<number | null>) => {
    const nums = vals.filter((v): v is number => typeof v === "number");
    return nums.length ? Number((nums.reduce((a, b) => a + b, 0) / nums.length).toFixed(1)) : 0;
  };
  const bestOverall = graded.length ? Math.max(...graded.map((a) => a.overallBand ?? 0)) : null;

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

  return (
    <div className="space-y-5 sm:space-y-6">
      <PageHeader
        eyebrow={t.progress.eyebrow}
        title={t.progress.title}
        subtitle={t.progress.subtitle}
      />

      {me?.targetBand != null && (
        <Card variation="outlined" padding="0">
          <div className="p-3.5 sm:p-4">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-bold">
              <span>
                {t.profile.targetBandLabel}: Band {me.targetBand.toFixed(1)}
              </span>
              <span className="font-mono text-[var(--vibe-primary,#1D4E89)] dark:text-[#93C5FD]">
                {bestOverall != null
                  ? bestOverall >= me.targetBand
                    ? t.profile.goalReached
                    : `${(me.targetBand - bestOverall).toFixed(1)} ${t.profile.goalGap}`
                  : "—"}
              </span>
            </div>
            <div className="mt-2 h-2 overflow-hidden rounded-full bg-vibe-muted">
              <div
                className="h-full rounded-full bg-emerald-600 transition-all"
                style={{
                  width: `${bestOverall != null ? Math.min(100, Math.round((bestOverall / me.targetBand) * 100)) : 0}%`,
                }}
              />
            </div>
          </div>
        </Card>
      )}

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4">
        <StatCard
          label={t.progress.bestOverallBand}
          value={bestOverall != null ? bestOverall.toFixed(1) : "—"}
          icon={<Award className="h-5 w-5" />}
        />
        <StatCard
          label={t.progress.completedMockExams}
          value={graded.length}
          icon={<TrendingUp className="h-5 w-5" />}
          accentColor="#0E7490"
        />
        <div className="col-span-2 sm:col-span-1">
          <StatCard
            label={t.progress.gradedExercises}
            value={totalSubmissionsCount}
            icon={<BookOpen className="h-5 w-5" />}
            accentColor="#059669"
          />
        </div>
      </div>

      <VocabActivityCard
        streakStats={streakStats}
        title={t.profile.vocabActivity}
        showIcon
      />

      <div className="grid gap-5 sm:gap-6 lg:grid-cols-3">
        <Card variation="outlined" padding="0" className="lg:col-span-2">
          <div className="p-4 sm:p-5">
            <Heading level={5} className="mb-3 font-bold">
              {t.progress.bandTrajectory}
            </Heading>
            <BandTrajectoryChart
              data={trajectory}
              emptyText={t.profile.noChartData}
              labels={{
                overall: t.landing.overall,
                listening: t.ielts.skillListening,
                reading: t.ielts.skillReading,
                writing: t.ielts.skillWriting,
                speaking: t.ielts.skillSpeaking,
              }}
            />
          </div>
        </Card>
        <Card variation="outlined" padding="0">
          <div className="p-4 sm:p-5">
            <Heading level={5} className="mb-3 font-bold">
              {t.progress.skillRadar}
            </Heading>
            <SkillRadarChart data={radar} />
          </div>
        </Card>
      </div>

      <Card variation="outlined" padding="0">
        <div className="p-4 sm:p-5">
          <Heading level={5} className="mb-3 font-bold">
            {t.progress.mockExamHistory}
          </Heading>
          {attempts.length === 0 ? (
            <p className="py-4 text-center text-sm text-vibe-sub">{t.dashboard.noIeltsYet}</p>
          ) : (
            <div className="divide-y divide-vibe-border">
              {attempts.map((a) => (
                <Link
                  key={a.id}
                  href={a.status === "IN_PROGRESS" ? `/ielts/run/${a.id}` : `/ielts/attempts/${a.id}/report`}
                  className="-mx-2 flex items-center justify-between gap-3 rounded-lg px-2 py-3 transition hover:bg-vibe-muted/40"
                >
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-bold text-vibe-ink">{a.test.title}</div>
                    <div className="mt-0.5 text-xs text-vibe-sub">
                      {formatDateShort(a.startedAt, locale)}
                    </div>
                  </div>
                  <div className="flex shrink-0 flex-wrap items-center justify-end gap-1.5">
                    <BandBadge band={a.overallBand} label={t.landing.overall} />
                    <StatusBadge status={a.status} />
                  </div>
                </Link>
              ))}
            </div>
          )}
        </div>
      </Card>
    </div>
  );
}
