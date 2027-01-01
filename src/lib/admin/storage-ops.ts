import fsp from "node:fs/promises";
import path from "node:path";
import { prisma } from "@/lib/db";
import { getDatabaseFilePath, getUploadDir } from "@/lib/env";
import { getTtsCacheDir } from "@/lib/vocab/tts-prewarm";
import { getPreviewCacheDir } from "@/lib/storage/document-preview";
import {
  DRIVE_OFFLOAD_CATEGORIES,
  getDriveSecretConfig,
} from "@/lib/storage/gdrive-config";
import {
  abortDriveResumableUpload,
  initiateDriveResumableUpload,
  makeDriveStorageKey,
  uploadDriveChunk,
} from "@/lib/storage/gdrive";
import { fileStorage } from "@/lib/storage/local";
import { resolveSafeStoragePath } from "@/lib/storage/validation";
import { phononPool, type PhononQueueSnapshot } from "@/lib/asr/phonon-pool";
import type { FileCategory } from "@/lib/storage/types";

const MB = 1024 * 1024;
const OFFLOAD_CHUNK_BYTES = 8 * 1024 * 1024;

export interface DirUsage {
  bytes: number;
  files: number;
}

export interface AdminTranscriptJobRow {
  id: string;
  fileAssetId: string;
  fileName: string;
  category: string;
  sizeBytes: number;
  storageProvider: string;
  status: string;
  errorMessage: string | null;
  durationSec: number | null;
  updatedAt: string;
}

export interface AdminStorageSnapshot {
  disk: {
    uploads: DirUsage;
    ttsCache: DirUsage;
    previewCache: DirUsage;
    databaseBytes: number;
    totalTrackedBytes: number;
  };
  files: {
    localCount: number;
    localBytes: number;
    driveCount: number;
    driveBytes: number;
    offloadEligibleCount: number;
    offloadEligibleBytes: number;
  };
  drive: {
    ready: boolean;
    thresholdMb: number;
    videosFolderReady: boolean;
    documentsFolderReady: boolean;
  };
  transcription: {
    runtime: PhononQueueSnapshot;
    counts: {
      queued: number;
      processing: number;
      ready: number;
      failed: number;
    };
    jobs: AdminTranscriptJobRow[];
  };
}

export async function measureDirectoryUsage(
  dirPath: string,
  excludeNames: ReadonlySet<string> = new Set(),
): Promise<DirUsage> {
  let bytes = 0;
  let files = 0;

  async function walk(current: string, depth: number): Promise<void> {
    if (depth > 6) return;
    let entries;
    try {
      entries = await fsp.readdir(/* turbopackIgnore: true */ current, {
        withFileTypes: true,
      });
    } catch {
      return;
    }
    for (const entry of entries) {
      if (depth === 0 && excludeNames.has(entry.name)) continue;
      const fullPath = path.join(current, entry.name);
      if (entry.isDirectory()) {
        await walk(fullPath, depth + 1);
      } else if (entry.isFile()) {
        try {
          const st = await fsp.stat(/* turbopackIgnore: true */ fullPath);
          bytes += st.size;
          files += 1;
        } catch {
          // Ignore vanished temp file
        }
      }
    }
  }

  await walk(dirPath, 0);
  return { bytes, files };
}

async function measureDatabaseBytes(): Promise<number> {
  const dbPath = getDatabaseFilePath();
  let total = 0;
  for (const candidate of [dbPath, `${dbPath}-wal`, `${dbPath}-shm`]) {
    try {
      const st = await fsp.stat(/* turbopackIgnore: true */ candidate);
      total += st.size;
    } catch {
      // Optional WAL/SHM may not exist
    }
  }
  return total;
}

export async function pruneCacheDirectory(
  dirPath: string,
): Promise<{ deletedCount: number; freedBytes: number }> {
  let deletedCount = 0;
  let freedBytes = 0;
  let entries;
  try {
    entries = await fsp.readdir(/* turbopackIgnore: true */ dirPath, {
      withFileTypes: true,
    });
  } catch {
    return { deletedCount: 0, freedBytes: 0 };
  }

  for (const entry of entries) {
    if (!entry.isFile()) continue;
    const fullPath = path.join(dirPath, entry.name);
    try {
      const st = await fsp.stat(/* turbopackIgnore: true */ fullPath);
      await fsp.unlink(/* turbopackIgnore: true */ fullPath);
      deletedCount += 1;
      freedBytes += st.size;
    } catch {
      // Skip locked or already-removed file
    }
  }
  return { deletedCount, freedBytes };
}

export async function getAdminStorageSnapshot(): Promise<AdminStorageSnapshot> {
  const uploadDir = getUploadDir();
  const ttsDir = getTtsCacheDir();
  const previewDir = getPreviewCacheDir();

  // Exclude nested cache folders inside uploadDir so uploads size does not double-count caches
  const excludeUploadSubdirs = new Set(["previews", ".previews", "tts", "tts-cache"]);

  const [
    uploads,
    ttsCache,
    previewCache,
    databaseBytes,
    driveCfg,
    providerGroups,
    transcriptStatusGroups,
    activeOrFailedJobs,
    recentReadyJobs,
  ] = await Promise.all([
    measureDirectoryUsage(uploadDir, excludeUploadSubdirs),
    measureDirectoryUsage(ttsDir),
    measureDirectoryUsage(previewDir),
    measureDatabaseBytes(),
    getDriveSecretConfig(),
    prisma.fileAsset.groupBy({
      by: ["storageProvider"],
      _count: { _all: true },
      _sum: { sizeBytes: true },
    }),
    prisma.audioTranscript.groupBy({
      by: ["status"],
      _count: { _all: true },
    }),
    prisma.audioTranscript.findMany({
      where: { status: { in: ["PROCESSING", "QUEUED", "FAILED"] } },
      orderBy: { updatedAt: "desc" },
      take: 25,
      include: {
        fileAsset: {
          select: {
            originalName: true,
            category: true,
            sizeBytes: true,
            storageProvider: true,
          },
        },
      },
    }),
    prisma.audioTranscript.findMany({
      where: { status: "READY" },
      orderBy: { updatedAt: "desc" },
      take: 10,
      include: {
        fileAsset: {
          select: {
            originalName: true,
            category: true,
            sizeBytes: true,
            storageProvider: true,
          },
        },
      },
    }),
  ]);

  const thresholdBytes = Math.max(1, driveCfg.thresholdMb) * MB;
  const eligibleAgg = await prisma.fileAsset.aggregate({
    where: {
      storageProvider: "LOCAL",
      category: { in: Array.from(DRIVE_OFFLOAD_CATEGORIES) },
      sizeBytes: { gt: thresholdBytes },
    },
    _count: { _all: true },
    _sum: { sizeBytes: true },
  });

  let localCount = 0;
  let localBytes = 0;
  let driveCount = 0;
  let driveBytes = 0;
  for (const grp of providerGroups) {
    if (grp.storageProvider === "GDRIVE") {
      driveCount += grp._count._all;
      driveBytes += grp._sum.sizeBytes ?? 0;
    } else {
      localCount += grp._count._all;
      localBytes += grp._sum.sizeBytes ?? 0;
    }
  }

  const counts = { queued: 0, processing: 0, ready: 0, failed: 0 };
  for (const g of transcriptStatusGroups) {
    if (g.status === "QUEUED") counts.queued = g._count._all;
    else if (g.status === "PROCESSING") counts.processing = g._count._all;
    else if (g.status === "READY") counts.ready = g._count._all;
    else if (g.status === "FAILED") counts.failed = g._count._all;
  }

  const combinedJobs = [...activeOrFailedJobs, ...recentReadyJobs].slice(0, 30);

  return {
    disk: {
      uploads,
      ttsCache,
      previewCache,
      databaseBytes,
      totalTrackedBytes:
        uploads.bytes + ttsCache.bytes + previewCache.bytes + databaseBytes,
    },
    files: {
      localCount,
      localBytes,
      driveCount,
      driveBytes,
      offloadEligibleCount: eligibleAgg._count._all,
      offloadEligibleBytes: eligibleAgg._sum.sizeBytes ?? 0,
    },
    drive: {
      ready: Boolean(
        driveCfg.enabled &&
          driveCfg.clientId &&
          driveCfg.clientSecret &&
          driveCfg.refreshToken,
      ),
      thresholdMb: driveCfg.thresholdMb,
      videosFolderReady: Boolean(driveCfg.videosFolderId),
      documentsFolderReady: Boolean(driveCfg.documentsFolderId),
    },
    transcription: {
      runtime: phononPool.getQueueSnapshot(),
      counts,
      jobs: combinedJobs.map((j) => ({
        id: j.id,
        fileAssetId: j.fileAssetId,
        fileName: j.fileAsset.originalName,
        category: j.fileAsset.category,
        sizeBytes: j.fileAsset.sizeBytes,
        storageProvider: j.fileAsset.storageProvider,
        status: j.status,
        errorMessage: j.errorMessage,
        durationSec: j.durationSec,
        updatedAt: j.updatedAt.toISOString(),
      })),
    },
  };
}

export async function offloadLargeLocalFilesToDrive(maxFiles = 5): Promise<{
  migrated: number;
  failed: number;
  freedBytes: number;
  remaining: number;
  errors: string[];
}> {
  const driveCfg = await getDriveSecretConfig();
  if (
    !driveCfg.enabled ||
    !driveCfg.clientId ||
    !driveCfg.clientSecret ||
    !driveCfg.refreshToken
  ) {
    throw new Error("Google Drive storage must be enabled and connected first.");
  }

  const thresholdBytes = Math.max(1, driveCfg.thresholdMb) * MB;
  const candidates = await prisma.fileAsset.findMany({
    where: {
      storageProvider: "LOCAL",
      category: { in: Array.from(DRIVE_OFFLOAD_CATEGORIES) },
      sizeBytes: { gt: thresholdBytes },
    },
    orderBy: { sizeBytes: "desc" },
    take: Math.max(1, Math.min(10, maxFiles)),
  });

  let migrated = 0;
  let failed = 0;
  let freedBytes = 0;
  const errors: string[] = [];

  for (const asset of candidates) {
    const category = asset.category as FileCategory;
    const folderId =
      category === "VIDEO" ? driveCfg.videosFolderId : driveCfg.documentsFolderId;
    if (!folderId) {
      failed += 1;
      errors.push(`${asset.originalName}: missing Drive folder configuration.`);
      continue;
    }

    let uploadUri: string | null = null;
    try {
      const localPath = resolveSafeStoragePath(getUploadDir(), asset.storageKey);
      const stat = await fsp.stat(/* turbopackIgnore: true */ localPath);
      const totalBytes = stat.size;
      if (totalBytes <= 0) {
        throw new Error("Local file is empty.");
      }

      const init = await initiateDriveResumableUpload({
        fileName: asset.originalName,
        mimeType: asset.mimeType || "application/octet-stream",
        sizeBytes: totalBytes,
        folderId,
      });
      uploadUri = init.uploadUri;

      const fh = await fsp.open(/* turbopackIgnore: true */ localPath, "r");
      let driveFileId: string | null = null;
      try {
        let offset = 0;
        while (offset < totalBytes) {
          const chunkLen = Math.min(OFFLOAD_CHUNK_BYTES, totalBytes - offset);
          const buf = Buffer.allocUnsafe(chunkLen);
          const { bytesRead } = await fh.read(buf, 0, chunkLen, offset);
          if (bytesRead <= 0) break;
          const slice = bytesRead === chunkLen ? buf : buf.subarray(0, bytesRead);
          const start = offset;
          const end = offset + bytesRead - 1;
          const res = await uploadDriveChunk({
            uploadUri,
            chunk: slice,
            start,
            end,
            totalBytes,
            mimeType: asset.mimeType || "application/octet-stream",
          });
          offset += bytesRead;
          if (res.done) {
            driveFileId = res.driveFileId;
            break;
          }
        }
      } finally {
        await fh.close();
      }

      if (!driveFileId) {
        throw new Error("Drive upload did not finalize.");
      }

      const oldStorageKey = asset.storageKey;
      await prisma.fileAsset.update({
        where: { id: asset.id },
        data: {
          storageProvider: "GDRIVE",
          storageKey: makeDriveStorageKey(driveFileId),
          sizeBytes: totalBytes,
        },
      });
      // Safe to remove local file now that DB points to verified Drive object
      await fileStorage.delete(oldStorageKey).catch(() => {});
      migrated += 1;
      freedBytes += totalBytes;
    } catch (err) {
      if (uploadUri) {
        await abortDriveResumableUpload(uploadUri);
      }
      failed += 1;
      errors.push(
        `${asset.originalName}: ${err instanceof Error ? err.message : "Upload failed"}`,
      );
    }
  }

  const remaining = await prisma.fileAsset.count({
    where: {
      storageProvider: "LOCAL",
      category: { in: Array.from(DRIVE_OFFLOAD_CATEGORIES) },
      sizeBytes: { gt: thresholdBytes },
    },
  });

  return { migrated, failed, freedBytes, remaining, errors };
}
