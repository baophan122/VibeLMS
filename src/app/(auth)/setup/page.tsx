import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { SetupForm } from "@/components/auth/SetupForm";
import { needsInitialSetup } from "@/lib/auth/setup";
import { getServerMessages } from "@/lib/i18n/server";
import { getSiteSettings } from "@/lib/settings/site-settings";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getServerMessages();
  return { title: t.auth.setupTitle };
}

export default async function SetupPage() {
  const [setupNeeded, settings] = await Promise.all([needsInitialSetup(), getSiteSettings()]);
  if (!setupNeeded) {
    redirect("/login");
  }
  return <SetupForm brandName={settings.brandName} logoFileId={settings.logoFileId} />;
}
