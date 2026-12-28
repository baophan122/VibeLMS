import { prisma } from "@/lib/db";
import { requireUserPage } from "@/lib/auth/guards";
import { getSiteSettings } from "@/lib/settings/site-settings";
import { MaterialsClient, type MaterialItem } from "@/components/materials/MaterialsClient";

export default async function MaterialsPage() {
  const [user, settings] = await Promise.all([requireUserPage(), getSiteSettings()]);

  const [memberships, classrooms] = await Promise.all([
    user.role === "STUDENT"
      ? prisma.classroomMember.findMany({
          where: { studentId: user.id },
          select: { classroomId: true, classroom: { select: { id: true, title: true } } },
        })
      : Promise.resolve([]),
    user.role === "STUDENT"
      ? Promise.resolve([])
      : prisma.classroom.findMany({
          where: user.role === "ADMIN" ? {} : { teacherId: user.id },
          orderBy: { title: "asc" },
          select: { id: true, title: true },
        }),
  ]);

  const allowedClassroomIds =
    user.role === "STUDENT"
      ? memberships.map((m) => m.classroomId)
      : classrooms.map((c) => c.id);

  const accessWhere =
    user.role === "ADMIN"
      ? {}
      : {
          OR: [
            { visibility: "ALL" },
            { uploaderId: user.id },
            ...(allowedClassroomIds.length > 0
              ? [{ visibility: "CLASSROOM", classroomId: { in: allowedClassroomIds } }]
              : []),
          ],
        };

  const rows = await prisma.learningMaterial.findMany({
    where: accessWhere,
    orderBy: { createdAt: "desc" },
    include: {
      uploader: { select: { id: true, name: true } },
      classroom: { select: { id: true, title: true } },
      fileAsset: {
        select: {
          id: true,
          originalName: true,
          mimeType: true,
          sizeBytes: true,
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
    uploaderId: m.uploader.id,
    uploaderName: m.uploader.name,
    fileAssetId: m.fileAsset.id,
    fileName: m.fileAsset.originalName,
    mimeType: m.fileAsset.mimeType,
    sizeBytes: m.fileAsset.sizeBytes,
    createdAt: m.createdAt.toISOString(),
    canDelete: user.role === "ADMIN" || m.uploaderId === user.id,
  }));

  return (
    <MaterialsClient
      role={user.role}
      maxUploadSizeMb={settings.maxUploadSizeMb}
      classrooms={filterClassrooms}
      initialMaterials={materials}
    />
  );
}
