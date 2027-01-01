import Link from "next/link";
import { notFound } from "next/navigation";
import { Users, Award, ClipboardCheck, BookOpen } from "lucide-react";
import { Card, Heading, Text } from "@/components/ui/amplify";
import { prisma } from "@/lib/db";
import { requireRolePage } from "@/lib/auth/guards";
import { getServerMessages } from "@/lib/i18n/server";
import { computeClassroomVocabSummary } from "@/lib/vocab/teacher-progress";
import { getVocabLogLookbackDate } from "@/lib/vocab/streak";
import { PageHeader, StatCard } from "@/components/ui";
import { SkillBarChart } from "@/components/charts/AnalyticsCharts";
import { formatDateShort, getInitials } from "@/lib/utils";

export default async function ClassroomAnalyticsPage({
  params,
}: {
  params: Promise<{ classroomId: string }>;
}) {
  const [user, { t, locale }] = await Promise.all([
    requireRolePage(["TEACHER", "ADMIN"]),
    getServerMessages(),
  ]);
  const { classroomId } = await params;

  const classroom = await prisma.classroom.findUnique({
    where: { id: classroomId },
    select: {
      id: true,
      title: true,
      teacherId: true,
      _count: { select: { members: true } },
      members: {
        select: {
          student: {
            select: { id: true, name: true, email: true, avatarColor: true, avatarFileId: true },
          },
        },
      },
      assignments: {
        select: {
          id: true,
          title: true,
          submissions: { select: { studentId: true, status: true, overallScore: true, maxScore: true } },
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

  const studentIds = classroom.members.map((m) => m.student.id);
  const vocabDeckFilter = { OR: [{ classroomId }, { visibility: "PUBLIC_TEMPLATE" }] };
  const [vocabProgressRows, vocabReviewLogs] =
    studentIds.length > 0
      ? await Promise.all([
          prisma.vocabProgress.findMany({
            where: { userId: { in: studentIds }, card: { deck: vocabDeckFilter } },
            select: { userId: true, reps: true, isMastered: true, lastReviewAt: true },
          }),
          prisma.vocabReviewLog.findMany({
            where: {
              userId: { in: studentIds },
              deck: vocabDeckFilter,
              reviewedAt: { gte: getVocabLogLookbackDate() },
            },
            select: { userId: true, reviewedAt: true },
          }),
        ])
      : [[], []];

  const vocabSummary = computeClassroomVocabSummary({
    studentIds,
    progressRows: vocabProgressRows,
    reviewLogs: vocabReviewLogs,
  });
  const vocabLeaderboard = classroom.members
    .map((m) => ({
      student: m.student,
      stats: vocabSummary.byStudent.get(m.student.id) ?? {
        masteredCards: 0,
        studiedCards: 0,
        reviews7d: 0,
        currentStreak: 0,
        lastStudiedAt: null,
      },
    }))
    .sort(
      (a, b) =>
        b.stats.masteredCards - a.stats.masteredCards ||
        b.stats.reviews7d - a.stats.reviews7d ||
        a.student.name.localeCompare(b.student.name),
    );

  const allAttempts = classroom.ieltsAssignments.flatMap((ia) => ia.attempts);
  const attempts = allAttempts.filter((a) => a.status === "GRADED");
  const avgOrNull = (vals: Array<number | null>): number | null => {
    const nums = vals.filter((v): v is number => typeof v === "number");
    return nums.length ? Number((nums.reduce((a, b) => a + b, 0) / nums.length).toFixed(1)) : null;
  };
  const meanOverallBand = avgOrNull(attempts.map((a) => a.overallBand));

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

  const questionTypeLabels: Record<string, string> = {
    SINGLE_CHOICE: t.ielts.qTypeSingleChoice,
    MULTIPLE_CHOICE: t.ielts.qTypeMultipleChoice,
    TFNG: t.ielts.qTypeTfng,
    TRUE_FALSE_NOT_GIVEN: t.ielts.qTypeTfng,
    YNNG: t.ielts.qTypeYnng,
    YES_NO_NOT_GIVEN: t.ielts.qTypeYnng,
    MATCHING_HEADINGS: t.ielts.qTypeMatchingHeadings,
    MATCHING_INFO: t.ielts.qTypeMatchingInfo,
    FILL_BLANK: t.ielts.qTypeFillBlank,
    SHORT_ANSWER: t.ielts.qTypeShortAnswer,
    SENTENCE_COMPLETION: t.ielts.qTypeSentenceCompletion,
    SUMMARY_COMPLETION: t.ielts.qTypeSummaryCompletion,
    TABLE_COMPLETION: t.ielts.qTypeTableCompletion,
    DIAGRAM_LABEL: t.ielts.qTypeDiagramLabel,
    FREE_WRITING: t.ielts.qTypeFreeWriting,
    SPEAKING_AUDIO: t.ielts.qTypeSpeakingAudio,
  };

  const skillLabel = (skill: string) =>
    skill === "LISTENING"
      ? t.ielts.skillListening
      : skill === "READING"
        ? t.ielts.skillReading
        : skill === "WRITING"
          ? t.ielts.skillWriting
          : skill === "SPEAKING"
            ? t.ielts.skillSpeaking
            : skill;

  const skillData = (
    [
      { skill: t.ielts.skillListening, band: avgOrNull(attempts.map((a) => a.listeningBand)) },
      { skill: t.ielts.skillReading, band: avgOrNull(attempts.map((a) => a.readingBand)) },
      { skill: t.ielts.skillWriting, band: avgOrNull(attempts.map((a) => a.writingBand)) },
      { skill: t.ielts.skillSpeaking, band: avgOrNull(attempts.map((a) => a.speakingBand)) },
    ] as const
  ).filter((d): d is { skill: string; band: number } => d.band !== null);

  return (
    <div>
      <PageHeader
        eyebrow={t.classrooms.analyticsEyebrow}
        title={t.classrooms.analyticsTitle}
        subtitle={t.classrooms.analyticsSubtitle}
      />

      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard
          label={t.classrooms.studentsNav}
          value={classroom._count.members}
          icon={<Users className="h-5 w-5" />}
        />
        <StatCard
          label={t.classrooms.analyticsGradedMocks}
          value={attempts.length}
          icon={<Award className="h-5 w-5" />}
          accentColor="#0E7490"
        />
        <StatCard
          label={t.classrooms.analyticsMeanBand}
          value={meanOverallBand != null ? meanOverallBand.toFixed(1) : "—"}
          icon={<ClipboardCheck className="h-5 w-5" />}
          accentColor="#059669"
        />
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <Card variation="outlined" padding="1.25rem">
          <Heading level={5} className="mb-3 font-bold">
            {t.classrooms.analyticsAvgBySkill}
          </Heading>
          <SkillBarChart data={skillData} />
        </Card>
        <Card variation="outlined" padding="1.25rem">
          <Heading level={5} className="mb-3 font-bold">
            {t.classrooms.analyticsAssignmentCompletion}
          </Heading>
          <div className="space-y-3">
            {classroom.assignments.map((a) => {
              const enrolledSet = new Set(studentIds);
              const submittedStudents = new Set(
                a.submissions
                  .filter((s) => s.status !== "IN_PROGRESS" && enrolledSet.has(s.studentId))
                  .map((s) => s.studentId),
              );
              const submitted = submittedStudents.size;
              const pct = classroom._count.members > 0
                ? Math.min(100, Math.round((submitted / classroom._count.members) * 100))
                : 0;
              return (
                <div key={a.id}>
                  <div className="mb-1 flex items-start justify-between gap-2 text-xs font-semibold">
                    <span className="min-w-0 break-words">{a.title}</span>
                    <span className="shrink-0 font-mono text-vibe-sub">
                      {submitted}/{classroom._count.members} ({pct}%)
                    </span>
                  </div>
                  <div className="h-2 overflow-hidden rounded-full bg-vibe-muted">
                    <div
                      className="h-full rounded-full bg-[var(--vibe-primary,#1D4E89)]"
                      style={{ width: `${Math.min(100, pct)}%` }}
                    />
                  </div>
                </div>
              );
            })}
            {classroom.assignments.length === 0 && (
              <Text variation="tertiary" fontSize="0.85rem">
                {t.classrooms.noExercisesAssigned}
              </Text>
            )}
          </div>
        </Card>
      </div>

      <Card variation="outlined" padding="1.25rem" className="mt-6">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <Heading level={5} className="font-bold">
              {t.classrooms.analyticsMostMissedTitle}
            </Heading>
            <Text variation="tertiary" fontSize="0.8rem">
              {t.classrooms.analyticsMostMissedSub}
            </Text>
          </div>
          <span className="font-mono text-xs text-vibe-dim">
            {itemStatsMap.size} {t.classrooms.analyticsTrackedItems}
          </span>
        </div>

        {mostMissed.length === 0 ? (
          <Text variation="tertiary" fontSize="0.85rem">
            {t.classrooms.analyticsMostMissedEmpty}
          </Text>
        ) : (
          <div className="overflow-x-auto">
          <table className="w-full min-w-[600px] border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-vibe-border text-[11px] font-bold uppercase tracking-wider text-vibe-dim">
                <th className="py-2 pr-3">{t.classrooms.analyticsColItem}</th>
                <th className="py-2 pr-3">{t.classrooms.analyticsColSkill}</th>
                <th className="py-2 pr-3">{t.classrooms.analyticsColType}</th>
                <th className="py-2 pr-3">{t.classrooms.analyticsColQuestion}</th>
                <th className="py-2 pr-3">{t.classrooms.analyticsColCorrect}</th>
                <th className="py-2">{t.classrooms.analyticsColAccuracy}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-vibe-border">
              {mostMissed.map((item) => (
                <tr key={item.questionId}>
                  <td className="py-2.5 pr-3 font-mono font-bold text-vibe-ink">
                    {t.classrooms.analyticsItemPrefix}{item.questionNumber ?? "—"}
                  </td>
                  <td className="py-2.5 pr-3 font-semibold text-vibe-sub">{skillLabel(item.skill)}</td>
                  <td className="py-2.5 pr-3 text-[11px] font-medium text-vibe-dim">
                    {questionTypeLabels[item.type] ?? item.type.replace(/_/g, " ")}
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
          </div>
        )}
      </Card>

      <Card variation="outlined" padding="0" className="mt-6">
        <div className="p-4 sm:p-5">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <div>
              <Heading level={5} className="font-bold">
                {t.vocab.vocabOverviewTitle}
              </Heading>
              <Text variation="tertiary" fontSize="0.8rem">
                {t.vocab.vocabOverviewSub}
              </Text>
            </div>
            <BookOpen className="h-5 w-5 text-[#0E7490]" />
          </div>

          <div className="mb-5 grid grid-cols-1 gap-2.5 sm:grid-cols-3 sm:gap-3">
            <div className="rounded-lg border border-vibe-border bg-vibe-canvas p-3">
              <div className="break-words text-[11px] font-bold uppercase leading-snug tracking-wider text-vibe-dim">
                {t.vocab.colMastered}
              </div>
              <div className="mt-1 font-mono text-lg font-extrabold text-vibe-ink sm:text-xl">
                {vocabSummary.totals.totalMastered}
              </div>
            </div>
            <div className="rounded-lg border border-vibe-border bg-vibe-canvas p-3">
              <div className="break-words text-[11px] font-bold uppercase leading-snug tracking-wider text-vibe-dim">
                {t.vocab.avgMastered}
              </div>
              <div className="mt-1 font-mono text-lg font-extrabold text-vibe-ink sm:text-xl">
                {vocabSummary.totals.avgMasteredPerStudent}
              </div>
            </div>
            <div className="rounded-lg border border-vibe-border bg-vibe-canvas p-3">
              <div className="break-words text-[11px] font-bold uppercase leading-snug tracking-wider text-vibe-dim">
                {t.vocab.activeLearners7d}
              </div>
              <div className="mt-1 font-mono text-lg font-extrabold text-vibe-ink sm:text-xl">
                {vocabSummary.totals.activeStudents7d}/{classroom._count.members}
              </div>
            </div>
          </div>

          {vocabLeaderboard.length === 0 ? (
            <Text variation="tertiary" fontSize="0.85rem">
              {t.vocab.noStudentActivity}
            </Text>
          ) : (
            <>
              {/* Mobile stacked leaderboard cards */}
              <div className="divide-y divide-vibe-border md:hidden">
                {vocabLeaderboard.map(({ student, stats }) => (
                  <Link
                    key={student.id}
                    href={`/profile/${student.id}`}
                    className="block space-y-2 py-3"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex min-w-0 items-center gap-2">
                        {student.avatarFileId ? (
                          <img
                            src={`/api/files/${student.avatarFileId}`}
                            alt={student.name}
                            className="h-7 w-7 shrink-0 rounded-full border border-vibe-border object-cover"
                          />
                        ) : (
                          <div
                            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[11px] font-bold text-white"
                            style={{ backgroundColor: student.avatarColor }}
                          >
                            {getInitials(student.name)}
                          </div>
                        )}
                        <span className="truncate text-sm font-bold text-vibe-ink">
                          {student.name}
                        </span>
                      </div>
                      <span className="shrink-0 text-[11px] text-vibe-dim">
                        {stats.lastStudiedAt
                          ? formatDateShort(stats.lastStudiedAt, locale)
                          : t.vocab.neverStudied}
                      </span>
                    </div>
                    <div className="grid grid-cols-3 gap-2 rounded-lg border border-vibe-border bg-vibe-canvas p-2 text-center text-[11px]">
                      <div>
                        <div className="font-mono font-bold text-vibe-ink">
                          {stats.masteredCards}
                        </div>
                        <div className="text-[10px] text-vibe-dim">{t.vocab.colMastered}</div>
                      </div>
                      <div>
                        <div className="font-mono font-bold text-vibe-ink">{stats.reviews7d}</div>
                        <div className="text-[10px] text-vibe-dim">{t.vocab.colLast7d}</div>
                      </div>
                      <div>
                        <div className="font-mono font-bold text-vibe-ink">
                          {stats.currentStreak}
                          {t.vocab.daysShort}
                        </div>
                        <div className="text-[10px] text-vibe-dim">{t.vocab.colStreak}</div>
                      </div>
                    </div>
                  </Link>
                ))}
              </div>

              {/* Desktop table */}
              <div className="hidden overflow-x-auto md:block">
                <table className="w-full min-w-[540px] border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-vibe-border text-[11px] font-bold uppercase tracking-wider text-vibe-dim">
                      <th className="py-2 pr-3">{t.vocab.colStudent}</th>
                      <th className="py-2 pr-3">{t.vocab.colMastered}</th>
                      <th className="py-2 pr-3">{t.vocab.colLast7d}</th>
                      <th className="py-2 pr-3">{t.vocab.colStreak}</th>
                      <th className="py-2">{t.vocab.colLastStudied}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-vibe-border">
                    {vocabLeaderboard.map(({ student, stats }) => (
                      <tr key={student.id}>
                        <td className="py-2.5 pr-3">
                          <Link
                            href={`/profile/${student.id}`}
                            className="flex items-center gap-2 hover:underline"
                          >
                            {student.avatarFileId ? (
                              <img
                                src={`/api/files/${student.avatarFileId}`}
                                alt={student.name}
                                className="h-6 w-6 shrink-0 rounded-full border border-vibe-border object-cover"
                              />
                            ) : (
                              <div
                                className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[10px] font-bold text-white"
                                style={{ backgroundColor: student.avatarColor }}
                              >
                                {getInitials(student.name)}
                              </div>
                            )}
                            <span className="font-semibold text-vibe-ink">{student.name}</span>
                          </Link>
                        </td>
                        <td className="py-2.5 pr-3 font-mono font-bold text-vibe-ink">
                          {stats.masteredCards} {t.vocab.cardsUnit}
                        </td>
                        <td className="py-2.5 pr-3 font-mono text-vibe-sub">{stats.reviews7d}</td>
                        <td className="py-2.5 pr-3 font-mono text-vibe-sub">
                          {stats.currentStreak}
                          {t.vocab.daysShort}
                        </td>
                        <td className="py-2.5 text-vibe-sub">
                          {stats.lastStudiedAt ? formatDateShort(stats.lastStudiedAt, locale) : t.vocab.neverStudied}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      </Card>
    </div>
  );
}
