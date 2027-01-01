import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { requireUserApi, handleApiError, AuthError } from "@/lib/auth/guards";
import { AudienceScopeSchema, resolveAudienceTarget } from "@/lib/auth/audience";
import { fileStorage } from "@/lib/storage/local";
import { deleteCachedPreviewsForFile } from "@/lib/storage/document-preview";

const UpdateMaterialSchema = z.object({
  title: z.string().trim().min(1).max(120).optional(),
  description: z.string().trim().max(600).optional(),
  topicTag: z.string().trim().min(1).max(40).optional(),
  visibility: AudienceScopeSchema.optional(),
  classroomId: z.string().nullable().optional(),
  targetStudentId: z.string().nullable().optional(),
});

export async function PATCH(
  request: Request,
  context: { params: Promise<{ materialId: string }> },
) {
  try {
    const user = await requireUserApi();
    const { materialId } = await context.params;
    const existing = await prisma.learningMaterial.findUnique({
      where: { id: materialId },
      select: {
        id: true,
        uploaderId: true,
        visibility: true,
        classroomId: true,
        targetStudentId: true,
        classroom: { select: { teacherId: true } },
      },
    });
    if (!existing) throw new AuthError(404, "Material not found");
    const canEdit =
      user.role === "ADMIN" ||
      existing.uploaderId === user.id ||
      (user.role === "TEACHER" && existing.classroom?.teacherId === user.id);
    if (!canEdit) {
      throw new AuthError(403, "Only the uploader, classroom teacher, or an administrator can edit this material");
    }

    const body = await request.json();
    const parsed = UpdateMaterialSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid update payload" }, { status: 400 });
    }

    const updateData: {
      title?: string;
      description?: string;
      topicTag?: string;
      visibility?: string;
      classroomId?: string | null;
      targetStudentId?: string | null;
    } = {};
    if (parsed.data.title !== undefined) updateData.title = parsed.data.title;
    if (parsed.data.description !== undefined) updateData.description = parsed.data.description;
    if (parsed.data.topicTag !== undefined) updateData.topicTag = parsed.data.topicTag;

    if (
      parsed.data.visibility !== undefined ||
      parsed.data.classroomId !== undefined ||
      parsed.data.targetStudentId !== undefined
    ) {
      const audience = await resolveAudienceTarget(user, {
        audienceScope: parsed.data.visibility ?? existing.visibility,
        classroomId:
          parsed.data.classroomId !== undefined ? parsed.data.classroomId : existing.classroomId,
        studentId:
          parsed.data.targetStudentId !== undefined
            ? parsed.data.targetStudentId
            : existing.targetStudentId,
      });
      updateData.visibility = audience.audienceScope;
      updateData.classroomId = audience.classroomId;
      updateData.targetStudentId = audience.studentId;
    }

    const updated = await prisma.learningMaterial.update({
      where: { id: materialId },
      data: updateData,
      select: {
        id: true,
        title: true,
        description: true,
        topicTag: true,
        visibility: true,
        classroomId: true,
        targetStudentId: true,
        classroom: { select: { title: true } },
        targetStudent: { select: { name: true } },
      },
    });

    return NextResponse.json({
      material: {
        id: updated.id,
        title: updated.title,
        description: updated.description,
        topicTag: updated.topicTag,
        visibility: updated.visibility,
        classroomId: updated.classroomId,
        classroomTitle: updated.classroom?.title ?? null,
        targetStudentId: updated.targetStudentId,
        targetStudentName: updated.targetStudent?.name ?? null,
      },
    });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ materialId: string }> },
) {
  try {
    const user = await requireUserApi();
    const { materialId } = await context.params;
    const existing = await prisma.learningMaterial.findUnique({
      where: { id: materialId },
      include: {
        classroom: { select: { teacherId: true } },
        fileAsset: { select: { id: true, storageKey: true } },
      },
    });
    if (!existing) throw new AuthError(404, "Material not found");
    const canDelete =
      user.role === "ADMIN" ||
      existing.uploaderId === user.id ||
      (user.role === "TEACHER" && existing.classroom?.teacherId === user.id);
    if (!canDelete) {
      throw new AuthError(403, "Only the uploader, classroom teacher, or an administrator can delete this material");
    }

    const fileAssetId = existing.fileAsset.id;
    const storageKey = existing.fileAsset.storageKey;

    await prisma.learningMaterial.delete({ where: { id: materialId } });

    const stillReferenced = await prisma.fileAsset.findFirst({
      where: {
        id: fileAssetId,
        OR: [
          { worksheetExercises: { some: {} } },
          { questionGroupMedia: { some: {} } },
          { questionGroupAudio: { some: {} } },
          { ieltsSectionAudio: { some: {} } },
          { submissionAttachments: { some: {} } },
          { submissionCorrections: { some: {} } },
          { submissionAnswerFiles: { some: {} } },
          { ieltsResponseFiles: { some: {} } },
          { ieltsAttemptCorrections: { some: {} } },
          { learningMaterial: { isNot: null } },
          { avatarOwner: { isNot: null } },
          { annotationReplyAudios: { some: {} } },
        ],
      },
      select: { id: true },
    });

    if (!stillReferenced) {
      await prisma.fileAsset.delete({ where: { id: fileAssetId } }).catch(() => {});
      await fileStorage.delete(storageKey).catch(() => {});
      await deleteCachedPreviewsForFile(fileAssetId).catch(() => {});
    }

    return NextResponse.json({ ok: true });
  } catch (error) {
    return handleApiError(error);
  }
}
