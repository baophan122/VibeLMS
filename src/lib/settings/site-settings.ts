import { cache } from "react";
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
    navScheduleLabel: row.navScheduleLabel || DEFAULT_SITE_SETTINGS.navScheduleLabel,
    navClassroomsLabel: row.navClassroomsLabel || DEFAULT_SITE_SETTINGS.navClassroomsLabel,
    navExercisesLabel: row.navExercisesLabel || DEFAULT_SITE_SETTINGS.navExercisesLabel,
    navGradingLabel: row.navGradingLabel || DEFAULT_SITE_SETTINGS.navGradingLabel,
    navIeltsLabel: row.navIeltsLabel || DEFAULT_SITE_SETTINGS.navIeltsLabel,
    navVocabLabel: row.navVocabLabel || DEFAULT_SITE_SETTINGS.navVocabLabel,
    navMaterialsLabel: row.navMaterialsLabel || DEFAULT_SITE_SETTINGS.navMaterialsLabel,
    navAdminLabel: row.navAdminLabel || DEFAULT_SITE_SETTINGS.navAdminLabel,
    allowSelfRegistration: row.allowSelfRegistration ?? DEFAULT_SITE_SETTINGS.allowSelfRegistration,
    defaultJoinEnabled: row.defaultJoinEnabled ?? DEFAULT_SITE_SETTINGS.defaultJoinEnabled,
    defaultNewCardsPerDay: row.defaultNewCardsPerDay ?? DEFAULT_SITE_SETTINGS.defaultNewCardsPerDay,
    defaultVoiceAccent: row.defaultVoiceAccent === "us" ? "us" : "gb",
    enableVocabSection: row.enableVocabSection ?? DEFAULT_SITE_SETTINGS.enableVocabSection,
    enableIeltsPracticeMode:
      row.enableIeltsPracticeMode ?? DEFAULT_SITE_SETTINGS.enableIeltsPracticeMode,
    enableExamNotes: row.enableExamNotes ?? DEFAULT_SITE_SETTINGS.enableExamNotes,
    enableAudioTranscription:
      row.enableAudioTranscription ?? DEFAULT_SITE_SETTINGS.enableAudioTranscription,
    maxUploadSizeMb: row.maxUploadSizeMb ?? DEFAULT_SITE_SETTINGS.maxUploadSizeMb,
    driveEnabled: row.driveEnabled ?? DEFAULT_SITE_SETTINGS.driveEnabled,
    driveThresholdMb: row.driveThresholdMb ?? DEFAULT_SITE_SETTINGS.driveThresholdMb,
    driveMaxUploadSizeMb: row.driveMaxUploadSizeMb ?? DEFAULT_SITE_SETTINGS.driveMaxUploadSizeMb,
    emailVerificationMode:
      row.emailVerificationMode === "off" || row.emailVerificationMode === "strict"
        ? row.emailVerificationMode
        : "soft",
    emailTemplatesJson: row.emailTemplatesJson ?? DEFAULT_SITE_SETTINGS.emailTemplatesJson,
    maintenanceMessage: row.maintenanceMessage ?? DEFAULT_SITE_SETTINGS.maintenanceMessage,
  };
}

const SITE_SETTINGS_TTL_MS = 10_000;

interface CachedSiteSettings {
  value: SiteSettings;
  expiresAt: number;
}

const globalForSiteSettings = globalThis as unknown as {
  __vibeSiteSettingsCache?: CachedSiteSettings | null;
};

export function invalidateSiteSettingsCache(): void {
  globalForSiteSettings.__vibeSiteSettingsCache = null;
}

async function loadSiteSettingsUncached(): Promise<SiteSettings> {
  const now = Date.now();
  const cached = globalForSiteSettings.__vibeSiteSettingsCache;
  if (cached && cached.expiresAt > now) {
    return { ...cached.value };
  }
  try {
    const row = await prisma.siteSetting.findUnique({ where: { id: "default" } });
    const normalized = normalizeRow(row as Partial<SiteSettings> | null);
    globalForSiteSettings.__vibeSiteSettingsCache = {
      value: normalized,
      expiresAt: now + SITE_SETTINGS_TTL_MS,
    };
    return { ...normalized };
  } catch {
    return { ...DEFAULT_SITE_SETTINGS };
  }
}

export const getSiteSettings = cache(loadSiteSettingsUncached);

export async function updateSiteSettings(
  patch: z.infer<typeof SiteSettingsUpdateSchema>,
): Promise<SiteSettings> {
  const row = await prisma.siteSetting.upsert({
    where: { id: "default" },
    create: { ...DEFAULT_SITE_SETTINGS, ...patch, id: "default" },
    update: patch,
  });
  const normalized = normalizeRow(row as Partial<SiteSettings>);
  globalForSiteSettings.__vibeSiteSettingsCache = {
    value: normalized,
    expiresAt: Date.now() + SITE_SETTINGS_TTL_MS,
  };
  return { ...normalized };
}

export async function resetSiteSettings(): Promise<SiteSettings> {
  const existing = await prisma.siteSetting.findUnique({
    where: { id: "default" },
    select: { driveThresholdMb: true },
  });
  const {
    id: _ignored,
    driveEnabled: _keepDriveEnabled,
    driveThresholdMb: _keepDriveThreshold,
    driveMaxUploadSizeMb: _keepDriveMax,
    ...defaults
  } = DEFAULT_SITE_SETTINGS;
  void _ignored;
  void _keepDriveEnabled;
  void _keepDriveThreshold;
  void _keepDriveMax;

  const clampedThreshold =
    existing?.driveThresholdMb != null
      ? Math.min(existing.driveThresholdMb, DEFAULT_SITE_SETTINGS.maxUploadSizeMb)
      : undefined;

  const updateData =
    clampedThreshold !== undefined
      ? { ...defaults, driveThresholdMb: clampedThreshold }
      : defaults;

  const row = await prisma.siteSetting.upsert({
    where: { id: "default" },
    create: { id: "default", ...defaults },
    update: updateData,
  });
  const normalized = normalizeRow(row as Partial<SiteSettings>);
  globalForSiteSettings.__vibeSiteSettingsCache = {
    value: normalized,
    expiresAt: Date.now() + SITE_SETTINGS_TTL_MS,
  };
  return { ...normalized };
}
