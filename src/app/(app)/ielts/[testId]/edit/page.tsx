import { notFound } from "next/navigation";
import { prisma } from "@/lib/db";
import { requireRolePage } from "@/lib/auth/guards";
import { safeJsonParse } from "@/lib/ielts/sanitizer";
import { IeltsTestBuilder } from "@/components/ielts/IeltsTestBuilder";

export default async function EditIeltsTestPage({
  params,
}: {
  params: Promise<{ testId: string }>;
}) {
  const user = await requireRolePage(["TEACHER", "ADMIN"]);
  const { testId } = await params;

  const test = await prisma.ieltsTest.findUnique({
    where: { id: testId },
    include: {
      sections: {
        orderBy: { orderIndex: "asc" },
        include: {
          audioFile: { select: { id: true, originalName: true } },
          groups: {
            orderBy: { orderIndex: "asc" },
            include: {
              mediaFile: { select: { id: true, originalName: true } },
              questions: { orderBy: { orderIndex: "asc" } },
            },
          },
        },
      },
    },
  });

  if (!test) notFound();
  if (user.role !== "ADMIN" && test.authorId !== user.id) notFound();

  return (
    <IeltsTestBuilder
      mode="edit"
      testId={test.id}
      initialData={{
        title: test.title,
        description: test.description,
        module: test.module as "ACADEMIC" | "GENERAL_TRAINING",
        sections: test.sections.map((s) => ({
          id: s.id,
          skill: s.skill as "LISTENING" | "READING" | "WRITING" | "SPEAKING",
          durationMin: Math.round(s.durationSec / 60),
          audioFileId: s.audioFileId,
          audioName: s.audioFile?.originalName ?? null,
          instructions: s.instructions,
          transcript: s.transcript ?? "",
          groups: s.groups.map((g) => ({
            id: g.id,
            title: g.title,
            instructions: g.instructions,
            passageText: g.passageText ?? "",
            mediaFileId: g.mediaFileId,
            mediaFileName: g.mediaFile?.originalName ?? null,
            promptMeta: safeJsonParse<Record<string, unknown> | null>(g.promptMetaJson, null),
            questions: g.questions.map((q) => ({
              id: q.id,
              questionNumber: q.questionNumber ?? 1,
              type: q.type,
              prompt: q.prompt,
              options: safeJsonParse<Array<{ key: string; label: string }>>(q.optionsJson, []),
              acceptedAnswersText: safeJsonParse<string[]>(q.acceptedAnswersJson, []).join("|"),
              maxWords: q.maxWords ? String(q.maxWords) : "",
              points: String(q.points),
              explanation: q.explanation ?? "",
            })),
          })),
        })),
      }}
    />
  );
}
