import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/db";
import { requireRolePage } from "@/lib/auth/guards";
import { getCurrentUser } from "@/lib/auth/session";
import { getAssignmentOwnerId } from "@/lib/auth/student-category";
import { getServerMessages } from "@/lib/i18n/server";
import { resolveNavLabel } from "@/lib/i18n/messages";
import { getSiteSettings } from "@/lib/settings/site-settings";
import { sanitizeQuestionForStudent, safeJsonParse } from "@/lib/ielts/sanitizer";
import { OBJECTIVE_QUESTION_TYPES } from "@/lib/ielts/answer-grader";
import { ExerciseRunnerClient } from "@/components/exercises/ExerciseRunnerClient";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ exerciseId: string }>;
}): Promise<Metadata> {
  const [user, settings, { t, locale }, { exerciseId }] = await Promise.all([
    getCurrentUser(),
    getSiteSettings(),
    getServerMessages(),
    params,
  ]);
  const fallback = resolveNavLabel(settings.navExercisesLabel, "exercises", locale);
  if (!user || (user.role !== "TEACHER" && user.role !== "ADMIN")) {
    return { title: fallback };
  }
  const exercise = await prisma.exercise.findUnique({
    where: { id: exerciseId },
    select: {
      title: true,
      authorId: true,
      assignments: {
        select: {
          assignedById: true,
          classroom: { select: { teacherId: true } },
        },
      },
    },
  });
  if (!exercise) return { title: fallback };
  const canPreview =
    user.role === "ADMIN" ||
    exercise.authorId === user.id ||
    exercise.assignments.some(
      (a) => a.assignedById === user.id || a.classroom?.teacherId === user.id,
    );
  if (!canPreview) return { title: fallback };
  return { title: `${t.exercises.previewBtn}: ${exercise.title}` };
}

export default async function PreviewExerciseAsStudentPage({
  params,
  searchParams,
}: {
  params: Promise<{ exerciseId: string }>;
  searchParams: Promise<{ assignmentId?: string }>;
}) {
  const [user, settings] = await Promise.all([
    requireRolePage(["TEACHER", "ADMIN"]),
    getSiteSettings(),
  ]);
  const [{ exerciseId }, { assignmentId }] = await Promise.all([params, searchParams]);

  const exercise = await prisma.exercise.findUnique({
    where: { id: exerciseId },
    include: {
      worksheetFile: { select: { id: true, originalName: true } },
      assignments: {
        select: {
          id: true,
          title: true,
          instructions: true,
          classroomId: true,
          assignedById: true,
          openAt: true,
          dueAt: true,
          allowLate: true,
          timeLimitMin: true,
          classroom: { select: { teacherId: true } },
        },
      },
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
  });

  if (!exercise) notFound();

  const canPreview =
    user.role === "ADMIN" ||
    exercise.authorId === user.id ||
    exercise.assignments.some(
      (a) => a.assignedById === user.id || a.classroom?.teacherId === user.id,
    );
  if (!canPreview) notFound();

  const matchedAssignment = assignmentId
    ? exercise.assignments.find(
        (a) =>
          a.id === assignmentId &&
          (user.role === "ADMIN" ||
            getAssignmentOwnerId({ ...a, exercise: { authorId: exercise.authorId } }) === user.id),
      ) ?? null
    : null;

  const canEdit = user.role === "ADMIN" || exercise.authorId === user.id;
  const totalQuestionCount = exercise.groups.reduce((sum, g) => sum + g.questions.length, 0);

  const previewAnswerKeys: Record<
    string,
    { type: string; acceptedAnswers: string[]; maxWords: number | null; points: number }
  > = {};
  for (const g of exercise.groups) {
    for (const q of g.questions) {
      if (!OBJECTIVE_QUESTION_TYPES.has(q.type)) continue;
      const accepted = safeJsonParse<string[]>(q.acceptedAnswersJson, []);
      if (accepted.length > 0) {
        previewAnswerKeys[q.id] = {
          type: q.type,
          acceptedAnswers: accepted,
          maxWords: q.maxWords,
          points: q.points,
        };
      }
    }
  }

  return (
    <ExerciseRunnerClient
      assignmentId={matchedAssignment?.id ?? `preview-${exercise.id}`}
      title={matchedAssignment?.title ?? exercise.title}
      instructions={matchedAssignment?.instructions || exercise.instructions}
      skill={exercise.skill}
      isGraded={exercise.isGraded}
      openAt={matchedAssignment?.openAt ? matchedAssignment.openAt.toISOString() : null}
      dueAt={matchedAssignment?.dueAt ? matchedAssignment.dueAt.toISOString() : null}
      allowLate={matchedAssignment?.allowLate ?? true}
      timeLimitMin={matchedAssignment?.timeLimitMin ?? null}
      isStudent={false}
      previewMode
      editHref={canEdit ? `/exercises/${exercise.id}/edit` : null}
      backHref={
        matchedAssignment?.classroomId
          ? `/classrooms/${matchedAssignment.classroomId}`
          : "/exercises"
      }
      worksheetFile={exercise.worksheetFile}
      vocabEnabled={settings.enableVocabSection}
      questionCount={totalQuestionCount}
      previewAnswerKeys={previewAnswerKeys}
      groups={exercise.groups.map((g) => ({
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
            ),
          };
        }),
      }))}
      initialAnswers={{}}
    />
  );
}
