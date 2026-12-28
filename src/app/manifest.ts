import type { MetadataRoute } from "next";
import { getSiteSettings } from "@/lib/settings/site-settings";

export const dynamic = "force-dynamic";

export default async function manifest(): Promise<MetadataRoute.Manifest> {
  const settings = await getSiteSettings();
  return {
    name: `${settings.brandName} — ${settings.brandTagline}`,
    short_name: settings.brandName.slice(0, 16),
    description:
      "Modern English learning LMS with classrooms, inline IELTS grading, 4-skill IELTS Practice, and FSRS-7 Vocabulary Studio.",
    start_url: "/dashboard",
    display: "standalone",
    background_color: "#F8F9FB",
    theme_color: settings.primaryColor || "#1D4E89",
    icons: [
      {
        src: settings.faviconFileId ? `/api/files/${settings.faviconFileId}` : "/icon.svg",
        sizes: "any",
        type: settings.faviconFileId ? "image/png" : "image/svg+xml",
        purpose: "any",
      },
    ],
  };
}
