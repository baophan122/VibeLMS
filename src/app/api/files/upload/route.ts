import path from "node:path";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireUserApi, readFormData, handleApiError, AuthError } from "@/lib/auth/guards";
import {
  checkUploadContentLength,
  fileStorage,
  saveStreamedLocalUpload,
} from "@/lib/storage/local";
import { prewarmDocumentPreview } from "@/lib/storage/document-preview";
import { getSiteSettings } from "@/lib/settings/site-settings";
import { checkRateLimit } from "@/lib/security/rate-limit";
import type { FileCategory } from "@/lib/storage/types";

const ALLOWED_CATEGORIES: ReadonlySet<string> = new Set([
  "AUDIO",
  "VIDEO",
  "IMAGE",
  "DOCUMENT",
  "SPEAKING_RECORDING",
  "CORRECTED_FILE",
]);

export async function POST(request: Request) {
  let storedKeyToCleanup: string | null = null;
  try {
    const user = await requireUserApi();
    const limit = checkRateLimit(`upload:${user.id}`, 30, 10 * 60_000);
    if (!limit.allowed) {
      return NextResponse.json(
        { error: "Upload rate limit reached. Please wait a minute." },
        { status: 429, headers: { "Retry-After": String(limit.retryAfterSec) } },
      );
    }

    const settings = await getSiteSettings();
    const maxBytes = settings.maxUploadSizeMb * 1024 * 1024;
    const clCheck = checkUploadContentLength(request, maxBytes);
    if (!clCheck.ok) {
      return NextResponse.json({ error: clCheck.error }, { status: clCheck.status });
    }

    const formData = await readFormData(request);
    const file = formData.get("file");
    const rawCategory = String(formData.get("category") ?? "DOCUMENT").toUpperCase();
    const durationRaw = formData.get("durationSec");

    if (!ALLOWED_CATEGORIES.has(rawCategory)) {
      throw new AuthError(400, "Invalid file category");
    }
    const category = rawCategory as FileCategory;

    // Only teachers/admins may upload curriculum audio, video, or corrected files
    if (
      (category === "AUDIO" || category === "VIDEO" || category === "CORRECTED_FILE") &&
      user.role === "STUDENT"
    ) {
      throw new AuthError(403, "Only teachers or admins can upload this file category");
    }

    if (!(file instanceof File)) {
      throw new AuthError(400, "Missing file field in multipart request");
    }

    const saved = await saveStreamedLocalUpload({
      category,
      file,
      maxBytes,
      allowSvg: user.role === "ADMIN",
    });
    if (!saved.ok) {
      return NextResponse.json({ error: saved.error }, { status: saved.status });
    }

    storedKeyToCleanup = saved.storageKey;
    const durationSec = durationRaw ? Number(durationRaw) : null;

    const asset = await prisma.fileAsset.create({
      data: {
        uploaderId: user.id,
        category,
        originalName: path.basename(file.name).slice(0, 200),
        storageKey: saved.storageKey,
        mimeType: saved.normalizedMime,
        sizeBytes: saved.sizeBytes,
        durationSec:
          durationSec != null && Number.isFinite(durationSec) && durationSec >= 0
            ? durationSec
            : null,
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

    if (category === "DOCUMENT") {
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

    return NextResponse.json({ file: asset, url: `/api/files/${asset.id}` }, { status: 201 });
  } catch (error) {
    if (storedKeyToCleanup) {
      await fileStorage.delete(storedKeyToCleanup).catch(() => {});
    }
    return handleApiError(error);
  }
}
