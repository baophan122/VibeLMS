import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/db";
import { requireRolePage } from "@/lib/auth/guards";
import { getCurrentUser } from "@/lib/auth/session";
import { getTeacherStudents } from "@/lib/auth/student-category";
import { normalizeAudienceScope } from "@/lib/auth/audience";
import { getServerMessages } from "@/lib/i18n/server";
import { resolveNavLabel } from "@/lib/i18n/messages";
import { getSiteSettings } from "@/lib/settings/site-settings";
import { getDriveStatusSummary } from "@/lib/storage/gdrive-config";
import { safeJsonParse } from "@/lib/ielts/sanitizer";
import { ExerciseBuilder } from "@/components/exercises/ExerciseBuilder";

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
    select: { title: true, authorId: true },
  });
  if (!exercise || (user.role !== "ADMIN" && exercise.authorId !== user.id)) {
    return { title: fallback };
  }
  return { title: `${t.common.edit}: ${exercise.title}` };
}

export default async function EditExercisePage({
  params,
}: {
  params: Promise<{ exerciseId: string }>;
}) {
  const user = await requireRolePage(["TEACHER", "ADMIN"]);
  const { exerciseId } = await params;

  const [exercise, classrooms, students, submissionCount, driveStatus, settings] = await Promise.all([
    prisma.exercise.findUnique({
      where: { id: exerciseId },
      include: {
        worksheetFile: { select: { id: true, originalName: true } },
        groups: {
          orderBy: { orderIndex: "asc" },
          include: {
            mediaFile: { select: { id: true, originalName: true } },
            questions: { orderBy: { orderIndex: "asc" } },
          },
        },
      },
    }),
    prisma.classroom.findMany({
      where: user.role === "ADMIN" ? { isArchived: false } : { teacherId: user.id, isArchived: false },
      orderBy: { title: "asc" },
      select: { id: true, title: true, isIeltsClass: true },
    }),
    getTeacherStudents(user),
    prisma.exerciseSubmission.count({
      where: { assignment: { exerciseId } },
    }),
    getDriveStatusSummary(),
    getSiteSettings(),
  ]);
  if (!exercise) notFound();
  if (user.role !== "ADMIN" && exercise.authorId !== user.id) notFound();

  return (
    <ExerciseBuilder
      mode="edit"
      exerciseId={exercise.id}
      hasSubmissions={submissionCount > 0}
      classrooms={classrooms}
      students={students}
      transcriptionEnabled={settings.enableAudioTranscription}
      driveConfig={{
        enabled: driveStatus.enabled && driveStatus.connected && Boolean(driveStatus.documentsFolderId),
        thresholdMb: driveStatus.thresholdMb,
        maxUploadSizeMb: driveStatus.maxUploadSizeMb,
      }}
      initialData={{
        title: exercise.title,
        description: exercise.description,
        skill: exercise.skill,
        kind: exercise.kind === "EXAM" ? "EXAM" : "ASSIGNMENT",
        level: exercise.level,
        instructions: exercise.instructions,
        status: exercise.status,
        audienceScope: normalizeAudienceScope(exercise.audienceScope),
        audienceClassroomId: exercise.audienceClassroomId,
        audienceStudentId: exercise.audienceStudentId,
        isGraded: exercise.isGraded,
        isWorksheet: exercise.isWorksheet,
        worksheetFileId: exercise.worksheetFileId,
        worksheetFileName: exercise.worksheetFile?.originalName ?? null,
        groups: exercise.groups.map((g) => ({
          id: g.id,
          title: g.title,
          instructions: g.instructions,
          passageText: g.passageText ?? "",
          mediaFileId: g.mediaFileId,
          mediaFileName: g.mediaFile?.originalName ?? null,
          questions: g.questions.map((q) => ({
            id: q.id,
            type: q.type,
            prompt: q.prompt,
            options: safeJsonParse<unknown[]>(q.optionsJson, []).map((opt, idx) =>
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
            acceptedAnswersText: safeJsonParse<string[]>(q.acceptedAnswersJson, []).join("|"),
            maxWords: q.maxWords ? String(q.maxWords) : "",
            points: String(q.points),
            explanation: q.explanation ?? "",
          })),
        })),
      }}
    />
  );
}
