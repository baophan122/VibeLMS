import type { Metadata } from "next";
import { prisma } from "@/lib/db";
import { requireUserPage } from "@/lib/auth/guards";
import { getStudentCategoryContext, getTeacherStudents } from "@/lib/auth/student-category";
import { buildVisibleMaterialsWhere } from "@/lib/auth/audience";
import { getSiteSettings } from "@/lib/settings/site-settings";
import { getServerMessages } from "@/lib/i18n/server";
import { resolveNavLabel } from "@/lib/i18n/messages";
import { getDriveStatusSummary } from "@/lib/storage/gdrive-config";
import { formatMaterialFileName } from "@/lib/materials/helpers";
import { MaterialsClient, type MaterialItem } from "@/components/materials/MaterialsClient";

export async function generateMetadata(): Promise<Metadata> {
  const [settings, { locale }] = await Promise.all([getSiteSettings(), getServerMessages()]);
  return { title: resolveNavLabel(settings.navMaterialsLabel, "materials", locale) };
}

export default async function MaterialsPage() {
  const [user, settings] = await Promise.all([
    requireUserPage(),
    getSiteSettings(),
  ]);

  const [driveStatus, classrooms, studentCtx, students] = await Promise.all([
    user.role === "STUDENT" ? Promise.resolve(null) : getDriveStatusSummary(),
    user.role === "STUDENT"
      ? Promise.resolve([])
      : prisma.classroom.findMany({
          where: user.role === "ADMIN" ? { isArchived: false } : { teacherId: user.id, isArchived: false },
          orderBy: { title: "asc" },
          select: { id: true, title: true, isIeltsClass: true },
        }),
    user.role === "STUDENT" ? getStudentCategoryContext(user.id) : Promise.resolve(null),
    getTeacherStudents(user),
  ]);

  const accessWhere = buildVisibleMaterialsWhere(
    user,
    studentCtx,
    classrooms.map((c) => c.id),
  );

  const rows = await prisma.learningMaterial.findMany({
    where: accessWhere,
    orderBy: { createdAt: "desc" },
    take: 300,
    include: {
      uploader: { select: { id: true, name: true } },
      classroom: { select: { id: true, title: true, teacherId: true } },
      targetStudent: { select: { id: true, name: true } },
      fileAsset: {
        select: {
          id: true,
          originalName: true,
          mimeType: true,
          sizeBytes: true,
          audioTranscript: {
            select: {
              status: true,
            },
          },
        },
      },
    },
  });

  const filterClassrooms =
    user.role === "STUDENT"
      ? (studentCtx?.memberships ?? []).map((m) => ({
          id: m.classroom.id,
          title: m.classroom.title,
          isIeltsClass: m.classroom.isIeltsClass,
        }))
      : classrooms;

  const materials: MaterialItem[] = rows.map((m) => ({
    id: m.id,
    title: m.title,
    description: m.description,
    topicTag: m.topicTag,
    kind: m.kind as MaterialItem["kind"],
    visibility: m.visibility,
    classroomId: m.classroomId,
    classroomTitle: m.classroom?.title ?? null,
    targetStudentId: m.targetStudentId,
    targetStudentName: m.targetStudent?.name ?? null,
    uploaderId: m.uploader.id,
    uploaderName: m.uploader.name,
    fileAssetId: m.fileAsset.id,
    fileName: formatMaterialFileName(m.fileAsset.originalName, m.title),
    mimeType: m.fileAsset.mimeType,
    sizeBytes: m.fileAsset.sizeBytes,
    hasTranscript: m.fileAsset.audioTranscript?.status === "READY",
    createdAt: m.createdAt.toISOString(),
    canDelete:
      user.role === "ADMIN" ||
      m.uploaderId === user.id ||
      (user.role === "TEACHER" && m.classroom?.teacherId === user.id),
  }));

  return (
    <MaterialsClient
      role={user.role}
      maxUploadSizeMb={settings.maxUploadSizeMb}
      transcriptionEnabled={settings.enableAudioTranscription}
      vocabEnabled={settings.enableVocabSection}
      driveUploadConfig={{
        enabled: Boolean(driveStatus?.enabled && driveStatus?.connected),
        thresholdMb: driveStatus?.thresholdMb ?? settings.driveThresholdMb,
        maxUploadSizeMb: driveStatus?.maxUploadSizeMb ?? settings.driveMaxUploadSizeMb,
        hasVideosFolder: Boolean(driveStatus?.videosFolderId),
        hasDocumentsFolder: Boolean(driveStatus?.documentsFolderId),
      }}
      classrooms={filterClassrooms}
      students={students}
      initialMaterials={materials}
    />
  );
}
