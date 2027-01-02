import { prisma } from "@/lib/db";
import { decryptSecret, encryptSecret } from "@/lib/security/secret-box";
import { resolveAppOrigin } from "@/lib/security/origin";
import { invalidateSiteSettingsCache } from "@/lib/settings/site-settings";
import type { FileCategory } from "./types";

const MB = 1024 * 1024;
const FOLDER_ID_RE = /^[A-Za-z0-9_-]{10,120}$/;

export const GDRIVE_OAUTH_STATE_COOKIE = "vibelms_gdrive_oauth_state";

export function resolveDriveCallbackUrl(
  requestOrUrl?: Request | Headers | string,
): string {
  const origin = resolveAppOrigin(requestOrUrl, { strict: true });
  return `${origin}/api/admin/gdrive/callback`;
}

export const DRIVE_OFFLOAD_CATEGORIES: ReadonlySet<FileCategory> = new Set([
  "VIDEO",
  "DOCUMENT",
]);

/**
 * Accepts either a raw Google Drive folder ID or a pasted Drive folder URL
 * such as https://drive.google.com/drive/folders/1AbC...?usp=sharing
 */
export function extractDriveFolderId(raw: string | null | undefined): string {
  const value = (raw ?? "").trim();
  if (!value) return "";
  const urlMatch = /\/folders\/([A-Za-z0-9_-]{10,120})/i.exec(value);
  if (urlMatch?.[1]) return urlMatch[1];
  const idParamMatch = /[?&]id=([A-Za-z0-9_-]{10,120})/i.exec(value);
  if (idParamMatch?.[1]) return idParamMatch[1];
  return FOLDER_ID_RE.test(value) ? value : "";
}

export function isValidDriveFolderInput(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed) return true;
  return extractDriveFolderId(trimmed).length > 0;
}

export interface DriveSecretConfig {
  enabled: boolean;
  clientId: string;
  clientSecret: string;
  refreshToken: string;
  accountEmail: string;
  videosFolderId: string;
  documentsFolderId: string;
  thresholdMb: number;
  maxUploadSizeMb: number;
  envOverrides: {
    clientId: boolean;
    clientSecret: boolean;
    refreshToken: boolean;
    videosFolderId: boolean;
    documentsFolderId: boolean;
  };
}

export interface DriveStatusSummary {
  enabled: boolean;
  configured: boolean;
  connected: boolean;
  clientId: string;
  hasClientSecret: boolean;
  accountEmail: string;
  videosFolderId: string;
  documentsFolderId: string;
  thresholdMb: number;
  maxUploadSizeMb: number;
  envManaged: boolean;
}

const DRIVE_SECRET_CONFIG_TTL_MS = 30_000;

interface CachedDriveSecretConfig {
  value: DriveSecretConfig;
  expiresAt: number;
}

const globalForDriveConfig = globalThis as typeof globalThis & {
  __vibeDriveSecretConfigCache?: CachedDriveSecretConfig | null;
};

export function invalidateDriveSecretConfigCache(): void {
  globalForDriveConfig.__vibeDriveSecretConfigCache = null;
}

export async function getDriveSecretConfig(): Promise<DriveSecretConfig> {
  const now = Date.now();
  const cached = globalForDriveConfig.__vibeDriveSecretConfigCache;
  if (cached && cached.expiresAt > now) {
    return {
      ...cached.value,
      envOverrides: { ...cached.value.envOverrides },
    };
  }

  let dbReadSucceeded = true;
  const row = await prisma.siteSetting
    .findUnique({
      where: { id: "default" },
      select: {
        driveEnabled: true,
        driveClientId: true,
        driveClientSecretEnc: true,
        driveRefreshTokenEnc: true,
        driveAccountEmail: true,
        driveVideosFolderId: true,
        driveDocumentsFolderId: true,
        driveThresholdMb: true,
        driveMaxUploadSizeMb: true,
      },
    })
    .catch(() => {
      dbReadSucceeded = false;
      return null;
    });

  const envClientId = process.env.GOOGLE_DRIVE_CLIENT_ID?.trim() ?? "";
  const envClientSecret = process.env.GOOGLE_DRIVE_CLIENT_SECRET?.trim() ?? "";
  const envRefreshToken = process.env.GOOGLE_DRIVE_REFRESH_TOKEN?.trim() ?? "";
  const envVideosFolder = extractDriveFolderId(process.env.GOOGLE_DRIVE_VIDEOS_FOLDER_ID);
  const envDocumentsFolder = extractDriveFolderId(process.env.GOOGLE_DRIVE_DOCUMENTS_FOLDER_ID);

  const dbClientId = row?.driveClientId?.trim() ?? "";
  const dbClientSecret = decryptSecret(row?.driveClientSecretEnc);
  const dbRefreshToken = decryptSecret(row?.driveRefreshTokenEnc);
  const dbVideosFolder = extractDriveFolderId(row?.driveVideosFolderId);
  const dbDocumentsFolder = extractDriveFolderId(row?.driveDocumentsFolderId);

  const clientId = dbClientId || envClientId;
  const clientSecret = dbClientSecret || envClientSecret;
  const refreshToken = dbRefreshToken || envRefreshToken;
  const videosFolderId = dbVideosFolder || envVideosFolder;
  const documentsFolderId = dbDocumentsFolder || envDocumentsFolder;

  const thresholdMb = Math.max(1, Math.min(200, row?.driveThresholdMb ?? 30));
  const maxUploadSizeMb = Math.max(thresholdMb, Math.min(500, row?.driveMaxUploadSizeMb ?? 300));

  const resolved: DriveSecretConfig = {
    enabled: row?.driveEnabled ?? false,
    clientId,
    clientSecret,
    refreshToken,
    accountEmail: row?.driveAccountEmail?.trim() ?? "",
    videosFolderId,
    documentsFolderId,
    thresholdMb,
    maxUploadSizeMb,
    envOverrides: {
      clientId: !dbClientId && Boolean(envClientId),
      clientSecret: !dbClientSecret && Boolean(envClientSecret),
      refreshToken: !dbRefreshToken && Boolean(envRefreshToken),
      videosFolderId: !dbVideosFolder && Boolean(envVideosFolder),
      documentsFolderId: !dbDocumentsFolder && Boolean(envDocumentsFolder),
    },
  };

  if (dbReadSucceeded) {
    globalForDriveConfig.__vibeDriveSecretConfigCache = {
      value: resolved,
      expiresAt: now + DRIVE_SECRET_CONFIG_TTL_MS,
    };
  }

  return {
    ...resolved,
    envOverrides: { ...resolved.envOverrides },
  };
}

export async function getDriveStatusSummary(): Promise<DriveStatusSummary> {
  const cfg = await getDriveSecretConfig();
  return {
    enabled: cfg.enabled,
    configured: Boolean(cfg.clientId && cfg.clientSecret),
    connected: Boolean(cfg.clientId && cfg.clientSecret && cfg.refreshToken),
    clientId: cfg.clientId,
    hasClientSecret: Boolean(cfg.clientSecret),
    accountEmail: cfg.accountEmail,
    videosFolderId: cfg.videosFolderId,
    documentsFolderId: cfg.documentsFolderId,
    thresholdMb: cfg.thresholdMb,
    maxUploadSizeMb: cfg.maxUploadSizeMb,
    envManaged:
      cfg.envOverrides.clientId ||
      cfg.envOverrides.clientSecret ||
      cfg.envOverrides.refreshToken,
  };
}

export async function updateDriveConfig(patch: {
  driveEnabled?: boolean;
  driveClientId?: string;
  driveClientSecret?: string;
  driveVideosFolderId?: string;
  driveDocumentsFolderId?: string;
  driveThresholdMb?: number;
  driveMaxUploadSizeMb?: number;
}): Promise<DriveStatusSummary> {
  const data: Record<string, unknown> = {};
  if (patch.driveEnabled !== undefined) data.driveEnabled = patch.driveEnabled;
  if (patch.driveClientId !== undefined) data.driveClientId = patch.driveClientId.trim();
  if (patch.driveClientSecret !== undefined && patch.driveClientSecret.trim() !== "") {
    data.driveClientSecretEnc = encryptSecret(patch.driveClientSecret);
  }
  if (patch.driveVideosFolderId !== undefined) {
    data.driveVideosFolderId = extractDriveFolderId(patch.driveVideosFolderId);
  }
  if (patch.driveDocumentsFolderId !== undefined) {
    data.driveDocumentsFolderId = extractDriveFolderId(patch.driveDocumentsFolderId);
  }
  if (patch.driveThresholdMb !== undefined) {
    data.driveThresholdMb = Math.max(1, Math.min(200, Math.round(patch.driveThresholdMb)));
  }
  if (patch.driveMaxUploadSizeMb !== undefined) {
    data.driveMaxUploadSizeMb = Math.max(10, Math.min(500, Math.round(patch.driveMaxUploadSizeMb)));
  }

  await prisma.siteSetting.upsert({
    where: { id: "default" },
    create: { id: "default", ...data },
    update: data,
  });
  invalidateDriveSecretConfigCache();
  invalidateSiteSettingsCache();
  return getDriveStatusSummary();
}

export async function saveDriveOAuthConnection(params: {
  refreshToken: string;
  accountEmail: string;
  autoEnable?: boolean;
}): Promise<void> {
  const updateData: Record<string, unknown> = {
    driveRefreshTokenEnc: encryptSecret(params.refreshToken),
    driveAccountEmail: params.accountEmail.trim(),
  };
  if (params.autoEnable) {
    updateData.driveEnabled = true;
  }
  await prisma.siteSetting.upsert({
    where: { id: "default" },
    create: { id: "default", ...updateData },
    update: updateData,
  });
  invalidateDriveSecretConfigCache();
  invalidateSiteSettingsCache();
}

export async function clearDriveOAuthConnection(): Promise<void> {
  await prisma.siteSetting.upsert({
    where: { id: "default" },
    create: {
      id: "default",
      driveEnabled: false,
      driveRefreshTokenEnc: "",
      driveAccountEmail: "",
    },
    update: {
      driveEnabled: false,
      driveRefreshTokenEnc: "",
      driveAccountEmail: "",
    },
  });
  invalidateDriveSecretConfigCache();
  invalidateSiteSettingsCache();
}

export type StorageRouteDecision =
  | { destination: "LOCAL"; maxBytes: number }
  | { destination: "GDRIVE"; folderId: string; maxBytes: number }
  | { destination: "REJECT"; error: string };

/**
 * Decides whether a file upload stays on local disk, offloads to a designated
 * Google Drive folder (> thresholdMb for VIDEO / DOCUMENT), or is rejected.
 */
export function resolveUploadDestination(params: {
  category: FileCategory;
  sizeBytes: number;
  localMaxMb: number;
  drive: {
    enabled: boolean;
    connected: boolean;
    thresholdMb: number;
    maxUploadSizeMb: number;
    videosFolderId: string;
    documentsFolderId: string;
  };
}): StorageRouteDecision {
  const { category, sizeBytes, localMaxMb, drive } = params;
  const localLimitBytes = Math.max(1, localMaxMb) * MB;
  const thresholdBytes = Math.max(1, drive.thresholdMb) * MB;
  const driveLimitBytes = Math.max(drive.thresholdMb, drive.maxUploadSizeMb) * MB;

  if (sizeBytes <= 0) {
    return { destination: "REJECT", error: "File is empty." };
  }

  // Drive offload only applies to VIDEO & DOCUMENT strictly larger than thresholdMb
  const eligibleForDrive =
    drive.enabled &&
    drive.connected &&
    DRIVE_OFFLOAD_CATEGORIES.has(category) &&
    sizeBytes > thresholdBytes;

  if (eligibleForDrive) {
    if (sizeBytes > driveLimitBytes) {
      return {
        destination: "REJECT",
        error: `File exceeds the maximum cloud storage size of ${drive.maxUploadSizeMb} MB.`,
      };
    }
    const folderId = category === "VIDEO" ? drive.videosFolderId : drive.documentsFolderId;
    if (!folderId) {
      return {
        destination: "REJECT",
        error:
          category === "VIDEO"
            ? "Google Drive Videos folder is not configured in Admin Console."
            : "Google Drive Documents folder is not configured in Admin Console.",
      };
    }
    return { destination: "GDRIVE", folderId, maxBytes: driveLimitBytes };
  }

  if (sizeBytes > localLimitBytes) {
    return {
      destination: "REJECT",
      error: `File exceeds the maximum size of ${localMaxMb} MB.`,
    };
  }

  return { destination: "LOCAL", maxBytes: localLimitBytes };
}
