import crypto from "node:crypto";
import fs from "node:fs";
import fsp from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { spawn, type ChildProcess } from "node:child_process";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import type { ReadableStream as WebReadableStream } from "node:stream/web";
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
const CONVERT_TIMEOUT_MS = 85_000;
const CONVERT_RESPONSE_WRITE_TIMEOUT_MS = 30_000;
const DRIVE_SOURCE_FETCH_TIMEOUT_MS = 60_000;
const MAX_CONCURRENT_CONVERSIONS = 2;
const MAX_CONCURRENT_PDF_OPTIMIZATIONS = 1;
const PDF_OPTIMIZE_TIMEOUT_MS = 180_000;
const PDF_OPTIMIZE_DRIVE_FETCH_TIMEOUT_MS = 180_000;
const PDF_OPTIMIZE_TMP_DIR = path.join(os.tmpdir(), "vibelms-pdf-opt");
const MAX_PDF_OPTIMIZE_BYTES = 300 * 1024 * 1024;
const PDF_OPTIMIZE_GDRIVE_THRESHOLD_BYTES = 5 * 1024 * 1024;

export const PDF_OPTIMIZE_THRESHOLD_BYTES =
  Math.max(1, Number(process.env.PDF_OPTIMIZE_THRESHOLD_MB ?? "15") || 15) * 1024 * 1024;

const MAX_PREVIEW_CACHE_BYTES =
  Math.max(100, Number(process.env.PREVIEW_CACHE_MAX_MB ?? "3000") || 3000) * 1024 * 1024;

interface PreviewRuntimeState {
  inflightConversions: Map<string, Promise<string>>;
  inflightPdfOptimizations: Map<string, Promise<string | null>>;
  lastPreviewPruneAt: number;
  activeConversions: number;
  waiters: Array<() => void>;
  activePdfOptimizations: number;
  pdfWaiters: Array<() => void>;
  activeChildProcs: Set<ChildProcess>;
  stopping: boolean;
  cachedGsBin?: string | null;
  cachedQpdfBin?: string | null;
}

const globalForPreview = globalThis as unknown as {
  __vibePreviewRuntimeState?: PreviewRuntimeState;
};

function getPreviewState(): PreviewRuntimeState {
  if (!globalForPreview.__vibePreviewRuntimeState) {
    globalForPreview.__vibePreviewRuntimeState = {
      inflightConversions: new Map<string, Promise<string>>(),
      inflightPdfOptimizations: new Map<string, Promise<string | null>>(),
      lastPreviewPruneAt: 0,
      activeConversions: 0,
      waiters: [],
      activePdfOptimizations: 0,
      pdfWaiters: [],
      activeChildProcs: new Set<ChildProcess>(),
      stopping: false,
    };
  }
  return globalForPreview.__vibePreviewRuntimeState;
}

/**
 * Terminates any active Ghostscript/qpdf child processes (used on SIGTERM/SIGINT).
 */
export function stopDocumentPreviewWorkers(): void {
  const state = getPreviewState();
  state.stopping = true;
  for (const proc of Array.from(state.activeChildProcs)) {
    if (proc.exitCode === null && proc.signalCode === null) {
      try {
        proc.kill("SIGTERM");
      } catch {}
      const killTimer = setTimeout(() => {
        if (proc.exitCode === null && proc.signalCode === null) {
          try {
            proc.kill("SIGKILL");
          } catch {}
        }
      }, 3_000);
      killTimer.unref?.();
      proc.once("exit", () => clearTimeout(killTimer));
    }
  }
  state.activeChildProcs.clear();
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

async function withPdfOptimizeSlot<T>(fn: () => Promise<T>): Promise<T> {
  const state = getPreviewState();
  if (state.activePdfOptimizations >= MAX_CONCURRENT_PDF_OPTIMIZATIONS) {
    await new Promise<void>((resolve) => {
      state.pdfWaiters.push(resolve);
    });
  }
  state.activePdfOptimizations += 1;
  try {
    return await fn();
  } finally {
    state.activePdfOptimizations -= 1;
    const next = state.pdfWaiters.shift();
    if (next) next();
  }
}

function findExecutable(envVar: string, candidates: string[]): string | null {
  const override = process.env[envVar]?.trim();
  if (override) {
    return fs.existsSync(/*turbopackIgnore: true*/ override) ? override : null;
  }
  for (const c of candidates) {
    if (fs.existsSync(/*turbopackIgnore: true*/ c)) return c;
  }
  return null;
}

function resolveGhostscriptBin(): string | null {
  const state = getPreviewState();
  if (state.cachedGsBin !== undefined) return state.cachedGsBin;
  state.cachedGsBin = findExecutable("GHOSTSCRIPT_BIN", ["/usr/bin/gs", "/usr/local/bin/gs"]);
  return state.cachedGsBin;
}

function resolveQpdfBin(): string | null {
  const state = getPreviewState();
  if (state.cachedQpdfBin !== undefined) return state.cachedQpdfBin;
  state.cachedQpdfBin = findExecutable("QPDF_BIN", ["/usr/bin/qpdf", "/usr/local/bin/qpdf"]);
  return state.cachedQpdfBin;
}

function runCommandWithTimeout(
  bin: string,
  args: string[],
  timeoutMs: number,
): Promise<{ ok: boolean; code: number | null; stderr: string }> {
  const state = getPreviewState();
  if (state.stopping) {
    return Promise.resolve({ ok: false, code: null, stderr: "Server shutting down" });
  }
  return new Promise((resolve) => {
    const useNice =
      process.platform !== "win32" && fs.existsSync(/*turbopackIgnore: true*/ "/usr/bin/nice");
    const cmd = useNice ? "/usr/bin/nice" : bin;
    const finalArgs = useNice ? ["-n", "10", bin, ...args] : args;

    const proc = spawn(/*turbopackIgnore: true*/ cmd, finalArgs, {
      stdio: ["ignore", "ignore", "pipe"],
      windowsHide: true,
    });
    state.activeChildProcs.add(proc);

    let stderr = "";
    proc.stderr?.on("data", (chunk) => {
      stderr = (stderr + String(chunk)).slice(-2000);
    });

    let settled = false;
    let timedOut = false;
    let killTimer: ReturnType<typeof setTimeout> | null = null;
    let exitFallbackTimer: ReturnType<typeof setTimeout> | null = null;

    const finish = (result: { ok: boolean; code: number | null; stderr: string }) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (killTimer) clearTimeout(killTimer);
      if (exitFallbackTimer) clearTimeout(exitFallbackTimer);
      state.activeChildProcs.delete(proc);
      resolve(result);
    };

    const timer = setTimeout(() => {
      if (settled) return;
      timedOut = true;
      try {
        proc.kill("SIGTERM");
      } catch {}
      killTimer = setTimeout(() => {
        if (proc.exitCode === null && proc.signalCode === null) {
          try {
            proc.kill("SIGKILL");
          } catch {}
        }
      }, 3_000);
      killTimer.unref?.();
      // Wait briefly for child exit before releasing the 1-slot semaphore so timed-out gs/qpdf
      // processes cannot overlap with the next job in RAM/temp space.
      exitFallbackTimer = setTimeout(() => {
        finish({ ok: false, code: null, stderr: "PDF optimization timed out" });
      }, 3_500);
      exitFallbackTimer.unref?.();
    }, timeoutMs);

    proc.on("error", (err) => {
      finish({
        ok: false,
        code: null,
        stderr: timedOut ? "PDF optimization timed out" : err.message,
      });
    });

    proc.on("close", (code) => {
      finish(
        timedOut
          ? { ok: false, code: null, stderr: "PDF optimization timed out" }
          : { ok: code === 0, code, stderr },
      );
    });
  });
}

async function isValidPdfFile(filePath: string): Promise<number> {
  try {
    const st = await fsp.stat(/*turbopackIgnore: true*/ filePath);
    if (!st.isFile() || st.size < 8) return 0;
    const fh = await fsp.open(/*turbopackIgnore: true*/ filePath, "r");
    try {
      const header = Buffer.alloc(4);
      const { bytesRead } = await fh.read(header, 0, 4, 0);
      if (bytesRead < 4 || header.toString("ascii") !== "%PDF") return 0;
      return st.size;
    } finally {
      await fh.close();
    }
  } catch {
    return 0;
  }
}

export async function sweepStalePreviewTmpFiles(maxAgeMs = 30 * 60_000): Promise<number> {
  const cutoff = Date.now() - maxAgeMs;
  let removed = 0;
  for (const dir of [getPreviewCacheDir(), PDF_OPTIMIZE_TMP_DIR]) {
    try {
      const names = await fsp.readdir(/*turbopackIgnore: true*/ dir).catch(() => []);
      for (const name of names) {
        if (dir === getPreviewCacheDir() && !name.endsWith(".tmp")) continue;
        const full = path.join(dir, name);
        const st = await fsp.stat(/*turbopackIgnore: true*/ full).catch(() => null);
        if (st && st.isFile() && st.mtimeMs < cutoff) {
          await fsp.unlink(/*turbopackIgnore: true*/ full).catch(() => {});
          removed++;
        }
      }
    } catch {
      // Non-fatal cleanup
    }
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
    const names = await fsp.readdir(/*turbopackIgnore: true*/ dir).catch(() => []);
    const pdfNames = names.filter((n) => n.endsWith(".pdf"));
    const entries: Array<{ full: string; size: number; mtimeMs: number }> = [];
    let total = 0;
    for (const name of pdfNames) {
      const full = path.join(dir, name);
      const st = await fsp.stat(/*turbopackIgnore: true*/ full).catch(() => null);
      if (!st) continue;
      total += st.size;
      entries.push({ full, size: st.size, mtimeMs: st.mtimeMs });
    }
    if (total <= MAX_PREVIEW_CACHE_BYTES) return;
    entries.sort((a, b) => a.mtimeMs - b.mtimeMs);
    for (const e of entries) {
      if (total <= MAX_PREVIEW_CACHE_BYTES * 0.8) break;
      await fsp.unlink(/*turbopackIgnore: true*/ e.full).catch(() => {});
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

export function isPdfDocument(fileName: string, mimeType: string): boolean {
  const baseMime = (mimeType || "").split(";")[0].trim().toLowerCase();
  if (baseMime === "application/pdf") return true;
  return path.extname(fileName || "").toLowerCase() === ".pdf";
}

export function isOfficeConvertibleDocument(fileName: string, mimeType: string): boolean {
  const ext = path.extname(fileName || "").toLowerCase();
  if (CONVERTIBLE_OFFICE_EXTS.has(ext)) return true;
  const baseMime = (mimeType || "").split(";")[0].trim().toLowerCase();
  return CONVERTIBLE_OFFICE_MIMES.has(baseMime);
}

export function isOptimizableLargePdf(asset: {
  originalName: string;
  mimeType: string;
  sizeBytes: number;
  storageProvider: string;
}): boolean {
  if (!isPdfDocument(asset.originalName, asset.mimeType)) return false;
  if (!Number.isFinite(asset.sizeBytes) || asset.sizeBytes <= 0) return false;
  if (asset.sizeBytes > MAX_PDF_OPTIMIZE_BYTES) return false;
  if (asset.storageProvider === "GDRIVE") {
    return asset.sizeBytes >= PDF_OPTIMIZE_GDRIVE_THRESHOLD_BYTES;
  }
  return asset.sizeBytes >= PDF_OPTIMIZE_THRESHOLD_BYTES;
}

export function getPreviewCacheDir(): string {
  return path.resolve(getUploadDir(), "previews");
}

export function getPreviewPdfPath(fileId: string, fingerprint: string): string {
  const safeId = fileId.replace(/[^A-Za-z0-9_-]/g, "");
  const safeFp = fingerprint.replace(/[^A-Za-z0-9_-]/g, "").slice(0, 32) || "v1";
  return path.join(getPreviewCacheDir(), `${safeId}-${safeFp}.pdf`);
}

export function getOptimizedPdfPreviewPath(fileId: string, fingerprint: string): string {
  const safeId = fileId.replace(/[^A-Za-z0-9_-]/g, "");
  const safeFp = fingerprint.replace(/[^A-Za-z0-9_-]/g, "").slice(0, 32) || "v1";
  return path.join(getPreviewCacheDir(), `${safeId}-${safeFp}-opt.pdf`);
}

export async function getCachedOptimizedPdfPreviewPath(asset: {
  id: string;
  checksum: string | null;
  sizeBytes: number;
}): Promise<string | null> {
  const cachePath = getOptimizedPdfPreviewPath(asset.id, asset.checksum ?? String(asset.sizeBytes));
  try {
    const st = await fsp.stat(/*turbopackIgnore: true*/ cachePath);
    if (st.isFile() && st.size > 0) return cachePath;
  } catch {
    // Cache miss
  }
  return null;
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

async function prepareSourceBlob(asset: {
  originalName: string;
  mimeType: string;
  storageProvider: string;
  storageKey: string;
}): Promise<{ blob: Blob; cleanup: () => Promise<void> }> {
  const mime = asset.mimeType || "application/octet-stream";
  const driveFileId = parseDriveStorageKey(asset.storageKey);
  if (asset.storageProvider === "GDRIVE" || driveFileId) {
    if (!driveFileId) {
      throw new DocumentPreviewError(404, "NOT_FOUND", "Cloud file reference is missing.");
    }
    const rawExt = path.extname(asset.originalName || "").toLowerCase();
    const safeExt = CONVERTIBLE_OFFICE_EXTS.has(rawExt) ? rawExt : ".bin";
    await fsp.mkdir(/*turbopackIgnore: true*/ PDF_OPTIMIZE_TMP_DIR, { recursive: true });
    const tmpSrc = path.join(PDF_OPTIMIZE_TMP_DIR, `office-${crypto.randomUUID()}${safeExt}`);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), DRIVE_SOURCE_FETCH_TIMEOUT_MS);
    try {
      let res: Response;
      try {
        res = await fetchDriveFileStream({
          driveFileId,
          signal: controller.signal,
        });
      } catch {
        throw new DocumentPreviewError(
          503,
          "SERVICE_UNAVAILABLE",
          "Timed out retrieving document from cloud storage. Please try again or download it.",
        );
      }
      if (!res.ok || !res.body) {
        throw new DocumentPreviewError(
          res.status === 404 ? 404 : 502,
          res.status === 404 ? "NOT_FOUND" : "CONVERSION_FAILED",
          "Could not retrieve document from cloud storage.",
        );
      }
      const nodeStream = Readable.fromWeb(res.body as unknown as WebReadableStream);
      let streamedBytes = 0;
      const boundedStream = Readable.from(
        (async function* () {
          for await (const chunk of nodeStream) {
            const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk as Uint8Array);
            streamedBytes += buf.byteLength;
            if (streamedBytes > MAX_CONVERT_BYTES) {
              nodeStream.destroy();
              throw new DocumentPreviewError(
                413,
                "TOO_LARGE",
                "This document is too large to generate an inline preview. Please download it instead.",
              );
            }
            yield buf;
          }
        })(),
      );
      await pipeline(boundedStream, fs.createWriteStream(/*turbopackIgnore: true*/ tmpSrc), {
        signal: controller.signal,
      });
      const blob = await fs.openAsBlob(/*turbopackIgnore: true*/ tmpSrc, { type: mime });
      return {
        blob,
        cleanup: async () => {
          await fsp.unlink(/*turbopackIgnore: true*/ tmpSrc).catch(() => {});
        },
      };
    } catch (err) {
      await fsp.unlink(/*turbopackIgnore: true*/ tmpSrc).catch(() => {});
      if (err instanceof DocumentPreviewError) throw err;
      throw new DocumentPreviewError(
        503,
        "SERVICE_UNAVAILABLE",
        "Timed out retrieving document from cloud storage. Please try again or download it.",
      );
    } finally {
      clearTimeout(timer);
    }
  }

  const absPath = fileStorage.getAbsolutePath?.(asset.storageKey);
  if (!absPath) {
    throw new DocumentPreviewError(404, "NOT_FOUND", "Document file missing.");
  }
  try {
    const st = await fsp.stat(/*turbopackIgnore: true*/ absPath);
    if (!st.isFile()) {
      throw new DocumentPreviewError(404, "NOT_FOUND", "Document file missing on disk.");
    }
    if (st.size > MAX_CONVERT_BYTES) {
      throw new DocumentPreviewError(
        413,
        "TOO_LARGE",
        "This document is too large to generate an inline preview. Please download it instead.",
      );
    }
    return {
      blob: await fs.openAsBlob(/*turbopackIgnore: true*/ absPath, { type: mime }),
      cleanup: async () => {},
    };
  } catch (err) {
    if (err instanceof DocumentPreviewError) throw err;
    throw new DocumentPreviewError(404, "NOT_FOUND", "Document file missing on disk.");
  }
}

async function materializePdfSourceToDisk(asset: {
  storageProvider: string;
  storageKey: string;
}): Promise<{ localPath: string; cleanup: () => Promise<void> } | null> {
  const driveFileId = parseDriveStorageKey(asset.storageKey);
  if (asset.storageProvider === "GDRIVE" || driveFileId) {
    if (!driveFileId) return null;
    await fsp.mkdir(/*turbopackIgnore: true*/ PDF_OPTIMIZE_TMP_DIR, { recursive: true });
    const tmpSrc = path.join(PDF_OPTIMIZE_TMP_DIR, `src-${crypto.randomUUID()}.pdf`);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), PDF_OPTIMIZE_DRIVE_FETCH_TIMEOUT_MS);
    try {
      const res = await fetchDriveFileStream({ driveFileId, signal: controller.signal });
      if (!res.ok || !res.body) return null;
      const nodeStream = Readable.fromWeb(res.body as unknown as WebReadableStream);
      await pipeline(nodeStream, fs.createWriteStream(/*turbopackIgnore: true*/ tmpSrc), {
        signal: controller.signal,
      });
    } catch {
      await fsp.unlink(/*turbopackIgnore: true*/ tmpSrc).catch(() => {});
      return null;
    } finally {
      clearTimeout(timer);
    }
    return {
      localPath: tmpSrc,
      cleanup: async () => {
        await fsp.unlink(/*turbopackIgnore: true*/ tmpSrc).catch(() => {});
      },
    };
  }

  const absPath = fileStorage.getAbsolutePath?.(asset.storageKey);
  if (!absPath) return null;
  const exists = await fsp
    .stat(/*turbopackIgnore: true*/ absPath)
    .then((s) => s.isFile())
    .catch(() => false);
  if (!exists) return null;
  return { localPath: absPath, cleanup: async () => {} };
}

async function runPdfOptimization(
  asset: {
    id: string;
    originalName: string;
    mimeType: string;
    sizeBytes: number;
    storageProvider: string;
    storageKey: string;
  },
  cachePath: string,
): Promise<string | null> {
  const gsBin = resolveGhostscriptBin();
  const qpdfBin = resolveQpdfBin();
  if (!gsBin && !qpdfBin) return null;

  const materialized = await materializePdfSourceToDisk(asset);
  if (!materialized) return null;

  await fsp.mkdir(path.dirname(cachePath), { recursive: true });
  const runId = `${process.pid}.${Date.now()}.${crypto.randomUUID().slice(0, 6)}`;
  const gsTmp = `${cachePath}.${runId}.gs.tmp`;
  const finalTmp = `${cachePath}.${runId}.tmp`;

  try {
    let candidatePath: string | null = null;
    let candidateSize = 0;

    if (gsBin) {
      const gsRes = await runCommandWithTimeout(
        gsBin,
        [
          "-sDEVICE=pdfwrite",
          "-dCompatibilityLevel=1.5",
          "-dPDFSETTINGS=/ebook",
          "-dDownsampleColorImages=true",
          "-dColorImageResolution=150",
          "-dDownsampleGrayImages=true",
          "-dGrayImageResolution=150",
          "-dDownsampleMonoImages=true",
          "-dMonoImageResolution=300",
          ...(!qpdfBin ? ["-dFastWebView=true"] : []),
          "-dNOPAUSE",
          "-dQUIET",
          "-dBATCH",
          `-sOutputFile=${gsTmp}`,
          materialized.localPath,
        ],
        PDF_OPTIMIZE_TIMEOUT_MS,
      );
      if (gsRes.ok) {
        const gsSize = await isValidPdfFile(gsTmp);
        // Accept Ghostscript output if valid and not bloated relative to original
        if (gsSize > 0 && gsSize <= asset.sizeBytes * 1.02) {
          candidatePath = gsTmp;
          candidateSize = gsSize;
        }
      }
    }

    // Linearize via qpdf (either over the compressed Ghostscript PDF or directly over the original if gs wasn't smaller/available)
    if (qpdfBin) {
      const qpdfInput = candidatePath ?? materialized.localPath;
      const qpdfRes = await runCommandWithTimeout(
        qpdfBin,
        ["--linearize", "--object-streams=generate", qpdfInput, finalTmp],
        PDF_OPTIMIZE_TIMEOUT_MS,
      );
      const qpdfSize = qpdfRes.ok ? await isValidPdfFile(finalTmp) : 0;
      if (qpdfSize > 0) {
        candidatePath = finalTmp;
        candidateSize = qpdfSize;
      }
    }

    if (!candidatePath || candidateSize <= 0) {
      return null;
    }

    // For local files that didn't shrink meaningfully and weren't qpdf-linearized, skip caching duplicate bytes
    if (
      asset.storageProvider !== "GDRIVE" &&
      !qpdfBin &&
      candidateSize >= asset.sizeBytes * 0.92
    ) {
      return null;
    }

    if (candidatePath !== finalTmp) {
      await fsp.rename(/*turbopackIgnore: true*/ candidatePath, finalTmp);
    }
    await fsp.rename(/*turbopackIgnore: true*/ finalTmp, cachePath);
    console.info(
      `[PDF-Opt] Cached web-optimized preview for ${asset.originalName}: ${(asset.sizeBytes / (1024 * 1024)).toFixed(1)} MB -> ${(candidateSize / (1024 * 1024)).toFixed(1)} MB`,
    );
    void prunePreviewCacheIfNeeded();
    return cachePath;
  } catch (err) {
    console.warn(`[PDF-Opt] Failed optimizing ${asset.id}:`, err);
    return null;
  } finally {
    await fsp.unlink(/*turbopackIgnore: true*/ gsTmp).catch(() => {});
    await fsp.unlink(/*turbopackIgnore: true*/ finalTmp).catch(() => {});
    await materialized.cleanup().catch(() => {});
  }
}

/**
 * Fire-and-forget background optimization (150 DPI screen downsampling + Fast Web View linearization)
 * for large PDFs so repeated views stream instantly from local NVMe while Download preserves the original.
 */
export function prewarmOptimizedPdfPreview(asset: {
  id: string;
  originalName: string;
  mimeType: string;
  sizeBytes: number;
  checksum: string | null;
  storageProvider: string;
  storageKey: string;
}): void {
  if (!isOptimizableLargePdf(asset)) return;
  if (!resolveGhostscriptBin() && !resolveQpdfBin()) return;

  const cachePath = getOptimizedPdfPreviewPath(asset.id, asset.checksum ?? String(asset.sizeBytes));
  const { inflightPdfOptimizations } = getPreviewState();
  if (inflightPdfOptimizations.has(cachePath)) return;

  const promise = withPdfOptimizeSlot(async () => {
    try {
      const info = await fsp.stat(/*turbopackIgnore: true*/ cachePath);
      if (info.isFile() && info.size > 0) return cachePath;
    } catch {
      // Proceed to optimize
    }
    return runPdfOptimization(asset, cachePath);
  })
    .catch(() => null)
    .finally(() => {
      inflightPdfOptimizations.delete(cachePath);
    });

  inflightPdfOptimizations.set(cachePath, promise);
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

  const source = await prepareSourceBlob(asset);
  const ext = path.extname(asset.originalName || "").toLowerCase() || ".docx";
  const safeUploadName = `document${ext}`;

  const form = new FormData();
  form.append("files", source.blob, safeUploadName);
  // Compress embedded images to screen-friendly 150 DPI JPEG so large slide decks render quickly
  form.append("losslessImageCompression", "false");
  form.append("quality", "85");
  form.append("reduceImageResolution", "true");
  form.append("maxImageResolution", "150");

  const convertController = new AbortController();
  const convertTimer = setTimeout(() => convertController.abort(), CONVERT_TIMEOUT_MS);

  let res: Response;
  try {
    try {
      res = await fetch(`${gotenbergUrl}/forms/libreoffice/convert`, {
        method: "POST",
        body: form,
        signal: convertController.signal,
      });
    } catch {
      throw new DocumentPreviewError(
        503,
        "SERVICE_UNAVAILABLE",
        "Document preview service is currently unavailable. Please download the file to view it.",
      );
    } finally {
      clearTimeout(convertTimer);
    }

    if (!res.ok || !res.body) {
      throw new DocumentPreviewError(
        502,
        "CONVERSION_FAILED",
        "Could not generate a preview for this document. Please download it instead.",
      );
    }

    await fsp.mkdir(/*turbopackIgnore: true*/ path.dirname(cachePath), { recursive: true });
    const tmpPath = `${cachePath}.${process.pid}.${Date.now()}.${crypto.randomUUID().slice(0, 6)}.tmp`;
    const writeSignal = AbortSignal.timeout(CONVERT_RESPONSE_WRITE_TIMEOUT_MS);
    const onWriteAbort = () => convertController.abort();
    writeSignal.addEventListener("abort", onWriteAbort, { once: true });
    try {
      const nodeStream = Readable.fromWeb(res.body as unknown as WebReadableStream);
      await pipeline(nodeStream, fs.createWriteStream(/*turbopackIgnore: true*/ tmpPath), {
        signal: writeSignal,
      });
      const validSize = await isValidPdfFile(tmpPath);
      if (validSize <= 0) {
        throw new DocumentPreviewError(
          502,
          "CONVERSION_FAILED",
          "Preview conversion produced an invalid document.",
        );
      }
      await fsp.rename(/*turbopackIgnore: true*/ tmpPath, cachePath);
    } catch (err) {
      await fsp.unlink(/*turbopackIgnore: true*/ tmpPath).catch(() => {});
      if (err instanceof DocumentPreviewError) throw err;
      throw new DocumentPreviewError(
        503,
        "SERVICE_UNAVAILABLE",
        "Document preview service is currently unavailable. Please download the file to view it.",
      );
    } finally {
      writeSignal.removeEventListener("abort", onWriteAbort);
    }
  } finally {
    await source.cleanup().catch(() => {});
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
    const info = await fsp.stat(/*turbopackIgnore: true*/ cachePath);
    if (info.size > 0) return cachePath;
  } catch {
    // Cache miss — proceed to convert
  }

  const { inflightConversions } = getPreviewState();
  const existing = inflightConversions.get(cachePath);
  if (existing) return existing;

  const promise = withConversionSlot(async () => {
    try {
      const info = await fsp.stat(/*turbopackIgnore: true*/ cachePath);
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

/**
 * Unified upload pre-warmer: converts Office documents via Gotenberg and
 * optimizes/linearizes large PDFs in the background onto local NVMe cache.
 */
export function prewarmDocumentPreview(asset: {
  id: string;
  originalName: string;
  mimeType: string;
  sizeBytes: number;
  checksum: string | null;
  storageProvider: string;
  storageKey: string;
}): void {
  if (isOfficeConvertibleDocument(asset.originalName, asset.mimeType)) {
    prewarmOfficePdfPreview(asset);
    return;
  }
  if (isOptimizableLargePdf(asset)) {
    prewarmOptimizedPdfPreview(asset);
  }
}

export async function deleteCachedPreviewsForFile(fileId: string): Promise<void> {
  const safeId = fileId.replace(/[^A-Za-z0-9_-]/g, "");
  if (!safeId) return;
  try {
    const dir = getPreviewCacheDir();
    const entries = await fsp.readdir(/*turbopackIgnore: true*/ dir).catch(() => []);
    for (const entry of entries) {
      if (entry.startsWith(`${safeId}-`) && entry.endsWith(".pdf")) {
        await fsp.unlink(/*turbopackIgnore: true*/ path.join(dir, entry)).catch(() => {});
      }
    }
  } catch {
    // Non-fatal cleanup
  }
}
