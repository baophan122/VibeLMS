import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ArrowLeft, Award, Clock, FileDown, Headphones, History, RotateCcw } from "lucide-react";
import { Card, Heading, Text } from "@/components/ui/amplify";
import { prisma } from "@/lib/db";
import { requireUserPage } from "@/lib/auth/guards";
import { getCurrentUser } from "@/lib/auth/session";
import { getSiteSettings } from "@/lib/settings/site-settings";
import { getServerMessages } from "@/lib/i18n/server";
import { resolveNavLabel } from "@/lib/i18n/messages";
import { revisionActionLabel } from "@/lib/i18n/helpers";
import { safeJsonParse } from "@/lib/ielts/sanitizer";
import { filterSectionsForAttempt } from "@/lib/ielts/attempt-scope";
import {
  canRevealIeltsAnswerKey,
  formatExpectedAnswerDisplay,
  formatStudentAnswerDisplay,
} from "@/lib/ielts/exam-policy";
import { OBJECTIVE_QUESTION_TYPES } from "@/lib/ielts/answer-grader";
import {
  redactIeltsAttemptForViewer,
  canTeacherAccessIeltsAttempt,
} from "@/lib/grading/submission-visibility";
import {
  ANNOTATION_CATEGORIES,
  SPEAKING_RUBRIC,
  WRITING_TASK_2_RUBRIC,
  getWritingTask1Rubric,
} from "@/lib/ielts/rubrics";
import { resolveWritingTaskSlots } from "@/lib/ielts/writing-slots";
import { AnnotatedTextWorkspace, AudioTimestampFeedback } from "@/components/grading/AnnotationWorkspace";
import { RubricPanel } from "@/components/grading/RubricPanel";
import { CriterionBarChart, SkillRadarChart } from "@/components/charts/AnalyticsCharts";
import { PrintReportButton } from "@/components/ielts/PrintReportButton";
import { ReportObjectiveReviewClient } from "@/components/ielts/ReportObjectiveReviewClient";
import { StatusBadge } from "@/components/ui";
import { formatDateTime } from "@/lib/utils";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ attemptId: string }>;
}): Promise<Metadata> {
  const [user, settings, { locale }, { attemptId }] = await Promise.all([
    getCurrentUser(),
    getSiteSettings(),
    getServerMessages(),
    params,
  ]);
  const fallback = resolveNavLabel(settings.navIeltsLabel, "ielts", locale);
  if (!user) return { title: fallback };

  const attempt = await prisma.ieltsAttempt.findUnique({
    where: { id: attemptId },
    select: {
      studentId: true,
      assignmentId: true,
      ownerTeacherId: true,
      test: { select: { title: true, authorId: true } },
      assignment: { select: { classroom: { select: { teacherId: true } } } },
      student: {
        select: {
          role: true,
          assignedTeacherId: true,
          memberships: {
            where: { classroom: { isArchived: false } },
            select: { classroom: { select: { teacherId: true, isArchived: true } } },
          },
        },
      },
    },
  });
  if (!attempt) return { title: fallback };
  const isOwner = attempt.studentId === user.id;
  const isTeacher = canTeacherAccessIeltsAttempt(user, attempt);
  if (!isOwner && !isTeacher) return { title: fallback };

  return { title: attempt.test.title };
}

export default async function IeltsReportPage({
  params,
}: {
  params: Promise<{ attemptId: string }>;
}) {
  const [user, settings, { t, locale }] = await Promise.all([
    requireUserPage(),
    getSiteSettings(),
    getServerMessages(),
  ]);
  const { attemptId } = await params;

  const attempt = await prisma.ieltsAttempt.findUnique({
    where: { id: attemptId },
    include: {
      student: {
        select: {
          name: true,
          email: true,
          role: true,
          assignedTeacherId: true,
          memberships: {
            where: { classroom: { isArchived: false } },
            select: { classroom: { select: { teacherId: true, isArchived: true } } },
          },
        },
      },
      correctedFile: { select: { id: true, originalName: true } },
      assignment: {
        select: {
          id: true,
          showAnswerKey: true,
          allowPractice: true,
          maxAttempts: true,
          classroom: { select: { teacherId: true } },
        },
      },
      test: {
        include: {
          sections: {
            orderBy: { orderIndex: "asc" },
            include: {
              audioFile: {
                select: {
                  id: true,
                  originalName: true,
                  audioTranscript: { select: { status: true } },
                },
              },
              groups: {
                orderBy: { orderIndex: "asc" },
                include: {
                  audioFile: {
                    select: {
                      id: true,
                      originalName: true,
                      audioTranscript: { select: { status: true } },
                    },
                  },
                  questions: { orderBy: { orderIndex: "asc" } },
                },
              },
            },
          },
        },
      },
      responses: {
        include: { fileAsset: { select: { id: true, originalName: true } } },
      },
      annotations: { orderBy: { createdAt: "asc" } },
      revisions: {
        orderBy: { createdAt: "desc" },
        select: {
          id: true,
          action: true,
          note: true,
          createdAt: true,
          grader: { select: { name: true } },
        },
      },
    },
  });

  if (!attempt) notFound();
  const isOwner = attempt.studentId === user.id;
  const isTeacher = canTeacherAccessIeltsAttempt(user, attempt);
  if (!isOwner && !isTeacher) notFound();
  if (!isTeacher && attempt.status === "IN_PROGRESS") {
    redirect(`/ielts/run/${attempt.id}`);
  }

  const revealKey = canRevealIeltsAnswerKey({
    isTeacher,
    status: attempt.status,
    mode: attempt.mode,
    showAnswerKey: attempt.assignment?.showAnswerKey ?? true,
  });
  const safeAttempt = redactIeltsAttemptForViewer(attempt, isTeacher, revealKey);

  const assignmentAttemptsUsed =
    isOwner && attempt.assignmentId
      ? await prisma.ieltsAttempt.count({
          where: {
            assignmentId: attempt.assignmentId,
            studentId: attempt.studentId,
          },
        })
      : 0;
  const canPracticeAgain =
    !isOwner ||
    !attempt.assignment ||
    assignmentAttemptsUsed < attempt.assignment.maxAttempts;
  const practiceAgainHref = attempt.assignmentId
    ? `/ielts/${attempt.test.id}?assignmentId=${attempt.assignmentId}`
    : `/ielts/${attempt.test.id}`;

  const scopedSafe = filterSectionsForAttempt(
    safeAttempt.test.sections,
    safeAttempt.selectedGroupIdsJson,
  );
  const scopedFull = filterSectionsForAttempt(
    attempt.test.sections,
    attempt.selectedGroupIdsJson,
  );

  let listeningMax = 0;
  let readingMax = 0;
  for (const sec of scopedSafe.sections) {
    for (const grp of sec.groups) {
      for (const q of grp.questions) {
        if (!OBJECTIVE_QUESTION_TYPES.has(q.type)) continue;
        if (sec.skill === "LISTENING") listeningMax += q.points;
        else if (sec.skill === "READING") readingMax += q.points;
      }
    }
  }

  const rubrics = safeJsonParse<{
    task1?: Record<string, number> | null;
    task2?: Record<string, number> | null;
    speaking?: Record<string, number> | null;
  }>(safeAttempt.rubricScoresJson, {});

  const respMap = new Map(safeAttempt.responses.map((r) => [r.questionId, r]));
  const annList = safeAttempt.annotations.map((a) => ({
    id: a.id,
    targetKey: a.targetKey,
    startOffset: a.startOffset,
    endOffset: a.endOffset,
    quoteText: a.quoteText,
    audioTimeSec: a.audioTimeSec,
    category: a.category,
    severity: a.severity,
    comment: a.comment,
    suggestion: a.suggestion,
    replyAudioFileId: a.replyAudioFileId,
  }));

  const categoryCounts = new Map<string, number>();
  for (const a of annList) {
    categoryCounts.set(a.category, (categoryCounts.get(a.category) ?? 0) + 1);
  }

  const radarData = [
    { skill: t.ielts.skillListening, band: safeAttempt.listeningBand ?? 0 },
    { skill: t.ielts.skillReading, band: safeAttempt.readingBand ?? 0 },
    { skill: t.ielts.skillWriting, band: safeAttempt.writingBand ?? 0 },
    { skill: t.ielts.skillSpeaking, band: safeAttempt.speakingBand ?? 0 },
  ];

  const criterionComparison =
    rubrics.task1 || rubrics.task2 || rubrics.speaking
      ? [
          {
            criterion: t.reports.criterionTaTrFc,
            task1: rubrics.task1?.taskAchievement ?? null,
            task2: rubrics.task2?.taskAchievement ?? null,
            speaking: rubrics.speaking?.fluencyCoherence ?? null,
          },
          {
            criterion: t.reports.criterionCc,
            task1: rubrics.task1?.coherenceCohesion ?? null,
            task2: rubrics.task2?.coherenceCohesion ?? null,
            speaking: null,
          },
          {
            criterion: t.reports.criterionLexical,
            task1: rubrics.task1?.lexicalResource ?? null,
            task2: rubrics.task2?.lexicalResource ?? null,
            speaking: rubrics.speaking?.lexicalResource ?? null,
          },
          {
            criterion: t.reports.criterionGrammar,
            task1: rubrics.task1?.grammaticalRange ?? null,
            task2: rubrics.task2?.grammaticalRange ?? null,
            speaking: rubrics.speaking?.grammaticalRange ?? null,
          },
          {
            criterion: t.reports.criterionPronunciation,
            task1: null,
            task2: null,
            speaking: rubrics.speaking?.pronunciation ?? null,
          },
        ]
      : [];

  const writingSection = scopedFull.sections.find((s) => s.skill === "WRITING");
  const speakingSection = scopedFull.sections.find((s) => s.skill === "SPEAKING");
  const objectiveSections = scopedFull.sections.filter(
    (s) => s.skill === "LISTENING" || s.skill === "READING",
  );
  const writingSlotResolution = writingSection
    ? resolveWritingTaskSlots(
        writingSection.groups.flatMap((g) => {
          const promptMeta = safeJsonParse<{ taskNumber?: number } | null>(g.promptMetaJson, null);
          return g.questions.map((q) => ({ label: g.title, promptMeta, g, q }));
        }),
      )
    : null;
  const hasBothWritingTasks = Boolean(
    writingSlotResolution?.task1 && writingSlotResolution?.task2,
  );

  const presentSkills = new Set(scopedFull.sections.map((s) => s.skill));
  const bandCards = [
    {
      skill: "LISTENING",
      label: t.ielts.skillListening,
      band: safeAttempt.listeningBand,
      raw: safeAttempt.listeningRaw != null ? `${safeAttempt.listeningRaw}/${listeningMax || 40}` : null,
    },
    {
      skill: "READING",
      label: t.ielts.skillReading,
      band: safeAttempt.readingBand,
      raw: safeAttempt.readingRaw != null ? `${safeAttempt.readingRaw}/${readingMax || 40}` : null,
    },
    {
      skill: "WRITING",
      label: t.ielts.skillWriting,
      band: safeAttempt.writingBand,
      raw:
        hasBothWritingTasks &&
        (safeAttempt.writingT1Band != null || safeAttempt.writingT2Band != null)
          ? `T1:${safeAttempt.writingT1Band?.toFixed(1) ?? "—"} · T2:${safeAttempt.writingT2Band?.toFixed(1) ?? "—"}`
          : null,
    },
    {
      skill: "SPEAKING",
      label: t.ielts.skillSpeaking,
      band: safeAttempt.speakingBand,
      raw: !speakingSection
        ? null
        : safeAttempt.status !== "GRADED"
          ? t.reports.pendingReview
          : t.reports.criteriaCount,
    },
  ].filter((item) => presentSkills.size === 0 || presentSkills.has(item.skill));

  const bandGridClass =
    bandCards.length === 1
      ? "grid grid-cols-1 gap-3 p-4 sm:max-w-xs sm:p-6"
      : bandCards.length === 2
        ? "grid grid-cols-2 gap-3 p-4 sm:gap-4 sm:p-6"
        : bandCards.length === 3
          ? "grid grid-cols-2 gap-3 p-4 sm:grid-cols-3 sm:gap-4 sm:p-6"
          : "grid grid-cols-2 gap-3 p-4 sm:grid-cols-4 sm:gap-4 sm:p-6";

  const showSkillRadar = scopedFull.sections.length >= 3;
  const showSummaryCard =
    criterionComparison.length > 0 ||
    Boolean(safeAttempt.overallFeedback) ||
    Boolean(writingSection) ||
    Boolean(speakingSection);

  const listeningSectionForDictation = scopedFull.sections.find((s) => s.skill === "LISTENING");
  const hasListeningDictation = Boolean(
    listeningSectionForDictation &&
      (listeningSectionForDictation.audioMode === "PER_SECTION"
        ? listeningSectionForDictation.groups.some(
            (g) => g.audioFile?.audioTranscript?.status === "READY",
          )
        : listeningSectionForDictation.audioFile?.audioTranscript?.status === "READY"),
  );
  const showDictationLink =
    hasListeningDictation &&
    (isTeacher || (settings.enableIeltsPracticeMode && (attempt.assignment?.allowPractice ?? true)));

  return (
    <div className="space-y-6">
      <div className="no-print flex flex-wrap items-center justify-between gap-2">
        <Link href="/ielts" className="vibe-btn-ghost vibe-btn-sm">
          <ArrowLeft className="h-3.5 w-3.5" /> {t.reports.backToIelts}
        </Link>
        <div className="flex flex-wrap items-center gap-2">
          <PrintReportButton />
          {showDictationLink && (
            <Link
              href={`/ielts/${attempt.test.id}/dictation`}
              className="vibe-btn-secondary vibe-btn-sm"
            >
              <Headphones className="h-3.5 w-3.5" /> {t.dictation.practiceBtn}
            </Link>
          )}
          {canPracticeAgain && (
            <Link
              href={practiceAgainHref}
              className="vibe-btn-secondary vibe-btn-sm"
            >
              <RotateCcw className="h-3.5 w-3.5" /> {t.ielts.practiceAgainBtn}
            </Link>
          )}
          {isOwner && safeAttempt.status === "REVISION_REQUESTED" && (
            <Link
              href={`/ielts/run/${safeAttempt.id}`}
              className="vibe-btn-primary vibe-btn-sm"
            >
              {t.reports.reviseResubmit}
            </Link>
          )}
          {isTeacher && (
            <Link
              href={`/grading/ielts/${attempt.id}`}
              className="vibe-btn-primary vibe-btn-sm"
            >
              {t.reports.openInGradingStudio}
            </Link>
          )}
        </div>
      </div>

      {/* TRF-Style Official Summary Card */}
      <Card variation="outlined" padding="0" className="overflow-hidden">
        <div className="ielts-trf-banner bg-gradient-to-r from-[var(--vibe-primary,#1D4E89)] to-[var(--vibe-secondary,#0E7490)] px-4 py-4 text-white sm:px-6 sm:py-5">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2 text-xs font-bold uppercase tracking-widest opacity-85">
                <Award className="h-4 w-4 shrink-0" />
                <span>{t.reports.trfTitle}</span>
                {scopedFull.isPartial && (
                  <span className="rounded-full bg-white/20 px-2.5 py-0.5 font-tabular text-[10px] font-bold tracking-normal normal-case">
                    {t.ielts.partialAttemptBadge
                      .replace("{selected}", String(scopedFull.selectedGroupCount))
                      .replace("{total}", String(scopedFull.totalGroupCount))}
                  </span>
                )}
              </div>
              <h1 className="mt-1 break-words text-xl font-extrabold sm:text-2xl">{attempt.test.title}</h1>
              <div className="mt-1 break-words text-xs opacity-85">
                {t.reports.candidateLabel}: <strong>{attempt.student.name}</strong> (<span className="break-all">{attempt.student.email}</span>) ·{" "}
                {attempt.test.module === "ACADEMIC" ? t.ielts.academicModule : t.ielts.generalModule} ·{" "}
                {t.reports.submittedPrefix} {formatDateTime(attempt.submittedAt, locale)}
              </div>
            </div>
            <div className="rounded-xl bg-white/15 px-5 py-3 text-center backdrop-blur">
              <div className="text-[10px] font-bold uppercase tracking-wider opacity-90">
                {t.grading.overallBandLabel}
              </div>
              <div className="font-mono font-tabular text-4xl font-extrabold">
                {safeAttempt.overallBand != null ? safeAttempt.overallBand.toFixed(1) : "—"}
              </div>
            </div>
          </div>
        </div>

        <div className={bandGridClass}>
          {bandCards.map((item) => (
            <div key={item.label} className="rounded-xl border border-vibe-border bg-vibe-canvas p-3.5 text-center sm:p-4">
              <div className="text-xs font-bold uppercase tracking-wider text-vibe-sub">{item.label}</div>
              <div className="mt-1 font-mono font-tabular text-2xl font-extrabold text-vibe-brand sm:text-3xl">
                {item.band != null ? item.band.toFixed(1) : "—"}
              </div>
              <div className="mt-1 font-tabular text-[11px] font-semibold text-vibe-dim">{item.raw ?? "—"}</div>
            </div>
          ))}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-vibe-border bg-vibe-canvas px-4 py-3 sm:px-6">
          <StatusBadge status={safeAttempt.status} />
          {safeAttempt.status !== "GRADED" && (
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-700 dark:text-amber-400">
              <Clock className="h-3.5 w-3.5 shrink-0" />
              {t.reports.pendingBanner}
            </span>
          )}
          {safeAttempt.correctedFile && (
            <a
              href={`/api/files/${safeAttempt.correctedFile.id}`}
              target="_blank"
              rel="noreferrer"
              className="no-print vibe-link inline-flex min-h-10 items-center gap-1.5 text-xs underline sm:min-h-0"
            >
              <FileDown className="h-3.5 w-3.5 shrink-0" />{" "}
              <span className="break-all">{t.reports.annotatedFile} ({safeAttempt.correctedFile.originalName})</span>
            </a>
          )}
        </div>
      </Card>

      {/* Annotation Category Summary Pills */}
      {annList.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-bold uppercase tracking-wider text-vibe-dim">
            {t.reports.teacherNotesSummary}:
          </span>
          {ANNOTATION_CATEGORIES.filter((c) => (categoryCounts.get(c.key) ?? 0) > 0).map((c) => (
            <span
              key={c.key}
              className={`rounded-full px-3 py-1 text-xs font-bold ${c.badgeClass}`}
            >
              {locale === "vi" ? c.labelVi : c.label}: {categoryCounts.get(c.key)}
            </span>
          ))}
        </div>
      )}

      {/* Visual Profile & Criterion Breakdown */}
      {(showSkillRadar || showSummaryCard) && (
        <div className={`grid gap-6 ${showSkillRadar && showSummaryCard ? "lg:grid-cols-3" : ""}`}>
          {showSkillRadar && (
            <Card variation="outlined" padding="1.25rem">
              <Heading level={5} className="mb-2 font-bold">
                {t.reports.skillProfile}
              </Heading>
              <SkillRadarChart data={radarData} />
            </Card>
          )}
          {showSummaryCard && (
            <Card variation="outlined" padding="1.25rem" className={showSkillRadar ? "lg:col-span-2" : ""}>
              <Heading level={5} className="mb-2 font-bold">
                {criterionComparison.length > 0
                  ? t.reports.criterionComparison
                  : t.reports.examinerSummary}
              </Heading>
              {criterionComparison.length > 0 ? (
                <CriterionBarChart data={criterionComparison} />
              ) : (
                <p className="whitespace-pre-wrap text-sm leading-relaxed text-vibe-sub">
                  {safeAttempt.overallFeedback || t.reports.noSummaryYet}
                </p>
              )}
            </Card>
          )}
        </div>
      )}

      {safeAttempt.overallFeedback && criterionComparison.length > 0 && (
        <Card variation="outlined" padding="1.25rem">
          <div className="text-xs font-bold uppercase tracking-wider text-vibe-secondary">
            {t.reports.examinerSummary}
          </div>
          <p className="mt-2 whitespace-pre-wrap break-words text-sm leading-relaxed text-vibe-ink">
            {safeAttempt.overallFeedback}
          </p>
        </Card>
      )}

      {/* Annotated Writing Review */}
      {writingSection && writingSlotResolution && (
        <div className="space-y-5">
          <Heading level={4} className="font-bold">
            {t.reports.writingReviewTitle}
          </Heading>
          {writingSlotResolution.slots.map(({ item: { g, q }, slot }) => {
              const resp = respMap.get(q.id);
              const isTask2 = slot === 2;
              const taskRubric = isTask2 ? rubrics.task2 : rubrics.task1;
              const taskBand = isTask2 ? safeAttempt.writingT2Band : safeAttempt.writingT1Band;
              return (
                <div key={q.id} className="grid gap-5 lg:grid-cols-3">
                  <Card variation="outlined" padding="1.25rem" className="lg:col-span-2">
                    <Heading level={5} className="mb-2 font-bold">
                      {g.title}
                    </Heading>
                    <AnnotatedTextWorkspace
                      text={resp?.responseText ?? ""}
                      targetKey={`writing:${q.id}`}
                      annotations={annList}
                      editable={false}
                    />
                  </Card>
                  <div>
                    {taskRubric ? (
                      <RubricPanel
                        title={
                          hasBothWritingTasks
                            ? isTask2
                              ? t.grading.task2RubricWeight
                              : t.grading.task1RubricWeight
                            : g.title || t.grading.rubricWritingTitle
                        }
                        criteria={
                          isTask2
                            ? WRITING_TASK_2_RUBRIC
                            : getWritingTask1Rubric(attempt.test.module)
                        }
                        scores={taskRubric}
                        computedBand={taskBand}
                        readOnly
                      />
                    ) : (
                      <Card variation="outlined" padding="1rem">
                        <Text variation="tertiary" fontSize="0.82rem">
                          {t.reports.rubricPending}
                        </Text>
                      </Card>
                    )}
                  </div>
                </div>
              );
            })}
        </div>
      )}

      {/* Speaking Audio & Timestamp Notes */}
      {speakingSection && (
        <div className="space-y-4">
          <Heading level={4} className="font-bold">
            {t.reports.speakingReviewTitle}
          </Heading>
          <div className="grid gap-5 lg:grid-cols-3">
            <div className="space-y-3 lg:col-span-2">
              {speakingSection.groups.flatMap((g) =>
                g.questions.map((q) => {
                  const resp = respMap.get(q.id);
                  if (!resp?.fileAsset) return null;
                  return (
                    <AudioTimestampFeedback
                      key={q.id}
                      audioFileId={resp.fileAsset.id}
                      targetKey={`speaking:${q.id}`}
                      label={`${g.title} — ${q.prompt}`}
                      annotations={annList}
                      editable={false}
                      transcriptionEnabled={settings.enableAudioTranscription}
                    />
                  );
                }),
              )}
              {!speakingSection.groups.some((g) =>
                g.questions.some((q) => respMap.get(q.id)?.fileAsset),
              ) && (
                <Card variation="outlined" padding="1rem">
                  <Text variation="tertiary" fontSize="0.85rem">
                    {t.reports.noAudioAttached}
                  </Text>
                </Card>
              )}
            </div>
            <div>
              {rubrics.speaking && (
                <RubricPanel
                  title={t.grading.speakingRubricTitle}
                  criteria={SPEAKING_RUBRIC}
                  scores={rubrics.speaking}
                  computedBand={safeAttempt.speakingBand}
                  readOnly
                />
              )}
            </div>
          </div>
        </div>
      )}

      {/* Objective Accuracy Breakdown & Answer Review */}
      {revealKey && objectiveSections.length > 0 && (
        <ReportObjectiveReviewClient
          sections={objectiveSections.map((sec) => {
            const audioTracks =
              sec.skill === "LISTENING"
                ? sec.audioMode === "PER_SECTION"
                  ? sec.groups
                      .filter((g) => Boolean(g.audioFile))
                      .map((g, gi) => ({
                        id: g.audioFile!.id,
                        label: g.title || `${t.ielts.partUnit} ${gi + 1}`,
                        originalName: g.audioFile!.originalName,
                        hasSyncedTranscript: g.audioFile!.audioTranscript?.status === "READY",
                      }))
                  : sec.audioFile
                    ? [
                        {
                          id: sec.audioFile.id,
                          label: t.ielts.skillListening,
                          originalName: sec.audioFile.originalName,
                          hasSyncedTranscript: sec.audioFile.audioTranscript?.status === "READY",
                        },
                      ]
                    : []
                : [];
            return {
              id: sec.id,
              skill: sec.skill,
              band:
                sec.skill === "LISTENING" ? safeAttempt.listeningBand : safeAttempt.readingBand,
              transcript: sec.skill === "LISTENING" ? sec.transcript : null,
              audioTracks,
              vocabEnabled: settings.enableVocabSection,
              groups: sec.groups.map((g) => {
                const totalMarks = g.questions.reduce(
                  (sum, q) => sum + (q.points > 0 ? q.points : 1),
                  0,
                );
                const earnedMarks = g.questions.reduce((sum, q) => {
                  const r = respMap.get(q.id);
                  const eff = r?.overrideScore ?? r?.autoScore ?? 0;
                  return sum + Math.max(0, eff);
                }, 0);
                return {
                  id: g.id,
                  title: g.title,
                  total: Math.round(totalMarks * 100) / 100,
                  right: Math.round(earnedMarks * 100) / 100,
                };
              }),
              questions: sec.groups.flatMap((g) =>
                g.questions.map((q) => {
                  const r = respMap.get(q.id);
                  const effScore = r?.overrideScore ?? r?.autoScore ?? 0;
                  const acc = safeJsonParse<string[]>(q.acceptedAnswersJson, []);
                  const rawOpts = safeJsonParse<Array<unknown>>(q.optionsJson, []);
                  const options = rawOpts.map((opt, idx) =>
                    typeof opt === "string"
                      ? { key: opt, label: opt }
                      : opt && typeof opt === "object"
                        ? {
                            key: String(
                              (opt as { key?: unknown }).key ?? String.fromCharCode(65 + idx),
                            ),
                            label: String(
                              (opt as { label?: unknown; key?: unknown }).label ??
                                (opt as { key?: unknown }).key ??
                                "",
                            ),
                          }
                        : { key: String(opt ?? idx), label: String(opt ?? "") },
                  );
                  return {
                    id: q.id,
                    questionNumber: q.questionNumber,
                    groupId: g.id,
                    groupTitle: g.title,
                    type: q.type,
                    prompt: q.prompt,
                    options,
                    acceptedAnswers: acc,
                    maxWords: q.maxWords,
                    points: q.points,
                    earnedScore: Math.round(Math.max(0, effScore) * 100) / 100,
                    explanation: q.explanation,
                    ok: q.points > 0 ? effScore >= q.points : effScore > 0,
                    flagged: Boolean(r?.flagged),
                    overridden: r?.overrideScore != null,
                    userAnswer: formatStudentAnswerDisplay(r?.selectedOptionsJson, r?.responseText),
                    expectedAnswer: formatExpectedAnswerDisplay(q.type, acc),
                  };
                }),
              ),
            };
          })}
        />
      )}

      {/* Grade Revision History */}
      {safeAttempt.revisions.length > 0 && (
        <Card variation="outlined" padding="1.25rem">
          <Heading level={6} className="mb-3 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-vibe-sub">
            <History className="h-3.5 w-3.5" /> {t.reports.reportHistory}
          </Heading>
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {safeAttempt.revisions.map((r) => (
              <div key={r.id} className="rounded-lg border border-vibe-border bg-vibe-canvas p-3 text-xs">
                <div className="font-bold">{revisionActionLabel(r.action, t, locale)}</div>
                <div className="text-vibe-dim">
                  {r.grader.name} · {formatDateTime(r.createdAt, locale)}
                </div>
                {r.note && <div className="mt-1 text-vibe-sub">{r.note}</div>}
              </div>
            ))}
          </div>
        </Card>
      )}
    </div>
  );
}
