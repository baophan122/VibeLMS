import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { requireUserPage } from "@/lib/auth/guards";
import { getClassroomShell, isClassroomMember } from "@/lib/classrooms/access";
import { ClassroomSubNav } from "@/components/classrooms/ClassroomSubNav";

export default async function ClassroomLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ classroomId: string }>;
}) {
  const [user, { classroomId }] = await Promise.all([requireUserPage(), params]);

  const [classroom, memberAccess] = await Promise.all([
    getClassroomShell(classroomId),
    user.role === "ADMIN" ? Promise.resolve(true) : isClassroomMember(classroomId, user.id),
  ]);

  if (!classroom) notFound();
  const isTeacher = user.role === "ADMIN" || classroom.teacherId === user.id;
  if (!isTeacher && !memberAccess) notFound();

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
