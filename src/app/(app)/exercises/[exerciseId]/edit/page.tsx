import { notFound } from "next/navigation";
import { prisma } from "@/lib/db";
import { requireRolePage } from "@/lib/auth/guards";
import { safeJsonParse } from "@/lib/ielts/sanitizer";
import { ExerciseBuilder } from "@/components/exercises/ExerciseBuilder";

export default async function EditExercisePage({
  params,
}: {
  params: Promise<{ exerciseId: string }>;
}) {
  const user = await requireRolePage(["TEACHER", "ADMIN"]);
  const { exerciseId } = await params;

  const exercise = await prisma.exercise.findUnique({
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
  });
  if (!exercise) notFound();
  if (user.role !== "ADMIN" && exercise.authorId !== user.id) notFound();

  return (
    <ExerciseBuilder
      mode="edit"
      exerciseId={exercise.id}
      initialData={{
        title: exercise.title,
        description: exercise.description,
        skill: exercise.skill,
        kind: exercise.kind === "EXAM" ? "EXAM" : "ASSIGNMENT",
        level: exercise.level,
        instructions: exercise.instructions,
        status: exercise.status,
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
            options: safeJsonParse<Array<{ key: string; label: string }>>(q.optionsJson, []),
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
