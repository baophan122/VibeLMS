import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { requireUserApi, readJsonBody, handleApiError, AuthError } from "@/lib/auth/guards";
import { ATTENDANCE_STATUSES } from "@/lib/classrooms/attendance";

const UpsertAttendanceSchema = z.object({
  entries: z
    .array(
      z.object({
        studentId: z.string().min(1),
        status: z.enum(ATTENDANCE_STATUSES),
        durationMinutes: z.number().int().min(15).max(720).nullable().optional(),
        note: z.string().trim().max(300).optional().default(""),
      }),
    )
    .min(1)
    .max(200),
});

async function loadSessionForAttendance(
  user: { id: string; role: "ADMIN" | "TEACHER" | "STUDENT" },
  sessionId: string,
) {
  if (user.role === "STUDENT") {
    throw new AuthError(403, "Only teachers or administrators can manage attendance.");
  }
  const session = await prisma.classroomSession.findUnique({
    where: { id: sessionId },
    include: {
      classroom: {
        select: {
          id: true,
          title: true,
          teacherId: true,
          members: {
            where: { student: { isActive: true } },
            orderBy: { student: { name: "asc" } },
            select: {
              student: {
                select: {
                  id: true,
                  name: true,
                  email: true,
                  avatarColor: true,
                  avatarFileId: true,
                },
              },
            },
          },
        },
      },
      student: {
        select: {
          id: true,
          name: true,
          email: true,
          avatarColor: true,
          avatarFileId: true,
        },
      },
      attendances: {
        select: {
          id: true,
          studentId: true,
          status: true,
          durationMinutes: true,
          note: true,
          updatedAt: true,
          student: {
            select: {
              id: true,
              name: true,
              email: true,
              avatarColor: true,
              avatarFileId: true,
            },
          },
        },
      },
    },
  });

  if (!session) throw new AuthError(404, "Session not found");

  if (user.role === "TEACHER") {
    const ownsClassroom = session.classroom?.teacherId === user.id;
    const ownsDirect = session.classroomId == null && session.creatorId === user.id;
    if (!ownsClassroom && !ownsDirect) {
      throw new AuthError(403, "Forbidden");
    }
  }

  const baseRoster = session.classroom
    ? session.classroom.members.map((m) => m.student)
    : session.student
      ? [session.student]
      : [];

  // Union students from existing attendance records so departed/switched students remain visible
  const seenIds = new Set(baseRoster.map((st) => st.id));
  const historicalStudents: typeof baseRoster = [];
  for (const att of session.attendances) {
    if (att.student && !seenIds.has(att.student.id)) {
      seenIds.add(att.student.id);
      historicalStudents.push(att.student);
    }
  }
  historicalStudents.sort((a, b) => a.name.localeCompare(b.name));
  const roster = [...baseRoster, ...historicalStudents];

  return { session, roster };
}

export async function GET(
  _request: Request,
  context: { params: Promise<{ sessionId: string }> },
) {
  try {
    const user = await requireUserApi();
    const { sessionId } = await context.params;
    const { session, roster } = await loadSessionForAttendance(user, sessionId);

    const byStudent = new Map(session.attendances.map((a) => [a.studentId, a]));
    const defaultMinutes = Math.max(
      15,
      Math.round((session.endsAt.getTime() - session.startsAt.getTime()) / 60_000),
    );

    return NextResponse.json({
      sessionId: session.id,
      title: session.title,
      startsAt: session.startsAt.toISOString(),
      endsAt: session.endsAt.toISOString(),
      defaultMinutes,
      roster: roster.map((st) => {
        const rec = byStudent.get(st.id);
        return {
          ...st,
          status: rec?.status ?? null,
          durationMinutes: rec?.durationMinutes ?? null,
          note: rec?.note ?? "",
          updatedAt: rec?.updatedAt.toISOString() ?? null,
        };
      }),
    });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function PUT(
  request: Request,
  context: { params: Promise<{ sessionId: string }> },
) {
  try {
    const user = await requireUserApi();
    const { sessionId } = await context.params;
    const { roster } = await loadSessionForAttendance(user, sessionId);

    const body = await readJsonBody(request);
    const parsed = UpsertAttendanceSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid attendance payload" },
        { status: 400 },
      );
    }

    const allowedStudentIds = new Set(roster.map((r) => r.id));
    const validEntries = parsed.data.entries.filter((e) => allowedStudentIds.has(e.studentId));
    if (validEntries.length === 0) {
      return NextResponse.json(
        { error: "No eligible students found for this session." },
        { status: 400 },
      );
    }

    const saved = await prisma.$transaction(
      validEntries.map((entry) =>
        prisma.sessionAttendance.upsert({
          where: {
            sessionId_studentId: {
              sessionId,
              studentId: entry.studentId,
            },
          },
          create: {
            sessionId,
            studentId: entry.studentId,
            status: entry.status,
            durationMinutes: entry.durationMinutes ?? null,
            note: entry.note,
            markedById: user.id,
          },
          update: {
            status: entry.status,
            durationMinutes: entry.durationMinutes ?? null,
            note: entry.note,
            markedById: user.id,
          },
          select: {
            id: true,
            studentId: true,
            status: true,
            durationMinutes: true,
            note: true,
            updatedAt: true,
          },
        }),
      ),
    );

    return NextResponse.json({
      attendances: saved.map((a) => ({
        ...a,
        updatedAt: a.updatedAt.toISOString(),
      })),
    });
  } catch (error) {
    return handleApiError(error);
  }
}
