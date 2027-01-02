import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { ForgotPasswordForm } from "@/components/auth/ForgotPasswordForm";
import { getCurrentUser, requiresStrictEmailVerification } from "@/lib/auth/session";
import { needsInitialSetup } from "@/lib/auth/setup";
import { isSmtpConfigured } from "@/lib/email/mailer";
import { getServerMessages } from "@/lib/i18n/server";
import { getSiteSettings } from "@/lib/settings/site-settings";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getServerMessages();
  return { title: t.auth.forgotTitle };
}

export default async function ForgotPasswordPage() {
  const [setupNeeded, user, settings] = await Promise.all([
    needsInitialSetup(),
    getCurrentUser(),
    getSiteSettings(),
  ]);
  if (setupNeeded) redirect("/setup");
  if (user && !(await requiresStrictEmailVerification(user))) {
    redirect("/dashboard");
  }

  return (
    <ForgotPasswordForm
      brandName={settings.brandName}
      logoFileId={settings.logoFileId}
      smtpConfigured={isSmtpConfigured()}
    />
  );
}
