import { notFound, redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { requireUserPage } from "@/lib/auth/guards";
import { canUserAccessAssignment, getStudentCategoryContext } from "@/lib/auth/student-category";
import { canStudentAccessExerciseByAudience } from "@/lib/auth/audience";
import { sanitizeQuestionForStudent, safeJsonParse } from "@/lib/ielts/sanitizer";
import { checkAssignmentSubmissionWindow } from "@/lib/exercises/submission-window";
import { ExerciseRunnerClient } from "@/components/exercises/ExerciseRunnerClient";

export default async function SubmitExercisePage({
  params,
  searchParams,
}: {
  params: Promise<{ exerciseId: string }>;
  searchParams: Promise<{ assignmentId?: string }>;
}) {
  const user = await requireUserPage();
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
              mediaFile: { select: { id: true, originalName: true, mimeType: true } },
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
  if (user.role === "STUDENT") {
    const studentCtx = await getStudentCategoryContext(user.id);
    if (!canStudentAccessExerciseByAudience(user, assignment.exercise, studentCtx)) {
      notFound();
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
  const now = new Date();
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
      try {
        draft = await prisma.exerciseSubmission.create({
          data: {
            assignmentId: assignment.id,
            studentId: user.id,
            attemptNumber: assignment.submissions.length + 1,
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
      groups={assignment.exercise.groups.map((g) => ({
        id: g.id,
        title: g.title,
        instructions: g.instructions,
        passageText: g.passageText,
        mediaFile: g.mediaFile,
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
