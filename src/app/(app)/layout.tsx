import { prisma } from "@/lib/db";
import { requireUserPage } from "@/lib/auth/guards";
import { userHasIeltsAccess } from "@/lib/auth/ielts-access";
import { teacherOwnedAssignmentWhere } from "@/lib/auth/student-category";
import { getSiteSettings } from "@/lib/settings/site-settings";
import { isSmtpConfigured } from "@/lib/email/mailer";
import { AppShell } from "@/components/layout/AppShell";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUserPage();

  const [notifications, initialUnread, pendingSubCount, pendingAttemptCount, siteSettings, hasIeltsAccess] = await Promise.all([
    prisma.notification.findMany({
      where: { userId: user.id },
      orderBy: { createdAt: "desc" },
      take: 15,
      select: { id: true, title: true, body: true, href: true, readAt: true },
    }),
    prisma.notification.count({
      where: { userId: user.id, readAt: null },
    }),
    user.role === "STUDENT"
      ? Promise.resolve(0)
      : prisma.exerciseSubmission.count({
          where: {
            status: { in: ["SUBMITTED", "IN_REVIEW"] },
            ...(user.role === "TEACHER"
              ? { assignment: teacherOwnedAssignmentWhere(user.id) }
              : {}),
          },
        }),
    user.role === "STUDENT"
      ? Promise.resolve(0)
      : prisma.ieltsAttempt.count({
          where: {
            status: { in: ["SUBMITTED", "IN_REVIEW"] },
            ...(user.role === "TEACHER"
              ? {
                  OR: [
                    { test: { authorId: user.id } },
                    { assignment: { classroom: { teacherId: user.id } } },
                  ],
                }
              : {}),
          },
        }),
    getSiteSettings(),
    userHasIeltsAccess(user),
  ]);

  const showEmailVerifyBanner =
    user.role === "STUDENT" &&
    !user.emailVerifiedAt &&
    isSmtpConfigured() &&
    siteSettings.emailVerificationMode === "soft";

  return (
    <AppShell
      user={user}
      siteSettings={siteSettings}
      hasIeltsAccess={hasIeltsAccess}
      showEmailVerifyBanner={showEmailVerifyBanner}
      initialUnread={initialUnread}
      initialNotifications={notifications.map((n) => ({
        ...n,
        readAt: n.readAt ? n.readAt.toISOString() : null,
      }))}
      pendingGradingCount={pendingSubCount + pendingAttemptCount}
    >
      {children}
    </AppShell>
  );
}
