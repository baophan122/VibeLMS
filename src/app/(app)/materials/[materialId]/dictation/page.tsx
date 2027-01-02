import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Headphones } from "lucide-react";
import { Card } from "@/components/ui/amplify";
import { EmptyState, PageHeader } from "@/components/ui";
import { prisma } from "@/lib/db";
import { requireUserPage } from "@/lib/auth/guards";
import { getCurrentUser } from "@/lib/auth/session";
import { getStudentCategoryContext } from "@/lib/auth/student-category";
import { canUserAccessMaterialByAudience } from "@/lib/auth/audience";
import { getSiteSettings } from "@/lib/settings/site-settings";
import { getServerMessages } from "@/lib/i18n/server";
import { resolveNavLabel } from "@/lib/i18n/messages";
import { parseSegmentsJson } from "@/lib/asr/segments";
import { DictationStudioClient } from "@/components/media/DictationStudioClient";
import { SyncedTranscriptPanel } from "@/components/media/SyncedTranscriptPanel";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ materialId: string }>;
}): Promise<Metadata> {
  const [user, settings, { t, locale }, { materialId }] = await Promise.all([
    getCurrentUser(),
    getSiteSettings(),
    getServerMessages(),
    params,
  ]);
  const fallback = resolveNavLabel(settings.navMaterialsLabel, "materials", locale);
  if (!user) return { title: fallback };

  const material = await prisma.learningMaterial.findUnique({
    where: { id: materialId },
    select: {
      title: true,
      kind: true,
      visibility: true,
      uploaderId: true,
      classroomId: true,
      targetStudentId: true,
      classroom: { select: { teacherId: true } },
    },
  });
  if (!material || (material.kind !== "AUDIO" && material.kind !== "VIDEO")) {
    return { title: fallback };
  }
  const studentCtx = user.role === "STUDENT" ? await getStudentCategoryContext(user.id) : null;
  const canRead = canUserAccessMaterialByAudience(
    user,
    {
      visibility: material.visibility,
      uploaderId: material.uploaderId,
      classroomId: material.classroomId,
      targetStudentId: material.targetStudentId,
      classroomTeacherId: material.classroom?.teacherId ?? null,
    },
    studentCtx,
  );
  if (!canRead) return { title: fallback };
  return { title: `${t.dictation.eyebrow}: ${material.title}` };
}

export default async function MaterialDictationPage({
  params,
}: {
  params: Promise<{ materialId: string }>;
}) {
  const [user, settings, { t }, resolvedParams] = await Promise.all([
    requireUserPage(),
    getSiteSettings(),
    getServerMessages(),
    params,
  ]);

  const material = await prisma.learningMaterial.findUnique({
    where: { id: resolvedParams.materialId },
    include: {
      classroom: { select: { teacherId: true } },
      fileAsset: {
        select: {
          id: true,
          originalName: true,
          mimeType: true,
          audioTranscript: true,
        },
      },
    },
  });

  if (!material || (material.kind !== "AUDIO" && material.kind !== "VIDEO")) {
    notFound();
  }

  const studentCtx = user.role === "STUDENT" ? await getStudentCategoryContext(user.id) : null;
  const canRead = canUserAccessMaterialByAudience(
    user,
    {
      visibility: material.visibility,
      uploaderId: material.uploaderId,
      classroomId: material.classroomId,
      targetStudentId: material.targetStudentId,
      classroomTeacherId: material.classroom?.teacherId ?? null,
    },
    studentCtx,
  );
  if (!canRead) {
    notFound();
  }

  const transcript = material.fileAsset.audioTranscript;
  const segments =
    transcript && transcript.status === "READY" ? parseSegmentsJson(transcript.segmentsJson) : [];
  const canManage =
    user.role === "ADMIN" ||
    material.uploaderId === user.id ||
    (user.role === "TEACHER" && material.classroom?.teacherId === user.id);

  if (segments.length === 0) {
    return (
      <div className="mx-auto max-w-3xl space-y-6">
        <Link
          href="/materials"
          className="inline-flex min-h-[36px] items-center gap-1.5 text-xs font-semibold text-vibe-sub hover:text-vibe-ink sm:min-h-0"
        >
          <ArrowLeft className="h-3.5 w-3.5" /> {t.dictation.backToMaterials}
        </Link>
        <PageHeader
          eyebrow={t.dictation.eyebrow}
          title={material.title}
          subtitle={material.description || material.fileAsset.originalName}
        />
        {canManage && settings.enableAudioTranscription ? (
          <Card variation="outlined" padding="1.25rem" className="space-y-3">
            <p className="text-sm text-vibe-sub">{t.dictation.notReadyTeacherHint}</p>
            <SyncedTranscriptPanel
              fileAssetId={material.fileAsset.id}
              dictationHref={`/materials/${material.id}/dictation`}
              canManage={canManage}
              transcriptionEnabled={settings.enableAudioTranscription}
              vocabEnabled={settings.enableVocabSection}
            />
          </Card>
        ) : (
          <EmptyState
            icon={<Headphones className="h-6 w-6" />}
            title={t.dictation.notReadyTitle}
            description={t.dictation.notReadyStudentDesc}
            action={
              <Link href="/materials" className="vibe-btn-secondary">
                {t.dictation.backToMaterials}
              </Link>
            }
          />
        )}
      </div>
    );
  }

  const existingDictation = await prisma.dictationAttempt.findUnique({
    where: {
      userId_fileAssetId: {
        userId: user.id,
        fileAssetId: material.fileAsset.id,
      },
    },
    select: { bestAccuracy: true, attemptsCount: true },
  });

  return (
    <DictationStudioClient
      title={material.title}
      subtitle={material.description || material.fileAsset.originalName}
      backHref="/materials"
      backLabel={t.dictation.backToMaterials}
      vocabEnabled={settings.enableVocabSection}
      materialId={material.id}
      initialBestByFileId={
        existingDictation
          ? {
              [material.fileAsset.id]: {
                bestAccuracy: existingDictation.bestAccuracy,
                attemptsCount: existingDictation.attemptsCount,
              },
            }
          : {}
      }
      tracks={[
        {
          id: material.fileAsset.id,
          label: material.title,
          fileAssetId: material.fileAsset.id,
          mimeType: material.fileAsset.mimeType,
          kind: material.kind === "VIDEO" ? "video" : "audio",
          segments,
        },
      ]}
    />
  );
}
