import { prisma } from "@/lib/db";
import { requireRolePage } from "@/lib/auth/guards";
import { getSiteSettings } from "@/lib/settings/site-settings";
import { getSmtpStatusSummary } from "@/lib/email/mailer";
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
  const admin = await requireRolePage(["ADMIN"]);

  const [settings, { t, locale }, users, classrooms, pendingClassRequests, testsCount, vocabDecksCount, fileStats, auditLogs] = await Promise.all([
    getSiteSettings(),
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
        _count: { select: { members: true } },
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
        currentAdminId={admin.id}
        adminEmail={admin.email}
        smtpStatus={getSmtpStatusSummary()}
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
