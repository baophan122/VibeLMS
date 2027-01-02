import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { requireUserApi, requireClassroomAccess, readJsonBody, handleApiError, AuthError } from "@/lib/auth/guards";

const CreateAnnouncementSchema = z.object({
  title: z.string().min(2).max(160).trim(),
  body: z.string().min(2).max(4000).trim(),
  pinned: z.boolean().optional().default(false),
});

export async function POST(
  request: Request,
  context: { params: Promise<{ classroomId: string }> },
) {
  try {
    const user = await requireUserApi();
    const { classroomId } = await context.params;
    const classroom = await requireClassroomAccess(user, classroomId, "manage");
    if (classroom.isArchived) {
      throw new AuthError(400, "Cannot post announcements in an archived classroom");
    }

    const body = await readJsonBody(request);
    const parsed = CreateAnnouncementSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Invalid input" }, { status: 400 });
    }

    const announcement = await prisma.announcement.create({
      data: {
        classroomId,
        authorId: user.id,
        title: parsed.data.title,
        body: parsed.data.body,
        pinned: parsed.data.pinned,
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

    return NextResponse.json({ announcement }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
