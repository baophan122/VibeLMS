import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, FileDown, History } from "lucide-react";
import { Card, Heading, Text } from "@/components/ui/amplify";
import { prisma } from "@/lib/db";
import { requireUserPage } from "@/lib/auth/guards";
import { getServerMessages } from "@/lib/i18n/server";
import { safeJsonParse } from "@/lib/ielts/sanitizer";
import { WRITING_TASK_2_RUBRIC } from "@/lib/ielts/rubrics";
import { AnnotatedTextWorkspace, AudioTimestampFeedback } from "@/components/grading/AnnotationWorkspace";
import { RubricPanel } from "@/components/grading/RubricPanel";
import { PageHeader, StatusBadge } from "@/components/ui";
import { formatDateTime } from "@/lib/utils";

export default async function StudentSubmissionReviewPage({
  params,
}: {
  params: Promise<{ submissionId: string }>;
}) {
  const user = await requireUserPage();
  const { t, locale } = await getServerMessages();
  const { submissionId } = await params;

  const submission = await prisma.exerciseSubmission.findUnique({
    where: { id: submissionId },
    include: {
      student: { select: { name: true } },
      correctedFile: { select: { id: true, originalName: true } },
      assignment: {
        include: {
          classroom: { select: { id: true, title: true, teacherId: true } },
          exercise: {
            include: {
              groups: {
                orderBy: { orderIndex: "asc" },
                include: { questions: { orderBy: { orderIndex: "asc" } } },
              },
            },
          },
        },
      },
      answers: { include: { fileAsset: { select: { id: true, originalName: true } } } },
      annotations: { orderBy: { createdAt: "asc" } },
      revisions: {
        orderBy: { createdAt: "desc" },
        include: { grader: { select: { name: true } } },
      },
    },
  });

  if (!submission) notFound();
  const isOwner = submission.studentId === user.id;
  const isTeacher = user.role === "ADMIN" || submission.assignment.classroom.teacherId === user.id;
  if (!isOwner && !isTeacher) notFound();

  const revealKey =
    isTeacher || (submission.status === "GRADED" && submission.assignment.showAnswerKey);
  const ansMap = new Map(submission.answers.map((a) => [a.questionId, a]));
  const rubric = safeJsonParse<Record<string, number> | null>(submission.rubricScoresJson, null);
  const allQuestions = submission.assignment.exercise.groups.flatMap((g) => g.questions);

  const annList = submission.annotations.map((a) => ({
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
    <div className="space-y-5">
      <Link
        href={`/classrooms/${submission.assignment.classroom.id}`}
        className="inline-flex min-h-[36px] items-center gap-1.5 text-xs font-semibold text-vibe-sub hover:text-vibe-ink"
      >
        <ArrowLeft className="h-3.5 w-3.5" /> {t.reports.backToPrefix} {submission.assignment.classroom.title}
      </Link>

      <PageHeader
        eyebrow={t.reports.submissionEyebrow}
        title={submission.assignment.title}
        subtitle={`${t.reports.submittedPrefix} ${formatDateTime(submission.submittedAt, locale)}`}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {submission.overallScore != null && (
              <span className="rounded-full bg-[#1D4E89] px-3 py-1 font-mono text-sm font-bold text-white">
                {submission.overallScore}/{submission.maxScore ?? "—"}
              </span>
            )}
            <StatusBadge status={submission.status} />
            {submission.status === "REVISION_REQUESTED" && isOwner && (
              <Link
                href={`/exercises/${submission.assignment.exerciseId}/submit?assignmentId=${submission.assignmentId}`}
                className="inline-flex min-h-[40px] items-center rounded-lg bg-[#1D4E89] px-3 py-1.5 text-xs font-semibold text-white sm:min-h-0"
              >
                {t.reports.reviseResubmit}
              </Link>
            )}
          </div>
        }
      />

      {submission.overallFeedback && (
        <Card variation="outlined" padding="1.25rem">
          <div className="text-xs font-bold uppercase tracking-wider text-[#0E7490]">
            {t.reports.teacherSummary}
          </div>
          <p className="mt-2 whitespace-pre-wrap break-words text-sm leading-relaxed text-vibe-ink">
            {submission.overallFeedback}
          </p>
          {submission.correctedFile && (
            <a
              href={`/api/files/${submission.correctedFile.id}`}
              target="_blank"
              rel="noreferrer"
              className="mt-3 inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-vibe-border px-3 py-1.5 text-xs font-semibold text-[#1D4E89] hover:bg-vibe-muted sm:min-h-0"
            >
              <FileDown className="h-3.5 w-3.5 shrink-0" />{" "}
              <span className="break-all">{t.reports.downloadAnnotatedFile} ({submission.correctedFile.originalName})</span>
            </a>
          )}
        </Card>
      )}

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          {allQuestions.map((q) => {
            const sa = ansMap.get(q.id);
            const accepted = safeJsonParse<string[]>(q.acceptedAnswersJson, []);
            return (
              <Card key={q.id} variation="outlined" padding="1.25rem">
                <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                  <span className="font-mono text-xs font-bold text-[#1D4E89] dark:text-[#60A5FA]">
                    Q{q.questionNumber ?? ""}
                  </span>
                  {sa?.autoIsCorrect != null && (
                    <span
                      className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${
                        sa.autoIsCorrect
                          ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300"
                          : "bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300"
                      }`}
                    >
                      {sa.autoIsCorrect ? t.reports.correct : t.reports.incorrect} ({sa.autoScore ?? 0}/{q.points})
                    </span>
                  )}
                </div>
                <p className="mb-3 break-words text-sm font-semibold">{q.prompt}</p>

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
                  />
                ) : (
                  <div className="space-y-1.5 text-sm">
                    <div className="break-words rounded-lg border border-vibe-border bg-vibe-canvas px-3 py-2">
                      <strong>{t.reports.yourAnswer}:</strong>{" "}
                      {sa?.selectedOptionsJson
                        ? safeJsonParse<string[]>(sa.selectedOptionsJson, []).join(", ")
                        : sa?.responseText || <em className="text-vibe-dim">{t.reports.blank}</em>}
                    </div>
                    {revealKey && accepted.length > 0 && !sa?.autoIsCorrect && (
                      <div className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                        {t.reports.acceptedPrefix}: {accepted.join(" / ")}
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

        <div className="space-y-4">
          {rubric && (
            <RubricPanel
              title={t.reports.rubricBreakdown}
              criteria={WRITING_TASK_2_RUBRIC}
              scores={rubric}
              computedBand={submission.overallScore}
              readOnly
            />
          )}
          {submission.revisions.length > 0 && (
            <Card variation="outlined" padding="1rem">
              <Heading level={6} className="mb-2 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-vibe-sub">
                <History className="h-3.5 w-3.5" /> {t.reports.gradeHistory}
              </Heading>
              <div className="space-y-2 text-xs">
                {submission.revisions.map((r) => (
                  <div key={r.id} className="rounded border border-vibe-border bg-vibe-canvas p-2">
                    <div className="font-bold">{r.action.replace(/_/g, " ")}</div>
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
