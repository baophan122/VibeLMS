import type { z } from "zod";
import { prisma } from "@/lib/db";
import {
  DEFAULT_SITE_SETTINGS,
  sanitizeHex,
  SiteSettingsUpdateSchema,
  type SiteSettings,
} from "./schema";

export * from "./schema";

function normalizeRow(row: Partial<SiteSettings> | null | undefined): SiteSettings {
  if (!row) return { ...DEFAULT_SITE_SETTINGS };
  return {
    id: "default",
    brandName: row.brandName || DEFAULT_SITE_SETTINGS.brandName,
    brandTagline: row.brandTagline || DEFAULT_SITE_SETTINGS.brandTagline,
    logoFileId: row.logoFileId ?? null,
    faviconFileId: row.faviconFileId ?? null,
    announcementBanner: row.announcementBanner ?? DEFAULT_SITE_SETTINGS.announcementBanner,
    announcementTone:
      row.announcementTone === "warning" || row.announcementTone === "success"
        ? row.announcementTone
        : "info",
    primaryColor: sanitizeHex(row.primaryColor ?? "", DEFAULT_SITE_SETTINGS.primaryColor),
    secondaryColor: sanitizeHex(row.secondaryColor ?? "", DEFAULT_SITE_SETTINGS.secondaryColor),
    accentColor: sanitizeHex(row.accentColor ?? "", DEFAULT_SITE_SETTINGS.accentColor),
    borderRadius:
      row.borderRadius === "sharp" || row.borderRadius === "pill" ? row.borderRadius : "rounded",
    fontScale:
      row.fontScale === "compact" || row.fontScale === "comfortable" ? row.fontScale : "default",
    defaultColorMode:
      row.defaultColorMode === "dark" || row.defaultColorMode === "system"
        ? row.defaultColorMode
        : "light",
    navDashboardLabel: row.navDashboardLabel || DEFAULT_SITE_SETTINGS.navDashboardLabel,
    navClassroomsLabel: row.navClassroomsLabel || DEFAULT_SITE_SETTINGS.navClassroomsLabel,
    navExercisesLabel: row.navExercisesLabel || DEFAULT_SITE_SETTINGS.navExercisesLabel,
    navGradingLabel: row.navGradingLabel || DEFAULT_SITE_SETTINGS.navGradingLabel,
    navIeltsLabel: row.navIeltsLabel || DEFAULT_SITE_SETTINGS.navIeltsLabel,
    navVocabLabel: row.navVocabLabel || DEFAULT_SITE_SETTINGS.navVocabLabel,
    navMaterialsLabel: row.navMaterialsLabel || DEFAULT_SITE_SETTINGS.navMaterialsLabel,
    navProgressLabel: row.navProgressLabel || DEFAULT_SITE_SETTINGS.navProgressLabel,
    navAdminLabel: row.navAdminLabel || DEFAULT_SITE_SETTINGS.navAdminLabel,
    allowSelfRegistration: row.allowSelfRegistration ?? DEFAULT_SITE_SETTINGS.allowSelfRegistration,
    defaultJoinEnabled: row.defaultJoinEnabled ?? DEFAULT_SITE_SETTINGS.defaultJoinEnabled,
    defaultNewCardsPerDay: row.defaultNewCardsPerDay ?? DEFAULT_SITE_SETTINGS.defaultNewCardsPerDay,
    defaultVoiceAccent: row.defaultVoiceAccent === "us" ? "us" : "gb",
    enableVocabSection: row.enableVocabSection ?? DEFAULT_SITE_SETTINGS.enableVocabSection,
    enableIeltsPracticeMode:
      row.enableIeltsPracticeMode ?? DEFAULT_SITE_SETTINGS.enableIeltsPracticeMode,
    enableExamNotes: row.enableExamNotes ?? DEFAULT_SITE_SETTINGS.enableExamNotes,
    maxUploadSizeMb: row.maxUploadSizeMb ?? DEFAULT_SITE_SETTINGS.maxUploadSizeMb,
    maintenanceMessage: row.maintenanceMessage ?? DEFAULT_SITE_SETTINGS.maintenanceMessage,
  };
}

export async function getSiteSettings(): Promise<SiteSettings> {
  try {
    const row = await prisma.siteSetting.findUnique({ where: { id: "default" } });
    return normalizeRow(row as Partial<SiteSettings> | null);
  } catch {
    return { ...DEFAULT_SITE_SETTINGS };
  }
}

export async function updateSiteSettings(
  patch: z.infer<typeof SiteSettingsUpdateSchema>,
): Promise<SiteSettings> {
  const row = await prisma.siteSetting.upsert({
    where: { id: "default" },
    create: { ...DEFAULT_SITE_SETTINGS, ...patch, id: "default" },
    update: patch,
  });
  return normalizeRow(row as Partial<SiteSettings>);
}

export async function resetSiteSettings(): Promise<SiteSettings> {
  const { id: _ignored, ...defaults } = DEFAULT_SITE_SETTINGS;
  void _ignored;
  const row = await prisma.siteSetting.upsert({
    where: { id: "default" },
    create: { id: "default", ...defaults },
    update: defaults,
  });
  return normalizeRow(row as Partial<SiteSettings>);
}
