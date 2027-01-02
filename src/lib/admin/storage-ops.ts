import crypto from "node:crypto";
import fsp from "node:fs/promises";
import path from "node:path";
import { prisma } from "@/lib/db";
import { AuthError } from "@/lib/auth/guards";
import { getDatabaseFilePath, getUploadDir } from "@/lib/env";
import { getTtsCacheDir } from "@/lib/vocab/tts-prewarm";
import { getPreviewCacheDir } from "@/lib/storage/document-preview";
import {
  DRIVE_OFFLOAD_CATEGORIES,
  getDriveSecretConfig,
} from "@/lib/storage/gdrive-config";
import {
  abortDriveResumableUpload,
  deleteDriveFile,
  initiateDriveResumableUpload,
  makeDriveStorageKey,
  uploadDriveChunkWithRetry,
} from "@/lib/storage/gdrive";
import { resolveSafeStoragePath } from "@/lib/storage/validation";
import { isTranscribableMediaAsset } from "@/lib/asr/access";
import { phononPool, type PhononQueueSnapshot } from "@/lib/asr/phonon-pool";
import type { FileCategory } from "@/lib/storage/types";

const MB = 1024 * 1024;
const OFFLOAD_CHUNK_BYTES = 8 * 1024 * 1024;
const DISK_USAGE_CACHE_TTL_MS = 60_000;
const STAT_BATCH_SIZE = 32;

export interface DirUsage {
  bytes: number;
  files: number;
}

export interface AdminDiskUsage {
  uploads: DirUsage;
  ttsCache: DirUsage;
  previewCache: DirUsage;
  databaseBytes: number;
  totalTrackedBytes: number;
}

export interface DriveOffloadJobStatus {
  jobId: string | null;
  status: "idle" | "running" | "completed" | "failed";
  startedAt: string | null;
  finishedAt: string | null;
  totalFiles: number;
  processedFiles: number;
  currentFileName: string | null;
  currentFileBytesUploaded: number;
  currentFileTotalBytes: number;
  migrated: number;
  failed: number;
  freedBytes: number;
  remaining: number;
  errors: string[];
}

function createIdleOffloadJobStatus(): DriveOffloadJobStatus {
  return {
    jobId: null,
    status: "idle",
    startedAt: null,
    finishedAt: null,
    totalFiles: 0,
    processedFiles: 0,
    currentFileName: null,
    currentFileBytesUploaded: 0,
    currentFileTotalBytes: 0,
    migrated: 0,
    failed: 0,
    freedBytes: 0,
    remaining: 0,
    errors: [],
  };
}

interface StorageOpsGlobalState {
  diskCache: { value: AdminDiskUsage; expiresAt: number } | null;
  offloadInFlight: boolean;
  offloadJob: DriveOffloadJobStatus;
  offloadPromise: Promise<void> | null;
}

const globalForStorageOps = globalThis as typeof globalThis & {
  __vibeAdminStorageOpsState?: StorageOpsGlobalState;
};

function getStorageOpsState(): StorageOpsGlobalState {
  if (!globalForStorageOps.__vibeAdminStorageOpsState) {
    globalForStorageOps.__vibeAdminStorageOpsState = {
      diskCache: null,
      offloadInFlight: false,
      offloadJob: createIdleOffloadJobStatus(),
      offloadPromise: null,
    };
  } else if (!globalForStorageOps.__vibeAdminStorageOpsState.offloadJob) {
    globalForStorageOps.__vibeAdminStorageOpsState.offloadJob = createIdleOffloadJobStatus();
    globalForStorageOps.__vibeAdminStorageOpsState.offloadPromise = null;
  }
  return globalForStorageOps.__vibeAdminStorageOpsState;
}

export function getDriveOffloadJobStatus(): DriveOffloadJobStatus {
  const job = getStorageOpsState().offloadJob;
  return { ...job, errors: [...job.errors] };
}

export function getActiveOffloadPromise(): Promise<void> | null {
  return getStorageOpsState().offloadPromise;
}

export function invalidateAdminDiskUsageCache(): void {
  getStorageOpsState().diskCache = null;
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
    editedReadyCount: number;
    jobs: AdminTranscriptJobRow[];
  };
  offloadJob: DriveOffloadJobStatus;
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
    const filePaths: string[] = [];
    const subDirs: string[] = [];
    for (const entry of entries) {
      if (depth === 0 && excludeNames.has(entry.name)) continue;
      const fullPath = path.join(current, entry.name);
      if (entry.isDirectory()) {
        subDirs.push(fullPath);
      } else if (entry.isFile()) {
        filePaths.push(fullPath);
      }
    }

    for (let i = 0; i < filePaths.length; i += STAT_BATCH_SIZE) {
      const batch = filePaths.slice(i, i + STAT_BATCH_SIZE);
      const stats = await Promise.all(
        batch.map((fullPath) =>
          fsp.stat(/* turbopackIgnore: true */ fullPath).catch(() => null),
        ),
      );
      for (const st of stats) {
        if (st) {
          bytes += st.size;
          files += 1;
        }
      }
    }

    for (const subDir of subDirs) {
      await walk(subDir, depth + 1);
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

const FRESH_TMP_GRACE_MS = 5 * 60_000;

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

  const now = Date.now();
  for (const entry of entries) {
    if (!entry.isFile()) continue;
    const fullPath = path.join(dirPath, entry.name);
    try {
      const st = await fsp.stat(/* turbopackIgnore: true */ fullPath);
      if (entry.name.endsWith(".tmp") && now - st.mtimeMs < FRESH_TMP_GRACE_MS) {
        continue;
      }
      await fsp.unlink(/* turbopackIgnore: true */ fullPath);
      deletedCount += 1;
      freedBytes += st.size;
    } catch {
      // Skip locked or already-removed file
    }
  }
  invalidateAdminDiskUsageCache();
  return { deletedCount, freedBytes };
}

async function getAdminDiskUsage(options?: { bypassCache?: boolean }): Promise<AdminDiskUsage> {
  const state = getStorageOpsState();
  const now = Date.now();
  if (!options?.bypassCache && state.diskCache && state.diskCache.expiresAt > now) {
    return {
      uploads: { ...state.diskCache.value.uploads },
      ttsCache: { ...state.diskCache.value.ttsCache },
      previewCache: { ...state.diskCache.value.previewCache },
      databaseBytes: state.diskCache.value.databaseBytes,
      totalTrackedBytes: state.diskCache.value.totalTrackedBytes,
    };
  }

  const uploadDir = getUploadDir();
  const ttsDir = getTtsCacheDir();
  const previewDir = getPreviewCacheDir();
  // Exclude nested cache and session folders inside uploadDir so uploads size stays accurate
  const excludeUploadSubdirs = new Set([
    "previews",
    ".previews",
    "tts",
    "tts-cache",
    ".drive-sessions",
  ]);

  const [uploads, ttsCache, previewCache, databaseBytes] = await Promise.all([
    measureDirectoryUsage(uploadDir, excludeUploadSubdirs),
    measureDirectoryUsage(ttsDir),
    measureDirectoryUsage(previewDir),
    measureDatabaseBytes(),
  ]);

  const disk: AdminDiskUsage = {
    uploads,
    ttsCache,
    previewCache,
    databaseBytes,
    totalTrackedBytes: uploads.bytes + ttsCache.bytes + previewCache.bytes + databaseBytes,
  };
  state.diskCache = {
    value: disk,
    expiresAt: Date.now() + DISK_USAGE_CACHE_TTL_MS,
  };
  return {
    uploads: { ...disk.uploads },
    ttsCache: { ...disk.ttsCache },
    previewCache: { ...disk.previewCache },
    databaseBytes: disk.databaseBytes,
    totalTrackedBytes: disk.totalTrackedBytes,
  };
}

export async function getAdminTranscriptionSnapshot(): Promise<
  AdminStorageSnapshot["transcription"]
> {
  const [transcriptStatusGroups, activeOrFailedJobs, recentReadyJobs, editedReadyRows] =
    await Promise.all([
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
      prisma.audioTranscript.findMany({
        where: { status: "READY", editedByTeacher: true },
        select: {
          fileAsset: {
            select: {
              category: true,
              mimeType: true,
            },
          },
        },
      }),
    ]);

  const counts = { queued: 0, processing: 0, ready: 0, failed: 0 };
  for (const g of transcriptStatusGroups) {
    if (g.status === "QUEUED") counts.queued = g._count._all;
    else if (g.status === "PROCESSING") counts.processing = g._count._all;
    else if (g.status === "READY") counts.ready = g._count._all;
    else if (g.status === "FAILED") counts.failed = g._count._all;
  }

  const editedReadyCount = editedReadyRows.filter(
    (row) => row.fileAsset && isTranscribableMediaAsset(row.fileAsset),
  ).length;

  const combinedJobs = [...activeOrFailedJobs, ...recentReadyJobs].slice(0, 30);

  return {
    runtime: phononPool.getQueueSnapshot(),
    counts,
    editedReadyCount,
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
  };
}

export async function getAdminStorageSnapshot(options?: {
  bypassDiskCache?: boolean;
}): Promise<AdminStorageSnapshot> {
  const [disk, driveCfg, providerGroups, transcription] = await Promise.all([
    getAdminDiskUsage({ bypassCache: options?.bypassDiskCache }),
    getDriveSecretConfig(),
    prisma.fileAsset.groupBy({
      by: ["storageProvider"],
      _count: { _all: true },
      _sum: { sizeBytes: true },
    }),
    getAdminTranscriptionSnapshot(),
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

  return {
    disk,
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
    transcription,
    offloadJob: getDriveOffloadJobStatus(),
  };
}

interface OffloadCandidateRow {
  id: string;
  originalName: string;
  category: string;
  storageKey: string;
  mimeType: string;
  sizeBytes: number;
}

async function runDriveOffloadBackgroundJob(
  candidates: OffloadCandidateRow[],
  driveCfg: Awaited<ReturnType<typeof getDriveSecretConfig>>,
  thresholdBytes: number,
  jobRef: { promise: Promise<void> | null },
): Promise<void> {
  const state = getStorageOpsState();
  let migrated = 0;
  let failed = 0;
  let freedBytes = 0;
  let processedFiles = 0;

  try {
    for (const asset of candidates) {
      state.offloadJob.currentFileName = asset.originalName;
      state.offloadJob.currentFileBytesUploaded = 0;
      state.offloadJob.currentFileTotalBytes = asset.sizeBytes;

      const category = asset.category as FileCategory;
      const folderId =
        category === "VIDEO" ? driveCfg.videosFolderId : driveCfg.documentsFolderId;

      if (!folderId) {
        failed += 1;
        state.offloadJob.failed = failed;
        if (state.offloadJob.errors.length < 50) {
          state.offloadJob.errors.push(
            `${asset.originalName}: missing Drive folder configuration.`,
          );
        }
        processedFiles += 1;
        state.offloadJob.processedFiles = processedFiles;
        continue;
      }

      let uploadUri: string | null = null;
      let finalizedDriveFileId: string | null = null;
      try {
        const localPath = resolveSafeStoragePath(getUploadDir(), asset.storageKey);
        const stat = await fsp.stat(/* turbopackIgnore: true */ localPath);
        const totalBytes = stat.size;
        if (totalBytes <= 0) {
          throw new Error("Local file is empty.");
        }
        state.offloadJob.currentFileTotalBytes = totalBytes;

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
          let stuckRetries = 0;
          while (offset < totalBytes) {
            const start = offset;
            const end = Math.min(offset + OFFLOAD_CHUNK_BYTES - 1, totalBytes - 1);
            const res = await uploadDriveChunkWithRetry({
              uploadUri,
              readSlice: async (sliceStart, sliceEnd) => {
                const len = sliceEnd - sliceStart + 1;
                const buf = Buffer.allocUnsafe(len);
                const { bytesRead } = await fh.read(buf, 0, len, sliceStart);
                if (bytesRead <= 0) {
                  throw new Error("Unexpected end of local file during upload.");
                }
                return bytesRead === len ? buf : buf.subarray(0, bytesRead);
              },
              start,
              end,
              totalBytes,
              mimeType: asset.mimeType || "application/octet-stream",
            });
            if (res.done) {
              driveFileId = res.driveFileId;
              state.offloadJob.currentFileBytesUploaded = totalBytes;
              break;
            }
            const nextOffset =
              Number.isInteger(res.rangeEnd) && res.rangeEnd >= start - 1 && res.rangeEnd < totalBytes
                ? Math.min(totalBytes, res.rangeEnd + 1)
                : end + 1;
            if (nextOffset <= offset) {
              stuckRetries += 1;
              if (stuckRetries > 3) {
                throw new Error("Cloud upload stalled without advancing byte range.");
              }
            } else {
              stuckRetries = 0;
            }
            offset = nextOffset;
            state.offloadJob.currentFileBytesUploaded = offset;
          }
        } finally {
          await fh.close();
        }

        if (!driveFileId) {
          throw new Error("Drive upload did not finalize.");
        }

        finalizedDriveFileId = driveFileId;
        uploadUri = null;

        await prisma.fileAsset.update({
          where: { id: asset.id },
          data: {
            storageProvider: "GDRIVE",
            storageKey: makeDriveStorageKey(driveFileId),
            sizeBytes: totalBytes,
          },
        });
        finalizedDriveFileId = null;

        // Safe to remove local file now that DB points to verified Drive object
        await fsp.unlink(/* turbopackIgnore: true */ localPath).catch(() => {});
        migrated += 1;
        freedBytes += totalBytes;
        state.offloadJob.migrated = migrated;
        state.offloadJob.freedBytes = freedBytes;
      } catch (err) {
        if (finalizedDriveFileId) {
          await deleteDriveFile(finalizedDriveFileId).catch(() => {});
        } else if (uploadUri) {
          await abortDriveResumableUpload(uploadUri);
        }
        failed += 1;
        state.offloadJob.failed = failed;
        if (state.offloadJob.errors.length < 50) {
          state.offloadJob.errors.push(
            `${asset.originalName}: ${err instanceof Error ? err.message : "Upload failed"}`,
          );
        }
      } finally {
        processedFiles += 1;
        state.offloadJob.processedFiles = processedFiles;
      }
    }

    if (migrated > 0) {
      invalidateAdminDiskUsageCache();
    }

    let remaining = 0;
    try {
      remaining = await prisma.fileAsset.count({
        where: {
          storageProvider: "LOCAL",
          category: { in: Array.from(DRIVE_OFFLOAD_CATEGORIES) },
          sizeBytes: { gt: thresholdBytes },
        },
      });
    } catch {
      remaining = 0;
    }

    state.offloadJob.remaining = remaining;
    state.offloadJob.currentFileName = null;
    state.offloadJob.currentFileBytesUploaded = 0;
    state.offloadJob.currentFileTotalBytes = 0;
    state.offloadJob.finishedAt = new Date().toISOString();
    state.offloadJob.status = failed > 0 ? "failed" : "completed";
  } catch (err) {
    state.offloadJob.currentFileName = null;
    state.offloadJob.currentFileBytesUploaded = 0;
    state.offloadJob.currentFileTotalBytes = 0;
    state.offloadJob.finishedAt = new Date().toISOString();
    state.offloadJob.status = "failed";
    if (state.offloadJob.errors.length < 50) {
      state.offloadJob.errors.push(err instanceof Error ? err.message : "Drive offload failed");
    }
  } finally {
    state.offloadInFlight = false;
    if (state.offloadPromise === jobRef.promise) {
      state.offloadPromise = null;
    }
  }
}

export async function offloadLargeLocalFilesToDrive(maxFiles = 5): Promise<{
  started: boolean;
  job: DriveOffloadJobStatus;
}> {
  const state = getStorageOpsState();
  if (state.offloadInFlight) {
    throw new AuthError(
      409,
      "A cloud storage offload job is already in progress. Please wait for it to finish.",
    );
  }
  state.offloadInFlight = true;

  let handedOffToBackground = false;
  try {
    const driveCfg = await getDriveSecretConfig();
    if (
      !driveCfg.enabled ||
      !driveCfg.clientId ||
      !driveCfg.clientSecret ||
      !driveCfg.refreshToken
    ) {
      throw new AuthError(400, "Google Drive storage must be enabled and connected first.");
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
      select: {
        id: true,
        originalName: true,
        category: true,
        storageKey: true,
        mimeType: true,
        sizeBytes: true,
      },
    });

    if (candidates.length === 0) {
      state.offloadJob = createIdleOffloadJobStatus();
      return { started: false, job: getDriveOffloadJobStatus() };
    }

    state.offloadJob = {
      jobId: crypto.randomUUID(),
      status: "running",
      startedAt: new Date().toISOString(),
      finishedAt: null,
      totalFiles: candidates.length,
      processedFiles: 0,
      currentFileName: candidates[0].originalName,
      currentFileBytesUploaded: 0,
      currentFileTotalBytes: candidates[0].sizeBytes,
      migrated: 0,
      failed: 0,
      freedBytes: 0,
      remaining: candidates.length,
      errors: [],
    };

    const jobRef: { promise: Promise<void> | null } = { promise: null };
    const promise = runDriveOffloadBackgroundJob(candidates, driveCfg, thresholdBytes, jobRef);
    jobRef.promise = promise;
    state.offloadPromise = promise;
    handedOffToBackground = true;

    return { started: true, job: getDriveOffloadJobStatus() };
  } finally {
    if (!handedOffToBackground) {
      state.offloadInFlight = false;
    }
  }
}
