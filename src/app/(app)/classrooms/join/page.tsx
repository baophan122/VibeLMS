import type { Metadata } from "next";
import { prisma } from "@/lib/db";
import { requireUserPage } from "@/lib/auth/guards";
import { getServerMessages } from "@/lib/i18n/server";
import { QrJoinLandingClient } from "@/components/classrooms/QrJoinLandingClient";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getServerMessages();
  return { title: t.classrooms.joinClassroomBtn };
}

export default async function QrJoinClassroomPage({
  searchParams,
}: {
  searchParams: Promise<{ code?: string }>;
}) {
  const user = await requireUserPage();
  const { code } = await searchParams;
  const normalizedCode = (code ?? "").trim().toUpperCase();

  const classroom = normalizedCode
    ? await prisma.classroom.findUnique({
        where: { joinCode: normalizedCode },
        select: {
          id: true,
          title: true,
          description: true,
          levelLabel: true,
          accentColor: true,
          teacherId: true,
          joinEnabled: true,
          isArchived: true,
          teacher: { select: { name: true } },
          _count: { select: { members: true } },
          members: { where: { studentId: user.id }, select: { id: true } },
        },
      })
    : null;

  const activeClassroom = classroom && !classroom.isArchived ? classroom : null;
  const matchedTeacher =
    normalizedCode && !activeClassroom
      ? await prisma.user.findFirst({
          where: {
            teacherCode: normalizedCode,
            isActive: true,
            role: "TEACHER",
          },
          select: {
            id: true,
            name: true,
          },
        })
      : null;

  let alreadyConnectedToTeacher = false;
  if (matchedTeacher) {
    if (user.role === "ADMIN" || matchedTeacher.id === user.id) {
      alreadyConnectedToTeacher = true;
    } else if (user.role === "STUDENT") {
      const me = await prisma.user.findUnique({
        where: { id: user.id },
        select: { assignedTeacherId: true },
      });
      alreadyConnectedToTeacher = me?.assignedTeacherId === matchedTeacher.id;
    }
  }

  const alreadyMember = Boolean(
    activeClassroom
      ? user.role === "ADMIN" ||
          activeClassroom.teacherId === user.id ||
          activeClassroom.members.length > 0
      : alreadyConnectedToTeacher,
  );

  return (
    <QrJoinLandingClient
      joinCode={normalizedCode}
      classroom={
        activeClassroom
          ? {
              id: activeClassroom.id,
              title: activeClassroom.title,
              description: activeClassroom.description,
              levelLabel: activeClassroom.levelLabel,
              accentColor: activeClassroom.accentColor,
              teacherName: activeClassroom.teacher.name,
              memberCount: activeClassroom._count.members,
              joinEnabled: activeClassroom.joinEnabled,
            }
          : null
      }
      teacher={matchedTeacher}
      alreadyMember={alreadyMember}
      viewerRole={user.role}
    />
  );
}
