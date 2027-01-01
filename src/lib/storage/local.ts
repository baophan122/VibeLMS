import crypto from "node:crypto";
import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import { getUploadDir } from "@/lib/env";
import { deleteDriveFile, parseDriveStorageKey } from "./gdrive";
import type { FileCategory, FileStorageProvider, StoredFileInfo } from "./types";
import {
  FILE_CATEGORY_RULES,
  inferMimeFromExt,
  resolveSafeStoragePath,
  validateUploadHeader,
} from "./validation";

const MB = 1024 * 1024;
const DEFAULT_MULTIPART_OVERHEAD_BYTES = 2 * MB;

export interface StreamedLocalUploadResult {
  ok: true;
  storageKey: string;
  sizeBytes: number;
  checksum: string;
  safeExt: string;
  normalizedMime: string;
}

export interface StreamedLocalUploadError {
  ok: false;
  error: string;
  status: 400 | 413;
}

export type StreamedLocalUploadOutcome =
  | StreamedLocalUploadResult
  | StreamedLocalUploadError;

/**
 * Pre-checks Content-Length before calling `request.formData()` so oversized
 * multipart uploads are rejected immediately without buffering in RAM.
 */
export function checkUploadContentLength(
  request: Request,
  maxBytes: number,
  overheadBytes = DEFAULT_MULTIPART_OVERHEAD_BYTES,
): { ok: true } | { ok: false; error: string; status: 413 } {
  const raw = request.headers.get("content-length");
  if (!raw) return { ok: true };
  const declared = Number(raw);
  if (!Number.isFinite(declared) || declared < 0) return { ok: true };
  if (declared > maxBytes + overheadBytes) {
    const maxMb = Math.max(1, Math.round(maxBytes / MB));
    return {
      ok: false,
      status: 413,
      error: `File exceeds maximum size of ${maxMb} MB`,
    };
  }
  return { ok: true };
}

function writeStreamChunk(stream: fs.WriteStream, chunk: Buffer): Promise<void> {
  return new Promise((resolve, reject) => {
    const onError = (err: Error) => {
      stream.off("drain", onDrain);
      reject(err);
    };
    const onDrain = () => {
      stream.off("error", onError);
      resolve();
    };
    stream.once("error", onError);
    if (stream.write(chunk)) {
      stream.off("error", onError);
      resolve();
    } else {
      stream.once("drain", onDrain);
    }
  });
}

function finishWriteStream(stream: fs.WriteStream): Promise<void> {
  return new Promise((resolve, reject) => {
    const onError = (err: Error) => {
      stream.off("finish", onFinish);
      reject(err);
    };
    const onFinish = () => {
      stream.off("error", onError);
      resolve();
    };
    stream.once("error", onError);
    stream.once("finish", onFinish);
    stream.end();
  });
}

/**
 * Streams a multipart `File` incrementally to local disk while checking magic
 * bytes on the initial header, hashing SHA-256 on the fly, and enforcing
 * `maxBytes` without buffering the entire file in memory.
 */
export async function saveStreamedLocalUpload(params: {
  category: FileCategory;
  file: File;
  maxBytes: number;
  allowSvg?: boolean;
  rootDir?: string;
}): Promise<StreamedLocalUploadOutcome> {
  const { category, file, maxBytes, allowSvg, rootDir } = params;
  const rule = FILE_CATEGORY_RULES[category];
  if (!rule) {
    return { ok: false, status: 400, error: "Unsupported file category" };
  }

  const limitBytes = maxBytes > 0 ? maxBytes : rule.maxBytes;
  const maxMb = Math.max(1, Math.round(limitBytes / MB));

  if (file.size > limitBytes) {
    return {
      ok: false,
      status: 413,
      error: `File exceeds maximum size of ${maxMb} MB`,
    };
  }

  const cleanName = path.basename(file.name || "upload");
  const ext = path.extname(cleanName).toLowerCase();
  if (!rule.allowedExt.has(ext) || (ext === ".svg" && allowSvg === false)) {
    return {
      ok: false,
      status: 400,
      error: `File extension ${ext || "(none)"} is not permitted for ${category}`,
    };
  }

  const baseMime = (file.type || "").split(";")[0].trim().toLowerCase();
  if (baseMime && !rule.allowedMime.has(baseMime) && baseMime !== "application/octet-stream") {
    return {
      ok: false,
      status: 400,
      error: `MIME type ${baseMime} is not permitted for ${category}`,
    };
  }

  const reader = file.stream().getReader();
  let ws: fs.WriteStream | null = null;
  let tmpPath: string | null = null;

  try {
    let totalBytes = 0;
    const headerParts: Buffer[] = [];
    let headerLen = 0;
    const pendingChunks: Buffer[] = [];
    let streamDone = false;

    while (headerLen < 64 && !streamDone) {
      const { value, done } = await reader.read();
      if (done) {
        streamDone = true;
        break;
      }
      if (!value || value.byteLength === 0) continue;
      const buf = Buffer.from(value.buffer, value.byteOffset, value.byteLength);
      totalBytes += buf.length;
      if (totalBytes > limitBytes) {
        await reader.cancel().catch(() => {});
        return {
          ok: false,
          status: 413,
          error: `File exceeds maximum size of ${maxMb} MB`,
        };
      }
      pendingChunks.push(buf);
      if (headerLen < 512) {
        const take = Math.min(buf.length, 512 - headerLen);
        headerParts.push(buf.subarray(0, take));
        headerLen += take;
      }
    }

    if (totalBytes === 0) {
      return { ok: false, status: 400, error: "File is empty" };
    }

    let svgValidated = false;
    if (ext !== ".svg") {
      const headerBuf = Buffer.concat(headerParts);
      const headerCheck = validateUploadHeader(
        category,
        file.name,
        file.type,
        headerBuf,
        Math.max(file.size, totalBytes),
        limitBytes,
        { allowSvg },
      );
      if (!headerCheck.ok || !headerCheck.safeExt || !headerCheck.normalizedMime) {
        await reader.cancel().catch(() => {});
        return {
          ok: false,
          status: 400,
          error: headerCheck.error ?? "Invalid file",
        };
      }
    } else if (streamDone) {
      const fullSvgBuf = Buffer.concat(pendingChunks);
      const svgCheck = validateUploadHeader(
        category,
        file.name,
        file.type,
        fullSvgBuf,
        totalBytes,
        limitBytes,
        { allowSvg },
      );
      if (!svgCheck.ok) {
        return {
          ok: false,
          status: 400,
          error: svgCheck.error ?? "Invalid file",
        };
      }
      svgValidated = true;
    }

    const root = path.resolve(rootDir ?? getUploadDir());
    const storageKey = `${rule.subdir}/${crypto.randomUUID()}${ext}`;
    const absPath = resolveSafeStoragePath(root, storageKey);
    await fsp.mkdir(path.dirname(absPath), { recursive: true });
    tmpPath = `${absPath}.${process.pid}.${Date.now()}.tmp`;

    ws = fs.createWriteStream(tmpPath);
    const hash = crypto.createHash("sha256");

    for (const chunk of pendingChunks) {
      hash.update(chunk);
      await writeStreamChunk(ws, chunk);
    }
    pendingChunks.length = 0;

    while (!streamDone) {
      const { value, done } = await reader.read();
      if (done) {
        streamDone = true;
        break;
      }
      if (!value || value.byteLength === 0) continue;
      const buf = Buffer.from(value.buffer, value.byteOffset, value.byteLength);
      totalBytes += buf.length;
      if (totalBytes > limitBytes) {
        await reader.cancel().catch(() => {});
        ws.destroy();
        ws = null;
        await fsp.unlink(tmpPath).catch(() => {});
        tmpPath = null;
        return {
          ok: false,
          status: 413,
          error: `File exceeds maximum size of ${maxMb} MB`,
        };
      }
      hash.update(buf);
      await writeStreamChunk(ws, buf);
    }

    await finishWriteStream(ws);
    ws = null;

    if (ext === ".svg" && !svgValidated) {
      const fullSvgBuf = await fsp.readFile(tmpPath);
      const svgCheck = validateUploadHeader(
        category,
        file.name,
        file.type,
        fullSvgBuf,
        totalBytes,
        limitBytes,
        { allowSvg },
      );
      if (!svgCheck.ok) {
        await fsp.unlink(tmpPath).catch(() => {});
        tmpPath = null;
        return {
          ok: false,
          status: 400,
          error: svgCheck.error ?? "Invalid file",
        };
      }
    }

    await fsp.rename(tmpPath, absPath);
    tmpPath = null;

    return {
      ok: true,
      storageKey,
      sizeBytes: totalBytes,
      checksum: hash.digest("hex").slice(0, 32),
      safeExt: ext,
      normalizedMime: inferMimeFromExt(ext, category),
    };
  } catch (err) {
    await reader.cancel().catch(() => {});
    if (ws) {
      ws.destroy();
      ws = null;
    }
    if (tmpPath) {
      await fsp.unlink(tmpPath).catch(() => {});
      tmpPath = null;
    }
    throw err;
  }
}

/**
 * Sweeps orphaned `*.tmp` files older than `maxAgeMs` inside the upload directory tree.
 */
export async function sweepStaleUploadTmpFiles(
  maxAgeMs = 30 * 60_000,
  rootDir?: string,
): Promise<number> {
  const root = path.resolve(rootDir ?? getUploadDir());
  const cutoff = Date.now() - maxAgeMs;
  let removed = 0;

  async function walk(dir: string): Promise<void> {
    const entries = await fsp.readdir(dir, { withFileTypes: true }).catch(() => []);
    for (const entry of entries) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        await walk(full);
      } else if (entry.isFile() && entry.name.endsWith(".tmp")) {
        const st = await fsp.stat(full).catch(() => null);
        if (st && st.mtimeMs < cutoff) {
          await fsp.unlink(full).catch(() => {});
          removed++;
        }
      }
    }
  }

  await walk(root);
  return removed;
}

export class LocalDiskStorage implements FileStorageProvider {
  private readonly rootDir: string;

  constructor(rootDir?: string) {
    this.rootDir = path.resolve(rootDir ?? getUploadDir());
  }

  async put(category: FileCategory, ext: string, buffer: Buffer): Promise<StoredFileInfo> {
    const subdir = FILE_CATEGORY_RULES[category].subdir;
    const safeExt = ext.startsWith(".") ? ext.toLowerCase() : `.${ext.toLowerCase()}`;
    const storageKey = `${subdir}/${crypto.randomUUID()}${safeExt}`;
    const absPath = resolveSafeStoragePath(this.rootDir, storageKey);
    await fsp.mkdir(path.dirname(absPath), { recursive: true });
    await fsp.writeFile(absPath, buffer);
    return { storageKey, sizeBytes: buffer.length };
  }

  getAbsolutePath(storageKey: string): string {
    return resolveSafeStoragePath(this.rootDir, storageKey);
  }

  readStream(storageKey: string, start?: number, end?: number): NodeJS.ReadableStream {
    const absPath = this.getAbsolutePath(storageKey);
    if (start != null && end != null) {
      return fs.createReadStream(absPath, { start, end });
    }
    return fs.createReadStream(absPath);
  }

  async stat(storageKey: string): Promise<{ sizeBytes: number } | null> {
    try {
      const absPath = this.getAbsolutePath(storageKey);
      const info = await fsp.stat(absPath);
      return { sizeBytes: info.size };
    } catch {
      return null;
    }
  }

  async delete(storageKey: string): Promise<void> {
    const driveFileId = parseDriveStorageKey(storageKey);
    if (driveFileId) {
      await deleteDriveFile(driveFileId);
      return;
    }
    try {
      const absPath = this.getAbsolutePath(storageKey);
      await fsp.unlink(absPath);
    } catch {
      // Ignore missing file on cleanup
    }
  }
}

export const fileStorage: FileStorageProvider = new LocalDiskStorage();
