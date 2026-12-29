import type { MetadataRoute } from "next";
import { prisma } from "@/lib/db";
import { getSiteSettings } from "@/lib/settings/site-settings";

export const dynamic = "force-dynamic";

export default async function manifest(): Promise<MetadataRoute.Manifest> {
  const settings = await getSiteSettings();
  let faviconMime = "image/svg+xml";
  if (settings.faviconFileId) {
    const asset = await prisma.fileAsset
      .findUnique({ where: { id: settings.faviconFileId }, select: { mimeType: true } })
      .catch(() => null);
    faviconMime = asset?.mimeType || "image/png";
  }
  return {
    name: `${settings.brandName} — ${settings.brandTagline}`,
    short_name: settings.brandName.slice(0, 16),
    description:
      "Modern English learning platform with classrooms, assignments, learning materials, and vocabulary practice.",
    start_url: "/dashboard",
    display: "standalone",
    background_color: "#F8F9FB",
    theme_color: settings.primaryColor || "#1D4E89",
    icons: [
      {
        src: settings.faviconFileId ? `/api/files/${settings.faviconFileId}` : "/icon.svg",
        sizes: "any",
        type: faviconMime,
        purpose: "any",
      },
    ],
  };
}
