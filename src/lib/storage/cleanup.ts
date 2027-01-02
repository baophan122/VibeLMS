import fs from "node:fs";
import fsp from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { prisma } from "@/lib/db";
import { fileStorage } from "@/lib/storage/local";
import { deleteCachedPreviewsForFile } from "@/lib/storage/document-preview";

const DRAFT_REVISION_RETENTION_MS = 30 * 24 * 60 * 60 * 1000;

export function resolveBackupDir(): string {
  const envDir = process.env.BACKUP_DIR?.trim();
  if (envDir) return path.resolve(/*turbopackIgnore: true*/ envDir);
  if (process.platform !== "win32" && fs.existsSync(/*turbopackIgnore: true*/ "/app/backups")) {
    return "/app/backups";
  }
  return path.resolve(/*turbopackIgnore: true*/ process.cwd(), "backups");
}

/**
 * Sweeps orphaned `vibelms-download-*.db.tmp` backup snapshot files older than `maxAgeMs`.
 */
export async function sweepStaleBackupTmpFiles(maxAgeMs = 60 * 60_000): Promise<number> {
  const backupDir = resolveBackupDir();
  const cutoff = Date.now() - maxAgeMs;
  let removed = 0;
  try {
    const names = await fsp.readdir(/*turbopackIgnore: true*/ backupDir).catch(() => []);
    for (const name of names) {
      if (!name.startsWith("vibelms-download-") || !name.endsWith(".db.tmp")) continue;
      const full = path.join(/*turbopackIgnore: true*/ backupDir, name);
      const st = await fsp.stat(/*turbopackIgnore: true*/ full).catch(() => null);
      if (st && st.isFile() && st.mtimeMs < cutoff) {
        await fsp.unlink(/*turbopackIgnore: true*/ full).catch(() => {});
        removed++;
      }
    }
  } catch {
    // Non-fatal cleanup
  }
  return removed;
}

/**
 * Sweeps orphaned `vibelms-shadow-*` and `vibelms-asr-*.wav` temp files in the OS tmpdir
 * older than `maxAgeMs`.
 */
export async function sweepStaleShadowingTmpFiles(
  maxAgeMs = 30 * 60_000,
  tmpDir = os.tmpdir(),
): Promise<number> {
  const cutoff = Date.now() - maxAgeMs;
  let removed = 0;
  try {
    const names = await fsp.readdir(/*turbopackIgnore: true*/ tmpDir).catch(() => []);
    for (const name of names) {
      const isShadow = name.startsWith("vibelms-shadow-");
      const isAsrWav = name.startsWith("vibelms-asr-") && name.endsWith(".wav");
      if (!isShadow && !isAsrWav) continue;
      const full = path.join(/*turbopackIgnore: true*/ tmpDir, name);
      const st = await fsp.stat(/*turbopackIgnore: true*/ full).catch(() => null);
      if (st && st.isFile() && st.mtimeMs < cutoff) {
        await fsp.unlink(/*turbopackIgnore: true*/ full).catch(() => {});
        removed++;
      }
    }
  } catch {
    // Non-fatal cleanup
  }
  return removed;
}

export function extractFileIdsFromGradeSnapshot(snapshotJson: string): string[] {
  if (!snapshotJson) return [];
  if (!snapshotJson.includes("correctedFileId") && !snapshotJson.includes("replyAudioFileId")) {
    return [];
  }
  try {
    const parsed = JSON.parse(snapshotJson) as {
      correctedFileId?: unknown;
      annotations?: unknown;
    };
    const ids: string[] = [];
    if (typeof parsed.correctedFileId === "string" && parsed.correctedFileId.trim()) {
      ids.push(parsed.correctedFileId.trim());
    }
    if (Array.isArray(parsed.annotations)) {
      for (const ann of parsed.annotations) {
        if (
          ann &&
          typeof ann === "object" &&
          typeof (ann as { replyAudioFileId?: unknown }).replyAudioFileId === "string"
        ) {
          const rid = (ann as { replyAudioFileId: string }).replyAudioFileId.trim();
          if (rid) ids.push(rid);
        }
      }
    }
    return ids;
  } catch {
    return [];
  }
}

async function getProtectedFileAssetIds(
  tx: Parameters<Parameters<typeof prisma.$transaction>[0]>[0],
): Promise<Set<string>> {
  const draftCutoff = new Date(Date.now() - DRAFT_REVISION_RETENTION_MS);
  const [siteSettings, draftRevisions] = await Promise.all([
    tx.siteSetting.findUnique({
      where: { id: "default" },
      select: { logoFileId: true, faviconFileId: true },
    }),
    tx.gradeRevision.findMany({
      where: {
        action: "DRAFT_SAVED",
        createdAt: { gte: draftCutoff },
      },
      select: { snapshotJson: true },
    }),
  ]);
  const protectedIds = new Set<string>();
  if (siteSettings?.logoFileId) protectedIds.add(siteSettings.logoFileId);
  if (siteSettings?.faviconFileId) protectedIds.add(siteSettings.faviconFileId);
  for (const rev of draftRevisions) {
    for (const id of extractFileIdsFromGradeSnapshot(rev.snapshotJson)) {
      protectedIds.add(id);
    }
  }
  return protectedIds;
}

const UNREFERENCED_FILE_ASSET_WHERE = {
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
} as const;

async function deleteStorageAndPreviews(
  assets: Array<{ id: string; storageKey: string }>,
): Promise<void> {
  for (const f of assets) {
    await Promise.allSettled([
      fileStorage.delete(f.storageKey),
      deleteCachedPreviewsForFile(f.id),
    ]);
  }
}

/**
 * Deletes FileAsset records (and their underlying disk/Drive objects and cached PDF previews)
 * that are no longer referenced by any entity in the database. Runs relation checks and DB
 * deletion transactionally to avoid TOCTOU races with concurrent attachments.
 */
export async function cleanupOrphanedFileAssets(
  candidateIds: Array<string | null | undefined>,
): Promise<void> {
  const uniqueIds = Array.from(
    new Set(candidateIds.filter((id): id is string => Boolean(id))),
  );
  if (uniqueIds.length === 0) return;

  try {
    const deletedAssets = await prisma.$transaction(async (tx) => {
      const protectedIds = await getProtectedFileAssetIds(tx);
      const toCheck = uniqueIds.filter((id) => !protectedIds.has(id));
      if (toCheck.length === 0) return [];

      const candidates = await tx.fileAsset.findMany({
        where: {
          id: { in: toCheck },
          ...UNREFERENCED_FILE_ASSET_WHERE,
        },
        select: { id: true, storageKey: true },
      });
      if (candidates.length === 0) return [];

      const candidateIdList = candidates.map((f) => f.id);
      const deleted = await tx.fileAsset.deleteMany({
        where: {
          id: { in: candidateIdList },
          ...UNREFERENCED_FILE_ASSET_WHERE,
        },
      });
      if (deleted.count === candidates.length) {
        return candidates;
      }

      // Only remove disk/Drive blobs for rows that were actually deleted.
      const surviving = await tx.fileAsset.findMany({
        where: { id: { in: candidateIdList } },
        select: { id: true },
      });
      const survivingIds = new Set(surviving.map((r) => r.id));
      return candidates.filter((f) => !survivingIds.has(f.id));
    });

    if (deletedAssets.length > 0) {
      await deleteStorageAndPreviews(deletedAssets);
    }
  } catch {
    // Non-fatal cleanup failure
  }
}

/**
 * Periodically reclaims unattached FileAsset rows (both local and Google Drive)
 * older than `olderThanMs` (default 24h) that were uploaded but never linked.
 */
export async function cleanupStaleUnattachedFileAssets(
  olderThanMs = 24 * 60 * 60 * 1000,
): Promise<number> {
  try {
    const cutoff = new Date(Date.now() - olderThanMs);
    const deletedAssets = await prisma.$transaction(async (tx) => {
      const protectedIds = Array.from(await getProtectedFileAssetIds(tx));

      const candidates = await tx.fileAsset.findMany({
        where: {
          createdAt: { lt: cutoff },
          ...(protectedIds.length > 0 ? { id: { notIn: protectedIds } } : {}),
          ...UNREFERENCED_FILE_ASSET_WHERE,
        },
        select: { id: true, storageKey: true },
        take: 100,
      });
      if (candidates.length === 0) return [];

      const candidateIdList = candidates.map((f) => f.id);
      const deleted = await tx.fileAsset.deleteMany({
        where: {
          id: { in: candidateIdList },
          ...UNREFERENCED_FILE_ASSET_WHERE,
        },
      });
      if (deleted.count === candidates.length) {
        return candidates;
      }

      const surviving = await tx.fileAsset.findMany({
        where: { id: { in: candidateIdList } },
        select: { id: true },
      });
      const survivingIds = new Set(surviving.map((r) => r.id));
      return candidates.filter((f) => !survivingIds.has(f.id));
    });

    if (deletedAssets.length === 0) return 0;
    await deleteStorageAndPreviews(deletedAssets);
    return deletedAssets.length;
  } catch {
    return 0;
  }
}

/**
 * Parses a date or ISO datetime string for openAt/dueAt fields.
 * Bare date strings ("YYYY-MM-DD") become start-of-day for "start" and end-of-day for "end"
 * so same-day assignments never expire immediately at UTC midnight.
 */
export function parseAssignmentBoundaryDate(
  raw: string | null | undefined,
  boundary: "start" | "end",
): Date | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    return new Date(
      boundary === "end" ? `${trimmed}T23:59:59.999Z` : `${trimmed}T00:00:00.000Z`,
    );
  }
  const d = new Date(trimmed);
  return Number.isNaN(d.getTime()) ? null : d;
}
