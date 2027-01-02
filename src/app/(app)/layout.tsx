import { prisma } from "@/lib/db";
import { requireUserPage } from "@/lib/auth/guards";
import { userHasIeltsAccess } from "@/lib/auth/ielts-access";
import { getPendingGradingCounts } from "@/lib/grading/pending-counts";
import { getSiteSettings, pickShellSiteSettings } from "@/lib/settings/site-settings";
import { isSmtpConfigured } from "@/lib/email/mailer";
import { AppShell } from "@/components/layout/AppShell";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUserPage();

  const [notifications, initialUnread, pendingCounts, siteSettings, hasIeltsAccess] = await Promise.all([
    prisma.notification.findMany({
      where: { userId: user.id },
      orderBy: { createdAt: "desc" },
      take: 15,
      select: { id: true, title: true, body: true, href: true, readAt: true },
    }),
    prisma.notification.count({
      where: { userId: user.id, readAt: null },
    }),
    getPendingGradingCounts(user.id, user.role),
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
      siteSettings={pickShellSiteSettings(siteSettings)}
      hasIeltsAccess={hasIeltsAccess}
      showEmailVerifyBanner={showEmailVerifyBanner}
      initialUnread={initialUnread}
      initialNotifications={notifications.map((n) => ({
        ...n,
        readAt: n.readAt ? n.readAt.toISOString() : null,
      }))}
      pendingGradingCount={pendingCounts.total}
    >
      {children}
    </AppShell>
  );
}
