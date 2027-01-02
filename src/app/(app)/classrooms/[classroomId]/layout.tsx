import type { Metadata } from "next";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { requireUserPage } from "@/lib/auth/guards";
import { getCurrentUser } from "@/lib/auth/session";
import { getClassroomShell, isClassroomMember } from "@/lib/classrooms/access";
import { getServerMessages } from "@/lib/i18n/server";
import { resolveNavLabel } from "@/lib/i18n/messages";
import { getSiteSettings } from "@/lib/settings/site-settings";
import { ClassroomSubNav } from "@/components/classrooms/ClassroomSubNav";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ classroomId: string }>;
}): Promise<Metadata> {
  const [user, settings, { locale }, { classroomId }] = await Promise.all([
    getCurrentUser(),
    getSiteSettings(),
    getServerMessages(),
    params,
  ]);
  const brandName = settings.brandName || "VibeLMS";
  const template = `%s | ${brandName}`;
  const fallback = resolveNavLabel(settings.navClassroomsLabel, "classrooms", locale);
  if (!user) return { title: { default: fallback, template } };

  const [classroom, memberAccess] = await Promise.all([
    getClassroomShell(classroomId),
    user.role === "ADMIN" ? Promise.resolve(true) : isClassroomMember(classroomId, user.id),
  ]);
  if (!classroom) return { title: { default: fallback, template } };
  const isTeacher = user.role === "ADMIN" || classroom.teacherId === user.id;
  if (!isTeacher && !memberAccess) return { title: { default: fallback, template } };

  return { title: { default: classroom.title, template } };
}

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
