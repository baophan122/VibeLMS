import { prisma } from "@/lib/db";
import { fileStorage } from "@/lib/storage/local";
import { deleteCachedPreviewsForFile } from "@/lib/storage/document-preview";

/**
 * Deletes FileAsset records (and their underlying disk objects) that are no longer
 * referenced by any entity in the database. Safe to call after DELETE or PUT updates.
 */
export async function cleanupOrphanedFileAssets(
  candidateIds: Array<string | null | undefined>,
): Promise<void> {
  const uniqueIds = Array.from(
    new Set(candidateIds.filter((id): id is string => Boolean(id))),
  );
  if (uniqueIds.length === 0) return;

  try {
    const siteSettings = await prisma.siteSetting.findUnique({
      where: { id: "default" },
      select: { logoFileId: true, faviconFileId: true },
    });
    const protectedIds = new Set(
      [siteSettings?.logoFileId, siteSettings?.faviconFileId].filter(
        (id): id is string => Boolean(id),
      ),
    );
    const toCheck = uniqueIds.filter((id) => !protectedIds.has(id));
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
      await fileStorage.delete(f.storageKey).catch(() => {});
      await deleteCachedPreviewsForFile(f.id).catch(() => {});
    }
  } catch {
    // Non-fatal cleanup failure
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
