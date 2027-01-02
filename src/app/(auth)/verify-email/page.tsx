import type { Metadata } from "next";
import { Suspense } from "react";
import { VerifyEmailClient } from "@/components/auth/VerifyEmailClient";
import { getCurrentUser } from "@/lib/auth/session";
import { getServerMessages } from "@/lib/i18n/server";
import { getSiteSettings } from "@/lib/settings/site-settings";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getServerMessages();
  return { title: t.auth.verifyEmailTitle };
}

export default async function VerifyEmailPage() {
  const [user, settings] = await Promise.all([getCurrentUser(), getSiteSettings()]);
  return (
    <Suspense fallback={<div className="min-h-screen bg-vibe-canvas" />}>
      <VerifyEmailClient
        brandName={settings.brandName}
        logoFileId={settings.logoFileId}
        signedInEmail={user?.email ?? null}
        alreadyVerified={Boolean(user?.emailVerifiedAt)}
      />
    </Suspense>
  );
}
