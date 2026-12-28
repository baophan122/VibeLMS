import { redirect } from "next/navigation";
import { RegisterForm } from "@/components/auth/RegisterForm";
import { needsInitialSetup } from "@/lib/auth/setup";
import { getSiteSettings } from "@/lib/settings/site-settings";

export const dynamic = "force-dynamic";

export default async function RegisterPage() {
  const [setupNeeded, settings] = await Promise.all([needsInitialSetup(), getSiteSettings()]);
  if (setupNeeded) {
    redirect("/setup");
  }
  return (
    <RegisterForm
      allowSelfRegistration={settings.allowSelfRegistration}
      brandName={settings.brandName}
      logoFileId={settings.logoFileId}
    />
  );
}
