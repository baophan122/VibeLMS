import { prisma } from "@/lib/db";
import { fileStorage } from "@/lib/storage/local";
import { deleteCachedPreviewsForFile } from "@/lib/storage/document-preview";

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
      const siteSettings = await tx.siteSetting.findUnique({
        where: { id: "default" },
        select: { logoFileId: true, faviconFileId: true },
      });
      const protectedIds = new Set(
        [siteSettings?.logoFileId, siteSettings?.faviconFileId].filter(
          (id): id is string => Boolean(id),
        ),
      );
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
      const siteSettings = await tx.siteSetting.findUnique({
        where: { id: "default" },
        select: { logoFileId: true, faviconFileId: true },
      });
      const protectedIds = [siteSettings?.logoFileId, siteSettings?.faviconFileId].filter(
        (id): id is string => Boolean(id),
      );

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
