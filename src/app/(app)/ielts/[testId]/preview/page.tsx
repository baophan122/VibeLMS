import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/db";
import { requireRolePage } from "@/lib/auth/guards";
import { getCurrentUser } from "@/lib/auth/session";
import { canManageIeltsTest, canTeacherUseIeltsTest } from "@/lib/auth/audience";
import { getServerMessages } from "@/lib/i18n/server";
import { resolveNavLabel } from "@/lib/i18n/messages";
import { sanitizeQuestionForStudent, safeJsonParse } from "@/lib/ielts/sanitizer";
import { getSiteSettings } from "@/lib/settings/site-settings";
import { ExamRunnerClient } from "@/components/ielts/ExamRunnerClient";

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
    select: { title: true, authorId: true, status: true, audienceScope: true },
  });
  if (!test || !canTeacherUseIeltsTest(user, test)) {
    return { title: fallback };
  }
  return { title: `${t.ielts.previewBtn}: ${test.title}` };
}

export default async function PreviewIeltsTestPage({
  params,
  searchParams,
}: {
  params: Promise<{ testId: string }>;
  searchParams: Promise<{ mode?: string }>;
}) {
  const [user, settings, { testId }, { mode: rawMode }] = await Promise.all([
    requireRolePage(["TEACHER", "ADMIN"]),
    getSiteSettings(),
    params,
    searchParams,
  ]);

  const test = await prisma.ieltsTest.findUnique({
    where: { id: testId },
    include: {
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
              mediaFile: { select: { id: true, originalName: true, mimeType: true } },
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
  });

  if (!test || !canTeacherUseIeltsTest(user, test)) {
    notFound();
  }
  if (test.sections.length === 0) {
    notFound();
  }

  const canEdit = canManageIeltsTest(user, test);
  const initialMode: "EXAM" | "PRACTICE" =
    rawMode?.toUpperCase() === "EXAM" ? "EXAM" : "PRACTICE";
  const firstSkill = test.sections[0].skill as
    | "LISTENING"
    | "READING"
    | "WRITING"
    | "SPEAKING";

  return (
    <ExamRunnerClient
      attemptId={`preview-${test.id}`}
      testId={test.id}
      testTitle={test.title}
      module={test.module}
      mode={initialMode}
      previewMode
      editHref={canEdit ? `/ielts/${test.id}/edit` : null}
      backHref="/ielts"
      enableExamNotes={settings.enableExamNotes}
      enableVocabSection={settings.enableVocabSection}
      isRevision={false}
      lockSections={false}
      expiresAt={null}
      initialNowMs={Date.now()}
      sectionDeadlines={{}}
      initialSkill={firstSkill}
      sections={test.sections.map((s) => ({
        id: s.id,
        skill: s.skill as "LISTENING" | "READING" | "WRITING" | "SPEAKING",
        durationSec: s.durationSec,
        audioMode: s.audioMode === "PER_SECTION" ? "PER_SECTION" : "SINGLE",
        audioFile: s.audioFile
          ? {
              id: s.audioFile.id,
              originalName: s.audioFile.originalName,
              hasSyncedTranscript:
                s.skill === "LISTENING" && s.audioFile.audioTranscript?.status === "READY",
            }
          : null,
        instructions: s.instructions,
        transcript: s.skill === "LISTENING" ? s.transcript ?? null : null,
        groups: s.groups.map((g) => ({
          id: g.id,
          title: g.title,
          instructions: g.instructions,
          passageText: g.passageText,
          mediaFile: g.mediaFile,
          audioFile: g.audioFile
            ? {
                id: g.audioFile.id,
                originalName: g.audioFile.originalName,
                hasSyncedTranscript:
                  s.skill === "LISTENING" && g.audioFile.audioTranscript?.status === "READY",
              }
            : null,
          promptMeta: safeJsonParse(g.promptMetaJson, null),
          questions: g.questions.map((q) =>
            sanitizeQuestionForStudent(
              { ...q, acceptedAnswersJson: null, explanation: null },
              false,
            ),
          ),
        })),
      }))}
      initialResponses={{}}
      initialHighlights={[]}
      initialAudioPlayed={false}
      initialPlayedGroupIds={[]}
    />
  );
}
