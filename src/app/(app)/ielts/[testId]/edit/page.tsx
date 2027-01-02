import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/db";
import { requireRolePage } from "@/lib/auth/guards";
import { getCurrentUser } from "@/lib/auth/session";
import { getTeacherStudents } from "@/lib/auth/student-category";
import { canManageIeltsTest, normalizeAudienceScope } from "@/lib/auth/audience";
import { getServerMessages } from "@/lib/i18n/server";
import { resolveNavLabel } from "@/lib/i18n/messages";
import { safeJsonParse } from "@/lib/ielts/sanitizer";
import { getSiteSettings } from "@/lib/settings/site-settings";
import { IeltsTestBuilder } from "@/components/ielts/IeltsTestBuilder";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ testId: string }>;
}): Promise<Metadata> {
  const [user, settings, { t, locale }, { testId }] = await Promise.all([
    getCurrentUser(),
    getSiteSettings(),
    getServerMessages(),
    params,
  ]);
  const fallback = resolveNavLabel(settings.navIeltsLabel, "ielts", locale);
  if (!user || (user.role !== "TEACHER" && user.role !== "ADMIN")) {
    return { title: fallback };
  }
  const test = await prisma.ieltsTest.findUnique({
    where: { id: testId },
    select: { title: true, authorId: true },
  });
  if (!test || !canManageIeltsTest(user, test)) {
    return { title: fallback };
  }
  return { title: `${t.common.edit}: ${test.title}` };
}

export default async function EditIeltsTestPage({
  params,
}: {
  params: Promise<{ testId: string }>;
}) {
  const user = await requireRolePage(["TEACHER", "ADMIN"]);
  const { testId } = await params;

  const [test, classrooms, students, attemptCount, settings] = await Promise.all([
    prisma.ieltsTest.findUnique({
      where: { id: testId },
      include: {
        audienceClassroom: { select: { id: true, title: true, isIeltsClass: true } },
        sections: {
          orderBy: { orderIndex: "asc" },
          include: {
            audioFile: {
              select: {
                id: true,
                originalName: true,
                audioTranscript: { select: { status: true } },
              },
            },
            groups: {
              orderBy: { orderIndex: "asc" },
              include: {
                mediaFile: { select: { id: true, originalName: true } },
                audioFile: {
                  select: {
                    id: true,
                    originalName: true,
                    audioTranscript: { select: { status: true } },
                  },
                },
                questions: { orderBy: { orderIndex: "asc" } },
              },
            },
          },
        },
      },
    }),
    prisma.classroom.findMany({
      where:
        user.role === "ADMIN"
          ? { isArchived: false, isIeltsClass: true }
          : { teacherId: user.id, isArchived: false, isIeltsClass: true },
      orderBy: { title: "asc" },
      select: { id: true, title: true, isIeltsClass: true },
    }),
    getTeacherStudents(user),
    prisma.ieltsAttempt.count({ where: { testId } }),
    getSiteSettings(),
  ]);

  if (!test) notFound();
  if (user.role !== "ADMIN" && test.authorId !== user.id) notFound();

  const classroomOptions =
    test.audienceClassroom && !classrooms.some((c) => c.id === test.audienceClassroom!.id)
      ? [...classrooms, test.audienceClassroom]
      : classrooms;

  const initialTranscriptReadyIds: string[] = [];
  for (const s of test.sections) {
    if (s.audioFile?.id && s.audioFile.audioTranscript?.status === "READY") {
      initialTranscriptReadyIds.push(s.audioFile.id);
    }
    for (const g of s.groups) {
      if (g.audioFile?.id && g.audioFile.audioTranscript?.status === "READY") {
        initialTranscriptReadyIds.push(g.audioFile.id);
      }
    }
  }

  return (
    <IeltsTestBuilder
      mode="edit"
      testId={test.id}
      hasAttempts={attemptCount > 0}
      classrooms={classroomOptions}
      students={students}
      transcriptionEnabled={settings.enableAudioTranscription}
      initialTranscriptReadyIds={initialTranscriptReadyIds}
      initialData={{
        title: test.title,
        description: test.description,
        module: test.module as "ACADEMIC" | "GENERAL_TRAINING",
        status: test.status === "DRAFT" ? "DRAFT" : "PUBLISHED",
        audienceScope: normalizeAudienceScope(test.audienceScope),
        audienceClassroomId: test.audienceClassroomId,
        audienceStudentId: test.audienceStudentId,
        sections: test.sections.map((s) => ({
          id: s.id,
          skill: s.skill as "LISTENING" | "READING" | "WRITING" | "SPEAKING",
          durationMin: Math.round(s.durationSec / 60),
          audioMode: s.audioMode === "PER_SECTION" ? "PER_SECTION" : "SINGLE",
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
            audioFileId: g.audioFileId,
            audioFileName: g.audioFile?.originalName ?? null,
            promptMeta: safeJsonParse<Record<string, unknown> | null>(g.promptMetaJson, null),
            questions: g.questions.map((q) => ({
              id: q.id,
              questionNumber: q.questionNumber ?? 1,
              type: q.type,
              prompt: q.prompt,
              options: safeJsonParse<Array<{ key: string; label: string } | string>>(
                q.optionsJson,
                [],
              ).map((o) =>
                typeof o === "string"
                  ? { key: o, label: o }
                  : { key: String(o?.key ?? ""), label: String(o?.label ?? "") },
              ),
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
