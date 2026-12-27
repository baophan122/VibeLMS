import Link from "next/link";
import { Award, TrendingUp, BookOpen } from "lucide-react";
import { Card, Heading } from "@/components/ui/amplify";
import { prisma } from "@/lib/db";
import { requireUserPage } from "@/lib/auth/guards";
import { PageHeader, StatCard, BandBadge, StatusBadge } from "@/components/ui";
import { BandTrajectoryChart, SkillRadarChart } from "@/components/charts/AnalyticsCharts";
import { formatDateShort } from "@/lib/utils";

export default async function StudentProgressPage() {
  const user = await requireUserPage();
  const [attempts, submissions] = await Promise.all([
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

  const trajectory = graded.map((a, i) => ({
    label: `Test ${i + 1}`,
    overall: a.overallBand,
    listening: a.listeningBand,
    reading: a.readingBand,
    writing: a.writingBand,
    speaking: a.speakingBand,
  }));

  const radar = [
    { skill: "Listening", band: avg(graded.map((a) => a.listeningBand)) },
    { skill: "Reading", band: avg(graded.map((a) => a.readingBand)) },
    { skill: "Writing", band: avg(graded.map((a) => a.writingBand)) },
    { skill: "Speaking", band: avg(graded.map((a) => a.speakingBand)) },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Personal Analytics"
        title="My Learning Progress"
        subtitle="Track your IELTS band trajectory, skill balance, and graded classroom exercises."
      />

      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard
          label="Best Overall Band"
          value={graded.length ? Math.max(...graded.map((a) => a.overallBand ?? 0)).toFixed(1) : "—"}
          icon={<Award className="h-5 w-5" />}
        />
        <StatCard
          label="Completed Mock Exams"
          value={graded.length}
          icon={<TrendingUp className="h-5 w-5" />}
          accentColor="#0E7490"
        />
        <StatCard
          label="Graded Exercises"
          value={submissions.length}
          icon={<BookOpen className="h-5 w-5" />}
          accentColor="#059669"
        />
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <Card variation="outlined" padding="1.25rem" className="lg:col-span-2">
          <Heading level={5} className="mb-3 font-bold">
            Band Trajectory Over Time
          </Heading>
          <BandTrajectoryChart data={trajectory} />
        </Card>
        <Card variation="outlined" padding="1.25rem">
          <Heading level={5} className="mb-3 font-bold">
            Average Skill Radar
          </Heading>
          <SkillRadarChart data={radar} />
        </Card>
      </div>

      <Card variation="outlined" padding="1.25rem">
        <Heading level={5} className="mb-3 font-bold">
          Mock Exam History
        </Heading>
        <div className="divide-y divide-vibe-border">
          {attempts.map((a) => (
            <Link
              key={a.id}
              href={`/ielts/attempts/${a.id}/report`}
              className="flex flex-wrap items-center justify-between gap-2 py-3 hover:bg-vibe-muted/40"
            >
              <div>
                <div className="text-sm font-bold">{a.test.title}</div>
                <div className="text-xs text-vibe-sub">{formatDateShort(a.startedAt)}</div>
              </div>
              <div className="flex items-center gap-2">
                <BandBadge band={a.overallBand} label="Overall" />
                <StatusBadge status={a.status} />
              </div>
            </Link>
          ))}
        </div>
      </Card>
    </div>
  );
}
