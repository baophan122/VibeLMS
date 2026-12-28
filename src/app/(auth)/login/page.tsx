import { Suspense } from "react";
import { redirect } from "next/navigation";
import { LoginForm } from "@/components/auth/LoginForm";
import { needsInitialSetup } from "@/lib/auth/setup";
import { getSiteSettings } from "@/lib/settings/site-settings";

export const dynamic = "force-dynamic";

export default async function LoginPage() {
  const [setupNeeded, settings] = await Promise.all([needsInitialSetup(), getSiteSettings()]);
  if (setupNeeded) {
    redirect("/setup");
  }
  return (
    <Suspense fallback={<div className="min-h-screen bg-vibe-canvas" />}>
      <LoginForm
        brandName={settings.brandName}
        logoFileId={settings.logoFileId}
        allowSelfRegistration={settings.allowSelfRegistration}
      />
    </Suspense>
  );
}
