import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { prisma } from "@/lib/db";
import { requireRolePage } from "@/lib/auth/guards";
import { getServerMessages } from "@/lib/i18n/server";
import { PageHeader } from "@/components/ui";
import { ClassroomSettingsClient } from "@/components/classrooms/SettingsClient";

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
    <div>
      <Link
        href={`/classrooms/${classroomId}`}
        className="mb-3 inline-flex items-center gap-1.5 text-xs font-semibold text-vibe-sub hover:text-vibe-ink"
      >
        <ArrowLeft className="h-3.5 w-3.5" /> {t.classrooms.backToClassPrefix} {classroom.title}
      </Link>
      <PageHeader
        eyebrow={t.classrooms.settings}
        title={t.classrooms.settings}
        subtitle={classroom.title}
      />
      <ClassroomSettingsClient classroom={classroom} />
    </div>
  );
}
