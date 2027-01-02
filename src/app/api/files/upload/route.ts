import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireUserApi, handleApiError } from "@/lib/auth/guards";
import {
  checkUploadContentLength,
  fileStorage,
  parseAndSaveBusboyUpload,
} from "@/lib/storage/local";
import { prewarmDocumentPreview } from "@/lib/storage/document-preview";
import { maybeAutoEnqueueFileTranscription } from "@/lib/asr/phonon-pool";
import { cleanUploadedFileName } from "@/lib/materials/helpers";
import { getSiteSettings } from "@/lib/settings/site-settings";
import { checkRateLimit } from "@/lib/security/rate-limit";
import {
  csrfOriginMismatchResponse,
  isSameOriginApiMutation,
} from "@/lib/security/origin";

const ALLOWED_CATEGORIES: ReadonlySet<string> = new Set([
  "AUDIO",
  "VIDEO",
  "IMAGE",
  "DOCUMENT",
  "SPEAKING_RECORDING",
  "CORRECTED_FILE",
]);

const NO_STORE_HEADERS = { "Cache-Control": "private, no-store" } as const;

export async function POST(request: Request) {
  if (!isSameOriginApiMutation(request)) {
    return csrfOriginMismatchResponse();
  }

  let storedKeyToCleanup: string | null = null;
  try {
    const user = await requireUserApi();
    const limit = checkRateLimit(`upload:${user.id}`, 30, 10 * 60_000);
    if (!limit.allowed) {
      return NextResponse.json(
        { error: "Upload rate limit reached. Please wait a minute." },
        {
          status: 429,
          headers: {
            ...NO_STORE_HEADERS,
            "Retry-After": String(limit.retryAfterSec),
          },
        },
      );
    }

    const settings = await getSiteSettings();
    const maxBytes = settings.maxUploadSizeMb * 1024 * 1024;
    const clCheck = checkUploadContentLength(request, maxBytes);
    if (!clCheck.ok) {
      return NextResponse.json(
        { error: clCheck.error },
        { status: clCheck.status, headers: NO_STORE_HEADERS },
      );
    }

    const saved = await parseAndSaveBusboyUpload({
      request,
      maxBytes,
      allowSvg: user.role === "ADMIN",
      allowedCategories: ALLOWED_CATEGORIES,
      userRole: user.role,
    });
    if (!saved.ok) {
      return NextResponse.json(
        { error: saved.error },
        { status: saved.status, headers: NO_STORE_HEADERS },
      );
    }

    storedKeyToCleanup = saved.storageKey;

    const asset = await prisma.fileAsset.create({
      data: {
        uploaderId: user.id,
        category: saved.category,
        originalName: cleanUploadedFileName(saved.originalName),
        storageKey: saved.storageKey,
        mimeType: saved.normalizedMime,
        sizeBytes: saved.sizeBytes,
        durationSec: saved.durationSec,
        checksum: saved.checksum,
      },
      select: {
        id: true,
        category: true,
        originalName: true,
        mimeType: true,
        sizeBytes: true,
        durationSec: true,
        createdAt: true,
      },
    });
    storedKeyToCleanup = null;

    if (saved.category === "DOCUMENT") {
      prewarmDocumentPreview({
        id: asset.id,
        originalName: asset.originalName,
        mimeType: asset.mimeType,
        sizeBytes: asset.sizeBytes,
        checksum: saved.checksum,
        storageProvider: "LOCAL",
        storageKey: saved.storageKey,
      });
    }

    const transcriptQueued =
      user.role !== "STUDENT" &&
      (saved.category === "AUDIO" || saved.category === "VIDEO")
        ? await maybeAutoEnqueueFileTranscription(asset.id, {
            category: saved.category,
            autoTranscribe: saved.autoTranscribe,
            transcriptionEnabled: settings.enableAudioTranscription,
          })
        : false;

    return NextResponse.json(
      { file: asset, url: `/api/files/${asset.id}`, transcriptQueued },
      { status: 201, headers: NO_STORE_HEADERS },
    );
  } catch (error) {
    if (storedKeyToCleanup) {
      await fileStorage.delete(storedKeyToCleanup).catch(() => {});
    }
    return handleApiError(error);
  }
}
