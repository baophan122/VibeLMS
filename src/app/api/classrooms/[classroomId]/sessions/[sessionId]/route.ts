import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { requireUserApi, requireClassroomAccess, handleApiError, AuthError } from "@/lib/auth/guards";
import { buildSessionOccurrences, sanitizeMeetingUrl } from "@/lib/classrooms/scheduler";

const PatchSessionSchema = z.object({
  title: z.string().trim().min(2, "Title must be at least 2 characters").max(120).optional(),
  description: z.string().trim().max(1000).optional(),
  startsAt: z.string().min(1).optional(),
  endsAt: z.string().min(1).optional(),
  meetingUrl: z.string().max(500).nullable().optional(),
  location: z.string().trim().max(120).optional(),
});

export async function PATCH(
  request: Request,
  context: { params: Promise<{ classroomId: string; sessionId: string }> },
) {
  try {
    const user = await requireUserApi();
    const { classroomId, sessionId } = await context.params;
    await requireClassroomAccess(user, classroomId, "manage");

    const existing = await prisma.classroomSession.findUnique({
      where: { id: sessionId },
    });
    if (!existing || existing.classroomId !== classroomId) {
      throw new AuthError(404, "Scheduled session not found");
    }

    const body = await request.json();
    const parsed = PatchSessionSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid session update" },
        { status: 400 },
      );
    }

    let meetingUrlUpdate: string | null | undefined;
    if (parsed.data.meetingUrl !== undefined) {
      const urlCheck = sanitizeMeetingUrl(parsed.data.meetingUrl);
      if (!urlCheck.ok) {
        return NextResponse.json({ error: urlCheck.error }, { status: 400 });
      }
      meetingUrlUpdate = urlCheck.url;
    }

    const nextStartsAt = parsed.data.startsAt ? new Date(parsed.data.startsAt) : existing.startsAt;
    const nextEndsAt = parsed.data.endsAt ? new Date(parsed.data.endsAt) : existing.endsAt;
    const rangeCheck = buildSessionOccurrences({ startsAt: nextStartsAt, endsAt: nextEndsAt });
    if (!rangeCheck.ok) {
      return NextResponse.json({ error: rangeCheck.error }, { status: 400 });
    }

    const updated = await prisma.classroomSession.update({
      where: { id: sessionId },
      data: {
        ...(parsed.data.title !== undefined ? { title: parsed.data.title } : {}),
        ...(parsed.data.description !== undefined ? { description: parsed.data.description } : {}),
        ...(parsed.data.location !== undefined ? { location: parsed.data.location } : {}),
        ...(meetingUrlUpdate !== undefined ? { meetingUrl: meetingUrlUpdate } : {}),
        startsAt: nextStartsAt,
        endsAt: nextEndsAt,
      },
      include: { creator: { select: { name: true } } },
    });

    return NextResponse.json({
      session: {
        id: updated.id,
        title: updated.title,
        description: updated.description,
        startsAt: updated.startsAt.toISOString(),
        endsAt: updated.endsAt.toISOString(),
        meetingUrl: updated.meetingUrl,
        location: updated.location,
        creatorName: updated.creator.name,
      },
    });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ classroomId: string; sessionId: string }> },
) {
  try {
    const user = await requireUserApi();
    const { classroomId, sessionId } = await context.params;
    await requireClassroomAccess(user, classroomId, "manage");

    const existing = await prisma.classroomSession.findUnique({
      where: { id: sessionId },
      select: { id: true, classroomId: true },
    });
    if (!existing || existing.classroomId !== classroomId) {
      throw new AuthError(404, "Scheduled session not found");
    }

    await prisma.classroomSession.delete({ where: { id: sessionId } });
    return NextResponse.json({ ok: true });
  } catch (error) {
    return handleApiError(error);
  }
}
