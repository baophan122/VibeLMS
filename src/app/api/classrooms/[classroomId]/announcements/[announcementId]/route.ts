import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { requireUserApi, requireClassroomAccess, readJsonBody, handleApiError, AuthError } from "@/lib/auth/guards";

const PatchAnnouncementSchema = z.object({
  title: z.string().trim().min(2).max(160).optional(),
  body: z.string().trim().min(2).max(4000).optional(),
  pinned: z.boolean().optional(),
});

export async function PATCH(
  request: Request,
  context: { params: Promise<{ classroomId: string; announcementId: string }> },
) {
  try {
    const user = await requireUserApi();
    const { classroomId, announcementId } = await context.params;
    await requireClassroomAccess(user, classroomId, "manage");

    const existing = await prisma.announcement.findUnique({
      where: { id: announcementId },
      select: { id: true, classroomId: true },
    });
    if (!existing || existing.classroomId !== classroomId) {
      throw new AuthError(404, "Announcement not found");
    }

    const body = await readJsonBody(request);
    const parsed = PatchAnnouncementSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid announcement update" },
        { status: 400 },
      );
    }

    const updated = await prisma.announcement.update({
      where: { id: announcementId },
      data: {
        ...(parsed.data.title !== undefined ? { title: parsed.data.title } : {}),
        ...(parsed.data.body !== undefined ? { body: parsed.data.body } : {}),
        ...(parsed.data.pinned !== undefined ? { pinned: parsed.data.pinned } : {}),
      },
      select: {
        id: true,
        title: true,
        body: true,
        pinned: true,
        createdAt: true,
        author: { select: { name: true, avatarColor: true } },
      },
    });

    return NextResponse.json({
      announcement: {
        id: updated.id,
        title: updated.title,
        body: updated.body,
        pinned: updated.pinned,
        createdAt: updated.createdAt.toISOString(),
        authorName: updated.author.name,
      },
    });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ classroomId: string; announcementId: string }> },
) {
  try {
    const user = await requireUserApi();
    const { classroomId, announcementId } = await context.params;
    await requireClassroomAccess(user, classroomId, "manage");

    const existing = await prisma.announcement.findUnique({
      where: { id: announcementId },
      select: { id: true, classroomId: true },
    });
    if (!existing || existing.classroomId !== classroomId) {
      throw new AuthError(404, "Announcement not found");
    }

    await prisma.announcement.delete({ where: { id: announcementId } });
    return NextResponse.json({ ok: true });
  } catch (error) {
    return handleApiError(error);
  }
}
