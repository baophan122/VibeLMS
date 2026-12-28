import Link from "next/link";
import { Award, TrendingUp, BookOpen } from "lucide-react";
import { Card, Heading } from "@/components/ui/amplify";
import { prisma } from "@/lib/db";
import { requireUserPage } from "@/lib/auth/guards";
import { getServerMessages } from "@/lib/i18n/server";
import { PageHeader, StatCard, BandBadge, StatusBadge } from "@/components/ui";
import { BandTrajectoryChart, SkillRadarChart } from "@/components/charts/AnalyticsCharts";
import { formatDateShort } from "@/lib/utils";

export default async function StudentProgressPage() {
  const [user, { t, locale }] = await Promise.all([requireUserPage(), getServerMessages()]);
  const [me, attempts, submissions] = await Promise.all([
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
    prisma.exerciseSubmission.findMany({
      where: { studentId: user.id, status: "GRADED" },
      orderBy: { gradedAt: "desc" },
      take: 10,
      select: {
        id: true,
        overallScore: true,
        maxScore: true,
        gradedAt: true,
        assignment: { select: { title: true } },
      },
    }),
  ]);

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
    <div className="space-y-6">
      <PageHeader
        eyebrow={t.progress.eyebrow}
        title={t.progress.title}
        subtitle={t.progress.subtitle}
      />

      {me?.targetBand != null && (
        <Card variation="outlined" padding="1rem">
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
        </Card>
      )}

      <div className="grid gap-4 sm:grid-cols-3">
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
        <StatCard
          label={t.progress.gradedExercises}
          value={submissions.length}
          icon={<BookOpen className="h-5 w-5" />}
          accentColor="#059669"
        />
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <Card variation="outlined" padding="1.25rem" className="lg:col-span-2">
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
        </Card>
        <Card variation="outlined" padding="1.25rem">
          <Heading level={5} className="mb-3 font-bold">
            {t.progress.skillRadar}
          </Heading>
          <SkillRadarChart data={radar} />
        </Card>
      </div>

      <Card variation="outlined" padding="1.25rem">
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
                href={`/ielts/attempts/${a.id}/report`}
                className="flex flex-wrap items-center justify-between gap-2 py-3 hover:bg-vibe-muted/40"
              >
                <div className="min-w-0">
                  <div className="truncate text-sm font-bold">{a.test.title}</div>
                  <div className="text-xs text-vibe-sub">{formatDateShort(a.startedAt, locale)}</div>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <BandBadge band={a.overallBand} label={t.landing.overall} />
                  <StatusBadge status={a.status} />
                </div>
              </Link>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}
