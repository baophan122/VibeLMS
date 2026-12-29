import { Suspense } from "react";
import { redirect } from "next/navigation";
import { LoginForm } from "@/components/auth/LoginForm";
import { getCurrentUser } from "@/lib/auth/session";
import { needsInitialSetup } from "@/lib/auth/setup";
import { getSiteSettings } from "@/lib/settings/site-settings";

export const dynamic = "force-dynamic";

export default async function LoginPage() {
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
    <Suspense fallback={<div className="min-h-screen bg-vibe-canvas" />}>
      <LoginForm
        brandName={settings.brandName}
        logoFileId={settings.logoFileId}
        allowSelfRegistration={settings.allowSelfRegistration}
      />
    </Suspense>
  );
}
