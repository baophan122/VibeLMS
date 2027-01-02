import crypto from "node:crypto";
import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import { Readable } from "node:stream";
import busboy from "busboy";
import { getUploadDir } from "@/lib/env";
import { deleteDriveFile, parseDriveStorageKey } from "./gdrive";
import type { FileCategory, FileStorageProvider, StoredFileInfo } from "./types";
import { detectMaterialKind, type MaterialKind } from "@/lib/materials/helpers";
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

export interface BusboyUploadResult {
  ok: true;
  storageKey: string;
  sizeBytes: number;
  checksum: string;
  safeExt: string;
  normalizedMime: string;
  originalName: string;
  category: FileCategory;
  durationSec: number | null;
  autoTranscribe: boolean;
}

export interface BusboyUploadError {
  ok: false;
  error: string;
  status: 400 | 403 | 413;
}

export type BusboyUploadOutcome = BusboyUploadResult | BusboyUploadError;

export interface BusboyMaterialFields {
  title: string;
  description: string;
  topicTag: string;
  visibility: string;
  classroomId: string | null;
  targetStudentId: string | null;
}

export interface BusboyMaterialUploadResult {
  ok: true;
  storageKey: string;
  sizeBytes: number;
  checksum: string;
  safeExt: string;
  normalizedMime: string;
  originalName: string;
  kind: MaterialKind;
  autoTranscribe: boolean;
  fields: BusboyMaterialFields;
}

const AUTO_TRANSCRIBE_FALSY = new Set(["false", "0", "no", "off"]);

/**
 * Parses the optional multipart `autoTranscribe` flag. Defaults to `true`
 * so audio/video uploads transcribe automatically unless explicitly disabled.
 */
export function parseAutoTranscribeField(raw: string | undefined | null): boolean {
  if (raw == null) return true;
  const normalized = raw.trim().toLowerCase();
  if (!normalized) return true;
  return !AUTO_TRANSCRIBE_FALSY.has(normalized);
}

export type BusboyMaterialUploadOutcome =
  | BusboyMaterialUploadResult
  | StreamedLocalUploadError;

type BusboyTmpStreamOutcome =
  | {
      ok: true;
      tmpPath: string;
      fields: Map<string, string>;
      originalFilename: string;
      declaredMime: string;
      totalBytes: number;
      headerBuf: Buffer;
      checksum: string;
    }
  | {
      ok: false;
      status: 400 | 413;
      error: string;
      reason: "invalid_multipart" | "missing_file" | "limit_exceeded";
    };

/**
 * Low-level multipart streaming helper that pipes a `multipart/form-data` request
 * through `busboy` directly into a neutral `.tmp` file under `<root>/.tmp`, collecting
 * bounded text fields and computing SHA-256 + magic-byte header bytes on the fly.
 *
 * When `ok: true`, the caller owns `tmpPath` and MUST rename or unlink it in a `finally` block.
 * On any error (`ok: false` or thrown exception), any partial `.tmp` file is unlinked automatically.
 */
async function streamBusboyMultipartToTmp(params: {
  request: Request;
  maxBytes: number;
  root: string;
  maxFields?: number;
  maxFieldSize?: number;
}): Promise<BusboyTmpStreamOutcome> {
  const contentType = params.request.headers.get("content-type") ?? "";
  if (
    !/^multipart\/form-data\s*;/i.test(contentType.trim()) ||
    !/;\s*boundary=(?:"[^"]+"|[^\s;]+)/i.test(contentType)
  ) {
    return {
      ok: false,
      status: 400,
      error: "Invalid multipart form data",
      reason: "invalid_multipart",
    };
  }

  if (!params.request.body) {
    return {
      ok: false,
      status: 400,
      error: "Invalid multipart form data",
      reason: "invalid_multipart",
    };
  }

  const tmpDir = path.join(params.root, ".tmp");
  await fsp.mkdir(tmpDir, { recursive: true });

  const busboyMaxBytes = params.maxBytes > 0 ? params.maxBytes : 50 * MB;
  const defaultMaxMb = Math.max(1, Math.round(busboyMaxBytes / MB));

  let bb: busboy.Busboy;
  try {
    bb = busboy({
      headers: { "content-type": contentType },
      defParamCharset: "utf8",
      limits: {
        fileSize: busboyMaxBytes + 1,
        files: 1,
        fields: params.maxFields ?? 16,
        fieldSize: params.maxFieldSize ?? 8192,
      },
    });
  } catch {
    return {
      ok: false,
      status: 400,
      error: "Invalid multipart form data",
      reason: "invalid_multipart",
    };
  }

  let nodeStream: Readable;
  try {
    nodeStream = Readable.fromWeb(
      params.request.body as unknown as Parameters<typeof Readable.fromWeb>[0],
    );
  } catch {
    return {
      ok: false,
      status: 400,
      error: "Invalid multipart form data",
      reason: "invalid_multipart",
    };
  }

  const fields = new Map<string, string>();
  const hash = crypto.createHash("sha256");
  const headerParts: Buffer[] = [];
  let headerLen = 0;

  let seenFile = false;
  let originalFilename = "upload";
  let declaredMime = "";
  let totalBytes = 0;
  let tmpPath: string | null = null;
  let ws: fs.WriteStream | null = null;
  let wsClosed = false;
  let wsClosedPromise: Promise<void> | null = null;

  let limitExceeded = false;
  let parseFailed = false;
  let writeFailed: Error | null = null;
  let handedOff = false;

  try {
    await new Promise<void>((resolve) => {
      let settled = false;
      let bbFinished = false;

      const finishWait = () => {
        if (settled) return;
        settled = true;
        resolve();
      };

      const abortStreams = () => {
        nodeStream.unpipe(bb);
        nodeStream.destroy();
        bb.destroy();
        if (ws && !wsClosed) {
          ws.destroy();
        }
      };

      nodeStream.on("error", () => {
        if (!limitExceeded) {
          parseFailed = true;
        }
        abortStreams();
        finishWait();
      });

      bb.on("field", (name, value, info) => {
        if (info.valueTruncated) {
          parseFailed = true;
          abortStreams();
          finishWait();
          return;
        }
        if (!fields.has(name)) {
          fields.set(name, value);
        }
      });

      bb.on("file", (fieldname, fileStream, info) => {
        if (fieldname !== "file" || seenFile) {
          fileStream.on("error", () => {});
          fileStream.resume();
          return;
        }

        seenFile = true;
        originalFilename = info.filename || "upload";
        declaredMime = info.mimeType || "";

        tmpPath = path.join(tmpDir, `${crypto.randomUUID()}.tmp`);
        const stream = fs.createWriteStream(tmpPath);
        ws = stream;
        wsClosedPromise = new Promise<void>((resWs) => {
          stream.once("close", () => {
            wsClosed = true;
            resWs();
          });
        });

        stream.on("error", (err) => {
          if (!limitExceeded && !parseFailed) {
            writeFailed = err;
          }
          abortStreams();
          finishWait();
        });

        stream.on("drain", () => {
          if (!limitExceeded && !parseFailed && !writeFailed) {
            fileStream.resume();
          }
        });

        fileStream.on("limit", () => {
          limitExceeded = true;
          fileStream.resume();
          // Defer stream destruction past busboy's synchronous `this._fileStream.truncated = true`
          queueMicrotask(() => {
            abortStreams();
            finishWait();
          });
        });

        fileStream.on("data", (chunk: Buffer) => {
          if (limitExceeded || parseFailed || writeFailed) return;
          totalBytes += chunk.length;
          if (totalBytes > busboyMaxBytes) {
            limitExceeded = true;
            queueMicrotask(() => {
              abortStreams();
              finishWait();
            });
            return;
          }
          hash.update(chunk);
          if (headerLen < 512) {
            const take = Math.min(chunk.length, 512 - headerLen);
            headerParts.push(chunk.subarray(0, take));
            headerLen += take;
          }
          if (!stream.write(chunk)) {
            fileStream.pause();
          }
        });

        fileStream.on("end", () => {
          if (!limitExceeded && !parseFailed && !writeFailed) {
            stream.end();
          }
        });

        fileStream.on("error", () => {
          if (!limitExceeded) {
            parseFailed = true;
          }
          abortStreams();
          finishWait();
        });
      });

      bb.on("error", () => {
        if (!limitExceeded) {
          parseFailed = true;
        }
        abortStreams();
        finishWait();
      });

      bb.on("finish", () => {
        bbFinished = true;
      });

      bb.on("close", () => {
        if (!bbFinished && !limitExceeded && !writeFailed) {
          parseFailed = true;
        }
        finishWait();
      });

      nodeStream.pipe(bb);
    });

    const activeWs = ws as fs.WriteStream | null;
    if (wsClosedPromise) {
      if ((limitExceeded || parseFailed || writeFailed) && activeWs && !wsClosed) {
        activeWs.destroy();
      }
      await wsClosedPromise;
    }

    if (writeFailed) {
      throw writeFailed;
    }

    if (limitExceeded) {
      return {
        ok: false,
        status: 413,
        error: `File exceeds maximum size of ${defaultMaxMb} MB`,
        reason: "limit_exceeded",
      };
    }

    if (parseFailed) {
      return {
        ok: false,
        status: 400,
        error: "Invalid multipart form data",
        reason: "invalid_multipart",
      };
    }

    if (!seenFile || !tmpPath) {
      return {
        ok: false,
        status: 400,
        error: "Invalid multipart form data",
        reason: "missing_file",
      };
    }

    handedOff = true;
    return {
      ok: true,
      tmpPath,
      fields,
      originalFilename,
      declaredMime,
      totalBytes,
      headerBuf: Buffer.concat(headerParts),
      checksum: hash.digest("hex").slice(0, 32),
    };
  } finally {
    const activeWs = ws as fs.WriteStream | null;
    if (activeWs && !wsClosed) {
      await new Promise<void>((resWs) => {
        activeWs.once("close", () => resWs());
        activeWs.once("error", () => resWs());
        activeWs.destroy();
      });
    }
    if (!handedOff && tmpPath) {
      await fsp.unlink(tmpPath).catch(() => {});
    }
  }
}

/**
 * Streams a multipart/form-data HTTP request directly through `busboy` to a neutral
 * `.tmp` file on disk without calling `request.formData()` or buffering the payload
 * in RAM, handling fields arriving either before or after the `file` part.
 */
export async function parseAndSaveBusboyUpload(params: {
  request: Request;
  maxBytes: number;
  allowSvg: boolean;
  allowedCategories: ReadonlySet<string>;
  userRole: string;
  rootDir?: string;
}): Promise<BusboyUploadOutcome> {
  const root = path.resolve(params.rootDir ?? getUploadDir());
  const streamed = await streamBusboyMultipartToTmp({
    request: params.request,
    maxBytes: params.maxBytes,
    root,
    maxFields: 16,
    maxFieldSize: 8192,
  });

  if (!streamed.ok) {
    return { ok: false, status: streamed.status, error: streamed.error };
  }

  let tmpPath: string | null = streamed.tmpPath;
  try {
    const rawCategory = (streamed.fields.get("category") ?? "DOCUMENT").trim().toUpperCase();
    if (!params.allowedCategories.has(rawCategory)) {
      return { ok: false, status: 400, error: "Invalid file category" };
    }
    const category = rawCategory as FileCategory;

    if (
      (category === "AUDIO" || category === "VIDEO" || category === "CORRECTED_FILE") &&
      params.userRole === "STUDENT"
    ) {
      return {
        ok: false,
        status: 403,
        error: "Only teachers or admins can upload this file category",
      };
    }

    const rule = FILE_CATEGORY_RULES[category];
    if (!rule) {
      return { ok: false, status: 400, error: "Unsupported file category" };
    }

    const limitBytes = params.maxBytes > 0 ? params.maxBytes : rule.maxBytes;
    const maxMb = Math.max(1, Math.round(limitBytes / MB));

    if (streamed.totalBytes > limitBytes) {
      return {
        ok: false,
        status: 413,
        error: `File exceeds maximum size of ${maxMb} MB`,
      };
    }

    if (streamed.totalBytes === 0) {
      return { ok: false, status: 400, error: "File is empty" };
    }

    const cleanName = path.basename(streamed.originalFilename || "upload");
    const ext = path.extname(cleanName).toLowerCase();
    if (!rule.allowedExt.has(ext) || (ext === ".svg" && !params.allowSvg)) {
      return {
        ok: false,
        status: 400,
        error: `File extension ${ext || "(none)"} is not permitted for ${category}`,
      };
    }

    const baseMime = streamed.declaredMime.split(";")[0].trim().toLowerCase();
    if (baseMime && !rule.allowedMime.has(baseMime) && baseMime !== "application/octet-stream") {
      return {
        ok: false,
        status: 400,
        error: `MIME type ${baseMime} is not permitted for ${category}`,
      };
    }

    const validationBuf =
      ext === ".svg" ? await fsp.readFile(/* turbopackIgnore: true */ tmpPath) : streamed.headerBuf;
    const headerCheck = validateUploadHeader(
      category,
      cleanName,
      streamed.declaredMime,
      validationBuf,
      streamed.totalBytes,
      limitBytes,
      { allowSvg: params.allowSvg },
    );
    if (!headerCheck.ok || !headerCheck.safeExt || !headerCheck.normalizedMime) {
      return {
        ok: false,
        status: 400,
        error: headerCheck.error ?? "Invalid file",
      };
    }

    const storageKey = `${rule.subdir}/${crypto.randomUUID()}${ext}`;
    const finalAbsPath = resolveSafeStoragePath(root, storageKey);
    await fsp.mkdir(path.dirname(finalAbsPath), { recursive: true });
    await fsp.rename(tmpPath, finalAbsPath);
    tmpPath = null;

    const durationRaw = streamed.fields.get("durationSec");
    const durationParsed =
      durationRaw != null && durationRaw !== "" ? Number(durationRaw) : null;
    const durationSec =
      durationParsed != null && Number.isFinite(durationParsed) && durationParsed >= 0
        ? durationParsed
        : null;

    const autoTranscribe = parseAutoTranscribeField(streamed.fields.get("autoTranscribe"));

    return {
      ok: true,
      storageKey,
      sizeBytes: streamed.totalBytes,
      checksum: streamed.checksum,
      safeExt: ext,
      normalizedMime: inferMimeFromExt(ext, category),
      originalName: cleanName.slice(0, 200),
      category,
      durationSec,
      autoTranscribe,
    };
  } finally {
    if (tmpPath) {
      await fsp.unlink(tmpPath).catch(() => {});
    }
  }
}

/**
 * Streams a `POST /api/materials` multipart upload directly to disk via `busboy`
 * without buffering the file payload in RAM, validating material kind, magic bytes
 * (with `allowSvg: false`), SHA-256 checksum, `maxBytes`, and bounded metadata fields
 * arriving in any order relative to the `file` part.
 */
export async function parseAndSaveBusboyMaterialUpload(params: {
  request: Request;
  maxBytes: number;
  rootDir?: string;
}): Promise<BusboyMaterialUploadOutcome> {
  const root = path.resolve(params.rootDir ?? getUploadDir());
  const streamed = await streamBusboyMultipartToTmp({
    request: params.request,
    maxBytes: params.maxBytes,
    root,
    maxFields: 16,
    maxFieldSize: 8192,
  });

  if (!streamed.ok) {
    if (streamed.reason === "missing_file") {
      return { ok: false, status: 400, error: "Please choose a file to upload." };
    }
    return { ok: false, status: streamed.status, error: streamed.error };
  }

  let tmpPath: string | null = streamed.tmpPath;
  try {
    if (streamed.totalBytes === 0) {
      return { ok: false, status: 400, error: "File is empty." };
    }

    const cleanName = path.basename(streamed.originalFilename || "upload");
    const kind = detectMaterialKind(cleanName, streamed.declaredMime);
    if (!kind) {
      return {
        ok: false,
        status: 400,
        error:
          "Unsupported file type. Upload documents (PDF, DOCX, PPTX, XLSX, TXT), photos (PNG, JPG, WebP, GIF), audio (MP3, WAV, M4A, OGG, WebM), or video (MP4, WebM, MOV).",
      };
    }

    const rule = FILE_CATEGORY_RULES[kind];
    if (!rule) {
      return { ok: false, status: 400, error: "Unsupported file category" };
    }

    const limitBytes = params.maxBytes > 0 ? params.maxBytes : rule.maxBytes;
    const maxMb = Math.max(1, Math.round(limitBytes / MB));

    if (streamed.totalBytes > limitBytes) {
      return {
        ok: false,
        status: 413,
        error: `File exceeds maximum size of ${maxMb} MB`,
      };
    }

    const ext = path.extname(cleanName).toLowerCase();
    if (!rule.allowedExt.has(ext) || ext === ".svg") {
      return {
        ok: false,
        status: 400,
        error: `File extension ${ext || "(none)"} is not permitted for ${kind}`,
      };
    }

    const baseMime = streamed.declaredMime.split(";")[0].trim().toLowerCase();
    if (baseMime && !rule.allowedMime.has(baseMime) && baseMime !== "application/octet-stream") {
      return {
        ok: false,
        status: 400,
        error: `MIME type ${baseMime} is not permitted for ${kind}`,
      };
    }

    const headerCheck = validateUploadHeader(
      kind,
      cleanName,
      streamed.declaredMime,
      streamed.headerBuf,
      streamed.totalBytes,
      limitBytes,
      { allowSvg: false },
    );
    if (!headerCheck.ok || !headerCheck.safeExt || !headerCheck.normalizedMime) {
      return {
        ok: false,
        status: 400,
        error: headerCheck.error ?? "Invalid file",
      };
    }

    const storageKey = `${rule.subdir}/${crypto.randomUUID()}${ext}`;
    const finalAbsPath = resolveSafeStoragePath(root, storageKey);
    await fsp.mkdir(path.dirname(finalAbsPath), { recursive: true });
    await fsp.rename(tmpPath, finalAbsPath);
    tmpPath = null;

    const fields: BusboyMaterialFields = {
      title: (streamed.fields.get("title") ?? "").trim(),
      description: (streamed.fields.get("description") ?? "").trim(),
      topicTag: (streamed.fields.get("topicTag") ?? "").trim(),
      visibility: (streamed.fields.get("visibility") ?? "ALL").trim(),
      classroomId: (streamed.fields.get("classroomId") ?? "").trim() || null,
      targetStudentId: (streamed.fields.get("targetStudentId") ?? "").trim() || null,
    };

    const autoTranscribe = parseAutoTranscribeField(streamed.fields.get("autoTranscribe"));

    return {
      ok: true,
      storageKey,
      sizeBytes: streamed.totalBytes,
      checksum: streamed.checksum,
      safeExt: ext,
      normalizedMime: inferMimeFromExt(ext, kind),
      originalName: cleanName.slice(0, 200),
      kind,
      autoTranscribe,
      fields,
    };
  } finally {
    if (tmpPath) {
      await fsp.unlink(tmpPath).catch(() => {});
    }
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
