import { redirect } from "next/navigation";
import { RegisterForm } from "@/components/auth/RegisterForm";
import { getCurrentUser } from "@/lib/auth/session";
import { needsInitialSetup } from "@/lib/auth/setup";
import { getSiteSettings } from "@/lib/settings/site-settings";

export const dynamic = "force-dynamic";

export default async function RegisterPage() {
  const [setupNeeded, user, settings] = await Promise.all([
    needsInitialSetup(),
    getCurrentUser(),
    getSiteSettings(),
  ]);
  if (setupNeeded) {
    redirect("/setup");
  }
  if (user) {
    redirect("/dashboard");
  }
  return (
    <RegisterForm
      allowSelfRegistration={settings.allowSelfRegistration}
      brandName={settings.brandName}
      logoFileId={settings.logoFileId}
    />
  );
}
