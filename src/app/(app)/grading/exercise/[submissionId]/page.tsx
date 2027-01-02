import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/db";
import { requireRolePage } from "@/lib/auth/guards";
import { getCurrentUser } from "@/lib/auth/session";
import { getAssignmentOwnerId, teacherOwnedAssignmentWhere } from "@/lib/auth/student-category";
import { teacherOwnedIeltsAttemptWhere } from "@/lib/grading/submission-visibility";
import { getServerMessages } from "@/lib/i18n/server";
import { resolveNavLabel } from "@/lib/i18n/messages";
import { safeJsonParse } from "@/lib/ielts/sanitizer";
import { getSiteSettings } from "@/lib/settings/site-settings";
import { ExerciseGraderClient } from "@/components/grading/ExerciseGraderClient";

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
  const fallback = resolveNavLabel(settings.navGradingLabel, "grading", locale);
  if (!user || (user.role !== "TEACHER" && user.role !== "ADMIN")) {
    return { title: fallback };
  }
  const submission = await prisma.exerciseSubmission.findUnique({
    where: { id: submissionId },
    select: {
      student: { select: { name: true } },
      assignment: {
        select: {
          assignedById: true,
          classroom: { select: { teacherId: true } },
          exercise: { select: { authorId: true } },
        },
      },
    },
  });
  if (
    !submission ||
    (user.role !== "ADMIN" && getAssignmentOwnerId(submission.assignment) !== user.id)
  ) {
    return { title: fallback };
  }
  return { title: `${fallback}: ${submission.student.name}` };
}

export default async function GradeExercisePage({
  params,
}: {
  params: Promise<{ submissionId: string }>;
}) {
  const [user, { t }] = await Promise.all([
    requireRolePage(["TEACHER", "ADMIN"]),
    getServerMessages(),
  ]);
  const { submissionId } = await params;

  const [submission, nextSub, nextAttempt, settings, snippets] = await Promise.all([
    prisma.exerciseSubmission.findUnique({
      where: { id: submissionId },
      include: {
        student: { select: { name: true } },
        attachedFile: { select: { id: true, originalName: true } },
        correctedFile: { select: { id: true, originalName: true } },
        assignment: {
          include: {
            classroom: { select: { title: true, teacherId: true } },
            exercise: {
              include: {
                groups: {
                  orderBy: { orderIndex: "asc" },
                  include: {
                    mediaFile: { select: { id: true, originalName: true, mimeType: true } },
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
          include: { grader: { select: { name: true } } },
        },
      },
    }),
    prisma.exerciseSubmission.findFirst({
      where: {
        id: { not: submissionId },
        status: { in: ["SUBMITTED", "IN_REVIEW"] },
        ...(user.role === "TEACHER"
          ? { assignment: teacherOwnedAssignmentWhere(user.id) }
          : {}),
      },
      orderBy: { submittedAt: "asc" },
      select: { id: true },
    }),
    prisma.ieltsAttempt.findFirst({
      where: {
        status: { in: ["SUBMITTED", "IN_REVIEW"] },
        ...(user.role === "TEACHER" ? teacherOwnedIeltsAttemptWhere(user.id) : {}),
      },
      orderBy: { submittedAt: "asc" },
      select: { id: true },
    }),
    getSiteSettings(),
    prisma.feedbackSnippet.findMany({
      where: { authorId: user.id },
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        title: true,
        category: true,
        comment: true,
        suggestion: true,
      },
    }),
  ]);

  if (!submission) notFound();
  if (user.role !== "ADMIN" && getAssignmentOwnerId(submission.assignment) !== user.id) {
    notFound();
  }

  const nextPendingHref = nextSub
    ? `/grading/exercise/${nextSub.id}`
    : nextAttempt
      ? `/grading/ielts/${nextAttempt.id}`
      : null;

  const ansMap = new Map(submission.answers.map((a) => [a.questionId, a]));
  const prevSub =
    submission.attemptNumber > 1
      ? await prisma.exerciseSubmission.findFirst({
          where: {
            assignmentId: submission.assignmentId,
            studentId: submission.studentId,
            attemptNumber: submission.attemptNumber - 1,
          },
          include: { answers: { select: { questionId: true, responseText: true } } },
        })
      : null;
  const prevAnsMap = new Map((prevSub?.answers ?? []).map((a) => [a.questionId, a.responseText ?? ""]));

  // Also check the most recent GradeRevision snapshot for in-place revision diffs (E-14)
  let revisionAnsMap: Map<string, string> | null = null;
  if (!prevSub && submission.revisions.length > 0) {
    for (const rev of submission.revisions) {
      const snap = safeJsonParse<{ answerTexts?: Record<string, string> } | null>(
        rev.snapshotJson,
        null,
      );
      if (snap?.answerTexts && Object.keys(snap.answerTexts).length > 0) {
        revisionAnsMap = new Map(Object.entries(snap.answerTexts));
        break;
      }
    }
  }

  const orderedQuestions = submission.assignment.exercise.groups.flatMap((g) => g.questions);

  return (
    <ExerciseGraderClient
      submissionId={submission.id}
      studentName={submission.student.name}
      assignmentTitle={submission.assignment.title}
      classroomTitle={submission.assignment.classroom?.title ?? t.roles.oneOnOne}
      status={submission.status}
      attachedFile={submission.attachedFile}
      nextPendingHref={nextPendingHref}
      transcriptionEnabled={settings.enableAudioTranscription}
      groups={submission.assignment.exercise.groups.map((g) => ({
        id: g.id,
        title: g.title,
        instructions: g.instructions,
        passageText: g.passageText,
        mediaFile: g.mediaFile,
        questionIds: g.questions.map((q) => q.id),
      }))}
      answers={orderedQuestions.map((q) => {
        const sa = ansMap.get(q.id);
        return {
          questionId: q.id,
          questionNumber: q.questionNumber,
          type: q.type,
          prompt: q.prompt,
          points: q.points,
          responseText: sa?.responseText ?? "",
          selectedOptions: safeJsonParse<string[]>(sa?.selectedOptionsJson, []),
          acceptedAnswers: safeJsonParse<string[]>(q.acceptedAnswersJson, []),
          autoIsCorrect: sa?.autoIsCorrect ?? null,
          autoScore: sa?.autoScore ?? null,
          overrideScore: sa?.overrideScore ?? null,
          overrideNote: sa?.overrideNote ?? null,
          fileAssetId: sa?.fileAsset?.id ?? null,
          fileOriginalName: sa?.fileAsset?.originalName ?? null,
          previousText: prevSub
            ? (prevAnsMap.get(q.id) ?? "")
            : revisionAnsMap
              ? (revisionAnsMap.get(q.id) ?? "")
              : null,
        };
      })}
      initialRubric={safeJsonParse(submission.rubricScoresJson, null)}
      initialFeedback={submission.overallFeedback ?? ""}
      initialCorrectedFile={submission.correctedFile}
      initialManualScore={submission.manualScore}
      initialManualMax={submission.manualMax}
      initialSnippets={snippets}
      initialAnnotations={submission.annotations.map((a) => ({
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
      }))}
      revisions={submission.revisions.map((r) => ({
        id: r.id,
        action: r.action,
        note: r.note,
        graderName: r.grader.name,
        createdAt: r.createdAt.toISOString(),
      }))}
    />
  );
}
