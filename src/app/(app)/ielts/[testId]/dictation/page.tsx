import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Headphones, Lock } from "lucide-react";
import { Card, Heading } from "@/components/ui/amplify";
import { EmptyState } from "@/components/ui";
import { prisma } from "@/lib/db";
import { requireUserPage } from "@/lib/auth/guards";
import { userHasIeltsAccess } from "@/lib/auth/ielts-access";
import { getStudentCategoryContext } from "@/lib/auth/student-category";
import { canStudentAccessIeltsTestByAudience } from "@/lib/auth/audience";
import { getSiteSettings } from "@/lib/settings/site-settings";
import { getServerMessages } from "@/lib/i18n/server";
import { parseSegmentsJson } from "@/lib/asr/segments";
import {
  DictationStudioClient,
  type DictationTrack,
} from "@/components/media/DictationStudioClient";

export default async function IeltsDictationPage({
  params,
}: {
  params: Promise<{ testId: string }>;
}) {
  const [user, settings, { t }, resolvedParams] = await Promise.all([
    requireUserPage(),
    getSiteSettings(),
    getServerMessages(),
    params,
  ]);

  const test = await prisma.ieltsTest.findUnique({
    where: { id: resolvedParams.testId },
    include: {
      audienceClassroom: { select: { teacherId: true } },
      sections: {
        where: { skill: "LISTENING" },
        include: {
          audioFile: {
            select: {
              id: true,
              originalName: true,
              mimeType: true,
              audioTranscript: true,
            },
          },
          groups: {
            orderBy: { orderIndex: "asc" },
            include: {
              audioFile: {
                select: {
                  id: true,
                  originalName: true,
                  mimeType: true,
                  audioTranscript: true,
                },
              },
            },
          },
        },
      },
    },
  });

  const teacherTargeted =
    user.role === "TEACHER" &&
    test?.status === "PUBLISHED" &&
    test.audienceScope === "CLASSROOM" &&
    test.audienceClassroom?.teacherId === user.id;

  if (
    !test ||
    (user.role === "STUDENT" && test.status !== "PUBLISHED") ||
    (user.role === "TEACHER" &&
      test.authorId !== user.id &&
      !(test.status === "PUBLISHED" && test.isTemplate) &&
      !teacherTargeted)
  ) {
    notFound();
  }

  const hasAccess = await userHasIeltsAccess(user);
  if (!hasAccess) {
    notFound();
  }

  if (user.role === "STUDENT") {
    const now = new Date();
    const [studentCtx, assignedList, activeExam] = await Promise.all([
      getStudentCategoryContext(user.id),
      prisma.ieltsAssignment.findMany({
        where: {
          testId: test.id,
          classroom: { isArchived: false, members: { some: { studentId: user.id } } },
        },
        select: { id: true, allowPractice: true, openAt: true },
      }),
      prisma.ieltsAttempt.findFirst({
        where: {
          testId: test.id,
          studentId: user.id,
          status: "IN_PROGRESS",
          mode: "EXAM",
        },
        select: { id: true },
      }),
    ]);

    const hasAssigned = assignedList.length > 0;
    if (!canStudentAccessIeltsTestByAudience(user, test, studentCtx, hasAssigned)) {
      notFound();
    }

    const blockedByAssignmentPolicy =
      hasAssigned &&
      !assignedList.some(
        (a) => a.allowPractice && (!a.openAt || a.openAt.getTime() <= now.getTime()),
      );

    if (!settings.enableIeltsPracticeMode || blockedByAssignmentPolicy || activeExam) {
      return (
        <Card variation="outlined" padding="2.5rem" className="mx-auto max-w-lg text-center">
          <Lock className="mx-auto mb-3 h-8 w-8 text-vibe-dim" />
          <Heading level={4} className="font-bold">
            {t.dictation.ieltsUnavailableTitle}
          </Heading>
          <p className="mt-2 text-sm text-vibe-sub">{t.dictation.ieltsUnavailableDesc}</p>
          <div className="mt-5">
            <Link href={`/ielts/${test.id}`} className="vibe-btn-secondary">
              {t.dictation.backToTest}
            </Link>
          </div>
        </Card>
      );
    }
  }

  const listeningSection = test.sections[0];
  const tracks: DictationTrack[] = [];

  if (listeningSection) {
    if (listeningSection.audioMode === "PER_SECTION") {
      listeningSection.groups.forEach((g, idx) => {
        const asset = g.audioFile;
        const tr = asset?.audioTranscript;
        if (!asset || !tr || tr.status !== "READY") return;
        const segs = parseSegmentsJson(tr.segmentsJson);
        if (segs.length === 0) return;
        tracks.push({
          id: asset.id,
          label: g.title.trim() || `${t.ielts.partUnit} ${idx + 1}`,
          fileAssetId: asset.id,
          mimeType: asset.mimeType,
          kind: "audio",
          segments: segs,
        });
      });
    } else if (listeningSection.audioFile) {
      const asset = listeningSection.audioFile;
      const tr = asset.audioTranscript;
      if (tr && tr.status === "READY") {
        const segs = parseSegmentsJson(tr.segmentsJson);
        if (segs.length > 0) {
          tracks.push({
            id: asset.id,
            label: t.ielts.skillListening,
            fileAssetId: asset.id,
            mimeType: asset.mimeType,
            kind: "audio",
            segments: segs,
          });
        }
      }
    }
  }

  if (tracks.length === 0) {
    const canEdit = user.role === "ADMIN" || (user.role === "TEACHER" && test.authorId === user.id);
    return (
      <div className="mx-auto max-w-3xl space-y-5">
        <Link
          href={`/ielts/${test.id}`}
          className="inline-flex min-h-[36px] items-center gap-1.5 text-xs font-semibold text-vibe-sub hover:text-vibe-ink"
        >
          <ArrowLeft className="h-3.5 w-3.5" /> {t.dictation.backToTest}
        </Link>
        <EmptyState
          icon={<Headphones className="h-6 w-6" />}
          title={t.dictation.notReadyTitle}
          description={
            canEdit ? t.dictation.ieltsNotReadyTeacherDesc : t.dictation.notReadyStudentDesc
          }
          action={
            canEdit ? (
              <Link href={`/ielts/${test.id}/edit`} className="vibe-btn-primary vibe-btn-sm">
                {t.ielts.editTestAudio}
              </Link>
            ) : (
              <Link href={`/ielts/${test.id}`} className="vibe-btn-secondary vibe-btn-sm">
                {t.dictation.backToTest}
              </Link>
            )
          }
        />
      </div>
    );
  }

  const savedAttempts = await prisma.dictationAttempt.findMany({
    where: {
      userId: user.id,
      fileAssetId: { in: tracks.map((tr) => tr.fileAssetId) },
    },
    select: { fileAssetId: true, bestAccuracy: true, attemptsCount: true },
  });
  const initialBestByFileId: Record<string, { bestAccuracy: number; attemptsCount: number }> = {};
  for (const a of savedAttempts) {
    initialBestByFileId[a.fileAssetId] = {
      bestAccuracy: a.bestAccuracy,
      attemptsCount: a.attemptsCount,
    };
  }

  return (
    <DictationStudioClient
      title={test.title}
      subtitle={t.dictation.ieltsSubtitle}
      backHref={`/ielts/${test.id}`}
      backLabel={t.dictation.backToTest}
      vocabEnabled={settings.enableVocabSection}
      ieltsTestId={test.id}
      initialBestByFileId={initialBestByFileId}
      tracks={tracks}
    />
  );
}
