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
          attempts: {
            where: { status: "GRADED" },
            select: {
              listeningBand: true,
              readingBand: true,
              writingBand: true,
              speakingBand: true,
              overallBand: true,
            },
          },
        },
      },
    },
  });
  if (!classroom) notFound();
  if (user.role !== "ADMIN" && classroom.teacherId !== user.id) notFound();

  const attempts = classroom.ieltsAssignments.flatMap((ia) => ia.attempts);
  const avgOf = (vals: Array<number | null>) => {
    const nums = vals.filter((v): v is number => typeof v === "number");
    return nums.length ? Number((nums.reduce((a, b) => a + b, 0) / nums.length).toFixed(1)) : 0;
  };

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
    </div>
  );
}
