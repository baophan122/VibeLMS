import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/db";
import { requireRolePage } from "@/lib/auth/guards";
import { getCurrentUser } from "@/lib/auth/session";
import { teacherOwnedAssignmentWhere } from "@/lib/auth/student-category";
import { getServerMessages } from "@/lib/i18n/server";
import { resolveNavLabel } from "@/lib/i18n/messages";
import { safeJsonParse } from "@/lib/ielts/sanitizer";
import { filterSectionsForAttempt, resolveWritingTasksMinWords } from "@/lib/ielts/attempt-scope";
import {
  canTeacherAccessIeltsAttempt,
  teacherOwnedIeltsAttemptWhere,
} from "@/lib/grading/submission-visibility";
import { IeltsGraderClient } from "@/components/grading/IeltsGraderClient";
import { getSiteSettings } from "@/lib/settings/site-settings";
import type { IeltsModule } from "@/lib/ielts/band-conversion";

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
  const fallback = resolveNavLabel(settings.navGradingLabel, "grading", locale);
  if (!user || (user.role !== "TEACHER" && user.role !== "ADMIN")) {
    return { title: fallback };
  }
  const attempt = await prisma.ieltsAttempt.findUnique({
    where: { id: attemptId },
    select: {
      assignmentId: true,
      ownerTeacherId: true,
      studentId: true,
      test: { select: { authorId: true } },
      assignment: { select: { classroom: { select: { teacherId: true } } } },
      student: {
        select: {
          name: true,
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
  if (!attempt || !canTeacherAccessIeltsAttempt(user, attempt)) {
    return { title: fallback };
  }
  return { title: `${fallback}: ${attempt.student.name}` };
}

export default async function GradeIeltsPage({
  params,
}: {
  params: Promise<{ attemptId: string }>;
}) {
  const user = await requireRolePage(["TEACHER", "ADMIN"]);
  const { attemptId } = await params;

  const [attempt, nextAttempt, nextSub, settings, snippets, { t }] = await Promise.all([
    prisma.ieltsAttempt.findUnique({
      where: { id: attemptId },
      include: {
        student: {
          select: {
            name: true,
            role: true,
            assignedTeacherId: true,
            memberships: {
              where: { classroom: { isArchived: false } },
              select: { classroom: { select: { teacherId: true, isArchived: true } } },
            },
          },
        },
        correctedFile: { select: { id: true, originalName: true } },
        assignment: { include: { classroom: { select: { teacherId: true } } } },
        test: {
          include: {
            sections: {
              orderBy: { orderIndex: "asc" },
              include: {
                groups: {
                  orderBy: { orderIndex: "asc" },
                  include: { questions: { orderBy: { orderIndex: "asc" } } },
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
    }),
    prisma.ieltsAttempt.findFirst({
      where: {
        id: { not: attemptId },
        status: { in: ["SUBMITTED", "IN_REVIEW"] },
        ...(user.role === "TEACHER" ? teacherOwnedIeltsAttemptWhere(user.id) : {}),
      },
      orderBy: { submittedAt: "asc" },
      select: { id: true },
    }),
    prisma.exerciseSubmission.findFirst({
      where: {
        status: { in: ["SUBMITTED", "IN_REVIEW"] },
        ...(user.role === "TEACHER"
          ? { assignment: teacherOwnedAssignmentWhere(user.id) }
          : {}),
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
    getServerMessages(),
  ]);

  if (!attempt) notFound();

  const allowed = canTeacherAccessIeltsAttempt(user, attempt);
  if (!allowed) notFound();

  const nextPendingHref = nextAttempt
    ? `/grading/ielts/${nextAttempt.id}`
    : nextSub
      ? `/grading/exercise/${nextSub.id}`
      : null;

  const scoped = filterSectionsForAttempt(attempt.test.sections, attempt.selectedGroupIdsJson);
  const respMap = new Map(attempt.responses.map((r) => [r.questionId, r]));
  const listeningSection = scoped.sections.find((s) => s.skill === "LISTENING");
  const readingSection = scoped.sections.find((s) => s.skill === "READING");
  const writingSection = scoped.sections.find((s) => s.skill === "WRITING");
  const speakingSection = scoped.sections.find((s) => s.skill === "SPEAKING");

  const mapObjective = (sec: typeof listeningSection) =>
    (sec?.groups ?? []).flatMap((g) =>
      g.questions.map((q) => {
        const resp = respMap.get(q.id);
        return {
          questionId: q.id,
          questionNumber: q.questionNumber,
          type: q.type,
          groupTitle: g.title,
          prompt: q.prompt,
          points: q.points,
          responseText: resp?.responseText ?? "",
          selectedOptions: safeJsonParse<string[]>(resp?.selectedOptionsJson, []),
          acceptedAnswers: safeJsonParse<string[]>(q.acceptedAnswersJson, []),
          explanation: q.explanation,
          autoIsCorrect: resp?.autoIsCorrect ?? null,
          autoScore: resp?.autoScore ?? null,
          overrideScore: resp?.overrideScore ?? null,
          overrideNote: resp?.overrideNote ?? null,
        };
      }),
    );

  const rawWritingTasks = (writingSection?.groups ?? []).flatMap((g) => {
    const meta = safeJsonParse<{ minWords?: number; taskNumber?: number }>(g.promptMetaJson, {});
    return g.questions.map((q) => ({
      questionId: q.id,
      label: g.title,
      taskNumber: meta.taskNumber ?? null,
      prompt: g.passageText ?? q.prompt,
      chartFileId: g.mediaFileId,
      minWords: meta.minWords ?? null,
      responseText: respMap.get(q.id)?.responseText ?? "",
    }));
  });
  const writingTasks = resolveWritingTasksMinWords(rawWritingTasks).map(({ item, minWords }) => ({
    questionId: item.questionId,
    label: item.label,
    taskNumber: item.taskNumber,
    prompt: item.prompt,
    chartFileId: item.chartFileId,
    minWords,
    responseText: item.responseText,
  }));

  const speakingResponses = (speakingSection?.groups ?? []).flatMap((g) =>
    g.questions.map((q) => {
      const resp = respMap.get(q.id);
      return {
        questionId: q.id,
        label: g.title,
        prompt: q.prompt,
        fileAssetId: resp?.fileAsset?.id ?? null,
        fileName: resp?.fileAsset?.originalName ?? null,
      };
    }),
  );

  return (
    <div className="space-y-4">
      {scoped.isPartial && (
        <div
          role="status"
          className="rounded-xl border border-amber-300/80 bg-amber-50/80 px-4 py-2.5 text-xs font-semibold text-amber-900 dark:border-amber-800/70 dark:bg-amber-950/40 dark:text-amber-200"
        >
          {t.ielts.partialGraderBanner
            .replace("{selected}", String(scoped.selectedGroupCount))
            .replace("{total}", String(scoped.totalGroupCount))}
        </div>
      )}
      <IeltsGraderClient
        attemptId={attempt.id}
        initialUpdatedAt={attempt.updatedAt.toISOString()}
        studentName={attempt.student.name}
        testTitle={attempt.test.title}
        module={attempt.test.module as IeltsModule}
        status={attempt.status}
        nextPendingHref={nextPendingHref}
        transcriptionEnabled={settings.enableAudioTranscription}
        listeningItems={mapObjective(listeningSection)}
        readingItems={mapObjective(readingSection)}
        writingTasks={writingTasks}
        speakingResponses={speakingResponses}
        initialRubric={safeJsonParse(attempt.rubricScoresJson, {})}
        initialFeedback={attempt.overallFeedback ?? ""}
        initialCorrectedFile={attempt.correctedFile}
        initialSnippets={snippets}
        initialAnnotations={attempt.annotations.map((a) => ({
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
        revisions={attempt.revisions.map((r) => ({
          id: r.id,
          action: r.action,
          note: r.note,
          createdAt: r.createdAt.toISOString(),
          graderName: r.grader.name,
        }))}
      />
    </div>
  );
}
