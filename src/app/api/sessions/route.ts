import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import {
  requireUserApi,
  requireClassroomAccess,
  readJsonBody,
  handleApiError,
  AuthError,
} from "@/lib/auth/guards";
import { buildSessionOccurrences, sanitizeMeetingUrl } from "@/lib/classrooms/scheduler";
import {
  SESSION_RESOURCES_INCLUDE,
  SessionResourceInputSchema,
  serializeSessionResources,
  validateSessionResourcesForUser,
} from "@/lib/classrooms/lesson-bundle";
import {
  assertTeacherCanTargetStudent,
  getStudentCategoryContext,
} from "@/lib/auth/student-category";

const CreateUnifiedSessionSchema = z.object({
  classroomId: z.string().nullable().optional(),
  studentId: z.string().nullable().optional(),
  title: z.string().trim().min(2, "Title must be at least 2 characters").max(120),
  description: z.string().trim().max(1000).optional().default(""),
  lessonSummary: z.string().trim().max(2000).optional().default(""),
  startsAt: z.string().min(1, "Start time is required"),
  endsAt: z.string().min(1, "End time is required"),
  meetingUrl: z.string().max(500).nullable().optional(),
  location: z.string().trim().max(120).optional().default(""),
  repeatWeeks: z.number().int().min(1).max(16).optional().default(1),
  resources: z.array(SessionResourceInputSchema).max(20).optional().default([]),
});

async function assertTeacherCanManageStudent(
  user: { id: string; role: "ADMIN" | "TEACHER" | "STUDENT" },
  studentId: string,
) {
  return assertTeacherCanTargetStudent(
    user,
    studentId,
    "You can only schedule sessions for your own students.",
  );
}

const DEFAULT_SESSION_LOOKBACK_DAYS = 180;
const MAX_SESSIONS_RETURNED = 300;

function parseOptionalDateParam(raw: string | null): Date | null {
  if (raw === null || raw.trim() === "") return null;
  const d = new Date(raw.trim());
  if (Number.isNaN(d.getTime())) {
    throw new AuthError(400, "Invalid date parameter");
  }
  return d;
}

export async function GET(request: Request) {
  try {
    const user = await requireUserApi();
    const url = new URL(request.url);
    const filterStudentId = url.searchParams.get("studentId")?.trim() || null;
    const fromDate = parseOptionalDateParam(url.searchParams.get("from"));
    const toDate = parseOptionalDateParam(url.searchParams.get("to"));
    if (fromDate && toDate && fromDate.getTime() > toDate.getTime()) {
      throw new AuthError(400, "Invalid date range: 'from' must be before or equal to 'to'");
    }
    const startsAtWindow: Record<string, Date> = {};
    if (fromDate || toDate) {
      if (fromDate) startsAtWindow.gte = fromDate;
      if (toDate) startsAtWindow.lte = toDate;
    } else {
      startsAtWindow.gte = new Date(Date.now() - DEFAULT_SESSION_LOOKBACK_DAYS * 86_400_000);
    }

    let where: Record<string, unknown>;
    let viewerIsIeltsStudent = false;

    if (filterStudentId) {
      if (user.role === "STUDENT" && user.id !== filterStudentId) {
        throw new AuthError(403, "Forbidden");
      }
      if (user.role === "TEACHER") {
        await assertTeacherCanManageStudent(user, filterStudentId);
      }
      const ctx = await getStudentCategoryContext(filterStudentId);
      if (user.role === "STUDENT") {
        viewerIsIeltsStudent = ctx.isIeltsStudent;
      }
      const scopedClassroomIds =
        user.role === "TEACHER"
          ? (ctx.memberships ?? [])
              .filter((m) => m.classroom.teacherId === user.id)
              .map((m) => m.classroomId)
          : ctx.classroomIds;
      where = {
        OR: [
          {
            studentId: filterStudentId,
            ...(user.role === "TEACHER" ? { creatorId: user.id } : {}),
          },
          ...(scopedClassroomIds.length > 0
            ? [{ classroomId: { in: scopedClassroomIds } }]
            : []),
        ],
      };
    } else if (user.role === "ADMIN") {
      where = {
        OR: [
          { classroomId: null },
          { classroom: { isArchived: false } },
        ],
      };
    } else if (user.role === "TEACHER") {
      const taughtClassroomIds = (
        await prisma.classroom.findMany({
          where: { teacherId: user.id, isArchived: false },
          select: { id: true },
        })
      ).map((c) => c.id);
      where = {
        OR: [
          ...(taughtClassroomIds.length > 0
            ? [{ classroomId: { in: taughtClassroomIds } }]
            : []),
          { creatorId: user.id, studentId: { not: null } },
        ],
      };
    } else {
      const ctx = await getStudentCategoryContext(user.id);
      viewerIsIeltsStudent = ctx.isIeltsStudent;
      where = {
        OR: [
          { studentId: user.id },
          ...(ctx.classroomIds.length > 0
            ? [{ classroomId: { in: ctx.classroomIds } }]
            : []),
        ],
      };
    }

    const sessions = await prisma.classroomSession.findMany({
      where: {
        AND: [where, { startsAt: startsAtWindow }],
      },
      orderBy: { startsAt: "asc" },
      take: MAX_SESSIONS_RETURNED,
      include: {
        creator: { select: { id: true, name: true } },
        classroom: { select: { id: true, title: true } },
        student: { select: { id: true, name: true, email: true } },
        attendances: {
          where: user.role === "STUDENT" ? { studentId: user.id } : undefined,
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

    const resourceViewer = { role: user.role, isIeltsStudent: viewerIsIeltsStudent } as const;

    return NextResponse.json({
      sessions: sessions.map((s) => ({
        id: s.id,
        title: s.title,
        description: s.description,
        lessonSummary: s.lessonSummary,
        startsAt: s.startsAt.toISOString(),
        endsAt: s.endsAt.toISOString(),
        meetingUrl: s.meetingUrl,
        location: s.location,
        creatorId: s.creator.id,
        creatorName: s.creator.name,
        classroomId: s.classroomId,
        classroomTitle: s.classroom?.title ?? null,
        studentId: s.studentId,
        studentName: s.student?.name ?? null,
        attendances: s.attendances,
        resources: serializeSessionResources(s.resources, resourceViewer),
      })),
    });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: Request) {
  try {
    const user = await requireUserApi();
    if (user.role === "STUDENT") {
      throw new AuthError(403, "Only teachers or administrators can schedule sessions.");
    }

    const body = await readJsonBody(request);
    const parsed = CreateUnifiedSessionSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid session details" },
        { status: 400 },
      );
    }

    const { classroomId, studentId } = parsed.data;
    if ((!classroomId && !studentId) || (classroomId && studentId)) {
      return NextResponse.json(
        { error: "Provide either a classroom or a 1-on-1 student." },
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

    let classroomTitle: string | null = null;
    let targetStudent: { id: string; name: string } | null = null;

    if (classroomId) {
      const cls = await requireClassroomAccess(user, classroomId, "manage");
      if (cls.isArchived) {
        throw new AuthError(400, "Cannot schedule sessions in an archived classroom");
      }
      classroomTitle = cls.title;
    } else if (studentId) {
      targetStudent = await assertTeacherCanManageStudent(user, studentId);
    }

    const validatedResources = await validateSessionResourcesForUser(
      user,
      parsed.data.resources,
    );

    const created = await prisma.$transaction(async (tx) => {
      const rows = [];
      for (const item of occ.occurrences) {
        const row = await tx.classroomSession.create({
          data: {
            classroomId: classroomId ?? null,
            studentId: studentId ?? null,
            creatorId: user.id,
            title: parsed.data.title,
            description: parsed.data.description,
            lessonSummary: parsed.data.lessonSummary,
            startsAt: item.startsAt,
            endsAt: item.endsAt,
            meetingUrl: urlCheck.url,
            location: parsed.data.location,
            ...(validatedResources.length > 0
              ? { resources: { create: validatedResources } }
              : {}),
          },
          include: {
            creator: { select: { id: true, name: true } },
            classroom: { select: { id: true, title: true } },
            student: { select: { id: true, name: true } },
            ...SESSION_RESOURCES_INCLUDE,
          },
        });
        rows.push(row);
      }

      if (classroomId) {
        const members = await tx.classroomMember.findMany({
          where: { classroomId },
          select: { studentId: true },
        });
        if (members.length > 0) {
          const notifBody =
            rows.length > 1
              ? `${rows.length} sessions scheduled in ${classroomTitle}.`
              : `New class scheduled in ${classroomTitle}.`;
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
      } else if (targetStudent) {
        const notifBody =
          rows.length > 1
            ? `${rows.length} 1-on-1 sessions scheduled by ${user.name}.`
            : `New 1-on-1 session scheduled by ${user.name}.`;
        await tx.notification.create({
          data: {
            userId: targetStudent.id,
            type: "SESSION_SCHEDULED",
            title: parsed.data.title,
            body: notifBody,
            href: "/schedule",
          },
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
          lessonSummary: s.lessonSummary,
          startsAt: s.startsAt.toISOString(),
          endsAt: s.endsAt.toISOString(),
          meetingUrl: s.meetingUrl,
          location: s.location,
          creatorId: s.creator.id,
          creatorName: s.creator.name,
          classroomId: s.classroomId,
          classroomTitle: s.classroom?.title ?? null,
          studentId: s.studentId,
          studentName: s.student?.name ?? null,
          attendances: [],
          resources: serializeSessionResources(s.resources),
        })),
      },
      { status: 201 },
    );
  } catch (error) {
    return handleApiError(error);
  }
}
