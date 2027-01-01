import { notFound, redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { requireUserPage } from "@/lib/auth/guards";
import { userHasIeltsAccess } from "@/lib/auth/ielts-access";
import { sanitizeQuestionForStudent, safeJsonParse } from "@/lib/ielts/sanitizer";
import { getSiteSettings } from "@/lib/settings/site-settings";
import { ExamRunnerClient } from "@/components/ielts/ExamRunnerClient";

export default async function IeltsRunPage({
  params,
}: {
  params: Promise<{ attemptId: string }>;
}) {
  const user = await requireUserPage();
  const hasIeltsAccess = await userHasIeltsAccess(user);
  if (!hasIeltsAccess) redirect("/exercises");
  const { attemptId } = await params;

  const attempt = await prisma.ieltsAttempt.findUnique({
    where: { id: attemptId },
    include: {
      assignment: { select: { lockSections: true } },
      test: {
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
      },
      responses: {
        include: { fileAsset: { select: { id: true, originalName: true } } },
      },
    },
  });

  if (!attempt) notFound();
  if (attempt.studentId !== user.id && user.role !== "ADMIN") notFound();
  if (attempt.status !== "IN_PROGRESS" && attempt.status !== "REVISION_REQUESTED") {
    redirect(`/ielts/attempts/${attempt.id}/report`);
  }

  const initialResponses: Record<
    string,
    { responseText: string; selectedOptions: string[]; fileAssetId: string | null; fileName: string | null; flagged: boolean }
  > = {};
  for (const r of attempt.responses) {
    initialResponses[r.questionId] = {
      responseText: r.responseText ?? "",
      selectedOptions: safeJsonParse<string[]>(r.selectedOptionsJson, []),
      fileAssetId: r.fileAssetId,
      fileName: r.fileAsset?.originalName ?? null,
      flagged: r.flagged,
    };
  }

  const settings = await getSiteSettings();

  return (
    <ExamRunnerClient
      attemptId={attempt.id}
      testId={attempt.test.id}
      testTitle={attempt.test.title}
      module={attempt.test.module}
      mode={attempt.mode as "EXAM" | "PRACTICE"}
      enableExamNotes={settings.enableExamNotes}
      enableVocabSection={settings.enableVocabSection}
      isRevision={attempt.status === "REVISION_REQUESTED"}
      lockSections={attempt.status === "REVISION_REQUESTED" ? false : Boolean(attempt.assignment?.lockSections)}
      expiresAt={
        attempt.status === "REVISION_REQUESTED"
          ? null
          : attempt.expiresAt
            ? attempt.expiresAt.toISOString()
            : null
      }
      sectionDeadlines={safeJsonParse<Record<string, string>>(attempt.sectionDeadlinesJson, {})}
      initialSkill={attempt.currentSkill as "LISTENING" | "READING" | "WRITING" | "SPEAKING"}
      sections={attempt.test.sections.map((s) => ({
        id: s.id,
        skill: s.skill as "LISTENING" | "READING" | "WRITING" | "SPEAKING",
        durationSec: s.durationSec,
        audioMode: s.audioMode === "PER_SECTION" ? "PER_SECTION" : "SINGLE",
        audioFile: s.audioFile
          ? {
              id: s.audioFile.id,
              originalName: s.audioFile.originalName,
              hasSyncedTranscript:
                attempt.mode === "PRACTICE" &&
                s.skill === "LISTENING" &&
                s.audioFile.audioTranscript?.status === "READY",
            }
          : null,
        instructions: s.instructions,
        transcript: attempt.mode === "PRACTICE" && s.skill === "LISTENING" ? s.transcript : null,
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
                  attempt.mode === "PRACTICE" &&
                  s.skill === "LISTENING" &&
                  g.audioFile.audioTranscript?.status === "READY",
              }
            : null,
          promptMeta: safeJsonParse(g.promptMetaJson, null),
          questions: g.questions.map((q) => sanitizeQuestionForStudent(q, false)),
        })),
      }))}
      initialResponses={initialResponses}
      initialHighlights={safeJsonParse(attempt.highlightsJson, [])}
      initialAudioPlayed={attempt.listeningAudioPlayed}
      initialPlayedGroupIds={safeJsonParse<string[]>(attempt.listeningPlayedGroupIdsJson, [])}
    />
  );
}
