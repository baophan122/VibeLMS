import type { Metadata } from "next";
import { prisma } from "@/lib/db";
import { requireUserPage } from "@/lib/auth/guards";
import { getServerMessages } from "@/lib/i18n/server";
import { resolveNavLabel } from "@/lib/i18n/messages";
import { getSiteSettings } from "@/lib/settings/site-settings";
import { ClassroomsClient } from "@/components/classrooms/ClassroomsClient";

export async function generateMetadata(): Promise<Metadata> {
  const [settings, { locale }] = await Promise.all([getSiteSettings(), getServerMessages()]);
  return { title: resolveNavLabel(settings.navClassroomsLabel, "classrooms", locale) };
}

export default async function ClassroomsPage() {
  const user = await requireUserPage();
  const where =
    user.role === "ADMIN"
      ? {}
      : user.role === "TEACHER"
        ? { teacherId: user.id }
        : { isArchived: false, members: { some: { studentId: user.id } } };

  const [classrooms, me, generalStudents, pendingRequests] = await Promise.all([
    prisma.classroom.findMany({
      where,
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        title: true,
        description: true,
        levelLabel: true,
        accentColor: true,
        joinCode: true,
        isIeltsClass: true,
        isArchived: true,
        teacher: { select: { name: true } },
        _count: { select: { members: true, assignments: true, ieltsAssignments: true } },
      },
    }),
    prisma.user.findUnique({
      where: { id: user.id },
      select: {
        teacherCode: true,
        ieltsAccessEnabled: true,
        assignedTeacher: { select: { id: true, name: true } },
      },
    }),
    user.role === "TEACHER" || user.role === "ADMIN"
      ? prisma.user.findMany({
          where: {
            role: "STUDENT",
            isActive: true,
            ...(user.role === "TEACHER" ? { assignedTeacherId: user.id } : {}),
            memberships: { none: { classroom: { isArchived: false } } },
          },
          orderBy: { createdAt: "desc" },
          select: {
            id: true,
            name: true,
            email: true,
            avatarColor: true,
            avatarFileId: true,
            ieltsAccessEnabled: true,
            lastSeenAt: true,
            createdAt: true,
          },
        })
      : Promise.resolve([]),
    prisma.classroomRequest.findMany({
      where:
        user.role === "ADMIN"
          ? { status: "PENDING" }
          : user.role === "TEACHER"
            ? {
                status: "PENDING",
                kind: "IELTS_JOIN",
                toClassroom: { teacherId: user.id, isArchived: false },
              }
            : { studentId: user.id, status: "PENDING" },
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        kind: true,
        createdAt: true,
        student: { select: { id: true, name: true, email: true } },
        fromClassroom: { select: { id: true, title: true } },
        toClassroom: { select: { id: true, title: true, isIeltsClass: true } },
      },
    }),
  ]);

  return (
    <ClassroomsClient
      role={user.role}
      teacherName={user.name}
      initialNowMs={Date.now()}
      initialClassrooms={classrooms}
      initialTeacherCode={user.role === "TEACHER" ? (me?.teacherCode ?? null) : null}
      assignedTeacherName={me?.assignedTeacher?.name ?? null}
      studentIeltsAccess={Boolean(me?.ieltsAccessEnabled)}
      generalStudents={generalStudents.map((s) => ({
        ...s,
        lastSeenAt: s.lastSeenAt ? s.lastSeenAt.toISOString() : null,
        createdAt: s.createdAt.toISOString(),
      }))}
      initialRequests={pendingRequests.map((r) => ({
        id: r.id,
        kind: r.kind as "IELTS_JOIN" | "CLASS_SWITCH",
        createdAt: r.createdAt.toISOString(),
        student: r.student,
        fromClassroom: r.fromClassroom,
        targetClassroom: r.toClassroom,
      }))}
    />
  );
}
