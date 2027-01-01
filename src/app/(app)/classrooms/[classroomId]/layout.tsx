import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { prisma } from "@/lib/db";
import { requireUserPage } from "@/lib/auth/guards";
import { ClassroomSubNav } from "@/components/classrooms/ClassroomSubNav";

export default async function ClassroomLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ classroomId: string }>;
}) {
  const [user, { classroomId }] = await Promise.all([requireUserPage(), params]);

  const classroom = await prisma.classroom.findUnique({
    where: { id: classroomId },
    select: {
      id: true,
      title: true,
      description: true,
      levelLabel: true,
      accentColor: true,
      joinCode: true,
      joinEnabled: true,
      isIeltsClass: true,
      isArchived: true,
      teacherId: true,
      teacher: { select: { name: true } },
      members: { where: { studentId: user.id }, select: { id: true } },
      _count: { select: { members: true } },
    },
  });

  if (!classroom) notFound();
  const isTeacher = user.role === "ADMIN" || classroom.teacherId === user.id;
  if (!isTeacher && classroom.members.length === 0) notFound();

  return (
    <div>
      <ClassroomSubNav
        isTeacher={isTeacher}
        classroom={{
          id: classroom.id,
          title: classroom.title,
          description: classroom.description,
          levelLabel: classroom.levelLabel,
          accentColor: classroom.accentColor,
          joinCode: classroom.joinCode,
          joinEnabled: classroom.joinEnabled,
          isIeltsClass: classroom.isIeltsClass,
          isArchived: classroom.isArchived,
          teacherName: classroom.teacher.name,
          memberCount: classroom._count.members,
        }}
      />
      {children}
    </div>
  );
}
