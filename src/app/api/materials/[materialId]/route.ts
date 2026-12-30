import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { requireUserApi, handleApiError, AuthError } from "@/lib/auth/guards";
import { fileStorage } from "@/lib/storage/local";

const UpdateMaterialSchema = z.object({
  title: z.string().trim().min(1).max(120).optional(),
  description: z.string().trim().max(600).optional(),
  topicTag: z.string().trim().min(1).max(40).optional(),
  visibility: z.enum(["ALL", "CLASSROOM", "GENERAL_STUDENTS"]).optional(),
  classroomId: z.string().nullable().optional(),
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
    } = {};
    if (parsed.data.title !== undefined) updateData.title = parsed.data.title;
    if (parsed.data.description !== undefined) updateData.description = parsed.data.description;
    if (parsed.data.topicTag !== undefined) updateData.topicTag = parsed.data.topicTag;

    if (parsed.data.visibility !== undefined || parsed.data.classroomId !== undefined) {
      const nextVis = parsed.data.visibility ?? existing.visibility;
      if (nextVis === "CLASSROOM") {
        const nextClassroomId =
          parsed.data.classroomId !== undefined ? parsed.data.classroomId : existing.classroomId;
        if (!nextClassroomId) {
          throw new AuthError(400, "Please select a classroom.");
        }
        const cls = await prisma.classroom.findUnique({
          where: { id: nextClassroomId },
          select: { id: true, teacherId: true, isArchived: true },
        });
        if (!cls || (user.role !== "ADMIN" && cls.teacherId !== user.id)) {
          throw new AuthError(403, "You can only share materials with your own classroom.");
        }
        if (cls.isArchived) {
          throw new AuthError(400, "Cannot share materials to an archived classroom.");
        }
        updateData.visibility = "CLASSROOM";
        updateData.classroomId = nextClassroomId;
      } else {
        updateData.visibility = nextVis;
        updateData.classroomId = null;
      }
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
        classroom: { select: { title: true } },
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
    }

    return NextResponse.json({ ok: true });
  } catch (error) {
    return handleApiError(error);
  }
}
