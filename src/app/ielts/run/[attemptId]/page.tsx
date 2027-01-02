import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { requireUserPage } from "@/lib/auth/guards";
import { getCurrentUser } from "@/lib/auth/session";
import { userHasIeltsAccess } from "@/lib/auth/ielts-access";
import { getServerMessages } from "@/lib/i18n/server";
import { resolveNavLabel } from "@/lib/i18n/messages";
import { sanitizeQuestionForStudent, safeJsonParse } from "@/lib/ielts/sanitizer";
import { filterSectionsForAttempt } from "@/lib/ielts/attempt-scope";
import { getSiteSettings } from "@/lib/settings/site-settings";
import { ExamRunnerClient } from "@/components/ielts/ExamRunnerClient";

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
  const fallback = resolveNavLabel(settings.navIeltsLabel, "ielts", locale);
  if (!user) return { title: fallback };

  const [hasAccess, attempt] = await Promise.all([
    userHasIeltsAccess(user),
    prisma.ieltsAttempt.findUnique({
      where: { id: attemptId },
      select: {
        studentId: true,
        test: { select: { title: true } },
      },
    }),
  ]);
  if (!hasAccess || !attempt) return { title: fallback };
  if (attempt.studentId !== user.id && user.role !== "ADMIN") return { title: fallback };

  return { title: attempt.test.title };
}

export default async function IeltsRunPage({
  params,
}: {
  params: Promise<{ attemptId: string }>;
}) {
  const [user, { attemptId }, settings] = await Promise.all([
    requireUserPage(),
    params,
    getSiteSettings(),
  ]);

  const [hasIeltsAccess, attempt] = await Promise.all([
    userHasIeltsAccess(user),
    prisma.ieltsAttempt.findUnique({
      where: { id: attemptId },
      select: {
        id: true,
        studentId: true,
        status: true,
        mode: true,
        expiresAt: true,
        sectionDeadlinesJson: true,
        currentSkill: true,
        highlightsJson: true,
        listeningAudioPlayed: true,
        listeningPlayedGroupIdsJson: true,
        selectedGroupIdsJson: true,
        assignment: { select: { lockSections: true } },
        test: {
          select: {
            id: true,
            title: true,
            module: true,
            sections: {
              orderBy: { orderIndex: "asc" },
              select: {
                id: true,
                skill: true,
                durationSec: true,
                audioMode: true,
                instructions: true,
                audioFile: {
                  select: {
                    id: true,
                    originalName: true,
                    audioTranscript: { select: { status: true } },
                  },
                },
                groups: {
                  orderBy: { orderIndex: "asc" },
                  select: {
                    id: true,
                    title: true,
                    instructions: true,
                    passageText: true,
                    promptMetaJson: true,
                    mediaFile: { select: { id: true, originalName: true, mimeType: true } },
                    audioFile: {
                      select: {
                        id: true,
                        originalName: true,
                        audioTranscript: { select: { status: true } },
                      },
                    },
                    questions: {
                      orderBy: { orderIndex: "asc" },
                      select: {
                        id: true,
                        groupId: true,
                        orderIndex: true,
                        questionNumber: true,
                        type: true,
                        prompt: true,
                        optionsJson: true,
                        maxWords: true,
                        points: true,
                      },
                    },
                  },
                },
              },
            },
          },
        },
        responses: {
          select: {
            questionId: true,
            responseText: true,
            selectedOptionsJson: true,
            fileAssetId: true,
            flagged: true,
            fileAsset: { select: { id: true, originalName: true } },
          },
        },
      },
    }),
  ]);

  if (!hasIeltsAccess) redirect("/exercises");
  if (!attempt) notFound();
  if (attempt.studentId !== user.id && user.role !== "ADMIN") notFound();
  if (attempt.status !== "IN_PROGRESS" && attempt.status !== "REVISION_REQUESTED") {
    redirect(`/ielts/attempts/${attempt.id}/report`);
  }

  const scoped = filterSectionsForAttempt(attempt.test.sections, attempt.selectedGroupIdsJson, {
    mode: attempt.mode === "EXAM" ? "EXAM" : "PRACTICE",
  });
  const scopedSections = scoped.sections;

  // Only fetch raw Listening transcript in PRACTICE mode (never loaded in EXAM mode).
  const listeningSec =
    attempt.mode === "PRACTICE"
      ? scopedSections.find((s) => s.skill === "LISTENING")
      : undefined;
  const listeningTranscript = listeningSec
    ? ((
        await prisma.ieltsSection.findUnique({
          where: { id: listeningSec.id },
          select: { transcript: true },
        })
      )?.transcript ?? null)
    : null;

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

  const resolvedInitialSkill = scopedSections.some((s) => s.skill === attempt.currentSkill)
    ? attempt.currentSkill
    : (scopedSections[0]?.skill ?? attempt.currentSkill);

  return (
    <ExamRunnerClient
      attemptId={attempt.id}
      testId={attempt.test.id}
      testTitle={attempt.test.title}
      module={attempt.test.module}
      mode={attempt.mode as "EXAM" | "PRACTICE"}
      partialScope={
        scoped.isPartial
          ? { selected: scoped.selectedGroupCount, total: scoped.totalGroupCount }
          : null
      }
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
      initialNowMs={Date.now()}
      sectionDeadlines={safeJsonParse<Record<string, string>>(attempt.sectionDeadlinesJson, {})}
      initialSkill={resolvedInitialSkill as "LISTENING" | "READING" | "WRITING" | "SPEAKING"}
      sections={scopedSections.map((s) => ({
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
        transcript: attempt.mode === "PRACTICE" && s.skill === "LISTENING" ? listeningTranscript : null,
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
          questions: g.questions.map((q) =>
            sanitizeQuestionForStudent({ ...q, acceptedAnswersJson: null, explanation: null }, false),
          ),
        })),
      }))}
      initialResponses={initialResponses}
      initialHighlights={safeJsonParse(attempt.highlightsJson, [])}
      initialAudioPlayed={attempt.listeningAudioPlayed}
      initialPlayedGroupIds={safeJsonParse<string[]>(attempt.listeningPlayedGroupIdsJson, [])}
    />
  );
}
