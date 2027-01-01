import fsp from "node:fs/promises";
import path from "node:path";
import { getUploadDir } from "@/lib/env";
import { fileStorage } from "./local";
import { fetchDriveFileStream, parseDriveStorageKey } from "./gdrive";

const CONVERTIBLE_OFFICE_EXTS = new Set([".docx", ".pptx", ".xlsx", ".doc", ".ppt", ".xls"]);

const CONVERTIBLE_OFFICE_MIMES = new Set([
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "application/msword",
  "application/vnd.ms-powerpoint",
  "application/vnd.ms-excel",
]);

const MAX_CONVERT_BYTES = 100 * 1024 * 1024; // 100 MB safety cap for Office-to-PDF conversion
const CONVERT_TIMEOUT_MS = 55_000;
const DRIVE_SOURCE_FETCH_TIMEOUT_MS = 30_000;
const MAX_CONCURRENT_CONVERSIONS = 2;
const MAX_PREVIEW_CACHE_BYTES =
  Math.max(100, Number(process.env.PREVIEW_CACHE_MAX_MB ?? "1000")) * 1024 * 1024;

interface PreviewRuntimeState {
  inflightConversions: Map<string, Promise<string>>;
  lastPreviewPruneAt: number;
  activeConversions: number;
  waiters: Array<() => void>;
}

const globalForPreview = globalThis as unknown as {
  __vibePreviewRuntimeState?: PreviewRuntimeState;
};

function getPreviewState(): PreviewRuntimeState {
  if (!globalForPreview.__vibePreviewRuntimeState) {
    globalForPreview.__vibePreviewRuntimeState = {
      inflightConversions: new Map<string, Promise<string>>(),
      lastPreviewPruneAt: 0,
      activeConversions: 0,
      waiters: [],
    };
  }
  return globalForPreview.__vibePreviewRuntimeState;
}

async function withConversionSlot<T>(fn: () => Promise<T>): Promise<T> {
  const state = getPreviewState();
  if (state.activeConversions >= MAX_CONCURRENT_CONVERSIONS) {
    await new Promise<void>((resolve) => {
      state.waiters.push(resolve);
    });
  }
  state.activeConversions += 1;
  try {
    return await fn();
  } finally {
    state.activeConversions -= 1;
    const next = state.waiters.shift();
    if (next) next();
  }
}

export async function sweepStalePreviewTmpFiles(maxAgeMs = 30 * 60_000): Promise<number> {
  const dir = getPreviewCacheDir();
  const cutoff = Date.now() - maxAgeMs;
  let removed = 0;
  try {
    const names = await fsp.readdir(dir).catch(() => []);
    for (const name of names) {
      if (!name.endsWith(".tmp")) continue;
      const full = path.join(dir, name);
      const st = await fsp.stat(full).catch(() => null);
      if (st && st.mtimeMs < cutoff) {
        await fsp.unlink(full).catch(() => {});
        removed++;
      }
    }
  } catch {
    // Non-fatal cleanup
  }
  return removed;
}

async function prunePreviewCacheIfNeeded(): Promise<void> {
  const state = getPreviewState();
  const now = Date.now();
  if (now - state.lastPreviewPruneAt < 30 * 60_000) return;
  state.lastPreviewPruneAt = now;
  try {
    await sweepStalePreviewTmpFiles(30 * 60_000);
    const dir = getPreviewCacheDir();
    const names = await fsp.readdir(dir).catch(() => []);
    const pdfNames = names.filter((n) => n.endsWith(".pdf"));
    const entries: Array<{ full: string; size: number; mtimeMs: number }> = [];
    let total = 0;
    for (const name of pdfNames) {
      const full = path.join(dir, name);
      const st = await fsp.stat(full).catch(() => null);
      if (!st) continue;
      total += st.size;
      entries.push({ full, size: st.size, mtimeMs: st.mtimeMs });
    }
    if (total <= MAX_PREVIEW_CACHE_BYTES) return;
    entries.sort((a, b) => a.mtimeMs - b.mtimeMs);
    for (const e of entries) {
      if (total <= MAX_PREVIEW_CACHE_BYTES * 0.8) break;
      await fsp.unlink(e.full).catch(() => {});
      total -= e.size;
    }
  } catch {
    // Non-fatal cache maintenance
  }
}

export function getGotenbergUrl(): string | null {
  const raw = process.env.GOTENBERG_URL?.trim();
  if (!raw) return null;
  return raw.replace(/\/+$/, "");
}

export function isOfficeConvertibleDocument(fileName: string, mimeType: string): boolean {
  const ext = path.extname(fileName || "").toLowerCase();
  if (CONVERTIBLE_OFFICE_EXTS.has(ext)) return true;
  const baseMime = (mimeType || "").split(";")[0].trim().toLowerCase();
  return CONVERTIBLE_OFFICE_MIMES.has(baseMime);
}

export function getPreviewCacheDir(): string {
  return path.resolve(getUploadDir(), "previews");
}

export function getPreviewPdfPath(fileId: string, fingerprint: string): string {
  const safeId = fileId.replace(/[^A-Za-z0-9_-]/g, "");
  const safeFp = fingerprint.replace(/[^A-Za-z0-9_-]/g, "").slice(0, 32) || "v1";
  return path.join(getPreviewCacheDir(), `${safeId}-${safeFp}.pdf`);
}

export class DocumentPreviewError extends Error {
  constructor(
    public readonly status: 400 | 404 | 413 | 502 | 503,
    public readonly code:
      | "UNSUPPORTED"
      | "NOT_FOUND"
      | "TOO_LARGE"
      | "SERVICE_UNAVAILABLE"
      | "CONVERSION_FAILED",
    message: string,
  ) {
    super(message);
  }
}

async function readSourceBytes(asset: {
  storageProvider: string;
  storageKey: string;
}): Promise<Buffer> {
  const driveFileId = parseDriveStorageKey(asset.storageKey);
  if (asset.storageProvider === "GDRIVE" || driveFileId) {
    if (!driveFileId) {
      throw new DocumentPreviewError(404, "NOT_FOUND", "Cloud file reference is missing.");
    }
    let res: Response;
    try {
      res = await fetchDriveFileStream({
        driveFileId,
        signal: AbortSignal.timeout(DRIVE_SOURCE_FETCH_TIMEOUT_MS),
      });
    } catch {
      throw new DocumentPreviewError(
        503,
        "SERVICE_UNAVAILABLE",
        "Timed out retrieving document from cloud storage. Please try again or download it.",
      );
    }
    if (!res.ok) {
      throw new DocumentPreviewError(
        res.status === 404 ? 404 : 502,
        res.status === 404 ? "NOT_FOUND" : "CONVERSION_FAILED",
        "Could not retrieve document from cloud storage.",
      );
    }
    return Buffer.from(await res.arrayBuffer());
  }

  const absPath = fileStorage.getAbsolutePath?.(asset.storageKey);
  if (!absPath) {
    throw new DocumentPreviewError(404, "NOT_FOUND", "Document file missing.");
  }
  try {
    return await fsp.readFile(absPath);
  } catch {
    throw new DocumentPreviewError(404, "NOT_FOUND", "Document file missing on disk.");
  }
}

async function runGotenbergConversion(
  asset: {
    id: string;
    originalName: string;
    mimeType: string;
    sizeBytes: number;
    storageProvider: string;
    storageKey: string;
  },
  cachePath: string,
): Promise<string> {
  const gotenbergUrl = getGotenbergUrl();
  if (!gotenbergUrl) {
    throw new DocumentPreviewError(
      503,
      "SERVICE_UNAVAILABLE",
      "Document preview conversion service is not configured.",
    );
  }

  if (asset.sizeBytes > MAX_CONVERT_BYTES) {
    throw new DocumentPreviewError(
      413,
      "TOO_LARGE",
      "This document is too large to generate an inline preview. Please download it instead.",
    );
  }

  const sourceBuf = await readSourceBytes(asset);
  const ext = path.extname(asset.originalName || "").toLowerCase() || ".docx";
  const safeUploadName = `document${ext}`;

  const form = new FormData();
  form.append(
    "files",
    new Blob([new Uint8Array(sourceBuf)], { type: asset.mimeType || "application/octet-stream" }),
    safeUploadName,
  );

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), CONVERT_TIMEOUT_MS);

  let res: Response;
  try {
    res = await fetch(`${gotenbergUrl}/forms/libreoffice/convert`, {
      method: "POST",
      body: form,
      signal: controller.signal,
    });
  } catch {
    throw new DocumentPreviewError(
      503,
      "SERVICE_UNAVAILABLE",
      "Document preview service is currently unavailable. Please download the file to view it.",
    );
  } finally {
    clearTimeout(timeout);
  }

  if (!res.ok) {
    throw new DocumentPreviewError(
      502,
      "CONVERSION_FAILED",
      "Could not generate a preview for this document. Please download it instead.",
    );
  }

  const pdfBuf = Buffer.from(await res.arrayBuffer());
  if (pdfBuf.length < 4 || pdfBuf.subarray(0, 4).toString("ascii") !== "%PDF") {
    throw new DocumentPreviewError(
      502,
      "CONVERSION_FAILED",
      "Preview conversion produced an invalid document.",
    );
  }

  await fsp.mkdir(path.dirname(cachePath), { recursive: true });
  const tmpPath = `${cachePath}.${process.pid}.${Date.now()}.tmp`;
  try {
    await fsp.writeFile(tmpPath, pdfBuf);
    await fsp.rename(tmpPath, cachePath);
  } catch (err) {
    await fsp.unlink(tmpPath).catch(() => {});
    throw err;
  }
  void prunePreviewCacheIfNeeded();
  return cachePath;
}

/**
 * Returns the cached PDF preview path for an Office document (.docx / .pptx / .xlsx),
 * converting via Gotenberg once, bounded by a 2-slot concurrency semaphore and
 * deduplicating concurrent requests for the same file.
 */
export async function getOrCreateOfficePdfPreview(asset: {
  id: string;
  originalName: string;
  mimeType: string;
  sizeBytes: number;
  checksum: string | null;
  storageProvider: string;
  storageKey: string;
}): Promise<string> {
  if (!isOfficeConvertibleDocument(asset.originalName, asset.mimeType)) {
    throw new DocumentPreviewError(
      400,
      "UNSUPPORTED",
      "Inline conversion is only supported for Word, PowerPoint, and Excel documents.",
    );
  }

  const cachePath = getPreviewPdfPath(asset.id, asset.checksum ?? String(asset.sizeBytes));
  try {
    const info = await fsp.stat(cachePath);
    if (info.size > 0) return cachePath;
  } catch {
    // Cache miss — proceed to convert
  }

  const { inflightConversions } = getPreviewState();
  const existing = inflightConversions.get(cachePath);
  if (existing) return existing;

  const promise = withConversionSlot(async () => {
    // Re-check disk cache after waiting for a semaphore slot in case another conversion just finished.
    try {
      const info = await fsp.stat(cachePath);
      if (info.size > 0) return cachePath;
    } catch {
      // Proceed to convert
    }
    return runGotenbergConversion(asset, cachePath);
  }).finally(() => {
    inflightConversions.delete(cachePath);
  });
  inflightConversions.set(cachePath, promise);
  return promise;
}

/**
 * Fire-and-forget background pre-conversion triggered on Office document upload
 * so the first click on View opens immediately from disk cache.
 */
export function prewarmOfficePdfPreview(asset: {
  id: string;
  originalName: string;
  mimeType: string;
  sizeBytes: number;
  checksum: string | null;
  storageProvider: string;
  storageKey: string;
}): void {
  if (!getGotenbergUrl()) return;
  if (!isOfficeConvertibleDocument(asset.originalName, asset.mimeType)) return;
  if (asset.sizeBytes > MAX_CONVERT_BYTES) return;
  void getOrCreateOfficePdfPreview(asset).catch(() => {
    // Non-fatal background warm-up; live View will retry on demand
  });
}

export async function deleteCachedPreviewsForFile(fileId: string): Promise<void> {
  const safeId = fileId.replace(/[^A-Za-z0-9_-]/g, "");
  if (!safeId) return;
  try {
    const dir = getPreviewCacheDir();
    const entries = await fsp.readdir(dir).catch(() => []);
    for (const entry of entries) {
      if (entry.startsWith(`${safeId}-`) && entry.endsWith(".pdf")) {
        await fsp.unlink(path.join(dir, entry)).catch(() => {});
      }
    }
  } catch {
    // Non-fatal cleanup
  }
}
