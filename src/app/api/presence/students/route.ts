import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireRoleApi, handleApiError, AuthError } from "@/lib/auth/guards";
import { isUserOnline } from "@/lib/auth/presence";

export async function GET(request: Request) {
  try {
    const user = await requireRoleApi(["TEACHER", "ADMIN"]);
    const url = new URL(request.url);
    const classroomId = url.searchParams.get("classroomId");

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
        where: { classroomId, student: { isActive: true } },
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
      });
      const now = Date.now();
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

    const studentsRows = await prisma.user.findMany({
      where:
        user.role === "ADMIN"
          ? { role: "STUDENT", isActive: true }
          : {
              role: "STUDENT",
              isActive: true,
              OR: [
                { assignedTeacherId: user.id },
                { memberships: { some: { classroom: { teacherId: user.id, isArchived: false } } } },
              ],
            },
      select: {
        id: true,
        name: true,
        avatarColor: true,
        avatarFileId: true,
        lastSeenAt: true,
      },
      orderBy: [{ lastSeenAt: "desc" }, { name: "asc" }],
    });

    const now = Date.now();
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
