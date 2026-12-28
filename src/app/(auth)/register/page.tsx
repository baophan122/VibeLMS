import { RegisterForm } from "@/components/auth/RegisterForm";
import { getSiteSettings } from "@/lib/settings/site-settings";

export const dynamic = "force-dynamic";

export default async function RegisterPage() {
  const settings = await getSiteSettings();
  return (
    <RegisterForm
      allowSelfRegistration={settings.allowSelfRegistration}
      brandName={settings.brandName}
      logoFileId={settings.logoFileId}
    />
  );
}
