import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { handleApiError, readJsonBody, requireRoleApi } from "@/lib/auth/guards";
import { recordAuditLog } from "@/lib/admin/audit";
import { getTtsCacheDir } from "@/lib/vocab/tts-prewarm";
import { getPreviewCacheDir } from "@/lib/storage/document-preview";
import {
  getAdminStorageSnapshot,
  offloadLargeLocalFilesToDrive,
  pruneCacheDirectory,
} from "@/lib/admin/storage-ops";
import {
  enqueueFileTranscription,
  phononPool,
  regenerateAllTranscripts,
} from "@/lib/asr/phonon-pool";

const StorageActionSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("prune_tts_cache") }),
  z.object({ action: z.literal("prune_preview_cache") }),
  z.object({
    action: z.literal("offload_to_drive"),
    maxFiles: z.number().int().min(1).max(10).optional(),
  }),
  z.object({
    action: z.literal("retry_transcript"),
    fileAssetId: z.string().min(1).max(64),
  }),
  z.object({
    action: z.literal("cancel_transcript"),
    fileAssetId: z.string().min(1).max(64),
  }),
  z.object({ action: z.literal("clear_failed_transcripts") }),
  z.object({
    action: z.literal("regenerate_all_transcripts"),
    includeTeacherEdited: z.boolean().optional(),
  }),
]);

export async function POST(request: Request) {
  try {
    const admin = await requireRoleApi(["ADMIN"]);
    const body = await readJsonBody<Record<string, unknown>>(request);
    const parsed = StorageActionSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          code: "INVALID_STORAGE_ACTION",
          error: parsed.error.issues[0]?.message ?? "Invalid storage action",
        },
        { status: 400 },
      );
    }

    const req = parsed.data;
    let summary = "";
    const meta: {
      deletedCount?: number;
      freedBytes?: number;
      clearedCount?: number;
      queuedCount?: number;
      skippedActive?: number;
      skippedEdited?: number;
      includeTeacherEdited?: boolean;
      fileName?: string | null;
    } = {};

    if (req.action === "prune_tts_cache") {
      const res = await pruneCacheDirectory(getTtsCacheDir());
      meta.deletedCount = res.deletedCount;
      meta.freedBytes = res.freedBytes;
      summary = `Removed ${res.deletedCount} cached audio file${res.deletedCount === 1 ? "" : "s"} (${(res.freedBytes / (1024 * 1024)).toFixed(1)} MB freed).`;
      await recordAuditLog({
        actorId: admin.id,
        actorEmail: admin.email,
        action: "PRUNE_TTS_CACHE",
        target: "storage",
        details: summary,
      });
    } else if (req.action === "prune_preview_cache") {
      const res = await pruneCacheDirectory(getPreviewCacheDir());
      meta.deletedCount = res.deletedCount;
      meta.freedBytes = res.freedBytes;
      summary = `Removed ${res.deletedCount} cached document preview${res.deletedCount === 1 ? "" : "s"} (${(res.freedBytes / (1024 * 1024)).toFixed(1)} MB freed).`;
      await recordAuditLog({
        actorId: admin.id,
        actorEmail: admin.email,
        action: "PRUNE_PREVIEW_CACHE",
        target: "storage",
        details: summary,
      });
    } else if (req.action === "offload_to_drive") {
      const res = await offloadLargeLocalFilesToDrive(req.maxFiles ?? 5);
      if (res.started) {
        summary = `Started moving ${res.job.totalFiles} large file${res.job.totalFiles === 1 ? "" : "s"} to Google Drive.`;
        await recordAuditLog({
          actorId: admin.id,
          actorEmail: admin.email,
          action: "OFFLOAD_FILES_TO_DRIVE",
          target: "storage",
          details: summary,
        });
        const snapshot = await getAdminStorageSnapshot();
        return NextResponse.json(
          { ok: true, action: req.action, started: true, job: res.job, summary, snapshot },
          { status: 202 },
        );
      }
      const snapshot = await getAdminStorageSnapshot();
      return NextResponse.json(
        {
          ok: true,
          action: req.action,
          started: false,
          job: res.job,
          summary: "No local files exceed the Drive offload threshold.",
          snapshot,
        },
        { status: 200 },
      );
    } else if (req.action === "retry_transcript") {
      const asset = await prisma.fileAsset.findUnique({
        where: { id: req.fileAssetId },
        select: { originalName: true },
      });
      meta.fileName = asset?.originalName ?? null;
      await enqueueFileTranscription(req.fileAssetId, { force: true });
      summary = `Re-queued transcription for ${meta.fileName ?? `file ${req.fileAssetId}`}.`;
      await recordAuditLog({
        actorId: admin.id,
        actorEmail: admin.email,
        action: "RETRY_TRANSCRIPT",
        target: req.fileAssetId,
        details: summary,
      });
    } else if (req.action === "cancel_transcript") {
      const asset = await prisma.fileAsset.findUnique({
        where: { id: req.fileAssetId },
        select: { originalName: true },
      });
      meta.fileName = asset?.originalName ?? null;
      // Persist terminal FAILED state BEFORE releasing pool tracking so
      // pumpDatabaseQueue() cannot race to re-enqueue the cancelled row.
      await prisma.audioTranscript.updateMany({
        where: {
          fileAssetId: req.fileAssetId,
          status: { in: ["QUEUED", "PROCESSING"] },
        },
        data: {
          status: "FAILED",
          errorMessage: "CANCELLED_BY_ADMIN",
        },
      });
      phononPool.cancelQueuedFile(req.fileAssetId);
      summary = `Cancelled transcription job for ${meta.fileName ?? `file ${req.fileAssetId}`}.`;
      await recordAuditLog({
        actorId: admin.id,
        actorEmail: admin.email,
        action: "CANCEL_TRANSCRIPT",
        target: req.fileAssetId,
        details: summary,
      });
    } else if (req.action === "clear_failed_transcripts") {
      const res = await prisma.audioTranscript.deleteMany({
        where: { status: "FAILED" },
      });
      meta.clearedCount = res.count;
      summary = `Cleared ${res.count} failed transcription job record${res.count === 1 ? "" : "s"}.`;
      await recordAuditLog({
        actorId: admin.id,
        actorEmail: admin.email,
        action: "CLEAR_FAILED_TRANSCRIPTS",
        target: "transcription",
        details: summary,
      });
    } else if (req.action === "regenerate_all_transcripts") {
      const includeTeacherEdited = req.includeTeacherEdited === true;
      const res = await regenerateAllTranscripts({ includeTeacherEdited });
      meta.queuedCount = res.queued;
      meta.skippedActive = res.skippedActive;
      meta.skippedEdited = res.skippedEdited;
      meta.includeTeacherEdited = includeTeacherEdited;
      const skippedNote =
        res.skippedEdited > 0
          ? ` (${res.skippedEdited} manually edited preserved)`
          : includeTeacherEdited
            ? " (including manually edited transcripts)"
            : "";
      summary =
        res.queued > 0
          ? `Queued ${res.queued} transcript${res.queued === 1 ? "" : "s"} for regeneration${skippedNote}.`
          : res.skippedEdited > 0
            ? `No unedited transcripts to regenerate (${res.skippedEdited} manually edited preserved).`
            : "No completed or failed transcripts to regenerate.";
      if (res.queued > 0) {
        await recordAuditLog({
          actorId: admin.id,
          actorEmail: admin.email,
          action: "REGENERATE_ALL_TRANSCRIPTS",
          target: "transcription",
          details: `${summary} [includeTeacherEdited=${String(includeTeacherEdited)}, skippedEdited=${res.skippedEdited}, skippedActive=${res.skippedActive}]`,
        });
      }
    }

    const bypassDiskCache =
      req.action === "prune_tts_cache" || req.action === "prune_preview_cache";
    const snapshot = await getAdminStorageSnapshot({ bypassDiskCache });
    return NextResponse.json({
      ok: true,
      action: req.action,
      ...meta,
      summary,
      snapshot,
    });
  } catch (error) {
    return handleApiError(error);
  }
}
