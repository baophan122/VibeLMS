import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { requireUserApi, readJsonBody, handleApiError, AuthError } from "@/lib/auth/guards";
import { buildSessionOccurrences, sanitizeMeetingUrl } from "@/lib/classrooms/scheduler";
import {
  SESSION_RESOURCES_INCLUDE,
  SessionResourceInputSchema,
  serializeSessionResources,
  validateSessionResourcesForUser,
} from "@/lib/classrooms/lesson-bundle";

const PatchSessionSchema = z.object({
  title: z.string().trim().min(2, "Title must be at least 2 characters").max(120).optional(),
  description: z.string().trim().max(1000).optional(),
  lessonSummary: z.string().trim().max(2000).optional(),
  startsAt: z.string().min(1).optional(),
  endsAt: z.string().min(1).optional(),
  meetingUrl: z.string().max(500).nullable().optional(),
  location: z.string().trim().max(120).optional(),
  resources: z.array(SessionResourceInputSchema).max(20).optional(),
});

async function assertSessionManageAccess(
  user: { id: string; role: "ADMIN" | "TEACHER" | "STUDENT" },
  sessionId: string,
) {
  if (user.role === "STUDENT") {
    throw new AuthError(403, "Forbidden");
  }
  const existing = await prisma.classroomSession.findUnique({
    where: { id: sessionId },
    include: {
      classroom: { select: { teacherId: true } },
    },
  });
  if (!existing) {
    throw new AuthError(404, "Scheduled session not found");
  }
  if (user.role === "TEACHER") {
    const ownsClassroom = existing.classroom?.teacherId === user.id;
    const ownsDirect = existing.classroomId == null && existing.creatorId === user.id;
    if (!ownsClassroom && !ownsDirect) {
      throw new AuthError(403, "Forbidden");
    }
  }
  return existing;
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ sessionId: string }> },
) {
  try {
    const user = await requireUserApi();
    const { sessionId } = await context.params;
    const existing = await assertSessionManageAccess(user, sessionId);

    const body = await readJsonBody(request);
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

    const validatedResources =
      parsed.data.resources !== undefined
        ? await validateSessionResourcesForUser(user, parsed.data.resources)
        : undefined;

    const updated = await prisma.$transaction(async (tx) => {
      if (validatedResources !== undefined) {
        await tx.sessionResource.deleteMany({ where: { sessionId } });
      }
      return tx.classroomSession.update({
        where: { id: sessionId },
        data: {
          ...(parsed.data.title !== undefined ? { title: parsed.data.title } : {}),
          ...(parsed.data.description !== undefined ? { description: parsed.data.description } : {}),
          ...(parsed.data.lessonSummary !== undefined
            ? { lessonSummary: parsed.data.lessonSummary }
            : {}),
          ...(parsed.data.location !== undefined ? { location: parsed.data.location } : {}),
          ...(meetingUrlUpdate !== undefined ? { meetingUrl: meetingUrlUpdate } : {}),
          startsAt: nextStartsAt,
          endsAt: nextEndsAt,
          ...(validatedResources !== undefined && validatedResources.length > 0
            ? { resources: { create: validatedResources } }
            : {}),
        },
        include: {
          creator: { select: { id: true, name: true } },
          classroom: { select: { id: true, title: true } },
          student: { select: { id: true, name: true } },
          attendances: {
            select: {
              id: true,
              studentId: true,
              status: true,
              durationMinutes: true,
              note: true,
            },
          },
          ...SESSION_RESOURCES_INCLUDE,
        },
      });
    });

    return NextResponse.json({
      session: {
        id: updated.id,
        title: updated.title,
        description: updated.description,
        lessonSummary: updated.lessonSummary,
        startsAt: updated.startsAt.toISOString(),
        endsAt: updated.endsAt.toISOString(),
        meetingUrl: updated.meetingUrl,
        location: updated.location,
        creatorId: updated.creator.id,
        creatorName: updated.creator.name,
        classroomId: updated.classroomId,
        classroomTitle: updated.classroom?.title ?? null,
        studentId: updated.studentId,
        studentName: updated.student?.name ?? null,
        attendances: updated.attendances,
        resources: serializeSessionResources(updated.resources),
      },
    });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ sessionId: string }> },
) {
  try {
    const user = await requireUserApi();
    const { sessionId } = await context.params;
    await assertSessionManageAccess(user, sessionId);
    await prisma.classroomSession.delete({ where: { id: sessionId } });
    return NextResponse.json({ ok: true });
  } catch (error) {
    return handleApiError(error);
  }
}
