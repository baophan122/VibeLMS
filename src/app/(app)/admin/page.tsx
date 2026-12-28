import { prisma } from "@/lib/db";
import { requireRolePage } from "@/lib/auth/guards";
import { getSiteSettings } from "@/lib/settings/site-settings";
import { resolveNavLabel } from "@/lib/i18n/messages";
import { getServerMessages } from "@/lib/i18n/server";
import { PageHeader } from "@/components/ui";
import { AdminConsoleClient } from "@/components/admin/AdminConsoleClient";
import {
  ACADEMIC_READING_BAND_TABLE,
  GENERAL_READING_BAND_TABLE,
  LISTENING_BAND_TABLE,
} from "@/lib/ielts/band-conversion";
import { formatBytes } from "@/lib/utils";

export default async function AdminPage() {
  await requireRolePage(["ADMIN"]);

  const [settings, { t, locale }, users, classrooms, testsCount, vocabDecksCount, fileStats, auditLogs] = await Promise.all([
    getSiteSettings(),
    getServerMessages(),
    prisma.user.findMany({
      orderBy: { createdAt: "desc" },
      select: { id: true, name: true, email: true, role: true, isActive: true, createdAt: true },
    }),
    prisma.classroom.findMany({
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        title: true,
        levelLabel: true,
        joinCode: true,
        joinEnabled: true,
        isArchived: true,
        teacher: { select: { name: true } },
        _count: { select: { members: true } },
      },
    }),
    prisma.ieltsTest.count(),
    prisma.vocabDeck.count(),
    prisma.fileAsset.aggregate({ _sum: { sizeBytes: true }, _count: { id: true } }),
    prisma.auditLog.findMany({
      orderBy: { createdAt: "desc" },
      take: 100,
    }),
  ]);

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={t.admin.eyebrow}
        title={resolveNavLabel(settings.navAdminLabel, "admin", locale)}
        subtitle={t.admin.subtitle}
      />

      <AdminConsoleClient
        initialSettings={settings}
        initialUsers={users.map((u) => ({ ...u, createdAt: u.createdAt.toISOString() }))}
        initialClassrooms={classrooms.map((c) => ({
          id: c.id,
          title: c.title,
          levelLabel: c.levelLabel,
          teacherName: c.teacher.name,
          joinCode: c.joinCode,
          joinEnabled: c.joinEnabled,
          isArchived: c.isArchived,
          studentCount: c._count.members,
        }))}
        stats={{
          usersCount: users.length,
          classroomsCount: classrooms.length,
          testsCount,
          vocabDecksCount,
          storageLabel: formatBytes(fileStats._sum.sizeBytes ?? 0),
          fileCount: fileStats._count.id,
        }}
        bandTables={[
          { title: "Listening (AC & GT)", rows: LISTENING_BAND_TABLE.slice(0, 11) },
          { title: "Academic Reading", rows: ACADEMIC_READING_BAND_TABLE.slice(0, 11) },
          { title: "General Reading", rows: GENERAL_READING_BAND_TABLE.slice(0, 11) },
        ]}
        auditLogs={auditLogs.map((a) => ({
          ...a,
          createdAt: a.createdAt.toISOString(),
        }))}
      />
    </div>
  );
}
