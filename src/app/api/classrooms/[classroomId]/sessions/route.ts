import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { requireUserApi, requireClassroomAccess, handleApiError, AuthError } from "@/lib/auth/guards";
import { buildSessionOccurrences, sanitizeMeetingUrl } from "@/lib/classrooms/scheduler";

const CreateSessionSchema = z.object({
  title: z.string().trim().min(2, "Title must be at least 2 characters").max(120),
  description: z.string().trim().max(1000).optional().default(""),
  startsAt: z.string().min(1, "Start time is required"),
  endsAt: z.string().min(1, "End time is required"),
  meetingUrl: z.string().max(500).nullable().optional(),
  location: z.string().trim().max(120).optional().default(""),
  repeatWeeks: z.number().int().min(1).max(16).optional().default(1),
});

export async function GET(
  _request: Request,
  context: { params: Promise<{ classroomId: string }> },
) {
  try {
    const user = await requireUserApi();
    const { classroomId } = await context.params;
    await requireClassroomAccess(user, classroomId, "read");

    const sessions = await prisma.classroomSession.findMany({
      where: { classroomId },
      orderBy: { startsAt: "asc" },
      include: {
        creator: { select: { name: true } },
      },
    });

    return NextResponse.json({
      sessions: sessions.map((s) => ({
        id: s.id,
        title: s.title,
        description: s.description,
        startsAt: s.startsAt.toISOString(),
        endsAt: s.endsAt.toISOString(),
        meetingUrl: s.meetingUrl,
        location: s.location,
        creatorName: s.creator.name,
      })),
    });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(
  request: Request,
  context: { params: Promise<{ classroomId: string }> },
) {
  try {
    const user = await requireUserApi();
    const { classroomId } = await context.params;
    const classroom = await requireClassroomAccess(user, classroomId, "manage");
    if (classroom.isArchived) {
      throw new AuthError(400, "Cannot schedule sessions in an archived classroom");
    }

    const body = await request.json();
    const parsed = CreateSessionSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid session details" },
        { status: 400 },
      );
    }

    const urlCheck = sanitizeMeetingUrl(parsed.data.meetingUrl);
    if (!urlCheck.ok) {
      return NextResponse.json({ error: urlCheck.error }, { status: 400 });
    }

    const occ = buildSessionOccurrences({
      startsAt: new Date(parsed.data.startsAt),
      endsAt: new Date(parsed.data.endsAt),
      repeatWeeks: parsed.data.repeatWeeks,
    });
    if (!occ.ok) {
      return NextResponse.json({ error: occ.error }, { status: 400 });
    }

    const created = await prisma.$transaction(async (tx) => {
      const rows = [];
      for (const item of occ.occurrences) {
        const row = await tx.classroomSession.create({
          data: {
            classroomId,
            creatorId: user.id,
            title: parsed.data.title,
            description: parsed.data.description,
            startsAt: item.startsAt,
            endsAt: item.endsAt,
            meetingUrl: urlCheck.url,
            location: parsed.data.location,
          },
          include: {
            creator: { select: { name: true } },
          },
        });
        rows.push(row);
      }

      const members = await tx.classroomMember.findMany({
        where: { classroomId },
        select: { studentId: true },
      });
      if (members.length > 0) {
        const notifBody =
          rows.length > 1
            ? `${rows.length} sessions scheduled in ${classroom.title}.`
            : `New class scheduled in ${classroom.title}.`;
        await tx.notification.createMany({
          data: members.map((m) => ({
            userId: m.studentId,
            type: "SESSION_SCHEDULED",
            title: parsed.data.title,
            body: notifBody,
            href: `/classrooms/${classroomId}/calendar`,
          })),
        });
      }
      return rows;
    });

    return NextResponse.json(
      {
        sessions: created.map((s) => ({
          id: s.id,
          title: s.title,
          description: s.description,
          startsAt: s.startsAt.toISOString(),
          endsAt: s.endsAt.toISOString(),
          meetingUrl: s.meetingUrl,
          location: s.location,
          creatorName: s.creator.name,
        })),
      },
      { status: 201 },
    );
  } catch (error) {
    return handleApiError(error);
  }
}
