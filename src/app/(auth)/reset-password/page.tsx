import { Suspense } from "react";
import { ResetPasswordForm } from "@/components/auth/ResetPasswordForm";
import { getSiteSettings } from "@/lib/settings/site-settings";

export const dynamic = "force-dynamic";

export default async function ResetPasswordPage() {
  const settings = await getSiteSettings();
  return (
    <Suspense fallback={<div className="min-h-screen bg-vibe-canvas" />}>
      <ResetPasswordForm
        brandName={settings.brandName}
        logoFileId={settings.logoFileId}
      />
    </Suspense>
  );
}
