import { prisma } from "@/lib/db";
import { requireUserPage } from "@/lib/auth/guards";
import { QrJoinLandingClient } from "@/components/classrooms/QrJoinLandingClient";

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
  const alreadyMember = Boolean(
    activeClassroom &&
      (activeClassroom.teacherId === user.id || activeClassroom.members.length > 0),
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
      alreadyMember={alreadyMember}
    />
  );
}
