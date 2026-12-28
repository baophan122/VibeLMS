import { redirect } from "next/navigation";
import { SetupForm } from "@/components/auth/SetupForm";
import { needsInitialSetup } from "@/lib/auth/setup";
import { getSiteSettings } from "@/lib/settings/site-settings";

export const dynamic = "force-dynamic";

export default async function SetupPage() {
  const [setupNeeded, settings] = await Promise.all([needsInitialSetup(), getSiteSettings()]);
  if (!setupNeeded) {
    redirect("/login");
  }
  return <SetupForm brandName={settings.brandName} logoFileId={settings.logoFileId} />;
}
