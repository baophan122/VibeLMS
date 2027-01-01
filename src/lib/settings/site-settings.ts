import { cache } from "react";
import type { z } from "zod";
import { prisma } from "@/lib/db";
import { fileStorage } from "@/lib/storage/local";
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
let cachedSiteSettings: { value: SiteSettings; expiresAt: number } | null = null;

export function invalidateSiteSettingsCache(): void {
  cachedSiteSettings = null;
}

async function loadSiteSettingsUncached(): Promise<SiteSettings> {
  const now = Date.now();
  if (cachedSiteSettings && cachedSiteSettings.expiresAt > now) {
    return { ...cachedSiteSettings.value };
  }
  try {
    const row = await prisma.siteSetting.findUnique({ where: { id: "default" } });
    const normalized = normalizeRow(row as Partial<SiteSettings> | null);
    cachedSiteSettings = { value: normalized, expiresAt: now + SITE_SETTINGS_TTL_MS };
    return { ...normalized };
  } catch {
    return { ...DEFAULT_SITE_SETTINGS };
  }
}

export const getSiteSettings = cache(loadSiteSettingsUncached);

async function cleanupOrphanedBrandFiles(candidateIds: Array<string | null | undefined>) {
  const uniqueIds = Array.from(new Set(candidateIds.filter((id): id is string => Boolean(id))));
  if (uniqueIds.length === 0) return;
  try {
    const current = await prisma.siteSetting.findUnique({
      where: { id: "default" },
      select: { logoFileId: true, faviconFileId: true },
    });
    const stillUsed = new Set(
      [current?.logoFileId, current?.faviconFileId].filter((id): id is string => Boolean(id)),
    );
    const toCheck = uniqueIds.filter((id) => !stillUsed.has(id));
    if (toCheck.length === 0) return;

    const orphaned = await prisma.fileAsset.findMany({
      where: {
        id: { in: toCheck },
        worksheetExercises: { none: {} },
        questionGroupMedia: { none: {} },
        questionGroupAudio: { none: {} },
        ieltsSectionAudio: { none: {} },
        submissionAttachments: { none: {} },
        submissionCorrections: { none: {} },
        submissionAnswerFiles: { none: {} },
        ieltsResponseFiles: { none: {} },
        ieltsAttemptCorrections: { none: {} },
        learningMaterial: { is: null },
        avatarOwner: { is: null },
        annotationReplyAudios: { none: {} },
      },
      select: { id: true, storageKey: true },
    });
    if (orphaned.length === 0) return;
    await prisma.fileAsset.deleteMany({
      where: { id: { in: orphaned.map((f) => f.id) } },
    });
    for (const f of orphaned) {
      await fileStorage.delete(f.storageKey).catch(() => undefined);
    }
  } catch {
    // Non-fatal cleanup failure
  }
}

export async function updateSiteSettings(
  patch: z.infer<typeof SiteSettingsUpdateSchema>,
): Promise<SiteSettings> {
  const previous =
    patch.logoFileId !== undefined || patch.faviconFileId !== undefined
      ? await prisma.siteSetting.findUnique({
          where: { id: "default" },
          select: { logoFileId: true, faviconFileId: true },
        })
      : null;

  const row = await prisma.siteSetting.upsert({
    where: { id: "default" },
    create: { ...DEFAULT_SITE_SETTINGS, ...patch, id: "default" },
    update: patch,
  });
  const normalized = normalizeRow(row as Partial<SiteSettings>);
  cachedSiteSettings = { value: normalized, expiresAt: Date.now() + SITE_SETTINGS_TTL_MS };

  if (previous) {
    await cleanupOrphanedBrandFiles([previous.logoFileId, previous.faviconFileId]);
  }
  return { ...normalized };
}

export async function resetSiteSettings(): Promise<SiteSettings> {
  const previous = await prisma.siteSetting.findUnique({
    where: { id: "default" },
    select: { logoFileId: true, faviconFileId: true },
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
  const row = await prisma.siteSetting.upsert({
    where: { id: "default" },
    create: { id: "default", ...defaults },
    update: defaults,
  });
  const normalized = normalizeRow(row as Partial<SiteSettings>);
  cachedSiteSettings = { value: normalized, expiresAt: Date.now() + SITE_SETTINGS_TTL_MS };

  if (previous) {
    await cleanupOrphanedBrandFiles([previous.logoFileId, previous.faviconFileId]);
  }
  return { ...normalized };
}
