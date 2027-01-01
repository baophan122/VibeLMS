import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ArrowLeft, Lock } from "lucide-react";
import { Card, Heading } from "@/components/ui/amplify";
import { prisma } from "@/lib/db";
import { requireUserPage } from "@/lib/auth/guards";
import { canUserAccessAssignment, getStudentCategoryContext } from "@/lib/auth/student-category";
import { canStudentAccessExerciseByAudience } from "@/lib/auth/audience";
import { getServerMessages } from "@/lib/i18n/server";
import { getSiteSettings } from "@/lib/settings/site-settings";
import { sanitizeQuestionForStudent, safeJsonParse } from "@/lib/ielts/sanitizer";
import { checkAssignmentSubmissionWindow } from "@/lib/exercises/submission-window";
import { ExerciseRunnerClient } from "@/components/exercises/ExerciseRunnerClient";
import { formatDateTime } from "@/lib/utils";

export default async function SubmitExercisePage({
  params,
  searchParams,
}: {
  params: Promise<{ exerciseId: string }>;
  searchParams: Promise<{ assignmentId?: string }>;
}) {
  const [user, settings, { t, locale }] = await Promise.all([
    requireUserPage(),
    getSiteSettings(),
    getServerMessages(),
  ]);
  const { exerciseId } = await params;
  const { assignmentId } = await searchParams;
  if (!assignmentId) notFound();

  const assignment = await prisma.assignment.findUnique({
    where: { id: assignmentId },
    include: {
      classroom: { select: { teacherId: true } },
      exercise: {
        include: {
          worksheetFile: { select: { id: true, originalName: true } },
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
      submissions: {
        where: { studentId: user.id },
        orderBy: { attemptNumber: "desc" },
        include: {
          answers: true,
          attachedFile: { select: { id: true, originalName: true } },
        },
      },
    },
  });

  if (!assignment || assignment.exerciseId !== exerciseId) notFound();
  const allowed = await canUserAccessAssignment(user, assignment);
  if (!allowed) notFound();
  const now = new Date();
  if (user.role === "STUDENT") {
    if (assignment.exercise.status !== "PUBLISHED") {
      notFound();
    }
    const studentCtx = await getStudentCategoryContext(user.id);
    if (!canStudentAccessExerciseByAudience(user, assignment.exercise, studentCtx)) {
      notFound();
    }
    if (assignment.openAt && now.getTime() < assignment.openAt.getTime()) {
      return (
        <div className="mx-auto max-w-lg space-y-4">
          <Link
            href={assignment.classroomId ? `/classrooms/${assignment.classroomId}` : "/exercises"}
            className="inline-flex min-h-[36px] items-center gap-1.5 text-xs font-semibold text-vibe-sub hover:text-vibe-ink"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> {t.common.back}
          </Link>
          <Card variation="outlined" padding="2.5rem" className="text-center">
            <Lock className="mx-auto mb-3 h-8 w-8 text-vibe-dim" />
            <Heading level={4} className="font-bold">
              {assignment.title}
            </Heading>
            <p className="mt-2 text-sm text-vibe-sub">{t.exercises.notOpenYet}</p>
            <p className="mt-1 font-tabular text-xs font-semibold text-vibe-dim">
              {t.exercises.opensAtPrefix}: {formatDateTime(assignment.openAt, locale)}
            </p>
          </Card>
        </div>
      );
    }
  }

  let draft = assignment.submissions.find((s) =>
    ["IN_PROGRESS", "REVISION_REQUESTED"].includes(s.status),
  );

  // Enforce maxAttempts before rendering a fresh form
  if (!draft && assignment.submissions.length >= assignment.maxAttempts) {
    const latest = assignment.submissions[0];
    if (latest) {
      redirect(`/submissions/${latest.id}`);
    }
  }

  // For timed assignments, start the server-side countdown immediately when a student opens a new attempt
  if (!draft && assignment.timeLimitMin && user.role === "STUDENT") {
    const windowCheck = checkAssignmentSubmissionWindow({
      now,
      role: user.role,
      openAt: assignment.openAt,
      dueAt: assignment.dueAt,
      allowLate: assignment.allowLate,
      existingStatus: null,
      existingExpiresAt: null,
    });
    if (windowCheck.ok) {
      const nextAttemptNumber =
        Math.max(0, ...assignment.submissions.map((s) => s.attemptNumber)) + 1;
      try {
        draft = await prisma.exerciseSubmission.create({
          data: {
            assignmentId: assignment.id,
            studentId: user.id,
            attemptNumber: nextAttemptNumber,
            status: "IN_PROGRESS",
            expiresAt: new Date(now.getTime() + assignment.timeLimitMin * 60_000),
          },
          include: {
            answers: true,
            attachedFile: { select: { id: true, originalName: true } },
          },
        });
      } catch {
        draft =
          (await prisma.exerciseSubmission.findFirst({
            where: {
              assignmentId: assignment.id,
              studentId: user.id,
              status: { in: ["IN_PROGRESS", "REVISION_REQUESTED"] },
            },
            orderBy: { attemptNumber: "desc" },
            include: {
              answers: true,
              attachedFile: { select: { id: true, originalName: true } },
            },
          })) ?? undefined;
      }
    }
  }

  const initialAnswers: Record<
    string,
    { responseText: string; selectedOptions: string[]; fileAssetId?: string | null }
  > = {};
  for (const a of draft?.answers ?? []) {
    initialAnswers[a.questionId] = {
      responseText: a.responseText ?? "",
      selectedOptions: safeJsonParse<string[]>(a.selectedOptionsJson, []),
      fileAssetId: a.fileAssetId,
    };
  }

  return (
    <ExerciseRunnerClient
      assignmentId={assignment.id}
      title={assignment.title}
      instructions={assignment.instructions || assignment.exercise.instructions}
      skill={assignment.exercise.skill}
      openAt={assignment.openAt ? assignment.openAt.toISOString() : null}
      dueAt={assignment.dueAt ? assignment.dueAt.toISOString() : null}
      allowLate={assignment.allowLate}
      expiresAt={draft?.expiresAt ? draft.expiresAt.toISOString() : null}
      initialNowMs={now.getTime()}
      timeLimitMin={assignment.timeLimitMin}
      isRevision={draft?.status === "REVISION_REQUESTED"}
      revisionFeedback={draft?.status === "REVISION_REQUESTED" ? (draft.overallFeedback ?? null) : null}
      hasActiveDraft={Boolean(draft)}
      worksheetFile={assignment.exercise.worksheetFile}
      initialAttachedFile={draft?.attachedFile ?? null}
      vocabEnabled={settings.enableVocabSection}
      groups={assignment.exercise.groups.map((g) => ({
        id: g.id,
        title: g.title,
        instructions: g.instructions,
        passageText: g.passageText,
        mediaFile: g.mediaFile
          ? {
              id: g.mediaFile.id,
              originalName: g.mediaFile.originalName,
              mimeType: g.mediaFile.mimeType,
              hasSyncedTranscript: g.mediaFile.audioTranscript?.status === "READY",
            }
          : null,
        audioFile: g.audioFile
          ? {
              id: g.audioFile.id,
              originalName: g.audioFile.originalName,
              mimeType: g.audioFile.mimeType,
              hasSyncedTranscript: g.audioFile.audioTranscript?.status === "READY",
            }
          : null,
        questions: g.questions.map((q) => {
          const sanitized = sanitizeQuestionForStudent(q, false);
          return {
            ...sanitized,
            options: (sanitized.options as Array<unknown>).map((opt, idx) =>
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
            ),
          };
        }),
      }))}
      initialAnswers={initialAnswers}
    />
  );
}
