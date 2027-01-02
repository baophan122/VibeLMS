import Link from "next/link";
import { notFound } from "next/navigation";
import { Users, Award, ClipboardCheck, BookOpen, Headphones } from "lucide-react";
import { Card, Heading, Table, TableBody, TableCell, TableHead, TableRow, Text } from "@/components/ui/amplify";
import { prisma } from "@/lib/db";
import { requireRolePage } from "@/lib/auth/guards";
import { getServerMessages } from "@/lib/i18n/server";
import { pickCountUnit } from "@/lib/i18n/helpers";
import { getClassroomVocabSummary } from "@/lib/vocab/teacher-progress";
import { computeQuestionTypeBreakdown } from "@/lib/ielts/question-type-analytics";
import { PageHeader, StatCard, UserAvatar } from "@/components/ui";
import { SkillBarChart } from "@/components/charts/AnalyticsCharts";
import { QuestionTypeBreakdownCard } from "@/components/charts/QuestionTypeBreakdownCard";
import { formatDateShort } from "@/lib/utils";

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
      isIeltsClass: true,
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
          submissions: { select: { studentId: true, status: true } },
        },
      },
    },
  });
  if (!classroom) notFound();
  if (user.role !== "ADMIN" && classroom.teacherId !== user.id) notFound();

  const studentIds = classroom.members.map((m) => m.student.id);
  const enrolledSet = new Set(studentIds);
  const [vocabSummary, dictationRows, ieltsAgg, objectiveResponses] = await Promise.all([
    getClassroomVocabSummary({
      classroomId,
      isIeltsClass: classroom.isIeltsClass,
      studentIds,
    }),
    studentIds.length > 0
      ? prisma.dictationAttempt.findMany({
          where: { userId: { in: studentIds } },
          select: {
            userId: true,
            fileAssetId: true,
            bestAccuracy: true,
          },
        })
      : Promise.resolve([]),
    prisma.ieltsAttempt.aggregate({
      where: {
        assignment: { classroomId },
        status: "GRADED",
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
    prisma.ieltsResponse.findMany({
      where: {
        skill: { in: ["LISTENING", "READING"] },
        attempt: {
          assignment: { classroomId },
          status: { in: ["SUBMITTED", "IN_REVIEW", "GRADED"] },
        },
      },
      select: {
        autoIsCorrect: true,
        overrideScore: true,
        skill: true,
        question: {
          select: {
            id: true,
            questionNumber: true,
            type: true,
            points: true,
          },
        },
      },
    }),
  ]);

  const dictationStudentsSet = new Set(dictationRows.map((d) => d.userId));
  const dictationTracksSet = new Set(dictationRows.map((d) => d.fileAssetId));
  const dictationAvgBest =
    dictationRows.length > 0
      ? Math.round(
          dictationRows.reduce((sum, d) => sum + d.bestAccuracy, 0) / dictationRows.length,
        )
      : null;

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

  const gradedMocksCount = ieltsAgg._count._all;
  const roundBandOrNull = (v: number | null): number | null =>
    typeof v === "number" ? Number(v.toFixed(1)) : null;
  const meanOverallBand = roundBandOrNull(ieltsAgg._avg.overallBand);

  // Aggregate per-question accuracy across objective Listening & Reading responses
  // without loading bulk `prompt` text; fetch `prompt` only for the top 12 most-missed items.
  const itemStatsMap = new Map<
    string,
    {
      questionId: string;
      questionNumber: number | null;
      skill: string;
      type: string;
      correct: number;
      total: number;
    }
  >();
  for (const r of objectiveResponses) {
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
      correct: 0,
      total: 0,
    };
    entry.total += 1;
    if (isCorrect) entry.correct += 1;
    itemStatsMap.set(q.id, entry);
  }
  const mostMissedBase = [...itemStatsMap.values()]
    .map((e) => ({
      ...e,
      accuracyPct: e.total > 0 ? Math.round((e.correct / e.total) * 100) : 0,
    }))
    .sort((a, b) => a.accuracyPct - b.accuracyPct || b.total - a.total)
    .slice(0, 12);

  const missedPrompts =
    mostMissedBase.length > 0
      ? await prisma.question.findMany({
          where: { id: { in: mostMissedBase.map((e) => e.questionId) } },
          select: { id: true, prompt: true },
        })
      : [];
  const promptMap = new Map(missedPrompts.map((q) => [q.id, q.prompt]));
  const mostMissed = mostMissedBase.map((e) => ({
    ...e,
    prompt: promptMap.get(e.questionId) ?? "",
  }));

  const classQuestionTypeStats = computeQuestionTypeBreakdown(
    objectiveResponses.map((r) => ({
      type: r.question.type,
      skill: r.skill,
      points: r.question.points,
      autoIsCorrect: r.autoIsCorrect,
      overrideScore: r.overrideScore,
    })),
  );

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
      { skill: t.ielts.skillListening, band: roundBandOrNull(ieltsAgg._avg.listeningBand) },
      { skill: t.ielts.skillReading, band: roundBandOrNull(ieltsAgg._avg.readingBand) },
      { skill: t.ielts.skillWriting, band: roundBandOrNull(ieltsAgg._avg.writingBand) },
      { skill: t.ielts.skillSpeaking, band: roundBandOrNull(ieltsAgg._avg.speakingBand) },
    ] as const
  ).filter((d): d is { skill: string; band: number } => d.band !== null);

  return (
    <div className="space-y-6">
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
          value={gradedMocksCount}
          icon={<Award className="h-5 w-5" />}
          accentColor="var(--vibe-secondary, #0E7490)"
        />
        <StatCard
          label={t.classrooms.analyticsMeanBand}
          value={meanOverallBand != null ? meanOverallBand.toFixed(1) : "—"}
          icon={<ClipboardCheck className="h-5 w-5" />}
          accentColor="#059669"
        />
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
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
                    <span className="shrink-0 font-mono font-tabular text-vibe-sub">
                      {submitted}/{classroom._count.members} ({pct}%)
                    </span>
                  </div>
                  <div
                    className="h-2 overflow-hidden rounded-full bg-vibe-muted"
                    role="progressbar"
                    aria-valuenow={pct}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-label={`${a.title} — ${t.classrooms.analyticsAssignmentCompletion}`}
                  >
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

      {classQuestionTypeStats.length > 0 && (
        <QuestionTypeBreakdownCard stats={classQuestionTypeStats} />
      )}

      {dictationRows.length > 0 && (
        <Card variation="outlined" padding="1.25rem">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <Heading level={5} className="font-bold">
                {t.analytics.dictationHistoryTitle}
              </Heading>
              <Text variation="tertiary" fontSize="0.8rem">
                {t.analytics.dictationHistorySub}
              </Text>
            </div>
            <Headphones className="h-5 w-5 text-vibe-secondary" />
          </div>
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3 sm:gap-3">
            <div className="rounded-lg border border-vibe-border bg-vibe-canvas p-3">
              <div className="text-[11px] font-bold uppercase tracking-wider text-vibe-dim">
                {t.analytics.dictationActiveStudents}
              </div>
              <div className="mt-1 font-mono font-tabular text-lg font-extrabold text-vibe-ink sm:text-xl">
                {dictationStudentsSet.size}/{classroom._count.members}
              </div>
            </div>
            <div className="rounded-lg border border-vibe-border bg-vibe-canvas p-3">
              <div className="text-[11px] font-bold uppercase tracking-wider text-vibe-dim">
                {t.analytics.dictationTracksPracticed}
              </div>
              <div className="mt-1 font-mono font-tabular text-lg font-extrabold text-vibe-ink sm:text-xl">
                {dictationTracksSet.size}
              </div>
            </div>
            <div className="rounded-lg border border-vibe-border bg-vibe-canvas p-3">
              <div className="text-[11px] font-bold uppercase tracking-wider text-vibe-dim">
                {t.analytics.dictationAvgBest}
              </div>
              <div className="mt-1 font-mono font-tabular text-lg font-extrabold text-vibe-brand sm:text-xl">
                {dictationAvgBest != null ? `${dictationAvgBest}%` : "—"}
              </div>
            </div>
          </div>
        </Card>
      )}

      <Card variation="outlined" padding="0" className="overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-vibe-border px-5 py-4">
          <div>
            <Heading level={5} className="font-bold">
              {t.classrooms.analyticsMostMissedTitle}
            </Heading>
            <Text variation="tertiary" fontSize="0.8rem">
              {t.classrooms.analyticsMostMissedSub}
            </Text>
          </div>
          <span className="font-tabular text-xs text-vibe-dim">
            {itemStatsMap.size} {t.classrooms.analyticsTrackedItems}
          </span>
        </div>

        {mostMissed.length === 0 ? (
          <div className="px-5 py-4">
            <Text variation="tertiary" fontSize="0.85rem">
              {t.classrooms.analyticsMostMissedEmpty}
            </Text>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <Table highlightOnHover variation="striped" className="min-w-[600px]">
              <TableHead>
                <TableRow>
                  <TableCell as="th" className="whitespace-nowrap">{t.classrooms.analyticsColItem}</TableCell>
                  <TableCell as="th" className="whitespace-nowrap">{t.classrooms.analyticsColSkill}</TableCell>
                  <TableCell as="th" className="whitespace-nowrap">{t.classrooms.analyticsColType}</TableCell>
                  <TableCell as="th" className="whitespace-nowrap">{t.classrooms.analyticsColQuestion}</TableCell>
                  <TableCell as="th" className="whitespace-nowrap text-center">{t.classrooms.analyticsColCorrect}</TableCell>
                  <TableCell as="th" className="whitespace-nowrap text-center">{t.classrooms.analyticsColAccuracy}</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {mostMissed.map((item) => (
                  <TableRow key={item.questionId}>
                    <TableCell className="whitespace-nowrap font-tabular text-xs font-bold">
                      {t.classrooms.analyticsItemPrefix}{item.questionNumber ?? "—"}
                    </TableCell>
                    <TableCell className="whitespace-nowrap text-xs font-semibold text-vibe-sub">
                      {skillLabel(item.skill)}
                    </TableCell>
                    <TableCell className="whitespace-nowrap text-[11px] font-medium text-vibe-dim">
                      {questionTypeLabels[item.type] ?? item.type.replace(/_/g, " ")}
                    </TableCell>
                    <TableCell className="max-w-xs truncate text-xs text-vibe-ink">
                      {item.prompt}
                    </TableCell>
                    <TableCell className="whitespace-nowrap text-center font-mono font-tabular text-xs text-vibe-sub">
                      {item.correct}/{item.total}
                    </TableCell>
                    <TableCell className="whitespace-nowrap text-center">
                      <div className="inline-flex items-center justify-center gap-2">
                        <div
                          className="h-1.5 w-20 overflow-hidden rounded-full bg-vibe-muted"
                          role="progressbar"
                          aria-valuenow={item.accuracyPct}
                          aria-valuemin={0}
                          aria-valuemax={100}
                          aria-label={`${t.classrooms.analyticsColAccuracy}: ${item.accuracyPct}%`}
                        >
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
                        <span className="font-mono font-tabular text-xs font-bold text-vibe-ink">
                          {item.accuracyPct}%
                        </span>
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </Card>

      <Card variation="outlined" padding="0" className="overflow-hidden">
        <div className="space-y-4 border-b border-vibe-border px-5 py-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <Heading level={5} className="font-bold">
                {t.vocab.vocabOverviewTitle}
              </Heading>
              <Text variation="tertiary" fontSize="0.8rem">
                {t.vocab.vocabOverviewSub}
              </Text>
            </div>
            <BookOpen className="h-5 w-5 text-vibe-secondary" />
          </div>

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3 sm:gap-3">
            <div className="rounded-lg border border-vibe-border bg-vibe-canvas p-3">
              <div className="break-words text-[11px] font-bold uppercase leading-snug tracking-wider text-vibe-dim">
                {t.vocab.colMastered}
              </div>
              <div className="mt-1 font-mono font-tabular text-lg font-extrabold text-vibe-ink sm:text-xl">
                {vocabSummary.totals.totalMastered}
              </div>
            </div>
            <div className="rounded-lg border border-vibe-border bg-vibe-canvas p-3">
              <div className="break-words text-[11px] font-bold uppercase leading-snug tracking-wider text-vibe-dim">
                {t.vocab.avgMastered}
              </div>
              <div className="mt-1 font-mono font-tabular text-lg font-extrabold text-vibe-ink sm:text-xl">
                {vocabSummary.totals.avgMasteredPerStudent}
              </div>
            </div>
            <div className="rounded-lg border border-vibe-border bg-vibe-canvas p-3">
              <div className="break-words text-[11px] font-bold uppercase leading-snug tracking-wider text-vibe-dim">
                {t.vocab.activeLearners7d}
              </div>
              <div className="mt-1 font-mono font-tabular text-lg font-extrabold text-vibe-ink sm:text-xl">
                {vocabSummary.totals.activeStudents7d}/{classroom._count.members}
              </div>
            </div>
          </div>
        </div>

        {vocabLeaderboard.length === 0 ? (
          <div className="px-5 py-4">
            <Text variation="tertiary" fontSize="0.85rem">
              {t.vocab.noStudentActivity}
            </Text>
          </div>
        ) : (
          <>
            {/* Mobile stacked leaderboard cards */}
            <div className="divide-y divide-vibe-border px-5 md:hidden">
              {vocabLeaderboard.map(({ student, stats }) => (
                <Link
                  key={student.id}
                  href={`/profile/${student.id}`}
                  className="block space-y-2 py-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-2">
                      <UserAvatar
                        name={student.name}
                        avatarFileId={student.avatarFileId}
                        avatarColor={student.avatarColor}
                        size="sm"
                      />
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
                      <div className="font-mono font-tabular font-bold text-vibe-ink">
                        {stats.masteredCards}
                      </div>
                      <div className="text-[10px] text-vibe-dim">{t.vocab.colMastered}</div>
                    </div>
                    <div>
                      <div className="font-mono font-tabular font-bold text-vibe-ink">{stats.reviews7d}</div>
                      <div className="text-[10px] text-vibe-dim">{t.vocab.colLast7d}</div>
                    </div>
                    <div>
                      <div className="font-tabular font-bold text-vibe-ink">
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
              <Table highlightOnHover variation="striped" className="min-w-[540px]">
                <TableHead>
                  <TableRow>
                    <TableCell as="th" className="whitespace-nowrap">{t.vocab.colStudent}</TableCell>
                    <TableCell as="th" className="whitespace-nowrap text-center">{t.vocab.colMastered}</TableCell>
                    <TableCell as="th" className="whitespace-nowrap text-center">{t.vocab.colLast7d}</TableCell>
                    <TableCell as="th" className="whitespace-nowrap text-center">{t.vocab.colStreak}</TableCell>
                    <TableCell as="th" className="whitespace-nowrap">{t.vocab.colLastStudied}</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {vocabLeaderboard.map(({ student, stats }) => (
                    <TableRow key={student.id}>
                      <TableCell>
                        <Link
                          href={`/profile/${student.id}`}
                          className="flex items-center gap-2 hover:underline"
                        >
                          <UserAvatar
                            name={student.name}
                            avatarFileId={student.avatarFileId}
                            avatarColor={student.avatarColor}
                            size="xs"
                          />
                          <span className="text-xs font-semibold text-vibe-ink">{student.name}</span>
                        </Link>
                      </TableCell>
                      <TableCell className="whitespace-nowrap text-center font-tabular text-xs font-bold text-vibe-ink">
                        {stats.masteredCards}{" "}
                        {pickCountUnit(stats.masteredCards, t.vocab.cardSingular, t.vocab.cardsUnit, locale)}
                      </TableCell>
                      <TableCell className="whitespace-nowrap text-center font-mono font-tabular text-xs text-vibe-sub">
                        {stats.reviews7d}
                      </TableCell>
                      <TableCell className="whitespace-nowrap text-center font-tabular text-xs text-vibe-sub">
                        {stats.currentStreak}
                        {t.vocab.daysShort}
                      </TableCell>
                      <TableCell className="whitespace-nowrap text-xs text-vibe-sub">
                        {stats.lastStudiedAt ? formatDateShort(stats.lastStudiedAt, locale) : t.vocab.neverStudied}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          </>
        )}
      </Card>
    </div>
  );
}
