import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Users, Award, ClipboardCheck } from "lucide-react";
import { Card, Heading, Text } from "@/components/ui/amplify";
import { prisma } from "@/lib/db";
import { requireRolePage } from "@/lib/auth/guards";
import { PageHeader, StatCard } from "@/components/ui";
import { SkillBarChart } from "@/components/charts/AnalyticsCharts";

export default async function ClassroomAnalyticsPage({
  params,
}: {
  params: Promise<{ classroomId: string }>;
}) {
  const user = await requireRolePage(["TEACHER", "ADMIN"]);
  const { classroomId } = await params;

  const classroom = await prisma.classroom.findUnique({
    where: { id: classroomId },
    select: {
      id: true,
      title: true,
      teacherId: true,
      _count: { select: { members: true } },
      assignments: {
        select: {
          id: true,
          title: true,
          submissions: { select: { status: true, overallScore: true, maxScore: true } },
        },
      },
      ieltsAssignments: {
        select: {
          title: true,
          attempts: {
            where: { status: { in: ["SUBMITTED", "IN_REVIEW", "GRADED"] } },
            select: {
              status: true,
              listeningBand: true,
              readingBand: true,
              writingBand: true,
              speakingBand: true,
              overallBand: true,
              responses: {
                where: { skill: { in: ["LISTENING", "READING"] } },
                select: {
                  autoIsCorrect: true,
                  autoScore: true,
                  overrideScore: true,
                  skill: true,
                  question: {
                    select: {
                      id: true,
                      questionNumber: true,
                      type: true,
                      prompt: true,
                      points: true,
                    },
                  },
                },
              },
            },
          },
        },
      },
    },
  });
  if (!classroom) notFound();
  if (user.role !== "ADMIN" && classroom.teacherId !== user.id) notFound();

  const allAttempts = classroom.ieltsAssignments.flatMap((ia) => ia.attempts);
  const attempts = allAttempts.filter((a) => a.status === "GRADED");
  const avgOf = (vals: Array<number | null>) => {
    const nums = vals.filter((v): v is number => typeof v === "number");
    return nums.length ? Number((nums.reduce((a, b) => a + b, 0) / nums.length).toFixed(1)) : 0;
  };

  // Aggregate per-question accuracy across objective Listening & Reading responses
  const itemStatsMap = new Map<
    string,
    {
      questionId: string;
      questionNumber: number | null;
      skill: string;
      type: string;
      prompt: string;
      correct: number;
      total: number;
    }
  >();
  for (const att of allAttempts) {
    for (const r of att.responses) {
      const q = r.question;
      const isGraded = r.overrideScore != null || r.autoIsCorrect != null;
      if (!isGraded) continue;
      const isCorrect =
        r.overrideScore != null ? r.overrideScore > 0 : Boolean(r.autoIsCorrect);
      const entry = itemStatsMap.get(q.id) ?? {
        questionId: q.id,
        questionNumber: q.questionNumber,
        skill: r.skill,
        type: q.type,
        prompt: q.prompt,
        correct: 0,
        total: 0,
      };
      entry.total += 1;
      if (isCorrect) entry.correct += 1;
      itemStatsMap.set(q.id, entry);
    }
  }
  const mostMissed = [...itemStatsMap.values()]
    .map((e) => ({
      ...e,
      accuracyPct: e.total > 0 ? Math.round((e.correct / e.total) * 100) : 0,
    }))
    .sort((a, b) => a.accuracyPct - b.accuracyPct || b.total - a.total)
    .slice(0, 12);

  const skillData =
    attempts.length > 0
      ? [
          { skill: "Listening", band: avgOf(attempts.map((a) => a.listeningBand)) },
          { skill: "Reading", band: avgOf(attempts.map((a) => a.readingBand)) },
          { skill: "Writing", band: avgOf(attempts.map((a) => a.writingBand)) },
          { skill: "Speaking", band: avgOf(attempts.map((a) => a.speakingBand)) },
        ]
      : [];

  return (
    <div>
      <Link
        href={`/classrooms/${classroomId}`}
        className="mb-3 inline-flex items-center gap-1.5 text-xs font-semibold text-vibe-sub hover:text-vibe-ink"
      >
        <ArrowLeft className="h-3.5 w-3.5" /> Back to {classroom.title}
      </Link>
      <PageHeader
        eyebrow="Analytics"
        title="Cohort Performance"
        subtitle="Average IELTS band scores and exercise completion metrics."
      />

      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard
          label="Students"
          value={classroom._count.members}
          icon={<Users className="h-5 w-5" />}
        />
        <StatCard
          label="Graded Mock Exams"
          value={attempts.length}
          icon={<Award className="h-5 w-5" />}
          accentColor="#0E7490"
        />
        <StatCard
          label="Mean Overall Band"
          value={attempts.length ? avgOf(attempts.map((a) => a.overallBand)).toFixed(1) : "—"}
          icon={<ClipboardCheck className="h-5 w-5" />}
          accentColor="#059669"
        />
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <Card variation="outlined" padding="1.25rem">
          <Heading level={5} className="mb-3 font-bold">
            Average Band by Skill
          </Heading>
          <SkillBarChart data={skillData} />
        </Card>
        <Card variation="outlined" padding="1.25rem">
          <Heading level={5} className="mb-3 font-bold">
            Assignment Completion
          </Heading>
          <div className="space-y-3">
            {classroom.assignments.map((a) => {
              const submitted = a.submissions.filter((s) => s.status !== "IN_PROGRESS").length;
              const pct = classroom._count.members > 0
                ? Math.round((submitted / classroom._count.members) * 100)
                : 0;
              return (
                <div key={a.id}>
                  <div className="mb-1 flex justify-between text-xs font-semibold">
                    <span>{a.title}</span>
                    <span className="font-mono text-vibe-sub">
                      {submitted}/{classroom._count.members} ({pct}%)
                    </span>
                  </div>
                  <div className="h-2 overflow-hidden rounded-full bg-vibe-muted">
                    <div
                      className="h-full rounded-full bg-[#1D4E89]"
                      style={{ width: `${Math.min(100, pct)}%` }}
                    />
                  </div>
                </div>
              );
            })}
            {classroom.assignments.length === 0 && (
              <Text variation="tertiary" fontSize="0.85rem">
                No exercises assigned yet.
              </Text>
            )}
          </div>
        </Card>
      </div>

      <Card variation="outlined" padding="1.25rem" className="mt-6 overflow-x-auto">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <Heading level={5} className="font-bold">
              Most Missed IELTS Objective Questions
            </Heading>
            <Text variation="tertiary" fontSize="0.8rem">
              Listening &amp; Reading items sorted lowest accuracy first to guide review sessions.
            </Text>
          </div>
          <span className="font-mono text-xs text-vibe-dim">
            {itemStatsMap.size} tracked items
          </span>
        </div>

        {mostMissed.length === 0 ? (
          <Text variation="tertiary" fontSize="0.85rem">
            Objective item-level accuracy will appear once students submit an assigned IELTS mock test.
          </Text>
        ) : (
          <table className="w-full min-w-[600px] border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-vibe-border text-[11px] font-bold uppercase tracking-wider text-vibe-dim">
                <th className="py-2 pr-3">Item</th>
                <th className="py-2 pr-3">Skill</th>
                <th className="py-2 pr-3">Type</th>
                <th className="py-2 pr-3">Question</th>
                <th className="py-2 pr-3">Correct</th>
                <th className="py-2">Accuracy</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-vibe-border">
              {mostMissed.map((item) => (
                <tr key={item.questionId}>
                  <td className="py-2.5 pr-3 font-mono font-bold text-vibe-ink">
                    Q{item.questionNumber ?? "—"}
                  </td>
                  <td className="py-2.5 pr-3 font-semibold text-vibe-sub">{item.skill}</td>
                  <td className="py-2.5 pr-3 font-mono text-[10px] text-vibe-dim">
                    {item.type.replace(/_/g, " ")}
                  </td>
                  <td className="max-w-xs truncate py-2.5 pr-3 text-vibe-ink">{item.prompt}</td>
                  <td className="py-2.5 pr-3 font-mono text-vibe-sub">
                    {item.correct}/{item.total}
                  </td>
                  <td className="py-2.5">
                    <div className="flex items-center gap-2">
                      <div className="h-1.5 w-20 overflow-hidden rounded-full bg-vibe-muted">
                        <div
                          className={`h-full rounded-full ${
                            item.accuracyPct >= 75
                              ? "bg-emerald-600"
                              : item.accuracyPct >= 50
                                ? "bg-amber-500"
                                : "bg-rose-600"
                          }`}
                          style={{ width: `${item.accuracyPct}%` }}
                        />
                      </div>
                      <span className="font-mono font-bold text-vibe-ink">{item.accuracyPct}%</span>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>
    </div>
  );
}
