import { redirect } from "next/navigation";
import { ForgotPasswordForm } from "@/components/auth/ForgotPasswordForm";
import { getCurrentUser } from "@/lib/auth/session";
import { needsInitialSetup } from "@/lib/auth/setup";
import { isSmtpConfigured } from "@/lib/email/mailer";
import { getSiteSettings } from "@/lib/settings/site-settings";

export const dynamic = "force-dynamic";

export default async function ForgotPasswordPage() {
  const [setupNeeded, user, settings] = await Promise.all([
    needsInitialSetup(),
    getCurrentUser(),
    getSiteSettings(),
  ]);
  if (setupNeeded) redirect("/setup");
  if (user) redirect("/dashboard");

  return (
    <ForgotPasswordForm
      brandName={settings.brandName}
      logoFileId={settings.logoFileId}
      smtpConfigured={isSmtpConfigured()}
    />
  );
}
