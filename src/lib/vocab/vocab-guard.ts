import { AuthError } from "@/lib/auth/guards";
import { getSiteSettings } from "@/lib/settings/site-settings";

export async function assertVocabSectionEnabled(user: {
  role: "ADMIN" | "TEACHER" | "STUDENT";
}): Promise<void> {
  if (user.role === "ADMIN") return;
  const settings = await getSiteSettings();
  if (!settings.enableVocabSection) {
    throw new AuthError(403, "Vocabulary Studio is currently disabled.");
  }
}
