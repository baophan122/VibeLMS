import type { Metadata } from "next";
import { Suspense } from "react";
import { ResetPasswordForm } from "@/components/auth/ResetPasswordForm";
import { getServerMessages } from "@/lib/i18n/server";
import { getSiteSettings } from "@/lib/settings/site-settings";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getServerMessages();
  return { title: t.auth.resetTitle };
}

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
