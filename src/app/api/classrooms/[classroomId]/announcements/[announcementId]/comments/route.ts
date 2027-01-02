import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { requireUserApi, requireClassroomAccess, readJsonBody, handleApiError, AuthError } from "@/lib/auth/guards";
import { checkRateLimit } from "@/lib/security/rate-limit";

const CommentSchema = z.object({
  body: z.string().trim().min(1).max(1500),
});

export async function POST(
  request: Request,
  context: { params: Promise<{ classroomId: string; announcementId: string }> },
) {
  try {
    const user = await requireUserApi();
    const limit = checkRateLimit(`comment:${user.id}`, 30, 10 * 60_000);
    if (!limit.allowed) {
      return NextResponse.json(
        { error: "Too many replies. Please wait a moment and try again." },
        { status: 429, headers: { "Retry-After": String(limit.retryAfterSec) } },
      );
    }
    const { classroomId, announcementId } = await context.params;
    const classroom = await requireClassroomAccess(user, classroomId, "read");
    if (classroom.isArchived) {
      throw new AuthError(400, "Cannot reply to announcements in an archived classroom.");
    }

    const announcement = await prisma.announcement.findFirst({
      where: { id: announcementId, classroomId },
      select: { id: true },
    });
    if (!announcement) throw new AuthError(404, "Announcement not found");

    const json = await readJsonBody(request);
    const parsed = CommentSchema.safeParse(json);
    if (!parsed.success) {
      return NextResponse.json({ error: "Reply cannot be empty." }, { status: 400 });
    }

    const comment = await prisma.announcementComment.create({
      data: {
        announcementId,
        authorId: user.id,
        body: parsed.data.body,
      },
      include: {
        author: { select: { id: true, name: true, role: true } },
      },
    });

    return NextResponse.json(
      {
        comment: {
          id: comment.id,
          body: comment.body,
          createdAt: comment.createdAt.toISOString(),
          authorId: comment.author?.id ?? null,
          authorName: comment.author?.name ?? null,
          authorRole: comment.author?.role ?? null,
        },
      },
      { status: 201 },
    );
  } catch (error) {
    return handleApiError(error);
  }
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ classroomId: string; announcementId: string }> },
) {
  try {
    const user = await requireUserApi();
    const { classroomId, announcementId } = await context.params;
    const commentId = new URL(request.url).searchParams.get("commentId");
    if (!commentId) throw new AuthError(400, "Missing commentId");

    const existing = await prisma.announcementComment.findFirst({
      where: { id: commentId, announcementId, announcement: { classroomId } },
      include: { announcement: { include: { classroom: { select: { teacherId: true } } } } },
    });
    if (!existing) throw new AuthError(404, "Reply not found");
    const canDelete =
      user.role === "ADMIN" ||
      existing.authorId === user.id ||
      existing.announcement.classroom.teacherId === user.id;
    if (!canDelete) throw new AuthError(403, "Forbidden");

    await prisma.announcementComment.delete({ where: { id: commentId } });
    return NextResponse.json({ ok: true });
  } catch (error) {
    return handleApiError(error);
  }
}
