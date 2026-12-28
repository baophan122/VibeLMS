import { Suspense } from "react";
import { LoginForm } from "@/components/auth/LoginForm";
import { getSiteSettings } from "@/lib/settings/site-settings";

export const dynamic = "force-dynamic";

export default async function LoginPage() {
  const settings = await getSiteSettings();
  return (
    <Suspense fallback={<div className="min-h-screen bg-vibe-canvas" />}>
      <LoginForm brandName={settings.brandName} logoFileId={settings.logoFileId} />
    </Suspense>
  );
}
