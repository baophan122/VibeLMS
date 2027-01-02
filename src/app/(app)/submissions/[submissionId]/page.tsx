import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, FileDown, History } from "lucide-react";
import { Badge, Card, Heading, Text } from "@/components/ui/amplify";
import { prisma } from "@/lib/db";
import { requireUserPage } from "@/lib/auth/guards";
import { getCurrentUser } from "@/lib/auth/session";
import { getAssignmentOwnerId } from "@/lib/auth/student-category";
import { getServerMessages } from "@/lib/i18n/server";
import { resolveNavLabel } from "@/lib/i18n/messages";
import { revisionActionLabel } from "@/lib/i18n/helpers";
import { getSiteSettings } from "@/lib/settings/site-settings";
import { safeJsonParse } from "@/lib/ielts/sanitizer";
import { OBJECTIVE_QUESTION_TYPES } from "@/lib/ielts/answer-grader";
import {
  formatExpectedAnswerDisplay,
  formatStudentAnswerDisplay,
} from "@/lib/ielts/exam-policy";
import { computeWritingTaskBand } from "@/lib/ielts/band-conversion";
import { redactExerciseSubmissionForViewer } from "@/lib/grading/submission-visibility";
import { WRITING_TASK_2_RUBRIC } from "@/lib/ielts/rubrics";
import { AnnotatedTextWorkspace, AudioTimestampFeedback } from "@/components/grading/AnnotationWorkspace";
import { RubricPanel } from "@/components/grading/RubricPanel";
import { MediaPreviewWithTranscript } from "@/components/media/MediaPreviewWithTranscript";
import { VibeZoomableImage } from "@/components/media/VibeImageLightbox";
import { MistakeRetryTriggerButton, type RetryQuestionItem } from "@/components/exercises/MistakeRetryModal";
import { PageHeader, StatusBadge } from "@/components/ui";
import { MarkdownContent } from "@/components/ui/MarkdownContent";
import { formatDateTime } from "@/lib/utils";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ submissionId: string }>;
}): Promise<Metadata> {
  const [user, settings, { locale }, { submissionId }] = await Promise.all([
    getCurrentUser(),
    getSiteSettings(),
    getServerMessages(),
    params,
  ]);
  const fallback = resolveNavLabel(settings.navExercisesLabel, "exercises", locale);
  if (!user) return { title: fallback };

  const submission = await prisma.exerciseSubmission.findUnique({
    where: { id: submissionId },
    select: {
      studentId: true,
      assignment: {
        select: {
          title: true,
          assignedById: true,
          classroom: { select: { teacherId: true } },
          exercise: { select: { authorId: true } },
        },
      },
    },
  });
  if (!submission) return { title: fallback };
  const isOwner = submission.studentId === user.id;
  const isTeacher =
    user.role === "ADMIN" || getAssignmentOwnerId(submission.assignment) === user.id;
  if (!isOwner && !isTeacher) return { title: fallback };

  return { title: submission.assignment.title };
}

export default async function StudentSubmissionReviewPage({
  params,
}: {
  params: Promise<{ submissionId: string }>;
}) {
  const [user, settings, { t, locale }] = await Promise.all([
    requireUserPage(),
    getSiteSettings(),
    getServerMessages(),
  ]);
  const { submissionId } = await params;

  const submission = await prisma.exerciseSubmission.findUnique({
    where: { id: submissionId },
    include: {
      student: { select: { name: true } },
      attachedFile: { select: { id: true, originalName: true } },
      correctedFile: { select: { id: true, originalName: true } },
      assignment: {
        include: {
          classroom: { select: { id: true, title: true, teacherId: true } },
          exercise: {
            include: {
              groups: {
                orderBy: { orderIndex: "asc" },
                include: {
                  mediaFile: {
                    select: {
                      id: true,
                      originalName: true,
                      mimeType: true,
                      audioTranscript: { select: { status: true } },
                    },
                  },
                  audioFile: {
                    select: {
                      id: true,
                      originalName: true,
                      mimeType: true,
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
      answers: { include: { fileAsset: { select: { id: true, originalName: true } } } },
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

  if (!submission) notFound();
  const isOwner = submission.studentId === user.id;
  const isTeacher = user.role === "ADMIN" || getAssignmentOwnerId(submission.assignment) === user.id;
  if (!isOwner && !isTeacher) notFound();

  const revealKey =
    isTeacher || (submission.status === "GRADED" && submission.assignment.showAnswerKey);
  const safeSubmission = redactExerciseSubmissionForViewer(submission, isTeacher);
  const attemptsUsed = isOwner
    ? await prisma.exerciseSubmission.count({
        where: {
          assignmentId: safeSubmission.assignmentId,
          studentId: safeSubmission.studentId,
        },
      })
    : 0;
  const pastDueLocked = Boolean(
    safeSubmission.assignment.dueAt &&
      !safeSubmission.assignment.allowLate &&
      Date.now() > safeSubmission.assignment.dueAt.getTime(),
  );
  const canStartNewAttempt =
    isOwner &&
    safeSubmission.status === "GRADED" &&
    attemptsUsed < safeSubmission.assignment.maxAttempts &&
    !pastDueLocked;
  const ansMap = new Map(safeSubmission.answers.map((a) => [a.questionId, a]));
  const rubric = safeJsonParse<Record<string, number> | null>(safeSubmission.rubricScoresJson, null);
  const rubricBand = rubric
    ? computeWritingTaskBand({
        taskAchievement: rubric.taskAchievement,
        coherenceCohesion: rubric.coherenceCohesion,
        lexicalResource: rubric.lexicalResource,
        grammaticalRange: rubric.grammaticalRange,
      })
    : null;
  const groups = safeSubmission.assignment.exercise.groups;
  const missedRetryItems: RetryQuestionItem[] = revealKey
    ? groups.flatMap((group) =>
        group.questions.flatMap((q) => {
          if (!OBJECTIVE_QUESTION_TYPES.has(q.type)) return [];
          const sa = ansMap.get(q.id);
          const accepted = safeJsonParse<string[]>(q.acceptedAnswersJson, []);
          if (accepted.length === 0) return [];
          const hasOverride = sa?.overrideScore != null;
          const effectiveScore = hasOverride ? sa.overrideScore! : sa?.autoScore ?? null;
          const isCorrect = hasOverride
            ? effectiveScore! >= q.points
            : sa?.autoIsCorrect ?? null;
          if (isCorrect !== false) return [];
          const rawOpts = safeJsonParse<Array<unknown>>(q.optionsJson, []);
          const options = rawOpts.map((opt, idx) =>
            typeof opt === "string"
              ? { key: opt, label: opt }
              : opt && typeof opt === "object"
                ? {
                    key: String((opt as { key?: unknown }).key ?? String.fromCharCode(65 + idx)),
                    label: String(
                      (opt as { label?: unknown; key?: unknown }).label ??
                        (opt as { key?: unknown }).key ??
                        "",
                    ),
                  }
                : { key: String(opt ?? idx), label: String(opt ?? "") },
          );
          return [
            {
              id: q.id,
              questionNumber: q.questionNumber,
              groupTitle: group.title,
              type: q.type,
              prompt: q.prompt,
              options,
              acceptedAnswers: accepted,
              maxWords: q.maxWords,
              points: q.points,
              explanation: q.explanation,
              previousAnswer: formatStudentAnswerDisplay(sa?.selectedOptionsJson, sa?.responseText),
              expectedDisplay: formatExpectedAnswerDisplay(q.type, accepted),
            },
          ];
        }),
      )
    : [];

  const annList = safeSubmission.annotations.map((a) => ({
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

  return (
    <div className="space-y-6">
      <Link
        href={
          submission.assignment.classroom
            ? `/classrooms/${submission.assignment.classroom.id}`
            : "/exercises"
        }
        className="inline-flex min-h-[36px] items-center gap-1.5 text-xs font-semibold text-vibe-sub hover:text-vibe-ink"
      >
        <ArrowLeft className="h-3.5 w-3.5" /> {t.reports.backToPrefix}{" "}
        {submission.assignment.classroom?.title ?? t.nav.exercises}
      </Link>

      <PageHeader
        eyebrow={t.reports.submissionEyebrow}
        title={submission.assignment.title}
        subtitle={`${t.reports.submittedPrefix} ${formatDateTime(submission.submittedAt, locale)}`}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {safeSubmission.overallScore != null && (
              <span className="vibe-brand-bg rounded-full px-3 py-1 font-mono font-tabular text-sm font-bold">
                {safeSubmission.overallScore}/{safeSubmission.maxScore ?? "—"}
              </span>
            )}
            {!submission.assignment.exercise.isGraded && (
              <Badge size="small" variation="info">
                {t.exercises.ungradedBadge}
              </Badge>
            )}
            <StatusBadge status={safeSubmission.status} />
            {(safeSubmission.status === "REVISION_REQUESTED" || safeSubmission.status === "IN_PROGRESS") && isOwner && (
              <Link
                href={`/exercises/${safeSubmission.assignment.exerciseId}/submit?assignmentId=${safeSubmission.assignmentId}`}
                className="vibe-btn-primary"
              >
                {safeSubmission.status === "IN_PROGRESS" ? t.exercises.continueWork : t.reports.reviseResubmit}
              </Link>
            )}
            {canStartNewAttempt && (
              <Link
                href={`/exercises/${safeSubmission.assignment.exerciseId}/submit?assignmentId=${safeSubmission.assignmentId}`}
                className="vibe-btn-primary"
              >
                {t.exercises.newAttemptAction} ({attemptsUsed}/{safeSubmission.assignment.maxAttempts})
              </Link>
            )}
            <MistakeRetryTriggerButton items={missedRetryItems} size="md" />
          </div>
        }
      />

      {(safeSubmission.overallFeedback || safeSubmission.correctedFile) && (
        <Card variation="outlined" padding="1.25rem">
          <div className="text-xs font-bold uppercase tracking-wider text-vibe-secondary">
            {t.reports.teacherSummary}
          </div>
          {safeSubmission.overallFeedback && (
            <p className="mt-2 whitespace-pre-wrap break-words text-sm leading-relaxed text-vibe-ink">
              {safeSubmission.overallFeedback}
            </p>
          )}
          {safeSubmission.correctedFile && (
            <a
              href={`/api/files/${safeSubmission.correctedFile.id}`}
              target="_blank"
              rel="noreferrer"
              className="vibe-btn-secondary vibe-btn-sm mt-3 max-w-full min-w-0"
            >
              <FileDown className="h-3.5 w-3.5 shrink-0" />{" "}
              <span className="truncate">{t.reports.downloadAnnotatedFile} ({safeSubmission.correctedFile.originalName})</span>
            </a>
          )}
        </Card>
      )}

      {submission.attachedFile && (
        <Card variation="outlined" padding="1rem">
          <a
            href={`/api/files/${submission.attachedFile.id}`}
            target="_blank"
            rel="noreferrer"
            className="vibe-link inline-flex min-h-[36px] items-center gap-1.5 text-xs underline sm:min-h-0"
          >
            <FileDown className="h-3.5 w-3.5 shrink-0" />{" "}
            <span className="break-all">
              {t.reports.submittedAttachmentLabel}: {submission.attachedFile.originalName}
            </span>
          </a>
        </Card>
      )}

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-5 lg:col-span-2">
          {groups.map((group) => (
            <div key={group.id} className="space-y-4">
              {(groups.length > 1 ||
                group.instructions ||
                group.passageText ||
                group.mediaFile ||
                group.audioFile) && (
                <Card variation="outlined" padding="1.25rem">
                  <Heading level={5} className="font-bold">
                    {group.title}
                  </Heading>
                  {group.instructions && (
                    <div className="mt-1 text-xs text-vibe-sub">
                      <MarkdownContent content={group.instructions} />
                    </div>
                  )}
                  {group.audioFile && (
                    <div className="mt-3">
                      <MediaPreviewWithTranscript
                        kind="audio"
                        fileAssetId={group.audioFile.id}
                        mimeType={group.audioFile.mimeType}
                        title={group.audioFile.originalName}
                        initialHasTranscript={group.audioFile.audioTranscript?.status === "READY"}
                        canManage={isTeacher}
                        transcriptionEnabled={settings.enableAudioTranscription}
                        vocabEnabled={settings.enableVocabSection}
                      />
                    </div>
                  )}
                  {group.mediaFile && (
                    <div className="mt-3">
                      {group.mediaFile.mimeType.startsWith("audio/") ||
                      group.mediaFile.mimeType.startsWith("video/") ? (
                        <MediaPreviewWithTranscript
                          kind={group.mediaFile.mimeType.startsWith("video/") ? "video" : "audio"}
                          fileAssetId={group.mediaFile.id}
                          mimeType={group.mediaFile.mimeType}
                          title={group.mediaFile.originalName}
                          initialHasTranscript={group.mediaFile.audioTranscript?.status === "READY"}
                          canManage={isTeacher}
                          transcriptionEnabled={settings.enableAudioTranscription}
                          vocabEnabled={settings.enableVocabSection}
                        />
                      ) : group.mediaFile.mimeType.startsWith("image/") ? (
                        <VibeZoomableImage
                          src={`/api/files/${group.mediaFile.id}`}
                          alt={group.mediaFile.originalName}
                          className="max-h-72 w-full rounded-lg border border-vibe-border object-contain"
                          containerClassName="w-full"
                        />
                      ) : (
                        <a
                          href={`/api/files/${group.mediaFile.id}`}
                          target="_blank"
                          rel="noreferrer"
                          className="vibe-link inline-flex min-h-[36px] items-center gap-1.5 text-xs underline sm:min-h-0"
                        >
                          <FileDown className="h-3.5 w-3.5" /> {group.mediaFile.originalName}
                        </a>
                      )}
                    </div>
                  )}
                  {group.passageText && (
                    <div className="prose-reading mt-3 break-words rounded-xl border border-vibe-border bg-vibe-canvas p-4 text-[15px]">
                      <MarkdownContent content={group.passageText} />
                    </div>
                  )}
                </Card>
              )}

              {group.questions.map((q) => {
                const sa = ansMap.get(q.id);
                const accepted = safeJsonParse<string[]>(q.acceptedAnswersJson, []);
                const expectedDisplay = formatExpectedAnswerDisplay(q.type, accepted);
                const hasOverride = sa?.overrideScore != null;
                const effectiveScore = hasOverride ? sa.overrideScore! : sa?.autoScore ?? null;
                const isCorrect = hasOverride
                  ? effectiveScore! >= q.points
                  : sa?.autoIsCorrect ?? null;
                const displayAnswer = formatStudentAnswerDisplay(
                  sa?.selectedOptionsJson,
                  sa?.responseText,
                );
                return (
                  <Card key={q.id} variation="outlined" padding="1.25rem">
                    <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                      <span className="font-mono font-tabular text-xs font-bold text-vibe-brand">
                        Q{q.questionNumber ?? ""}
                      </span>
                      {isCorrect != null && (
                        <span
                          className={`rounded-full px-2 py-0.5 font-tabular text-[11px] font-bold ${
                            isCorrect
                              ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300"
                              : "bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300"
                          }`}
                        >
                          {isCorrect ? t.reports.correct : t.reports.incorrect} (
                          <span className="font-mono">
                            {effectiveScore ?? 0}/{q.points}
                          </span>
                          ){hasOverride ? ` · ${t.reports.adjustedTag}` : ""}
                        </span>
                      )}
                    </div>
                    <div className="mb-3 break-words text-sm font-semibold">
                      <MarkdownContent content={q.prompt} inline />
                    </div>

                    {q.type === "FREE_WRITING" ? (
                      <AnnotatedTextWorkspace
                        text={sa?.responseText ?? ""}
                        targetKey={`answer:${q.id}`}
                        annotations={annList}
                        editable={false}
                      />
                    ) : q.type === "SPEAKING_AUDIO" && sa?.fileAsset ? (
                      <AudioTimestampFeedback
                        audioFileId={sa.fileAsset.id}
                        targetKey={`answer:${q.id}`}
                        label={sa.fileAsset.originalName}
                        annotations={annList}
                        editable={false}
                        transcriptionEnabled={settings.enableAudioTranscription}
                      />
                    ) : q.type === "FILE_UPLOAD" && sa?.fileAsset ? (
                      <a
                        href={`/api/files/${sa.fileAsset.id}`}
                        target="_blank"
                        rel="noreferrer"
                        className="vibe-btn-secondary vibe-btn-sm max-w-full min-w-0"
                      >
                        <FileDown className="h-3.5 w-3.5 shrink-0" />
                        <span className="truncate">{sa.fileAsset.originalName}</span>
                      </a>
                    ) : (
                      <div className="space-y-1.5 text-sm">
                        <div className="break-words rounded-lg border border-vibe-border bg-vibe-canvas px-3 py-2">
                          <strong>{t.reports.yourAnswer}:</strong>{" "}
                          {displayAnswer || <em className="text-vibe-dim">{t.reports.blank}</em>}
                        </div>
                        {sa?.overrideNote && (
                          <div className="text-xs font-medium text-amber-800 dark:text-amber-300">
                            {t.reports.teacherNotePrefix}: {sa.overrideNote}
                          </div>
                        )}
                        {revealKey && expectedDisplay && !isCorrect && (
                          <div className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                            {t.reports.acceptedPrefix}: {expectedDisplay}
                          </div>
                        )}
                        {revealKey && q.explanation && (
                          <div className="text-xs text-vibe-sub">{q.explanation}</div>
                        )}
                      </div>
                    )}
                  </Card>
                );
              })}
            </div>
          ))}
        </div>

        <div className="space-y-4">
          {rubric && (
            <RubricPanel
              title={t.reports.rubricBreakdown}
              criteria={WRITING_TASK_2_RUBRIC}
              scores={rubric}
              computedBand={rubricBand}
              readOnly
            />
          )}
          {safeSubmission.revisions.length > 0 && (
            <Card variation="outlined" padding="1rem">
              <Heading level={6} className="mb-2 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-vibe-sub">
                <History className="h-3.5 w-3.5" /> {t.reports.gradeHistory}
              </Heading>
              <div className="space-y-2 text-xs">
                {safeSubmission.revisions.map((r) => (
                  <div key={r.id} className="rounded border border-vibe-border bg-vibe-canvas p-2">
                    <div className="font-bold">{revisionActionLabel(r.action, t, locale)}</div>
                    <Text fontSize="0.72rem" variation="tertiary">
                      {r.grader.name} · {formatDateTime(r.createdAt, locale)}
                    </Text>
                  </div>
                ))}
              </div>
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}
