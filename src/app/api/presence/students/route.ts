import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireRoleApi, handleApiError, AuthError } from "@/lib/auth/guards";
import { ONLINE_WINDOW_MS, isUserOnline } from "@/lib/auth/presence";

const ONLINE_ONLY_TAKE = 100;
const DEFAULT_STUDENTS_TAKE = 300;

export async function GET(request: Request) {
  try {
    const user = await requireRoleApi(["TEACHER", "ADMIN"]);
    const url = new URL(request.url);
    const classroomId = url.searchParams.get("classroomId")?.trim() || null;
    const onlineOnly = url.searchParams.get("onlineOnly") === "1";
    const oneOnOneOnly = url.searchParams.get("scope") === "oneOnOne";
    const now = Date.now();
    const cutoff = new Date(now - ONLINE_WINDOW_MS);

    if (classroomId) {
      const classroom = await prisma.classroom.findUnique({
        where: { id: classroomId },
        select: { id: true, teacherId: true },
      });
      if (!classroom) throw new AuthError(404, "Classroom not found");
      if (user.role !== "ADMIN" && classroom.teacherId !== user.id) {
        throw new AuthError(403, "Not allowed");
      }

      const members = await prisma.classroomMember.findMany({
        where: {
          classroomId,
          student: {
            isActive: true,
            ...(onlineOnly ? { lastSeenAt: { gte: cutoff } } : {}),
          },
        },
        select: {
          student: {
            select: {
              id: true,
              name: true,
              avatarColor: true,
              avatarFileId: true,
              lastSeenAt: true,
            },
          },
        },
        take: onlineOnly ? ONLINE_ONLY_TAKE : DEFAULT_STUDENTS_TAKE,
      });
      const students = members.map((m) => ({
        id: m.student.id,
        name: m.student.name,
        avatarColor: m.student.avatarColor,
        avatarFileId: m.student.avatarFileId,
        lastSeenAt: m.student.lastSeenAt ? m.student.lastSeenAt.toISOString() : null,
        isOnline: isUserOnline(m.student.lastSeenAt, now),
      }));
      return NextResponse.json({
        students,
        onlineCount: students.filter((s) => s.isOnline).length,
      });
    }

    const baseWhere = {
      role: "STUDENT" as const,
      isActive: true,
      ...(onlineOnly ? { lastSeenAt: { gte: cutoff } } : {}),
      ...(oneOnOneOnly
        ? { memberships: { none: { classroom: { isArchived: false } } } }
        : {}),
    };

    const where =
      user.role === "ADMIN"
        ? baseWhere
        : oneOnOneOnly
          ? { ...baseWhere, assignedTeacherId: user.id }
          : {
              ...baseWhere,
              OR: [
                { assignedTeacherId: user.id },
                { memberships: { some: { classroom: { teacherId: user.id, isArchived: false } } } },
              ],
            };

    const studentsRows = await prisma.user.findMany({
      where,
      select: {
        id: true,
        name: true,
        avatarColor: true,
        avatarFileId: true,
        lastSeenAt: true,
      },
      orderBy: [{ lastSeenAt: "desc" }, { name: "asc" }],
      take: onlineOnly ? ONLINE_ONLY_TAKE : DEFAULT_STUDENTS_TAKE,
    });

    const students = studentsRows.map((s) => ({
      id: s.id,
      name: s.name,
      avatarColor: s.avatarColor,
      avatarFileId: s.avatarFileId,
      lastSeenAt: s.lastSeenAt ? s.lastSeenAt.toISOString() : null,
      isOnline: isUserOnline(s.lastSeenAt, now),
    }));

    return NextResponse.json({
      students,
      onlineCount: students.filter((s) => s.isOnline).length,
    });
  } catch (error) {
    return handleApiError(error);
  }
}
