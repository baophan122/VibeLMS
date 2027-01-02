import type { Metadata } from "next";
import { headers } from "next/headers";
import { prisma } from "@/lib/db";
import { requireRolePage } from "@/lib/auth/guards";
import { getSiteSettings } from "@/lib/settings/site-settings";
import { getSmtpStatusSummary } from "@/lib/email/mailer";
import {
  getDriveStatusSummary,
  resolveDriveCallbackUrl,
} from "@/lib/storage/gdrive-config";
import { resolveNavLabel } from "@/lib/i18n/nav-labels";
import { getServerMessages } from "@/lib/i18n/server";
import { PageHeader } from "@/components/ui";
import { AdminConsoleClient } from "@/components/admin/AdminConsoleClient";
import {
  ACADEMIC_READING_BAND_TABLE,
  GENERAL_READING_BAND_TABLE,
  LISTENING_BAND_TABLE,
} from "@/lib/ielts/band-conversion";
import { formatBytes } from "@/lib/utils";

export async function generateMetadata(): Promise<Metadata> {
  const [settings, { locale }] = await Promise.all([getSiteSettings(), getServerMessages()]);
  return { title: resolveNavLabel(settings.navAdminLabel, "admin", locale) };
}

export default async function AdminPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string; gdrive?: string; gdrive_error?: string }>;
}) {
  const [admin, resolvedParams, reqHeaders] = await Promise.all([
    requireRolePage(["ADMIN"]),
    searchParams,
    headers(),
  ]);

  const driveCallbackUrl = resolveDriveCallbackUrl(reqHeaders);

  const [settings, driveStatus, { t, locale }, users, classrooms, pendingClassRequests, testsCount, vocabDecksCount, fileStatsByProvider, auditLogs] = await Promise.all([
    getSiteSettings(),
    getDriveStatusSummary(),
    getServerMessages(),
    prisma.user.findMany({
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        avatarColor: true,
        avatarFileId: true,
        teacherCode: true,
        assignedTeacherId: true,
        ieltsAccessEnabled: true,
        bio: true,
        targetBand: true,
        isActive: true,
        createdAt: true,
        memberships: {
          where: { classroom: { isArchived: false } },
          orderBy: { joinedAt: "desc" },
          take: 1,
          select: {
            classroomId: true,
            classroom: { select: { title: true, isIeltsClass: true } },
          },
        },
      },
    }),
    prisma.classroom.findMany({
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        title: true,
        levelLabel: true,
        teacherId: true,
        joinCode: true,
        joinEnabled: true,
        isIeltsClass: true,
        isArchived: true,
        teacher: { select: { name: true } },
        _count: {
          select: {
            members: true,
            materials: true,
            vocabDecks: true,
            audienceExercises: true,
            audienceIeltsTests: true,
          },
        },
      },
    }),
    prisma.classroomRequest.findMany({
      where: { status: "PENDING" },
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
    prisma.ieltsTest.count(),
    prisma.vocabDeck.count(),
    prisma.fileAsset.groupBy({
      by: ["storageProvider"],
      _sum: { sizeBytes: true },
      _count: { id: true },
    }),
    prisma.auditLog.findMany({
      orderBy: { createdAt: "desc" },
      take: 100,
    }),
  ]);

  const localFileStats = fileStatsByProvider.find((r) => r.storageProvider === "LOCAL");
  const driveFileStats = fileStatsByProvider.find((r) => r.storageProvider === "GDRIVE");

  const initialDriveNotice =
    resolvedParams.gdrive === "connected"
      ? { kind: "success" as const, text: t.admin.driveConnectedMsg }
      : resolvedParams.gdrive_error
        ? { kind: "error" as const, text: resolvedParams.gdrive_error }
        : null;

  return (
    <div className="space-y-6">
      <div className="no-print">
        <PageHeader
          eyebrow={t.admin.eyebrow}
          title={resolveNavLabel(settings.navAdminLabel, "admin", locale)}
          subtitle={t.admin.subtitle}
        />
      </div>

      <AdminConsoleClient
        currentAdminId={admin.id}
        adminEmail={admin.email}
        smtpStatus={getSmtpStatusSummary()}
        initialDriveStatus={driveStatus}
        driveCallbackUrl={driveCallbackUrl}
        initialTab={resolvedParams.tab}
        initialDriveNotice={initialDriveNotice}
        initialSettings={settings}
        initialUsers={users.map((u) => {
          const activeClass = u.memberships[0] ?? null;
          return {
            id: u.id,
            name: u.name,
            email: u.email,
            role: u.role,
            avatarColor: u.avatarColor,
            avatarFileId: u.avatarFileId,
            teacherCode: u.teacherCode,
            assignedTeacherId: u.assignedTeacherId,
            ieltsAccessEnabled: u.ieltsAccessEnabled,
            classroomId: activeClass?.classroomId ?? null,
            classroomTitle: activeClass?.classroom.title ?? null,
            classroomIsIelts: activeClass?.classroom.isIeltsClass ?? false,
            bio: u.bio,
            targetBand: u.targetBand,
            isActive: u.isActive,
            createdAt: u.createdAt.toISOString(),
          };
        })}
        initialClassrooms={classrooms.map((c) => ({
          id: c.id,
          title: c.title,
          levelLabel: c.levelLabel,
          teacherId: c.teacherId,
          teacherName: c.teacher.name,
          joinCode: c.joinCode,
          joinEnabled: c.joinEnabled,
          isIeltsClass: c.isIeltsClass,
          isArchived: c.isArchived,
          studentCount: c._count.members,
          resourceCounts: {
            materials: c._count.materials,
            vocabDecks: c._count.vocabDecks,
            audienceExercises: c._count.audienceExercises,
            audienceIeltsTests: c._count.audienceIeltsTests,
          },
        }))}
        initialClassRequests={pendingClassRequests.map((r) => ({
          id: r.id,
          kind: r.kind as "IELTS_JOIN" | "CLASS_SWITCH",
          createdAt: r.createdAt.toISOString(),
          student: r.student,
          fromClassroom: r.fromClassroom,
          targetClassroom: r.toClassroom,
        }))}
        stats={{
          usersCount: users.length,
          classroomsCount: classrooms.length,
          testsCount,
          vocabDecksCount,
          storageLabel: formatBytes(localFileStats?._sum.sizeBytes ?? 0),
          fileCount: localFileStats?._count.id ?? 0,
          driveStorageLabel: formatBytes(driveFileStats?._sum.sizeBytes ?? 0),
          driveFileCount: driveFileStats?._count.id ?? 0,
        }}
        bandTables={[
          { title: t.admin.bandListeningTitle, rows: LISTENING_BAND_TABLE.slice(0, 11) },
          { title: t.admin.bandAcademicReadingTitle, rows: ACADEMIC_READING_BAND_TABLE.slice(0, 11) },
          { title: t.admin.bandGeneralReadingTitle, rows: GENERAL_READING_BAND_TABLE.slice(0, 11) },
        ]}
        auditLogs={auditLogs.map((a) => ({
          ...a,
          createdAt: a.createdAt.toISOString(),
        }))}
      />
    </div>
  );
}
