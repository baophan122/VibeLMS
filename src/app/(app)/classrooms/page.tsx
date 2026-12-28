import { prisma } from "@/lib/db";
import { requireUserPage } from "@/lib/auth/guards";
import { ClassroomsClient } from "@/components/classrooms/ClassroomsClient";

export default async function ClassroomsPage() {
  const user = await requireUserPage();
  const where =
    user.role === "ADMIN"
      ? {}
      : user.role === "TEACHER"
        ? { teacherId: user.id }
        : { members: { some: { studentId: user.id } } };

  const classrooms = await prisma.classroom.findMany({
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
  });

  return <ClassroomsClient role={user.role} initialClassrooms={classrooms} />;
}
