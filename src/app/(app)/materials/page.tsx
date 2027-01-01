import { prisma } from "@/lib/db";
import { requireUserPage } from "@/lib/auth/guards";
import { getStudentCategoryContext, getTeacherStudents } from "@/lib/auth/student-category";
import { buildVisibleMaterialsWhere } from "@/lib/auth/audience";
import { getSiteSettings } from "@/lib/settings/site-settings";
import { getDriveStatusSummary } from "@/lib/storage/gdrive-config";
import { MaterialsClient, type MaterialItem } from "@/components/materials/MaterialsClient";

export default async function MaterialsPage() {
  const [user, settings, driveStatus] = await Promise.all([
    requireUserPage(),
    getSiteSettings(),
    getDriveStatusSummary(),
  ]);

  const [memberships, classrooms, studentCtx, students] = await Promise.all([
    user.role === "STUDENT"
      ? prisma.classroomMember.findMany({
          where: { studentId: user.id, classroom: { isArchived: false } },
          select: { classroomId: true, classroom: { select: { id: true, title: true, isIeltsClass: true } } },
        })
      : Promise.resolve([]),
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
      ? memberships.map((m) => m.classroom)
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
    fileName: m.fileAsset.originalName,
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
        enabled: driveStatus.enabled && driveStatus.connected,
        thresholdMb: driveStatus.thresholdMb,
        maxUploadSizeMb: driveStatus.maxUploadSizeMb,
        hasVideosFolder: Boolean(driveStatus.videosFolderId),
        hasDocumentsFolder: Boolean(driveStatus.documentsFolderId),
      }}
      classrooms={filterClassrooms}
      students={students}
      initialMaterials={materials}
    />
  );
}
