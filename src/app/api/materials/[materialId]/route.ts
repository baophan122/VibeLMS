import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { requireUserApi, handleApiError, AuthError } from "@/lib/auth/guards";
import { fileStorage } from "@/lib/storage/local";

const UpdateMaterialSchema = z.object({
  title: z.string().trim().min(1).max(120).optional(),
  description: z.string().trim().max(600).optional(),
  topicTag: z.string().trim().min(1).max(40).optional(),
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
      select: { id: true, uploaderId: true },
    });
    if (!existing) throw new AuthError(404, "Material not found");
    if (user.role !== "ADMIN" && existing.uploaderId !== user.id) {
      throw new AuthError(403, "Only the uploader or an administrator can edit this material");
    }

    const body = await request.json();
    const parsed = UpdateMaterialSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid update payload" }, { status: 400 });
    }

    const updated = await prisma.learningMaterial.update({
      where: { id: materialId },
      data: {
        ...(parsed.data.title !== undefined ? { title: parsed.data.title } : {}),
        ...(parsed.data.description !== undefined ? { description: parsed.data.description } : {}),
        ...(parsed.data.topicTag !== undefined ? { topicTag: parsed.data.topicTag } : {}),
      },
      select: { id: true, title: true, description: true, topicTag: true },
    });

    return NextResponse.json({ material: updated });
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
      include: { fileAsset: { select: { id: true, storageKey: true } } },
    });
    if (!existing) throw new AuthError(404, "Material not found");
    if (user.role !== "ADMIN" && existing.uploaderId !== user.id) {
      throw new AuthError(403, "Only the uploader or an administrator can delete this material");
    }

    // Deleting FileAsset cascades to LearningMaterial
    await prisma.fileAsset.delete({ where: { id: existing.fileAsset.id } });
    await fileStorage.delete(existing.fileAsset.storageKey).catch(() => {});

    return NextResponse.json({ ok: true });
  } catch (error) {
    return handleApiError(error);
  }
}
