import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/db";
import { requireRolePage } from "@/lib/auth/guards";
import { getCurrentUser } from "@/lib/auth/session";
import { getSiteSettings } from "@/lib/settings/site-settings";
import { getServerMessages } from "@/lib/i18n/server";
import { resolveNavLabel } from "@/lib/i18n/messages";
import { PageHeader } from "@/components/ui";
import { ClassroomSettingsClient } from "@/components/classrooms/SettingsClient";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ classroomId: string }>;
}): Promise<Metadata> {
  const [user, settings, { t, locale }, { classroomId }] = await Promise.all([
    getCurrentUser(),
    getSiteSettings(),
    getServerMessages(),
    params,
  ]);
  const fallback = resolveNavLabel(settings.navClassroomsLabel, "classrooms", locale);
  if (!user || (user.role !== "TEACHER" && user.role !== "ADMIN")) {
    return { title: fallback };
  }
  const classroom = await prisma.classroom.findUnique({
    where: { id: classroomId },
    select: { title: true, teacherId: true },
  });
  if (!classroom || (user.role !== "ADMIN" && classroom.teacherId !== user.id)) {
    return { title: fallback };
  }
  return { title: `${t.classrooms.settings} — ${classroom.title}` };
}

export default async function ClassroomSettingsPage({
  params,
}: {
  params: Promise<{ classroomId: string }>;
}) {
  const [user, { t }, { classroomId }] = await Promise.all([
    requireRolePage(["TEACHER", "ADMIN"]),
    getServerMessages(),
    params,
  ]);

  const classroom = await prisma.classroom.findUnique({
    where: { id: classroomId },
    select: {
      id: true,
      teacherId: true,
      title: true,
      description: true,
      levelLabel: true,
      joinCode: true,
      joinEnabled: true,
      isIeltsClass: true,
      isArchived: true,
    },
  });
  if (!classroom) notFound();
  if (user.role !== "ADMIN" && classroom.teacherId !== user.id) notFound();

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={t.classrooms.settings}
        title={t.classrooms.settings}
        subtitle={classroom.title}
      />
      <ClassroomSettingsClient classroom={classroom} />
    </div>
  );
}
